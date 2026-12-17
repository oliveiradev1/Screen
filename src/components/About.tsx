import { ArrowLeft } from 'lucide-react'

interface Props {
  onBack: () => void
}

export function About({ onBack }: Props) {
  return (
    <main className="about">
      <button type="button" className="about-back" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden />
        Voltar
      </button>

      <section className="about-head">
        <div className="section-label">
          <span className="num">01/</span>
          <span className="hud">O que é o Screen</span>
        </div>
        <h1>Uma sala privada para mostrar sua tela a até três pessoas.</h1>
        <p className="lede">
          O Screen existe para um momento só: você está no Discord com alguém,
          quer mostrar sua tela com áudio em qualidade alta, e não quer
          depender do compartilhamento do próprio Discord. Você cria uma sala,
          manda o link e transmite. Cadastro opcional, sem chat, sem câmera. A voz
          continua onde já está.
        </p>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">02/</span>
          <span className="hud">Como usar</span>
        </div>
        <ol className="about-steps">
          <li>
            <strong>Escolha um nick e crie a sala.</strong> O nick só aparece
            para a outra pessoa, não vira conta. Se quiser, conecte o
            Discord ao lado do nick: seu avatar e banner aparecem ao clicar
            no seu nome na sala, só enquanto você estiver nela. Nada do
            perfil fica salvo, e dá para voltar a usar só o nick quando
            quiser.
          </li>
          <li>
            <strong>Mande o link</strong> para quem vai assistir, pelo Discord
            ou onde vocês já conversam. Quem tiver o link entra, ninguém mais:
            a sala aceita até quatro pessoas e fecha para uma quinta.
          </li>
          <li>
            <strong>Aperte "Transmitir minha tela"</strong> e escolha uma aba,
            uma janela ou a tela inteira. A outra pessoa vê e ouve na hora.
            Mais de uma pessoa pode transmitir ao mesmo tempo: quem assiste escolhe qual tela fica em destaque.
          </li>
          <li>
            <strong>Saiu, acabou.</strong> Quando todo mundo sai, a sala deixa
            de existir. Nada é gravado e nada fica salvo.
          </li>
        </ol>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">03/</span>
          <span className="hud">Qualidade e áudio</span>
        </div>
        <p>
          A qualidade é o teto: a resolução real depende da sua tela e da
          conexão, e aparece nas medidas dentro da sala. Para o áudio ir
          junto, compartilhe uma aba marcando o áudio dela, ou a tela inteira.
        </p>
        <p>
          Dá para escolher 720p, 1080p, 1440p ou 2160p. O padrão é 1080p.
          Subir a qualidade só ajuda se a sua tela e a sua internet aguentarem:
          o Screen nunca inventa resolução que a sua tela não tem. Áudio de
          janela isolada geralmente não é capturado pelo navegador, por isso a
          recomendação da aba ou da tela inteira.
        </p>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">04/</span>
          <span className="hud">Como a conexão funciona</span>
        </div>
        <p>
          O vídeo e o áudio vão de navegador para navegador, sem passar por um
          servidor de mídia. Um serviço de sinalização só apresenta os dois
          lados um ao outro. Quando a rede de um dos dois bloqueia a ligação
          direta, o que é comum em internet residencial com CGNAT, a
          transmissão passa por um relay: continua sendo só entre vocês,
          só muda o caminho.
        </p>
        <p>
          Transmitir pede Chrome ou Edge no computador. Para assistir, o
          celular também funciona. Use uma aba por pessoa: abrir a mesma sala
          em duas abas conta como duas presenças e enche a sala.
        </p>
      </section>

      <footer className="home-foot">
        <span className="hud">Vídeo e áudio vão direto entre os navegadores</span>
        <span className="hud">Nada é gravado · nada fica salvo</span>
      </footer>
    </main>
  )
}
