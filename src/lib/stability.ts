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
  private lastValue: number | null = null
  private stagnant = 0

  private threshold: number

  constructor(threshold = 3) {
    this.threshold = threshold
  }

  /* true uma única vez quando o congelamento é confirmado. */
  observe(value: number | null, live: boolean): boolean {
    if (!live || value === null) {
      this.lastValue = value
      this.stagnant = 0
      return false
    }
    if (this.lastValue !== null && value <= this.lastValue) {
      this.stagnant += 1
    } else {
      this.stagnant = 0
    }
    this.lastValue = value
    if (this.stagnant >= this.threshold) {
      this.stagnant = 0
      return true
    }
    return false
  }
}
