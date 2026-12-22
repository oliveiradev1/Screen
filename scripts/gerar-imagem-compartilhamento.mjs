// Gera public/og-v3.jpg (1200x630, ~141 KB) a partir da fonte em base64.
// A imagem de compartilhamento precisa ficar abaixo de 600 KB para o
// WhatsApp aceitar o preview; a arte original em PNG tinha 910 KB.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const base64 = readFileSync(join(raiz, 'assets/og-v3.jpg.base64'), 'utf8')
writeFileSync(join(raiz, 'public/og-v3.jpg'), Buffer.from(base64, 'base64'))
