import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { ROLE_LABELS } from '../../constants'
import { NAV_ITEMS } from './navItems'
import { RoleBadge } from '../ui/Badge'

function resolvePageLabel(pathname, items) {
  const exact = items.find((i) => i.to === pathname)
  if (exact) return exact.label

  const ticketMatch = pathname.match(/^\/chamados\/([^/]+)$/)
  if (ticketMatch && ticketMatch[1] !== 'novo') {
    return `Chamado #${ticketMatch[1]}`
  }

  if (pathname === '/acesso-negado') return 'Acesso negado'
  return 'Painel operacional'
}

export default function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)

  const items = NAV_ITEMS.filter((i) => i.roles.includes(user.perfil))
  const currentLabel = resolvePageLabel(location.pathname, items)
  const roleLabel = ROLE_LABELS[user.perfil] || user.perfil

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  function sair() {
    logout()
    navigate('/login')
  }

  return (
    <div className="layout">
      <div
        className={`sidebar-backdrop ${menuOpen ? 'is-open' : ''}`}
        onClick={() => setMenuOpen(false)}
        aria-hidden="true"
      />

      <aside className={`sidebar ${menuOpen ? 'is-open' : ''}`} aria-label="Navegação principal">
        <div className="sidebar-header">
          <span className="sidebar-brand">Chamados</span>
          <span className="sidebar-brand-code">SUP</span>
        </div>

        <div className="sidebar-section-label">Módulos</div>

        <nav className="sidebar-nav">
          {items.map((i) => {
            const hasChildRoute = items.some((other) => other.to !== i.to && other.to.startsWith(`${i.to}/`))
            return (
              <NavLink key={i.to} to={i.to} end={hasChildRoute}>
                <span>{i.label}</span>
              </NavLink>
            )
          })}
        </nav>

        <div className="sidebar-user">
          <div className="sidebar-user-meta">
            <div className="sidebar-user-name" title={user.nome}>
              {user.nome}
            </div>
            <div className="sidebar-user-role">{roleLabel}</div>
          </div>
          <button type="button" className="sidebar-logout" onClick={sair}>
            Encerrar sessão
          </button>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="topbar-menu-btn"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-label="Alternar menu de navegação"
            >
              {menuOpen ? 'Fechar' : 'Menu'}
            </button>

            <div className="topbar-breadcrumb" aria-label="Localização atual">
              <span>{roleLabel}</span>
              <span className="topbar-sep" aria-hidden="true">
                /
              </span>
              <span className="topbar-current">{currentLabel}</span>
            </div>
          </div>

          <div className="topbar-right">
            <span className="topbar-user">
              Operador: <strong>{user.nome}</strong>
            </span>
            <RoleBadge perfil={user.perfil} />
          </div>
        </header>

        <main className="content">
          <div className="content-inner">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
