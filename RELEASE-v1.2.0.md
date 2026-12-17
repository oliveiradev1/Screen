# Screen v1.2.0 — segurança e estabilidade

Use agora: https://usescreen.vercel.app

Esta versão endurece a segurança da sala e corrige quedas e desconexões que podiam acontecer no uso real. O visual e a proposta continuam os mesmos: até 4 pessoas, tela e áudio direto do navegador, voz no Discord.

## Segurança

- Sinalização assinada: cada evento WebRTC é assinado com uma chave de sessão registrada no banco e vinculada ao usuário autenticado. Ninguém consegue se passar por outro participante, nem reutilizar evento antigo.
- Validação completa dos eventos recebidos, com limites de tamanho e frequência.
- Antiabuso no banco: limite de criação de salas e de entradas por usuário.
- Credenciais de relay TURN de 6 horas, só para membros, com limite global de emissão contado no banco.
- CSP, HSTS e demais cabeçalhos de segurança no site.
- Documentação de privacidade corrigida: o que fica temporariamente no banco enquanto a sala vive está explicado no README e no SECURITY.md.

## Estabilidade

- Oscilação de presença não remove mais ninguém da sala: há um período de confirmação, maior ainda quando a conexão está saudável.
- Quem cai por mais tempo volta para a sala automaticamente com a própria identidade, inclusive quem criou a sala.
- Transmissão congelada é detectada pelas estatísticas da conexão e recuperada sem sair da sala. Tela estática não é confundida com congelamento.
- Qualidade adaptativa: perda de pacotes reduz a taxa enviada em degraus, sem mexer na resolução escolhida.
- Perfil do Discord com nova tentativa em falha temporária, sem ficar incompleto.

## Para quem hospeda a própria versão

Rode `supabase/migration-003-identidade-turn.sql` no SQL Editor antes de atualizar o site. Quem está instalando do zero pode rodar o `supabase/setup.sql` inteiro, que já inclui tudo.

## Licença

MIT. Use, copie, modifique e publique a sua versão como quiser.

Se o Screen te ajudou, um café mantém o projeto vivo: https://www.buymeacoffee.com/oliveiradev1
