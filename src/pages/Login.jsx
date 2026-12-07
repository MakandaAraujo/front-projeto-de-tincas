import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import api, { getErrorMessage } from '../services/api'
import { Input, Select } from '../components/ui/Input'
import Button from '../components/ui/Button'

const INITIAL_ACCOUNTS = [
  { email: 'admin@suporte.local', label: 'Administrador' },
  { email: 'tecnico@suporte.local', label: 'Técnico' },
  { email: 'cliente@suporte.local', label: 'Cliente' },
]

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ email: '', senha: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [localBackend, setLocalBackend] = useState(false)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [setupPassword, setSetupPassword] = useState('')
  const [setupAccount, setSetupAccount] = useState('admin@suporte.local')
  const [setupLoading, setSetupLoading] = useState(false)

  useEffect(() => {
    let active = true
    api
      .get('/auth/status')
      .then((res) => {
        if (!active) return
        setLocalBackend(true)
        setNeedsSetup(Boolean(res.data?.needsSetup))
      })
      .catch(() => {
        // Backend externo sem rota de setup inicial: mantém formulário padrão silenciosamente
      })
    return () => {
      active = false
    }
  }, [])

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  async function onSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(form.email, form.senha)
      navigate(location.state?.from?.pathname || '/', { replace: true })
    } catch (err) {
      setError(getErrorMessage(err, 'E-mail ou senha inválidos.'))
    } finally {
      setLoading(false)
    }
  }

  async function onSetupSubmit(e) {
    e.preventDefault()
    setError('')
    if (setupPassword.length < 6) {
      setError('Defina uma senha com ao menos 6 caracteres.')
      return
    }
    setSetupLoading(true)
    try {
      await api.post('/auth/setup', { senha: setupPassword })
      setNeedsSetup(false)
      await login(setupAccount, setupPassword)
      navigate(location.state?.from?.pathname || '/', { replace: true })
    } catch (err) {
      setError(getErrorMessage(err, 'Não foi possível inicializar o ambiente.'))
    } finally {
      setSetupLoading(false)
    }
  }

  return (
    <div className="auth-page">
      {needsSetup ? (
        <form className="auth-card" onSubmit={onSetupSubmit}>
          <div className="auth-banner">
            <span className="auth-banner-title">Sistema de Chamados</span>
            <span className="auth-banner-sub">INICIALIZAÇÃO</span>
          </div>

          <div className="auth-body">
            <h1 className="auth-title">Configuração inicial</h1>
            <p className="auth-subtitle">
              Defina uma senha para inicializar os perfis Administrador, Técnico e Cliente neste ambiente.
            </p>
            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}
            <Select
              label="Entrar inicialmente como"
              name="setupAccount"
              value={setupAccount}
              onChange={(e) => setSetupAccount(e.target.value)}
              options={INITIAL_ACCOUNTS.map((a) => ({ value: a.email, label: `${a.label} (${a.email})` }))}
            />
            <Input
              label="Definir senha de acesso"
              name="setupPassword"
              type="password"
              value={setupPassword}
              onChange={(e) => setSetupPassword(e.target.value)}
              placeholder="Mínimo de 6 caracteres"
              minLength={6}
              required
              autoFocus
            />
            <Button type="submit" loading={setupLoading}>
              Inicializar e entrar
            </Button>
          </div>

          <div className="auth-footer">
            Ou crie uma conta individual em <Link to="/cadastro">Cadastre-se</Link>
          </div>
        </form>
      ) : (
        <form className="auth-card" onSubmit={onSubmit}>
          <div className="auth-banner">
            <span className="auth-banner-title">Sistema de Chamados</span>
            <span className="auth-banner-sub">AUTENTICAÇÃO</span>
          </div>

          <div className="auth-body">
            <h1 className="auth-title">Entrar</h1>
            <p className="auth-subtitle">Acesse o sistema de chamados de suporte.</p>
            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}
            {localBackend && (
              <div className="auth-profiles">
                <span className="auth-profiles-label">Perfis configurados:</span>
                <div className="auth-profiles-row">
                  {INITIAL_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      className={`auth-profile-btn ${form.email === acc.email ? 'is-selected' : ''}`}
                      onClick={() => setForm((prev) => ({ ...prev, email: acc.email }))}
                    >
                      {acc.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <Input
              label="E-mail"
              name="email"
              type="email"
              value={form.email}
              onChange={onChange}
              placeholder="nome@empresa.com"
              required
              autoFocus
            />
            <Input
              label="Senha"
              name="senha"
              type="password"
              value={form.senha}
              onChange={onChange}
              placeholder="Digite sua senha"
              required
            />
            <Button type="submit" loading={loading}>
              Entrar
            </Button>
          </div>

          <div className="auth-footer">
            Não tem conta? <Link to="/cadastro">Cadastre-se</Link>
          </div>
        </form>
      )}
    </div>
  )
}
