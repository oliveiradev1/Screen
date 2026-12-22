/* Lógica pura de estabilidade, testável sem navegador:
   graça de presença e detecção de transmissão congelada. */

/* Quem some de uma sincronização de presença não saiu necessariamente:
   pode ser oscilação do Realtime. A remoção só acontece depois do
   período de graça sem reaparecer; conexão WebRTC saudável ganha
   graça maior, porque a mídia fluindo prova que a pessoa está lá. */
export class PresenceGrace {
  private missingSince = new Map<string, number>()

  private graceMs: number
  private healthyGraceMs: number

  constructor(graceMs = 12_000, healthyGraceMs = 60_000) {
    this.graceMs = graceMs
    this.healthyGraceMs = healthyGraceMs
  }

  /* Retorna os ids que devem ser removidos agora. */
  sync(
    presentIds: Set<string>,
    knownIds: Iterable<string>,
    healthyIds: Set<string>,
    now = Date.now(),
  ): string[] {
    const expired: string[] = []
    for (const id of knownIds) {
      if (presentIds.has(id)) {
        this.missingSince.delete(id)
        continue
      }
      const since = this.missingSince.get(id)
      if (since === undefined) {
        this.missingSince.set(id, now)
        continue
      }
      const limit = healthyIds.has(id) ? this.healthyGraceMs : this.graceMs
      if (now - since >= limit) {
        expired.push(id)
        this.missingSince.delete(id)
      }
    }
    return expired
  }

  forget(id: string): void {
    this.missingSince.delete(id)
  }
}

/* Transmissão congelada: conexão "connected" mas sem quadros novos.
   Três leituras seguidas sem avanço de framesDecoded (ou de bytes,
   quando frames não vêm) com alguém ao vivo = congelou. */
export class FrozenDetector {
  private lastFrames: number | null = null
  private lastBytes: number | null = null
  private stagnant = 0

  private threshold: number

  constructor(threshold = 5) {
    this.threshold = threshold
  }

  /* Tela estática não é congelamento: o codificador continua mandando
     quadros de manutenção e bytes pingam. Só confirma congelamento
     quando quadros E bytes ficam totalmente parados por várias
     leituras seguidas (5 x 2s = 10s sem um byte sequer). */
  observe(
    frames: number | null,
    bytes: number | null,
    live: boolean,
  ): boolean {
    if (!live || (frames === null && bytes === null)) {
      this.lastFrames = frames
      this.lastBytes = bytes
      this.stagnant = 0
      return false
    }
    const framesStuck =
      frames === null ||
      (this.lastFrames !== null && frames <= this.lastFrames)
    const bytesStuck =
      bytes === null || (this.lastBytes !== null && bytes <= this.lastBytes)
    const hadBaseline = this.lastFrames !== null || this.lastBytes !== null
    if (hadBaseline && framesStuck && bytesStuck) {
      this.stagnant += 1
    } else {
      this.stagnant = 0
    }
    this.lastFrames = frames
    this.lastBytes = bytes
    if (this.stagnant >= this.threshold) {
      this.stagnant = 0
      return true
    }
    return false
  }
}

/* Votos para tirar o vídeo: maioria de quem NÃO colocou o vídeo.
   Quem colocou já tira instantaneamente pelo próprio botão, então
   não entra na conta: 2 pessoas = 1 voto, 3 = 2, 4 = 2. */
export function skipVotesNeeded(totalPeople: number): number {
  const others = Math.max(1, totalPeople - 1)
  return Math.floor(others / 2) + 1
}

/* Caminho seguro depois de um crash do renderizador durante a
   transmissão (STATUS_ILLEGAL_INSTRUCTION): vale só para a tentativa
   seguinte naquele navegador, nunca como padrão permanente. No Texto,
   VP9 em até 720p com taxa folgada; no Jogo, VP8 em 540p60. Depois
   dessa tentativa, a qualidade escolhida volta a valer sozinha. */
export const SAFE_CAPTURE = { width: 1280, height: 720, maxBitrate: 6_000_000 }

/* Modo Jogo (movimento em geral, não só jogo): 720p60 por padrão e
   1080p60 quando a pessoa escolhe qualidade maior na mão. A taxa é
   teto, não alvo: o navegador desce sozinho em rede ruim, mas teto
   baixo demais (540p a 2,8 Mb/s) deixava a imagem pixelada mesmo com
   rede boa. 1440p/2160p no Jogo param em 1080p60, porque 60 quadros
   acima disso foi o caminho pesado que derrubava a página; quem quer
   resolução máxima usa o Modo Texto. */
export const GAME_CAPTURE = { width: 1280, height: 720, maxBitrate: 8_000_000 }
export const GAME_SAFE_CAPTURE = {
  width: 960,
  height: 540,
  maxBitrate: 4_000_000,
}
export const GAME_MAX_CAPTURE = {
  width: 1920,
  height: 1080,
  maxBitrate: 12_000_000,
}
export const GAME_ENCODE_SAFE_CAPTURE = {
  width: 1280,
  height: 720,
  maxBitrate: 6_000_000,
}

export function gameCaptureCap(options: {
  qualityHeight: number
  qualityTouched: boolean
  safeEncode: boolean
  gameCrashed: boolean
}): { width: number; height: number; maxBitrate: number } {
  if (options.gameCrashed) return GAME_SAFE_CAPTURE
  if (options.safeEncode) return GAME_ENCODE_SAFE_CAPTURE
  if (options.qualityTouched && options.qualityHeight >= 1080) {
    return GAME_MAX_CAPTURE
  }
  return GAME_CAPTURE
}

/* Ordem de codec por modo. Texto volta ao VP9 primeiro, que era o
   caminho nítido elogiado antes da v1.5.0, agora com teto de
   30 quadros e sem reconfiguração dinâmica para não repetir o
   crash. Jogo volta ao H.264 primeiro (placa codifica, processador
   livre para o jogo). Depois de crash, o caminho seguro troca o
   codificador suspeito: VP8 no Jogo, VP9 longe do H.264 no Texto. */
export function codecRank(
  mime: string,
  options: { gameMode: boolean; safeEncode: boolean; gameCrashed: boolean },
): number {
  const m = mime.toLowerCase()
  const order =
    options.gameMode && (options.gameCrashed || options.safeEncode)
      ? ['vp8', 'vp9', 'h264', 'av1']
      : options.gameMode
        ? ['h264', 'vp9', 'vp8', 'av1']
        : options.safeEncode
          ? ['vp9', 'vp8', 'h264', 'av1']
          : ['vp9', 'h264', 'vp8', 'av1']
  const index = order.findIndex((codec) => m.includes(codec))
  return index === -1 ? order.length : index
}

/* Degradação sob perda: com rede boa, resolução cheia e, no Texto,
   preferência por nitidez. Quando a taxa adaptativa cai, encolher a
   imagem junto evita o quadro grande todo pixelado que aparecia com
   resolução travada e taxa baixa. */
export function senderDegradation(
  factor: number,
  gameMode: boolean,
): { scaleResolutionDownBy: number; degradationPreference: RTCDegradationPreference } {
  return {
    scaleResolutionDownBy: factor < 0.5 ? 2 : factor < 0.8 ? 1.5 : 1,
    degradationPreference:
      gameMode || factor < 0.8 ? 'maintain-framerate' : 'maintain-resolution',
  }
}
