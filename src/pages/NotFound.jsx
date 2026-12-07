import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <section className="status-page" aria-labelledby="notfound-title">
      <div className="status-code">ERRO 404 · ROTA INEXISTENTE</div>
      <div className="status-body">
        <h1 id="notfound-title" className="status-title">
          Página não encontrada
        </h1>
        <p className="status-desc">Esta página não existe ou ainda não foi implementada.</p>
        <Link to="/" className="btn btn-primary">
          Voltar ao início
        </Link>
      </div>
    </section>
  )
}
