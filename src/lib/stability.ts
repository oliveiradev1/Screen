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
   transmissão (STATUS_ILLEGAL_INSTRUCTION): o suspeito é o
   codificador H.264 por hardware/driver. A próxima tentativa usa
   VP9 (software) com teto de 720p, que alivia placa e processador.
   Qualidade cai, estabilidade sobe. */
export const SAFE_CAPTURE = { width: 1280, height: 720, maxBitrate: 4_000_000 }
