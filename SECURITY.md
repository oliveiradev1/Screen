# Segurança

## Como o Screen protege uma sala

- **O link é o convite.** O código da sala tem 16 símbolos aleatórios
  (cerca de 80 bits). Sem o link ou o código, não há como encontrar a sala:
  não existe lista pública de salas.
- **Limite de 4 pessoas no banco.** A quinta pessoa é recusada pela função
  `join_room` no Postgres, com trava contra entradas simultâneas. Não é uma
  regra só da interface.
- **Canal de sinalização privado.** Broadcast e Presence do Supabase só
  funcionam para membros atuais da sala, via políticas RLS em
  `realtime.messages` (veja `supabase/setup.sql`). Quem não é membro não lê
  nem envia sinalização da sala.
- **Mídia de navegador para navegador.** Vídeo e áudio vão por WebRTC
  (DTLS-SRTP, criptografado). Nenhum servidor recebe, grava ou guarda a
  mídia. Quando a rede exige relay (TURN), o relay só encaminha pacotes
  criptografados.
- **Credenciais TURN temporárias.** A chave da Cloudflare fica só no
  servidor (variáveis de ambiente da Vercel). A função `api/turn.js` valida
  o token do Supabase, confere se a pessoa é membro da sala e só então gera
  credenciais com validade de 24 horas. Estranho recebe 403.
- **Nada fica salvo.** Sem histórico e sem gravação. O nick é temporário
  e fica só no navegador. O login com Discord é opcional: avatar, banner
  e nome viajam só na presença efêmera da sala, sem tabela de perfil, e
  o token do Discord nunca é enviado aos outros participantes. Membro
  sem sinal de vida por 45 segundos sai da sala; sala vazia é apagada.
- **Cabeçalhos de segurança** no `vercel.json`: `Referrer-Policy:
  no-referrer` (o código da sala não vaza para outros sites),
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e
  `Permissions-Policy` bloqueando câmera e microfone.

## O que você precisa cuidar na sua instalação

- **Nunca** coloque a secret key do Supabase nem o token do TURN no
  frontend, em variáveis com prefixo `VITE_`, em prints ou em chat. A única
  chave pública é a publishable key do Supabase, pública por desenho.
- Cadastre `TURN_KEY_ID` e `TURN_KEY_API_TOKEN` como **Sensitive** na
  Vercel. Se um token vazar, crie uma chave nova na Cloudflare, atualize as
  variáveis e apague a chave antiga.
- Rode o `supabase/setup.sql` inteiro. Sem ele, as políticas RLS que
  protegem as salas não existem. Se puder, desligue **Allow public access**
  em **Project Settings > Realtime** no Supabase.
- **Instância pública consome a sua cota.** Qualquer pessoa que abrir o seu
  site pode criar uma sala e, se a rede dela exigir relay, usar a sua cota
  gratuita de TURN da Cloudflare. Para uso pessoal, compartilhe o endereço
  só com quem vai usar. Se for abrir para o público, coloque alguma barreira
  antes (autenticação, limite de uso) e acompanhe o consumo na Cloudflare.
- Quem tiver o link de uma sala entra nela se houver vaga. Trate o link
  como senha: mande só para a pessoa certa.

## Limites conhecidos

- Não há limite de criação de salas por pessoa: alguém com acesso à sua
  instância pode criar muitas salas vazias. Elas são limpas automaticamente,
  mas uma instância pública pode querer um rate limit na frente.
- O nick é texto livre de até 24 caracteres, exibido como texto (o React
  escapa o conteúdo). Não é identidade verificada: qualquer um pode usar
  qualquer nick. O perfil do Discord exibido na sala vem da presença,
  que é dado não confiável: URLs de avatar e banner só são aceitas do
  CDN do Discord e os textos são escapados pelo React, mas um cliente
  modificado poderia anunciar um perfil falso na própria presença.

## Reportar um problema

Achou uma falha de segurança? Abra uma issue no repositório descrevendo o
problema, sem incluir chaves, tokens ou links de salas reais. Se a falha
envolver uma chave sua que vazou, rotacione a chave primeiro e reporte
depois.
