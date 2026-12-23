import { ArrowLeft } from 'lucide-react'
import { L } from '../lib/i18n'

interface Props {
  onBack: () => void
}

export function About({ onBack }: Props) {
  return (
    <main className="about">
      <button type="button" className="about-back" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden />
        {L('Voltar', 'Back')}
      </button>

      <section className="about-head">
        <div className="section-label">
          <span className="num">01/</span>
          <span className="hud">{L('O que é o Screen', 'What Screen is')}</span>
        </div>
        <h1>{L('Uma sala privada para mostrar sua tela a até três pessoas.', 'A private room to show your screen to up to three people.')}</h1>
        <p className="lede">
{L(`O Screen existe para um momento só: você está no Discord com alguém, quer mostrar sua tela com áudio em qualidade alta, e não quer depender do compartilhamento do próprio Discord. Você cria uma sala, manda o link e transmite. Cadastro opcional, sem chat, sem câmera. A voz continua onde já está.`, `Screen exists for one moment: you are on Discord with someone, want to show your screen with high-quality audio, and do not want to rely on Discord's own sharing. Create a room, send the link and stream. Optional sign-up, no chat, no camera. Voice stays where it already is.`)}
        </p>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">02/</span>
          <span className="hud">{L('Como usar', 'How to use')}</span>
        </div>
        <ol className="about-steps">
          <li>
{L(`<strong>Escolha um nick e crie a sala.</strong> O nick só aparece para a outra pessoa, não vira conta. Se quiser, conecte o Discord ao lado do nick: seu avatar e banner aparecem ao clicar no seu nome na sala, só enquanto você estiver nela. Nada do perfil fica salvo, e dá para voltar a usar só o nick quando quiser.`, `Pick a nick and create the room. The nick only shows to the other person, it is not an account. If you want, connect Discord next to the nick: your avatar and banner show when someone clicks your name in the room, only while you are there. Nothing is saved.`)}
          </li>
          <li>
{L(`<strong>Mande o link</strong> para quem vai assistir, pelo Discord ou onde vocês já conversam. Quem tiver o link entra, ninguém mais: a sala aceita até quatro pessoas e fecha para uma quinta.`, `Send the link to whoever will watch, on Discord or wherever you already talk. Whoever has the link joins, nobody else: the room takes up to four people and closes to a fifth.`)}
          </li>
          <li>
{L(`<strong>Aperte "Transmitir minha tela"</strong> e escolha uma aba, uma janela ou a tela inteira. A outra pessoa vê e ouve na hora. Mais de uma pessoa pode transmitir ao mesmo tempo: quem assiste escolhe qual tela fica em destaque.`, `Press Share my screen and pick a tab, a window or the whole screen. The other person sees and hears it right away. More than one person can stream at once: viewers choose which screen is in spotlight.`)}
          </li>
          <li>
{L(`<strong>Saiu, acabou.</strong> Quando todo mundo sai, a sala deixa de existir. Nada é gravado e nada fica salvo.`, `Leave, and it is over. When everyone leaves, the room stops existing. Nothing is recorded and nothing is saved.`)}
          </li>
        </ol>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">03/</span>
          <span className="hud">{L('Qualidade e áudio', 'Quality and audio')}</span>
        </div>
        <p>
{L(`A qualidade é o teto: a resolução real depende da sua tela e da conexão, e aparece nas medidas dentro da sala. Para o áudio ir junto, compartilhe uma aba marcando o áudio dela, ou a tela inteira.`, `Quality is a ceiling: real resolution depends on your screen and connection, and shows in the room stats. For audio to go along, share a tab with its audio checked, or the whole screen.`)}
        </p>
        <p>
{L(`Dá para escolher 720p, 1080p, 1440p ou 2160p. O padrão é 1080p. Subir a qualidade só ajuda se a sua tela e a sua internet aguentarem: o Screen nunca inventa resolução que a sua tela não tem. Áudio de janela isolada geralmente não é capturado pelo navegador, por isso a recomendação da aba ou da tela inteira.`, `Choose 720p, 1080p, 1440p or 2160p. Default is 1080p. Raising quality only helps if your screen and internet can handle it: Screen never invents resolution your screen does not have.`)}
        </p>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">04/</span>
          <span className="hud">{L('Como a conexão funciona', 'How the connection works')}</span>
        </div>
        <p>
{L(`O vídeo e o áudio vão de navegador para navegador, sem passar por um servidor de mídia. Um serviço de sinalização só apresenta os dois lados um ao outro. Quando a rede de um dos dois bloqueia a ligação direta, o que é comum em internet residencial com CGNAT, a transmissão passa por um relay: continua sendo só entre vocês, só muda o caminho.`, `Video and audio go browser to browser, without a media server. A signaling service only introduces both sides. When a network blocks the direct connection, common with CGNAT home internet, the stream goes through a relay: still only between you, just a different path.`)}
        </p>
        <p>
{L(`Transmitir pede Chrome ou Edge no computador, ou o app do Screen para Windows. Para assistir, o celular também funciona pelo site. Use uma aba por pessoa: abrir a mesma sala em duas abas conta como duas presenças e enche a sala.`, `Streaming needs Chrome or Edge on a computer, or the Screen app for Windows. Watching works on a phone too, through the site. Use one tab per person: opening the same room in two tabs counts as two presences.`)}
        </p>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">05/</span>
          <span className="hud">{L('O app para Windows', 'The Windows app')}</span>
        </div>
        <p>
{L(`O botão "Baixar o app" baixa o instalador do Screen para Windows, direto da versão mais recente no GitHub. É um aplicativo de verdade, leve, sem a barra de compartilhamento do navegador: a tela abre direto na criação da sala, o login com Discord abre no seu navegador padrão e volta sozinho, e fechar a janela só esconde o app na bandeja, perto do relógio, para a sala não cair num clique errado. Ele se atualiza sozinho quando sai versão nova.`, `The Get the app button downloads the Screen installer for Windows, straight from the latest release on GitHub. It is a real, lightweight app, without the browser sharing bar: it opens straight into room creation, Discord sign-in opens in your default browser and comes back on its own, and closing the window only hides it in the tray, near the clock, so the room does not drop on a misclick. It updates itself when a new version ships.`)}
        </p>
        <p>
{L(`O app é só para Windows. No celular, no Mac e no Linux, o Screen continua funcionando pelo site, sem instalar nada: assistir funciona em qualquer aparelho e transmitir pede Chrome ou Edge no computador. As salas são as mesmas dos dois lados: quem está no app e quem está no site entram pelo mesmo link.`, `The app is Windows only. On phones, Mac and Linux, Screen keeps working through the site, with nothing to install: watching works anywhere and streaming needs Chrome or Edge on a computer. Rooms are the same on both sides: app and site join through the same link.`)}
        </p>
      </section>

      <footer className="home-foot">
        <span className="hud">{L('Vídeo e áudio vão direto entre os navegadores', 'Video and audio go straight between browsers')}</span>
        <span className="hud">{L('Nada é gravado · nada fica salvo', 'Nothing is recorded · nothing is saved')}</span>
      </footer>
    </main>
  )
}
