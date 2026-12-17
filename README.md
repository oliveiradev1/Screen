# Screen

Transmissão privada de tela e áudio entre duas pessoas, direto do navegador.

Abrir. Criar sala. Compartilhar o link. Transmitir. Assistir.

Sem cadastro, sem chat, sem microfone, sem câmera e sem mensalidade. A conversa por voz continua no Discord; o Screen faz uma coisa só, compartilhar a tela com a melhor qualidade que o equipamento e a conexão sustentarem.

## Como funciona

- O vídeo e o áudio trafegam **direto entre os dois navegadores** (WebRTC P2P). Nenhum servidor recebe, grava ou guarda a mídia.
- O Supabase cuida apenas da **sinalização**: presença na sala e a troca de SDP/ICE para os navegadores se encontrarem.
- Cada sala tem um código aleatório de 16 símbolos (cerca de 80 bits) e **limite rígido de 2 pessoas**, aplicado no banco de dados.
- Quem sai da sala some dela em segundos; salas vazias são apagadas. Não há histórico.

## Qualidade

| Opção | Resolução máxima | Taxa máxima |
| --- | --- | --- |
| 720p | 1280×720 | 4 Mb/s |
| 1080p (padrão) | 1920×1080 | 8 Mb/s |
| 1440p | 2560×1440 | 14 Mb/s |
| 2160p | 3840×2160 | 24 Mb/s |

A opção é um teto, não uma promessa: não há upscale artificial. A resolução real, a taxa, os quadros, o codec e a latência aparecem na sala, medidos da conexão de verdade. Codecs preferidos, quando o navegador suporta: VP9, depois H.264, VP8 e AV1.

Para o áudio ir junto, compartilhe uma **aba** marcando a opção de compartilhar o áudio dela, ou a **tela inteira** no Windows. Compartilhar uma janela isolada normalmente não captura som; nesse caso o Screen avisa que está transmitindo sem áudio.

## Configuração (uma vez só)

### 1. Supabase gratuito

1. Crie um projeto em [supabase.com](https://supabase.com) (plano Free).
2. Em **Authentication > Sign In / Providers**, ative **Anonymous sign-ins**. É invisível para quem usa: ninguém cria conta, serve só para o banco identificar os membros de cada sala e aplicar as regras de acesso.
3. Abra o **SQL Editor**, cole o conteúdo de [`supabase/setup.sql`](supabase/setup.sql) e execute.
4. Opcional, recomendado: em **Project Settings > Realtime**, desligue **Allow public access** para forçar canais privados em todo o projeto.
5. Em **Project Settings > API**, copie a **Project URL** e a **publishable key**.

Limites do plano Free conferidos em dezembro de 2026: 200 conexões Realtime simultâneas e 2 milhões de mensagens por mês. Uma sala do Screen usa 2 conexões e algumas dezenas de mensagens, então sobra muito. Atenção: projetos gratuitos pausam após cerca de uma semana sem uso; se acontecer, é só reativar no painel.

### 2. Variáveis de ambiente

Copie `.env.example` para `.env.local` e preencha:

```bash
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxxxxxxxxxx
```

A publishable key é pública por desenho. Quem protege as salas são as políticas RLS do `setup.sql`. Nunca coloque a secret key no frontend.

### 3. Rodar localmente

```bash
npm install
npm run dev
```

Para testar com outra pessoa, o site precisa estar em HTTPS (o navegador só captura tela em contexto seguro). Localhost também conta como seguro para teste na mesma máquina.

## Deploy na Vercel

1. Importe este repositório na [Vercel](https://vercel.com) (plano Hobby, gratuito).
2. Em **Settings > Environment Variables**, adicione `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Deploy. O `vercel.json` já cuida do build, das rotas da SPA (`/s/CODIGO`) e dos cabeçalhos de segurança.

## Quando a conexão direta não fecha

O Screen usa apenas STUN público (Google e Cloudflare), sem TURN pago. Na maioria das redes residenciais a conexão direta fecha. Se uma das redes for muito restritiva (NAT simétrico, rede corporativa), a conexão pode exigir relay: nesse caso a sala mostra um erro explicando, em vez de fingir que conectou. Se isso acontecer com frequência, dá para apontar um TURN de cota gratuita nas variáveis `VITE_TURN_*` do `.env.example`.

## Privacidade e segurança

- Códigos de sala aleatórios e difíceis de adivinhar; o link é o convite.
- Limite de 2 participantes aplicado no banco, com trava contra entradas simultâneas.
- Canal de sinalização privado: só membros atuais da sala enviam e recebem, via RLS em `realtime.messages`.
- Nenhuma chave secreta no frontend; tabelas sem acesso direto pela API.
- Nenhum armazenamento de áudio, vídeo ou histórico. Nick temporário, guardado só no navegador.
- Limpeza automática: membro sem sinal de vida por 45 segundos sai; sala vazia é apagada.

## Limitações conhecidas

- Transmitir exige Chrome ou Edge no computador (a captura de tela com áudio é deles). Assistir funciona no celular.
- Áudio de janela isolada geralmente não é capturado pelo navegador; use aba ou tela inteira.
- Sem TURN configurado, redes muito restritivas podem impedir a conexão direta.
- Uma aba por pessoa: abrir a mesma sala em duas abas conta como duas presenças.

## Desenvolvimento

```bash
npm run dev     # desenvolvimento
npm run build   # TypeScript + build de produção
npm run lint    # oxlint
```

Estrutura: `src/hooks/useScreenRoom.ts` concentra sala, presença e a negociação WebRTC (negociação perfeita, com troca de transmissor sem derrubar a conexão); `src/components/` tem a página inicial e a sala; `supabase/setup.sql` é todo o backend.
