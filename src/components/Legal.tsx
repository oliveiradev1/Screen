import { ArrowLeft } from 'lucide-react'
import { L } from '../lib/i18n'

interface Props {
  page: 'privacidade' | 'termos'
  onBack: () => void
}

const UPDATED = '23 de dezembro de 2026'

export function Legal({ page, onBack }: Props) {
  return (
    <main className="about">
      <button type="button" className="about-back" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden />
        {L('Voltar', 'Back')}
      </button>

      {page === 'privacidade' ? <Privacy /> : <Terms />}

      <p className="hint">{L('Última atualização', 'Last updated')}: {L(UPDATED, 'December 23, 2026')}.</p>
    </main>
  )
}

function Privacy() {
  return (
    <>
      <section className="about-head">
        <div className="section-label">
          <span className="num">01/</span>
          <span className="hud">{L('Privacidade', 'Privacy')}</span>
        </div>
        <h1>{L('O mínimo para a sala funcionar, e nada além disso.', 'The minimum for the room to work, and nothing beyond that.')}</h1>
        <p className="lede">
{L(`O Screen não tem cadastro obrigatório, não grava transmissões e não vende nem compartilha dados para publicidade. Esta página explica, sem juridiquês, o que passa pelo serviço quando você usa uma sala.`, `Screen has no required sign-up, does not record streams and does not sell or share data for advertising. This page explains, in plain words, what passes through the service when you use a room.`)}
        </p>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">02/</span>
          <span className="hud">{L('O que é tratado', 'What is processed')}</span>
        </div>
        <ol className="about-steps">
          <li>
{L(`<strong>Nick temporário.</strong> O nome que você digita fica registrado só enquanto você está na sala, para as outras pessoas saberem quem está presente. Saiu, o registro some.`, `Temporary nick. The name you type is kept only while you are in the room, so others know who is present. Leave, and it is gone.`)}
          </li>
          <li>
{L(`<strong>Sinalização da conexão.</strong> Para os navegadores se encontrarem, o serviço troca mensagens técnicas (endereços de rede, estado da transmissão e do vídeo compartilhado). Essas mensagens são assinadas e só membros da sala as recebem.`, `Connection signaling. For browsers to find each other, the service exchanges technical messages (network addresses, stream and shared-video state). These messages are signed and only room members receive them.`)}
          </li>
          <li>
{L(`<strong>Sua tela e seu áudio</strong> vão direto do seu navegador para quem está na sala, com criptografia do WebRTC. Quando a rede impede a conexão direta, o tráfego passa por um relay (TURN) que só repassa os pacotes criptografados, sem abrir o conteúdo. Nada é gravado nem armazenado.`, `Your screen and audio go straight from your browser to the room, with WebRTC encryption. When the network blocks a direct connection, traffic goes through a relay (TURN) that only forwards encrypted packets. Nothing is recorded or stored.`)}
          </li>
          <li>
{L(`<strong>Login com Discord, se você conectar.</strong> Pedimos só a permissão de identificar você: nome, avatar e banner aparecem para quem está na sala enquanto você estiver nela. O perfil não fica salvo em banco de dados e o token de acesso não é enviado para os outros participantes.`, `Discord sign-in, if you connect. We only ask to identify you: name, avatar and banner show to the room while you are there. The profile is not saved in a database and the access token is not sent to other participants.`)}
          </li>
          <li>
{L(`<strong>Vídeo do YouTube, se alguém colocar.</strong> O player é o oficial do YouTube, carregado no navegador de cada pessoa. Nesse momento o Google pode tratar dados conforme a política dele, incluindo cookies do player. O Screen só sincroniza play, pausa e posição entre a sala.`, `YouTube video, if someone adds one. The player is YouTube's official one, loaded in each person's browser. Google may process data under its own policy, including player cookies. Screen only syncs play, pause and position.`)}
          </li>
          <li>
{L(`<strong>Preferências no seu navegador.</strong> Nick, qualidade e largura do painel ficam salvos localmente no seu aparelho. Não são cookies de rastreamento e você pode apagar limpando os dados do site.`, `Preferences in your browser. Nick, quality and panel width are saved locally on your device. They are not tracking cookies and you can erase them by clearing site data.`)}
          </li>
          <li>
{L(`<strong>O app para Windows.</strong> O aplicativo guarda no seu computador o nick, as salas recentes, o tamanho da janela e a sessão, do mesmo jeito que o site guarda no navegador. Ele não tem telemetria nem coleta uso: só fala com os mesmos serviços do site e consulta o GitHub para saber se há atualização. O login com Discord abre no seu navegador padrão e volta para o app; sua senha do Discord nunca passa pelo Screen. Fechar a janela esconde o app na bandeja do Windows; sair de verdade é pelo ícone perto do relógio.`, `The Windows app. The app keeps your nick, recent rooms, window size and session on your computer, the same way the site keeps them in the browser. It has no telemetry and collects no usage data: it only talks to the same services as the site and checks GitHub for updates. Discord sign-in opens in your default browser and returns to the app; your Discord password never passes through Screen. Closing the window hides the app in the Windows tray; quitting for real is through the icon near the clock.`)}
          </li>
        </ol>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">03/</span>
          <span className="hud">{L('Quem processa', 'Who processes it')}</span>
        </div>
        <p>
{L(`O Screen roda sobre serviços de terceiros que processam o mínimo necessário: hospedagem do site, banco de dados e sinalização em tempo real, relay de conexão e, quando você usa, Discord e YouTube. Cada um trata os dados conforme a própria política. Registros técnicos de acesso e de erro podem existir nesses serviços por tempo limitado, para segurança e diagnóstico.`, `Screen runs on third-party services that process the minimum needed: site hosting, database and real-time signaling, connection relay and, when you use them, Discord and YouTube. Each handles data under its own policy.`)}
        </p>
        <p>
{L(`O link da sala é o convite: quem tiver o link pode entrar enquanto houver vaga. Compartilhe só com quem você quer na sala. Nick e perfil exibidos não provam identidade.`, `The room link is the invite: whoever has it can join while there is space. Share it only with who you want in the room. Displayed nick and profile do not prove identity.`)}
        </p>
        <p>
{L('Dúvidas ou pedidos sobre dados: abra uma conversa no repositório público do projeto no GitHub, em', 'Questions or data requests: open a conversation in the project public repository on GitHub, at')}{' '}
          <a
            href="https://github.com/oliveiradev1/Screen"
            target="_blank"
            rel="noreferrer"
          >
            oliveiradev1/Screen
          </a>
          .
        </p>
      </section>
    </>
  )
}

