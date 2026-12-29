<div align="center">

<img src="public/icon-512.png" alt="Ícone do Screen" width="128" />

# Screen

**Abrir. Criar sala. Compartilhar o link. Transmitir.**

Transmissão privada de tela e áudio para até quatro pessoas, direto do navegador ou pelo aplicativo para Windows.

[![Site](https://img.shields.io/badge/site-usescreen.vercel.app-111111?style=flat-square)](https://usescreen.vercel.app)
[![Versão](https://img.shields.io/github/v/release/oliveiradev1/Screen?style=flat-square&label=vers%C3%A3o&color=e63946)](https://github.com/oliveiradev1/Screen/releases/latest)
[![Windows](https://img.shields.io/badge/Windows-aplicativo-0078D4?style=flat-square&logo=windows&logoColor=white)](https://github.com/oliveiradev1/Screen/releases/latest)
[![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-e63946?style=flat-square)](LICENSE)

[Abrir o Screen](https://usescreen.vercel.app) ·
[Baixar o aplicativo para Windows](https://github.com/oliveiradev1/Screen/releases/latest) ·
[Ver as versões](https://github.com/oliveiradev1/Screen/releases)

</div>

---

## O que é o Screen

Você quer mostrar sua tela para os amigos, mas não quer criar conta, instalar programa pesado nem entrar numa chamada cheia de coisa que ninguém pediu. No Screen, você cria uma sala, manda o link e transmite. Só isso.

Sem cadastro obrigatório, sem chat, sem microfone e sem câmera. A conversa por voz continua no Discord, onde ela já estava. O Screen faz uma coisa só: compartilhar a tela com a melhor qualidade que o equipamento e a conexão sustentarem, para até quatro pessoas.

## Como funciona

1. **Crie a sala.** Abra o site ou o aplicativo, escolha um nick e crie a sala. Se quiser, entre com o Discord para mostrar seu perfil.
2. **Mande o link.** Quem tiver o link entra, pelo navegador ou pelo aplicativo. O QR code da sala também serve de convite.
3. **Transmita.** Compartilhe a tela inteira, uma janela ou uma aba com áudio. No Modo Jogo, a captura vai até 60 quadros por segundo mantendo a nitidez. No modo Texto, até 30, priorizando a leitura.
4. **Assista junto.** Na aba Streaming, um vídeo ou live do YouTube toca sincronizado para todo mundo, com fila aberta e votação para pular.

## O que tem no Screen

- Transmissão de tela e áudio em tempo real para até quatro pessoas
- Modo Jogo até 60 quadros por segundo e modo Texto priorizando nitidez
- Qualidade de 720p a 2160p, sem upscale artificial, com resolução, taxa, quadros, codec e latência medidos na sala
- Streaming de YouTube sincronizado, com fila e votação para pular ou tirar o vídeo
- Palco com miniaturas clicáveis, modo teatro e picture-in-picture
- Aplicativo para Windows leve, sem a barra de compartilhamento do navegador, com atualização automática assinada
- Login opcional com Discord, mostrando avatar, banner e decoração na sala
- Expulsar por votação, QR code da sala e lista de quem entrou e saiu
- Português e inglês

## Privacidade

- O vídeo e o áudio trafegam direto entre os navegadores, criptografados. Nenhum servidor recebe, grava ou guarda a mídia
- Sem histórico: quem sai da sala some dela, e sala vazia é apagada
- O link é o convite, com código aleatório difícil de adivinhar e limite rígido de quatro pessoas
- Perfil do Discord só aparece na sala e some quando a pessoa sai. O token nunca é enviado aos outros participantes

## Baixar

O Screen funciona direto no navegador, em [usescreen.vercel.app](https://usescreen.vercel.app), sem instalar nada. Para Windows, o aplicativo está nas [releases deste repositório](https://github.com/oliveiradev1/Screen/releases), com atualização automática assinada. No celular, o Screen funciona pelo site: assistir funciona, transmitir exige computador com Chrome ou Edge.

## Para quem quer hospedar a própria versão

O Screen é código aberto e dá para rodar a sua própria instalação com Supabase e Vercel gratuitos. O passo a passo completo está abaixo.

---

## Configuração (uma vez só)

### 1. Supabase gratuito

1. Crie um projeto em [supabase.com](https://supabase.com) (plano Free).
2. Em **Authentication > Sign In / Providers**, ative **Anonymous sign-ins**. É invisível para quem usa: ninguém cria conta, serve só para o banco identificar os membros de cada sala e aplicar as regras de acesso.
3. Abra o **SQL Editor**, cole o conteúdo de [`supabase/setup.sql`](supabase/setup.sql) e execute.
4. Opcional, recomendado: em **Project Settings > Realtime**, desligue **Allow public access** para forçar canais privados em todo o projeto.
5. Em **Project Settings > API**, copie a **Project URL** e a **publishable key**.

Limites do plano Free conferidos em dezembro de 2026: 200 conexões Realtime simultâneas e 2 milhões de mensagens por mês. Uma sala cheia do Screen usa 4 conexões e algumas dezenas de mensagens, então sobra muito. Atenção: projetos gratuitos pausam após cerca de uma semana sem uso; se acontecer, é só reativar no painel.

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

## Login opcional com Discord

O botão **Entrar com Discord** fica ao lado do campo de nick. Ele usa o provedor Discord do Supabase Auth, com escopo mínimo de identificação (`identify`). Sem o provedor habilitado, o botão avisa que o login ainda não foi ligado e a entrada só com nick continua funcionando.

Para ligar de verdade, uma vez só:

1. No [Discord Developer Portal](https://discord.com/developers/applications), clique em **New Application**, dê um nome (ex.: Screen) e crie.
2. No Supabase, abra **Authentication > Sign In / Providers > Discord** e copie a **Callback URL** mostrada ali. Ela tem o formato `https://<project-ref>.supabase.co/auth/v1/callback`.
3. De volta ao Discord Developer Portal, abra o aplicativo, vá em **OAuth2 > Redirects**, clique em **Add Redirect**, cole a Callback URL do Supabase e salve.
4. Ainda em **OAuth2**, copie o **Client ID** e o **Client Secret** (em **Client information**; se o secret não estiver visível, use **Reset Secret** e copie na hora).
5. No Supabase, em **Authentication > Sign In / Providers > Discord**, ligue **Discord Enabled**, cole Client ID e Client Secret e salve. O secret fica só no Supabase: nunca no frontend, em variável `VITE_`, em print ou em chat.
6. No Supabase, em **Authentication > URL Configuration**, cadastre para onde o login pode voltar:
   - **Site URL:** `https://usescreen.vercel.app`
   - **Redirect URLs:** `https://usescreen.vercel.app/**`, `screen://auth` (retorno do login no app para Windows) e, para desenvolvimento local, `http://localhost:5173/**`
7. Abra o site, clique em **Entrar com Discord** e autorize. O nick vem preenchido com o nome do Discord e pode ser trocado antes de entrar na sala. Na home, **Usar só nick** desconecta o Discord sem apagar sala de ninguém.

Observações honestas:

- O Screen pede só o escopo `identify`. Dependendo da configuração do provedor no Supabase, a tela de autorização do Discord pode mencionar também o e-mail da conta; o Screen não usa nem mostra e-mail de ninguém na sala.
- Banner e cor de destaque são buscados na API do Discord com o token da própria pessoa, só em memória, para montar o cartão de perfil. Se a pessoa não tiver banner, o cartão usa a cor de destaque ou um fundo neutro.
- Quem já está numa sala não troca de identidade no meio: o login acontece na página inicial, antes de entrar.

## Relay (TURN) para redes com CGNAT

Muita operadora brasileira usa CGNAT, e aí a conexão direta entre os navegadores não fecha. Para esses casos o Screen usa o TURN da Cloudflare como relay: a mídia continua criptografada de ponta a ponta (DTLS-SRTP), o relay só encaminha pacotes.

O plano gratuito da Cloudflare Realtime inclui 1.000 GB de relay por mês, o que a 1080p rende centenas de horas. Para ativar:

1. Crie uma conta gratuita em [dash.cloudflare.com](https://dash.cloudflare.com) (não precisa de domínio).
2. Vá em **Realtime > TURN Server**, clique em **Create** e crie uma chave. Você recebe um **App ID** (o ID da chave) e um **API Token** (o token só aparece uma vez, copie na hora).
3. Na Vercel, no projeto, em **Settings > Environment Variables**, cadastre `TURN_KEY_ID` e `TURN_KEY_API_TOKEN` como **Sensitive**, para Production e Preview. Nunca mande o token por chat nem coloque no frontend.
4. Faça um novo deploy.

A função `api/turn.js` guarda a chave no servidor e só gera credenciais temporárias (6 horas, renovadas durante a sessão) para quem já é membro da sala, validando o token do Supabase. Sem essas variáveis, o Screen tenta só com STUN público e avisa se a rede exigir relay.

## Variáveis de ambiente (resumo)

| Variável | Onde fica | Para quê |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Vercel e `.env.local` | Endereço do seu projeto Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Vercel e `.env.local` | Chave pública do Supabase (pública por desenho) |
| `TURN_KEY_ID` | Só na Vercel, como Sensitive | ID da chave TURN da Cloudflare |
| `TURN_KEY_API_TOKEN` | Só na Vercel, como Sensitive | Token da chave TURN. Nunca no frontend, nunca em print |

Depois de cadastrar ou trocar variável na Vercel, faça um novo deploy para a função `/api/turn` enxergar os valores novos.

## Privacidade e segurança

- Códigos de sala aleatórios e difíceis de adivinhar; o link é o convite.
- Limite de 4 participantes aplicado no banco, com trava contra entradas simultâneas.
- Canal de sinalização privado: só membros atuais da sala enviam e recebem, via RLS em `realtime.messages`.
- Nenhuma chave secreta no frontend; tabelas sem acesso direto pela API.
- Nenhum armazenamento de áudio, vídeo ou histórico. Enquanto a sala vive, o banco guarda temporariamente código da sala, UUID do membro, nick de exibição e chave pública de assinatura da sessão; tudo é apagado na limpeza. Perfil do Discord (quando a pessoa conecta) só na presença efêmera da sala, sem tabela de perfil e sem token compartilhado.
- Sinalização assinada: cada evento é assinado com chave de sessão registrada no banco e vinculada ao usuário autenticado.
- Limpeza automática: membro sem sinal de vida por 3 minutos sai; sala vazia há mais de 1 hora é apagada.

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
npm test        # validação de sinalização, estabilidade e assinatura
```

Estrutura: `src/hooks/useScreenRoom.ts` concentra sala, presença e a negociação WebRTC (negociação perfeita, com troca de transmissor sem derrubar a conexão); `src/lib/` tem validação de sinalização (`signal.ts`), identidade assinada (`identity.ts`), estabilidade (`stability.ts`) e perfil do Discord (`discord.ts`); `src/components/` tem a página inicial, a sala, a página "Como funciona" (`/sobre`), a página de status (`/status`), as configurações do app; `src/lib/desktop.ts` concentra o que é só do app e `src-tauri/` é o app para Windows (Tauri/Rust), compilado pelo GitHub Actions; `api/turn.js` gera as credenciais do relay; `supabase/setup.sql` é todo o backend, incluindo as migrations incrementais em `supabase/` para quem já tinha uma instalação anterior.

## Segurança

O modelo de segurança, o que cuidar na sua instalação e os limites conhecidos estão em [SECURITY.md](SECURITY.md). Resumo: o link da sala é o convite, o limite de 4 pessoas e o canal privado são aplicados no banco via RLS, a mídia é criptografada de navegador para navegador e nenhuma chave secreta chega ao frontend.

## Licença

[MIT](LICENSE). Use, copie, modifique e publique a sua versão como quiser, mantendo o aviso de copyright.

---

<div align="center">

**Abrir. Criar sala. Compartilhar o link. Transmitir.**

</div>

## Apoie o projeto

O Screen é gratuito e de código aberto, feito por uma pessoa só. Se ele te ajudou a mostrar a tela para os amigos sem dor de cabeça, considere pagar um café para manter o projeto no ar.

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-oliveiradev1-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://www.buymeacoffee.com/oliveiradev1)
