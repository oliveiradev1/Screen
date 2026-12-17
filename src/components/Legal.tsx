import { ArrowLeft } from 'lucide-react'

interface Props {
  page: 'privacidade' | 'termos'
  onBack: () => void
}

const UPDATED = '17 de dezembro de 2026'

export function Legal({ page, onBack }: Props) {
  return (
    <main className="about">
      <button type="button" className="about-back" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden />
        Voltar
      </button>

      {page === 'privacidade' ? <Privacy /> : <Terms />}

      <p className="hint">Última atualização: {UPDATED}.</p>
    </main>
  )
}

function Privacy() {
  return (
    <>
      <section className="about-head">
        <div className="section-label">
          <span className="num">01/</span>
          <span className="hud">Privacidade</span>
        </div>
        <h1>O mínimo para a sala funcionar, e nada além disso.</h1>
        <p className="lede">
          O Screen não tem cadastro obrigatório, não grava transmissões e não
          vende nem compartilha dados para publicidade. Esta página explica,
          sem juridiquês, o que passa pelo serviço quando você usa uma sala.
        </p>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">02/</span>
          <span className="hud">O que é tratado</span>
        </div>
        <ol className="about-steps">
          <li>
            <strong>Nick temporário.</strong> O nome que você digita fica
            registrado só enquanto você está na sala, para as outras pessoas
            saberem quem está presente. Saiu, o registro some.
          </li>
          <li>
            <strong>Sinalização da conexão.</strong> Para os navegadores se
            encontrarem, o serviço troca mensagens técnicas (endereços de
            rede, estado da transmissão e do vídeo compartilhado). Essas
            mensagens são assinadas e só membros da sala as recebem.
          </li>
          <li>
            <strong>Sua tela e seu áudio</strong> vão direto do seu navegador
            para quem está na sala, com criptografia do WebRTC. Quando a rede
            impede a conexão direta, o tráfego passa por um relay (TURN) que
            só repassa os pacotes criptografados, sem abrir o conteúdo. Nada
            é gravado nem armazenado.
          </li>
          <li>
            <strong>Login com Discord, se você conectar.</strong> Pedimos só a
            permissão de identificar você: nome, avatar e banner aparecem para
            quem está na sala enquanto você estiver nela. O perfil não fica
            salvo em banco de dados e o token de acesso não é enviado para os
            outros participantes.
          </li>
          <li>
            <strong>Vídeo do YouTube, se alguém colocar.</strong> O player é o
            oficial do YouTube, carregado no navegador de cada pessoa. Nesse
            momento o Google pode tratar dados conforme a política dele,
            incluindo cookies do player. O Screen só sincroniza play, pausa e
            posição entre a sala.
          </li>
          <li>
            <strong>Preferências no seu navegador.</strong> Nick, qualidade e
            largura do painel ficam salvos localmente no seu aparelho. Não são
            cookies de rastreamento e você pode apagar limpando os dados do
            site.
          </li>
        </ol>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">03/</span>
          <span className="hud">Quem processa</span>
        </div>
        <p>
          O Screen roda sobre serviços de terceiros que processam o mínimo
          necessário: hospedagem do site, banco de dados e sinalização em
          tempo real, relay de conexão e, quando você usa, Discord e YouTube.
          Cada um trata os dados conforme a própria política. Registros
          técnicos de acesso e de erro podem existir nesses serviços por
          tempo limitado, para segurança e diagnóstico.
        </p>
        <p>
          O link da sala é o convite: quem tiver o link pode entrar enquanto
          houver vaga. Compartilhe só com quem você quer na sala. Nick e
          perfil exibidos não provam identidade.
        </p>
        <p>
          Dúvidas ou pedidos sobre dados: abra uma conversa no repositório
          público do projeto no GitHub, em{' '}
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
          <span className="hud">Termos de uso</span>
        </div>
        <h1>Usar é simples. Abusar, não.</h1>
        <p className="lede">
          O Screen é um projeto gratuito e de código aberto para compartilhar
          tela e assistir a vídeos junto, em salas de até quatro pessoas. Ao usar, você
          concorda com o abaixo.
        </p>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">02/</span>
          <span className="hud">Regras</span>
        </div>
        <ol className="about-steps">
          <li>
            <strong>Você responde pelo que mostra.</strong> Não transmita nem
            coloque na sala conteúdo ilegal, que viole direitos de terceiros
            ou que exponha dados de outras pessoas sem permissão.
          </li>
          <li>
            <strong>Sem abuso do serviço.</strong> Nada de tentar invadir
            salas alheias, automatizar acessos em massa, sobrecarregar a
            infraestrutura ou contornar os limites de segurança e de uso.
          </li>
          <li>
            <strong>Vídeos de terceiros</strong> são reproduzidos pelo player
            oficial da plataforma de origem e seguem os termos dela. Alguns
            vídeos podem não tocar incorporados, por decisão do dono do
            conteúdo.
          </li>
          <li>
            <strong>Sem garantia.</strong> O serviço é oferecido como está,
            sem promessa de disponibilidade, qualidade ou continuidade. Ele
            pode mudar, pausar ou encerrar a qualquer momento.
          </li>
          <li>
            <strong>Código aberto.</strong> O código do Screen é distribuído
            sob a licença MIT, no repositório público do projeto. Quem
            hospedar a própria cópia responde pela própria operação.
          </li>
        </ol>
      </section>

      <section className="about-block">
        <div className="section-label">
          <span className="num">03/</span>
          <span className="hud">Mudanças</span>
        </div>
        <p>
          Estes termos e a política de privacidade podem ser atualizados; a
          data no fim da página mostra a versão vigente. Continuar usando o
          Screen depois de uma mudança significa aceitar a versão nova.
        </p>
      </section>
    </>
  )
}
