/* Logs técnicos estruturados no console, sem dados pessoais:
   só evento, horário e motivos técnicos. Nada de nick, token,
   credencial ou código de sala. */
export function screenLog(
  event: string,
  detail: Record<string, string | number | boolean | null> = {},
): void {
  try {
    console.info('[screen]', event, { at: new Date().toISOString(), ...detail })
  } catch {
    /* log nunca pode quebrar a sala */
  }
}

export function shortId(id: string): string {
  return id.slice(0, 8)
}
