import { Link } from 'react-router-dom'

export default function Forbidden() {
  return (
    <section className="status-page" aria-labelledby="forbidden-title">
      <div className="status-code">ERRO 403 · ACESSO RESTRITO</div>
      <div className="status-body">
        <h1 id="forbidden-title" className="status-title">
          Acesso negado
        </h1>
        <p className="status-desc">Você não tem permissão para acessar esta página.</p>
        <Link to="/" className="btn btn-primary">
          Voltar ao início
        </Link>
      </div>
    </section>
  )
}