function Terms() {
  return (
    <>
      <section className="about-head">
        <div className="section-label">
          <span className="num">01/</span>
          <span className="hud">{L('Termos de uso', 'Terms of use')}</span>
        </div>
        <h1>{L('Usar é simples. Abusar, não.', 'Using it is simple. Abusing it is not.')}</h1>
        <p className="lede">
{L(`O Screen é um projeto gratuito e de código aberto para compartilhar tela e assistir a vídeos junto, em salas de até quatro pessoas. Ao usar, você concorda com o abaixo.`, `Screen is a free, open-source project for sharing screens and watching videos together, in rooms of up to four people. By using it, you agree to the following.`)}
        </p>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">02/</span>
          <span className="hud">{L('Regras', 'Rules')}</span>
        </div>
        <ol className="about-steps">
          <li>
{L(`<strong>Você responde pelo que mostra.</strong> Não transmita nem coloque na sala conteúdo ilegal, que viole direitos de terceiros ou que exponha dados de outras pessoas sem permissão.`, `You are responsible for what you show. Do not stream or add illegal content, content that violates third-party rights, or other people's data without permission.`)}
          </li>
          <li>
{L(`<strong>Sem abuso do serviço.</strong> Nada de tentar invadir salas alheias, automatizar acessos em massa, sobrecarregar a infraestrutura ou contornar os limites de segurança e de uso.`, `No service abuse. No invading other people's rooms, mass automated access, overloading the infrastructure or bypassing security and usage limits.`)}
          </li>
          <li>
{L(`<strong>Vídeos de terceiros</strong> são reproduzidos pelo player oficial da plataforma de origem e seguem os termos dela. Alguns vídeos podem não tocar incorporados, por decisão do dono do conteúdo.`, `Third-party videos play through the source platform's official player and follow its terms. Some videos may not play embedded, by the content owner's decision.`)}
          </li>
          <li>
{L(`<strong>Sem garantia.</strong> O serviço é oferecido como está, sem promessa de disponibilidade, qualidade ou continuidade. Ele pode mudar, pausar ou encerrar a qualquer momento.`, `No warranty. The service is offered as is, with no promise of availability, quality or continuity. It may change, pause or end at any time.`)}
          </li>
          <li>
{L(`<strong>O app para Windows.</strong> O instalador oficial é o do botão "Baixar o app" e das releases no GitHub do projeto. O Windows pode avisar que o editor é desconhecido, porque o instalador não tem assinatura comercial; baixe só do endereço oficial. O app se atualiza sozinho a partir das releases oficiais, conferindo a assinatura de cada atualização antes de instalar.`, `The Windows app. The official installer is the one from the Get the app button and from the project releases on GitHub. Windows may warn that the publisher is unknown, because the installer has no commercial signature; download only from the official address. The app updates itself from the official releases, verifying each update signature before installing.`)}
          </li>
          <li>
{L(`<strong>Código aberto.</strong> O código do Screen é distribuído sob a licença MIT, no repositório público do projeto. Quem hospedar a própria cópia responde pela própria operação.`, `Open source. Screen's code is distributed under the MIT license, in the project's public repository. Whoever hosts their own copy is responsible for their own operation.`)}
          </li>
        </ol>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">03/</span>
          <span className="hud">{L('Mudanças', 'Changes')}</span>
        </div>
        <p>
{L(`Estes termos e a política de privacidade podem ser atualizados; a data no fim da página mostra a versão vigente. Continuar usando o Screen depois de uma mudança significa aceitar a versão nova.`, `These terms and the privacy policy may be updated; the date at the end of the page shows the current version. Continuing to use Screen after a change means accepting the new version.`)}
        </p>
      </section>
    </>
  )
}
