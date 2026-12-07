import crypto from 'crypto'
import path from 'path'
import fs from 'fs'
import express, { type Request, type Response, type NextFunction } from 'express'
import multer from 'multer'
import { createServer as createViteServer } from 'vite'

type Role = 'admin' | 'tecnico' | 'cliente'
type TicketStatus = 'aberto' | 'em_andamento' | 'aguardando' | 'resolvido' | 'fechado'
type TicketPriority = 'baixa' | 'media' | 'alta' | 'critica'

interface UserRecord {
  id: number
  nome: string
  email: string
  perfil: Role
  passwordHash: string
}

interface CategoryRecord {
  id: number
  nome: string
  descricao: string
}

interface CommentRecord {
  id: number
  ticketId: number
  autorId: number
  mensagem: string
  criadoEm: string
}

interface AttachmentRecord {
  id: number
  ticketId: number
  nome: string
  mimeType: string
  tamanho: number
  enviadoPorId: number
  criadoEm: string
  buffer: Buffer
}

interface HistoryRecord {
  id: number
  ticketId: number
  usuarioId: number
  descricao: string
  criadoEm: string
}

interface TicketRecord {
  id: number
  titulo: string
  descricao: string
  status: TicketStatus
  prioridade: TicketPriority
  categoriaId: number
  clienteId: number
  tecnicoId: number | null
  criadoEm: string
  atualizadoEm: string
  resolvidoEm: string | null
}

interface AuthedRequest extends Request {
  user?: UserRecord
}

const VALID_ROLES: Role[] = ['admin', 'tecnico', 'cliente']
const VALID_PRIORITIES: TicketPriority[] = ['baixa', 'media', 'alta', 'critica']
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf'])

const STATUS_LABELS: Record<TicketStatus, string> = {
  aberto: 'Aberto',
  em_andamento: 'Em andamento',
  aguardando: 'Aguardando',
  resolvido: 'Resolvido',
  fechado: 'Fechado',
}

const PRIORITY_LABELS: Record<TicketPriority, string> = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
  critica: 'Crítica',
}

const TOKEN_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex')
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12 // 12h

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${derived}`
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':')
  if (parts.length !== 2) return false
  const [salt, expectedHex] = parts
  const derived = crypto.scryptSync(password, salt, 64)
  const expected = Buffer.from(expectedHex, 'hex')
  if (derived.length !== expected.length) return false
  return crypto.timingSafeEqual(derived, expected)
}

function signToken(userId: number): string {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: Date.now() + TOKEN_TTL_MS })).toString('base64url')
  const signature = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

function verifyToken(token: string): number | null {
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [payload, signature] = parts
  const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url')
  const sigBuf = Buffer.from(signature)
  const expBuf = Buffer.from(expectedSig)
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: number; exp?: number }
    if (typeof parsed.sub !== 'number' || typeof parsed.exp !== 'number') return null
    if (Date.now() > parsed.exp) return null
    return parsed.sub
  } catch {
    return null
  }
}

function sanitizeUser(u: UserRecord) {
  return { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil }
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

// Estado em memória do servidor de suporte (compatível 100% com src/services/*)
let nextUserId = 1
let nextCategoryId = 1
let nextTicketId = 1001
let nextCommentId = 1
let nextAttachmentId = 1
let nextHistoryId = 1
let setupClaimed = false

const users: UserRecord[] = []
const categories: CategoryRecord[] = []
const tickets: TicketRecord[] = []
const comments: CommentRecord[] = []
const attachments: AttachmentRecord[] = []
const history: HistoryRecord[] = []

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString()
}

function bootstrapEnvironment(password: string) {
  if (setupClaimed) return
  setupClaimed = true

  const passwordHash = hashPassword(password)
  const admin: UserRecord = {
    id: nextUserId++,
    nome: 'Carlos Mendes',
    email: 'admin@suporte.local',
    perfil: 'admin',
    passwordHash,
  }
  const tecnico: UserRecord = {
    id: nextUserId++,
    nome: 'Fernanda Lima',
    email: 'tecnico@suporte.local',
    perfil: 'tecnico',
    passwordHash,
  }
  const cliente: UserRecord = {
    id: nextUserId++,
    nome: 'Rafael Oliveira',
    email: 'cliente@suporte.local',
    perfil: 'cliente',
    passwordHash,
  }
  users.push(admin, tecnico, cliente)

  const catInfra: CategoryRecord = {
    id: nextCategoryId++,
    nome: 'Infraestrutura',
    descricao: 'Servidores, bancos de dados, backups e disponibilidade.',
  }
  const catErp: CategoryRecord = {
    id: nextCategoryId++,
    nome: 'Sistemas ERP',
    descricao: 'Faturamento, estoque, emissão fiscal e integrações internas.',
  }
  const catAcesso: CategoryRecord = {
    id: nextCategoryId++,
    nome: 'Acesso e Permissões',
    descricao: 'Contas corporativas, MFA, VPN e perfis de autorização.',
  }
  const catRede: CategoryRecord = {
    id: nextCategoryId++,
    nome: 'Rede e Conectividade',
    descricao: 'Switches, links dedicados, Wi-Fi corporativo e firewall.',
  }
  const catEquip: CategoryRecord = {
    id: nextCategoryId++,
    nome: 'Equipamentos',
    descricao: 'Estações de trabalho, impressoras térmicas e periféricos.',
  }
  categories.push(catInfra, catErp, catAcesso, catRede, catEquip)

  const t1: TicketRecord = {
    id: nextTicketId++,
    titulo: 'Falha intermitente na emissão de NF-e no módulo faturamento',
    descricao:
      'Ao transmitir lotes acima de 20 notas fiscais, o serviço retorna timeout após 30 segundos. O problema iniciou hoje às 08:15 no posto da expedição.',
    status: 'em_andamento',
    prioridade: 'critica',
    categoriaId: catErp.id,
    clienteId: cliente.id,
    tecnicoId: tecnico.id,
    criadoEm: hoursAgo(6),
    atualizadoEm: hoursAgo(1.5),
    resolvidoEm: null,
  }
  const t2: TicketRecord = {
    id: nextTicketId++,
    titulo: 'Solicitação de acesso VPN para auditoria externa',
    descricao:
      'Necessária liberação temporária de perfil somente leitura na VPN corporativa para o período de 10/12 a 15/12.',
    status: 'aberto',
    prioridade: 'alta',
    categoriaId: catAcesso.id,
    clienteId: cliente.id,
    tecnicoId: null,
    criadoEm: hoursAgo(3),
    atualizadoEm: hoursAgo(3),
    resolvidoEm: null,
  }
  const t3: TicketRecord = {
    id: nextTicketId++,
    titulo: 'Impressora térmica do galpão B desalinhando etiquetas',
    descricao:
      'As etiquetas de código de barras estão saindo cortadas na margem direita após a troca do rolo de ribbon.',
    status: 'aguardando',
    prioridade: 'media',
    categoriaId: catEquip.id,
    clienteId: cliente.id,
    tecnicoId: tecnico.id,
    criadoEm: hoursAgo(26),
    atualizadoEm: hoursAgo(4),
    resolvidoEm: null,
  }
  const t4: TicketRecord = {
    id: nextTicketId++,
    titulo: 'Lentidão na consulta de relatórios consolidados mensais',
    descricao:
      'A tela de fechamento mensal está levando mais de 40 segundos para carregar os dados do trimestre.',
    status: 'resolvido',
    prioridade: 'alta',
    categoriaId: catInfra.id,
    clienteId: cliente.id,
    tecnicoId: tecnico.id,
    criadoEm: hoursAgo(52),
    atualizadoEm: hoursAgo(10),
    resolvidoEm: hoursAgo(10),
  }
  const t5: TicketRecord = {
    id: nextTicketId++,
    titulo: 'Instabilidade no ponto de rede da sala de reuniões 03',
    descricao: 'Quedas breves de conexão a cada 15 minutos durante videoconferências.',
    status: 'fechado',
    prioridade: 'baixa',
    categoriaId: catRede.id,
    clienteId: cliente.id,
    tecnicoId: tecnico.id,
    criadoEm: hoursAgo(96),
    atualizadoEm: hoursAgo(72),
    resolvidoEm: hoursAgo(80),
  }
  tickets.push(t1, t2, t3, t4, t5)

  comments.push(
    {
      id: nextCommentId++,
      ticketId: t1.id,
      autorId: tecnico.id,
      mensagem:
        'Atendimento iniciado. Identificamos saturação no pool de conexões do gateway fiscal; estamos ajustando o timeout e validando em homologação.',
      criadoEm: hoursAgo(2.5),
    },
    {
      id: nextCommentId++,
      ticketId: t1.id,
      autorId: cliente.id,
      mensagem: 'Obrigado pelo retorno. A fila da expedição segue aguardando liberação para o próximo lote.',
      criadoEm: hoursAgo(1.5),
    },
    {
      id: nextCommentId++,
      ticketId: t3.id,
      autorId: tecnico.id,
      mensagem: 'Enviamos o guia de calibração do sensor óptico. Poderia confirmar se o alinhamento normalizou?',
      criadoEm: hoursAgo(4),
    },
    {
      id: nextCommentId++,
      ticketId: t4.id,
      autorId: tecnico.id,
      mensagem:
        'Índice composto criado na tabela de movimentações. Tempo de resposta reduzido de 42s para 1,8s. Favor validar.',
      criadoEm: hoursAgo(10),
    },
  )

  history.push(
    { id: nextHistoryId++, ticketId: t1.id, usuarioId: cliente.id, descricao: 'Chamado aberto', criadoEm: t1.criadoEm },
    {
      id: nextHistoryId++,
      ticketId: t1.id,
      usuarioId: tecnico.id,
      descricao: 'Status alterado para Em andamento',
      criadoEm: hoursAgo(4.5),
    },
    { id: nextHistoryId++, ticketId: t2.id, usuarioId: cliente.id, descricao: 'Chamado aberto', criadoEm: t2.criadoEm },
    { id: nextHistoryId++, ticketId: t3.id, usuarioId: cliente.id, descricao: 'Chamado aberto', criadoEm: t3.criadoEm },
    {
      id: nextHistoryId++,
      ticketId: t3.id,
      usuarioId: tecnico.id,
      descricao: 'Status alterado para Aguardando',
      criadoEm: hoursAgo(4),
    },
    { id: nextHistoryId++, ticketId: t4.id, usuarioId: cliente.id, descricao: 'Chamado aberto', criadoEm: t4.criadoEm },
    {
      id: nextHistoryId++,
      ticketId: t4.id,
      usuarioId: tecnico.id,
      descricao: 'Status alterado para Resolvido',
      criadoEm: hoursAgo(10),
    },
    { id: nextHistoryId++, ticketId: t5.id, usuarioId: cliente.id, descricao: 'Chamado aberto', criadoEm: t5.criadoEm },
    {
      id: nextHistoryId++,
      ticketId: t5.id,
      usuarioId: cliente.id,
      descricao: 'Status alterado para Fechado',
      criadoEm: hoursAgo(72),
    },
  )
}

if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length >= 6) {
  bootstrapEnvironment(process.env.ADMIN_PASSWORD.trim())
}

function computeNextStatuses(ticket: TicketRecord, user: UserRecord): TicketStatus[] {
  if (ticket.status === 'fechado') return []

  if (user.perfil === 'cliente') {
    if (ticket.clienteId !== user.id) return []
    return ticket.status === 'resolvido' ? ['fechado', 'aberto'] : []
  }

  if (user.perfil === 'tecnico' && ticket.tecnicoId !== null && ticket.tecnicoId !== user.id) {
    return []
  }

  switch (ticket.status) {
    case 'aberto':
      return ['em_andamento']
    case 'em_andamento':
      return ['aguardando', 'resolvido']
    case 'aguardando':
      return ['em_andamento', 'resolvido']
    case 'resolvido':
      return ['fechado', 'aberto']
    default:
      return []
  }
}

function serializeTicketSummary(t: TicketRecord) {
  const categoria = categories.find((c) => c.id === t.categoriaId) || null
  const cliente = users.find((u) => u.id === t.clienteId) || null
  const tecnico = t.tecnicoId ? users.find((u) => u.id === t.tecnicoId) || null : null
  return {
    id: t.id,
    titulo: t.titulo,
    descricao: t.descricao,
    status: t.status,
    prioridade: t.prioridade,
    criadoEm: t.criadoEm,
    atualizadoEm: t.atualizadoEm,
    resolvidoEm: t.resolvidoEm,
    categoria: categoria ? { id: categoria.id, nome: categoria.nome } : null,
    cliente: cliente ? sanitizeUser(cliente) : null,
    tecnico: tecnico ? sanitizeUser(tecnico) : null,
  }
}

function serializeTicketDetail(t: TicketRecord, viewer: UserRecord) {
  const base = serializeTicketSummary(t)
  const ticketComments = comments
    .filter((c) => c.ticketId === t.id)
    .map((c) => {
      const autor = users.find((u) => u.id === c.autorId)
      return {
        id: c.id,
        mensagem: c.mensagem,
        criadoEm: c.criadoEm,
        autor: autor ? sanitizeUser(autor) : { id: 0, nome: 'Usuário removido', email: '', perfil: 'cliente' },
      }
    })

  const ticketAttachments = attachments
    .filter((a) => a.ticketId === t.id)
    .map((a) => {
      const enviadoPor = users.find((u) => u.id === a.enviadoPorId)
      return {
        id: a.id,
        nome: a.nome,
        tamanho: a.tamanho,
        criadoEm: a.criadoEm,
        url: `/tickets/${t.id}/anexos/${a.id}`,
        enviadoPor: enviadoPor ? sanitizeUser(enviadoPor) : { id: 0, nome: 'Usuário removido', email: '', perfil: 'cliente' },
      }
    })

  const ticketHistory = history
    .filter((h) => h.ticketId === t.id)
    .map((h) => {
      const usuario = users.find((u) => u.id === h.usuarioId)
      return {
        id: h.id,
        descricao: h.descricao,
        criadoEm: h.criadoEm,
        usuario: usuario ? sanitizeUser(usuario) : { id: 0, nome: 'Sistema', email: '', perfil: 'admin' },
      }
    })

  return {
    ...base,
    proximosStatus: computeNextStatuses(t, viewer),
    comentarios: ticketComments,
    anexos: ticketAttachments,
    historico: ticketHistory,
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || ''
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ message: 'Sessão expirada ou não autenticada.' })
    return
  }
  const token = authHeader.slice(7).trim()
  const userId = verifyToken(token)
  if (!userId) {
    res.status(401).json({ message: 'Token inválido ou expirado.' })
    return
  }
  const user = users.find((u) => u.id === userId)
  if (!user) {
    res.status(401).json({ message: 'Usuário não encontrado.' })
    return
  }
  req.user = user
  next()
}

function requireRole(...roles: Role[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.perfil)) {
      res.status(403).json({ message: 'Você não tem permissão para executar esta operação.' })
      return
    }
    next()
  }
}

function canParticipateOnTicket(ticket: TicketRecord, user: UserRecord): boolean {
  if (ticket.status === 'fechado') return false
  if (user.perfil === 'cliente') return ticket.clienteId === user.id
  if (user.perfil === 'tecnico') return ticket.tecnicoId === null || ticket.tecnicoId === user.id
  return user.perfil === 'admin'
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) cb(null, true)
    else cb(new Error('Formato de arquivo não permitido. Envie PNG, JPG, GIF, WEBP ou PDF.'))
  },
})

async function startServer() {
  const app = express()
  app.use(express.json({ limit: '1mb' }))

  // --- Autenticação e Bootstrap ---
  app.get('/api/auth/status', (_req, res) => {
    res.json({ needsSetup: !setupClaimed })
  })

  app.post('/api/auth/setup', (req, res) => {
    if (setupClaimed) {
      res.status(409).json({ message: 'Ambiente já inicializado.' })
      return
    }
    const senha = typeof req.body?.senha === 'string' ? req.body.senha : ''
    if (senha.length < 6) {
      res.status(400).json({ message: 'A senha inicial deve ter ao menos 6 caracteres.' })
      return
    }
    bootstrapEnvironment(senha)
    res.status(201).json({
      ok: true,
      accounts: users.map(sanitizeUser),
    })
  })

  app.post('/api/auth/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const senha = typeof req.body?.senha === 'string' ? req.body.senha : ''
    if (!email || !senha) {
      res.status(400).json({ message: 'Informe e-mail e senha.' })
      return
    }
    const user = users.find((u) => u.email.toLowerCase() === email)
    if (!user || !verifyPassword(senha, user.passwordHash)) {
      res.status(401).json({ message: 'E-mail ou senha inválidos.' })
      return
    }
    const token = signToken(user.id)
    res.json({ token, user: sanitizeUser(user) })
  })

  app.post('/api/auth/register', (req, res) => {
    const nome = typeof req.body?.nome === 'string' ? req.body.nome.trim() : ''
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const senha = typeof req.body?.senha === 'string' ? req.body.senha : ''

    if (nome.length < 2) {
      res.status(400).json({ message: 'Informe um nome válido.' })
      return
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ message: 'Informe um e-mail válido.' })
      return
    }
    if (senha.length < 6) {
      res.status(400).json({ message: 'A senha deve ter ao menos 6 caracteres.' })
      return
    }
    if (users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ message: 'Já existe uma conta cadastrada com este e-mail.' })
      return
    }

    const created: UserRecord = {
      id: nextUserId++,
      nome,
      email,
      perfil: 'cliente',
      passwordHash: hashPassword(senha),
    }
    users.push(created)

    if (categories.length === 0) {
      categories.push(
        { id: nextCategoryId++, nome: 'Infraestrutura', descricao: 'Servidores e disponibilidade.' },
        { id: nextCategoryId++, nome: 'Sistemas', descricao: 'Aplicações e integrações corporativas.' },
        { id: nextCategoryId++, nome: 'Acesso', descricao: 'Contas e permissões.' },
      )
    }

    res.status(201).json(sanitizeUser(created))
  })

  // --- Usuários (Admin) ---
  app.get('/api/users', requireAuth, requireRole('admin'), (_req, res) => {
    res.json(users.map(sanitizeUser))
  })

  app.post('/api/users', requireAuth, requireRole('admin'), (req, res) => {
    const nome = typeof req.body?.nome === 'string' ? req.body.nome.trim() : ''
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const perfil = req.body?.perfil as Role
    const senha = typeof req.body?.senha === 'string' ? req.body.senha : ''

    if (nome.length < 2 || !isValidEmail(email) || !VALID_ROLES.includes(perfil) || senha.length < 6) {
      res.status(400).json({ message: 'Dados inválidos para criação de usuário.' })
      return
    }
    if (users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ message: 'E-mail já cadastrado.' })
      return
    }

    const created: UserRecord = {
      id: nextUserId++,
      nome,
      email,
      perfil,
      passwordHash: hashPassword(senha),
    }
    users.push(created)
    res.status(201).json(sanitizeUser(created))
  })

  app.put('/api/users/:id', requireAuth, requireRole('admin'), (req, res) => {
    const id = Number(req.params.id)
    const target = users.find((u) => u.id === id)
    if (!target) {
      res.status(404).json({ message: 'Usuário não encontrado.' })
      return
    }
    const nome = typeof req.body?.nome === 'string' ? req.body.nome.trim() : ''
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const perfil = req.body?.perfil as Role
    const senha = typeof req.body?.senha === 'string' ? req.body.senha : ''

    if (nome.length < 2 || !isValidEmail(email) || !VALID_ROLES.includes(perfil)) {
      res.status(400).json({ message: 'Dados inválidos para atualização.' })
      return
    }
    if (users.some((u) => u.id !== id && u.email.toLowerCase() === email)) {
      res.status(409).json({ message: 'E-mail já está em uso por outro usuário.' })
      return
    }
    if (senha && senha.length < 6) {
      res.status(400).json({ message: 'A nova senha deve ter ao menos 6 caracteres.' })
      return
    }

    target.nome = nome
    target.email = email
    target.perfil = perfil
    if (senha) target.passwordHash = hashPassword(senha)
    res.json(sanitizeUser(target))
  })

  app.delete('/api/users/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const id = Number(req.params.id)
    if (req.user?.id === id) {
      res.status(400).json({ message: 'Não é possível excluir o próprio usuário autenticado.' })
      return
    }
    const idx = users.findIndex((u) => u.id === id)
    if (idx === -1) {
      res.status(404).json({ message: 'Usuário não encontrado.' })
      return
    }
    users.splice(idx, 1)
    res.status(204).end()
  })

  // --- Categorias ---
  app.get('/api/categories', requireAuth, (_req, res) => {
    res.json(categories)
  })

  app.post('/api/categories', requireAuth, requireRole('admin'), (req, res) => {
    const nome = typeof req.body?.nome === 'string' ? req.body.nome.trim() : ''
    const descricao = typeof req.body?.descricao === 'string' ? req.body.descricao.trim() : ''
    if (nome.length < 2) {
      res.status(400).json({ message: 'Informe um nome válido para a categoria.' })
      return
    }
    const created: CategoryRecord = { id: nextCategoryId++, nome, descricao }
    categories.push(created)
    res.status(201).json(created)
  })

  app.put('/api/categories/:id', requireAuth, requireRole('admin'), (req, res) => {
    const id = Number(req.params.id)
    const target = categories.find((c) => c.id === id)
    if (!target) {
      res.status(404).json({ message: 'Categoria não encontrada.' })
      return
    }
    const nome = typeof req.body?.nome === 'string' ? req.body.nome.trim() : ''
    const descricao = typeof req.body?.descricao === 'string' ? req.body.descricao.trim() : ''
    if (nome.length < 2) {
      res.status(400).json({ message: 'Informe um nome válido para a categoria.' })
      return
    }
    target.nome = nome
    target.descricao = descricao
    res.json(target)
  })

  app.delete('/api/categories/:id', requireAuth, requireRole('admin'), (req, res) => {
    const id = Number(req.params.id)
    if (tickets.some((t) => t.categoriaId === id)) {
      res.status(409).json({ message: 'Categoria em uso por chamados existentes.' })
      return
    }
    const idx = categories.findIndex((c) => c.id === id)
    if (idx === -1) {
      res.status(404).json({ message: 'Categoria não encontrada.' })
      return
    }
    categories.splice(idx, 1)
    res.status(204).end()
  })

  // --- Chamados ---
  app.get('/api/tickets', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const busca = typeof req.query.busca === 'string' ? req.query.busca.trim().toLowerCase() : ''
    const status = typeof req.query.status === 'string' ? req.query.status : ''
    const prioridade = typeof req.query.prioridade === 'string' ? req.query.prioridade : ''
    const categoriaId = typeof req.query.categoriaId === 'string' ? Number(req.query.categoriaId) : 0
    const atribuidos = req.query.atribuidos === 'true'

    const filtered = tickets
      .filter((t) => {
        if (user.perfil === 'cliente' && t.clienteId !== user.id) return false
        if (user.perfil === 'tecnico' && atribuidos && t.tecnicoId !== user.id) return false
        if (status && t.status !== status) return false
        if (prioridade && t.prioridade !== prioridade) return false
        if (categoriaId && t.categoriaId !== categoriaId) return false
        if (busca) {
          const hay = `${t.id} ${t.titulo} ${t.descricao}`.toLowerCase()
          if (!hay.includes(busca)) return false
        }
        return true
      })
      .sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime())
      .map(serializeTicketSummary)

    res.json(filtered)
  })

  app.post('/api/tickets', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const titulo = typeof req.body?.titulo === 'string' ? req.body.titulo.trim() : ''
    const descricao = typeof req.body?.descricao === 'string' ? req.body.descricao.trim() : ''
    const categoriaId = Number(req.body?.categoriaId)
    const prioridade = req.body?.prioridade as TicketPriority

    if (titulo.length < 3 || titulo.length > 120) {
      res.status(400).json({ message: 'O título deve ter entre 3 e 120 caracteres.' })
      return
    }
    if (descricao.length < 10) {
      res.status(400).json({ message: 'A descrição deve ter pelo menos 10 caracteres.' })
      return
    }
    if (!categories.some((c) => c.id === categoriaId)) {
      res.status(400).json({ message: 'Categoria inválida.' })
      return
    }
    if (!VALID_PRIORITIES.includes(prioridade)) {
      res.status(400).json({ message: 'Prioridade inválida.' })
      return
    }

    const now = new Date().toISOString()
    const created: TicketRecord = {
      id: nextTicketId++,
      titulo,
      descricao,
      status: 'aberto',
      prioridade,
      categoriaId,
      clienteId: user.id,
      tecnicoId: null,
      criadoEm: now,
      atualizadoEm: now,
      resolvidoEm: null,
    }
    tickets.push(created)
    history.push({
      id: nextHistoryId++,
      ticketId: created.id,
      usuarioId: user.id,
      descricao: 'Chamado aberto',
      criadoEm: now,
    })

    res.status(201).json(serializeTicketDetail(created, user))
  })

  app.get('/api/tickets/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const ticket = tickets.find((t) => t.id === Number(req.params.id))
    if (!ticket) {
      res.status(404).json({ message: 'Chamado não encontrado.' })
      return
    }
    if (user.perfil === 'cliente' && ticket.clienteId !== user.id) {
      res.status(403).json({ message: 'Você não tem permissão para visualizar este chamado.' })
      return
    }
    res.json(serializeTicketDetail(ticket, user))
  })

  app.patch('/api/tickets/:id/status', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const ticket = tickets.find((t) => t.id === Number(req.params.id))
    if (!ticket) {
      res.status(404).json({ message: 'Chamado não encontrado.' })
      return
    }
    const nextStatus = req.body?.status as TicketStatus
    const allowed = computeNextStatuses(ticket, user)
    if (!allowed.includes(nextStatus)) {
      res.status(403).json({ message: 'Transição de status não permitida para o seu perfil.' })
      return
    }

    const now = new Date().toISOString()
    ticket.status = nextStatus
    ticket.atualizadoEm = now

    if (nextStatus === 'em_andamento' && ticket.tecnicoId === null && user.perfil !== 'cliente') {
      ticket.tecnicoId = user.id
    }
    if (nextStatus === 'resolvido') {
      ticket.resolvidoEm = now
    } else if (nextStatus === 'aberto') {
      ticket.resolvidoEm = null
    }

    history.push({
      id: nextHistoryId++,
      ticketId: ticket.id,
      usuarioId: user.id,
      descricao: `Status alterado para ${STATUS_LABELS[nextStatus]}`,
      criadoEm: now,
    })

    res.json(serializeTicketDetail(ticket, user))
  })

  app.patch('/api/tickets/:id/prioridade', requireAuth, requireRole('admin', 'tecnico'), (req: AuthedRequest, res) => {
    const user = req.user!
    const ticket = tickets.find((t) => t.id === Number(req.params.id))
    if (!ticket) {
      res.status(404).json({ message: 'Chamado não encontrado.' })
      return
    }
    if (!canParticipateOnTicket(ticket, user)) {
      res.status(403).json({ message: 'Não é possível alterar a prioridade deste chamado.' })
      return
    }
    const prioridade = req.body?.prioridade as TicketPriority
    if (!VALID_PRIORITIES.includes(prioridade)) {
      res.status(400).json({ message: 'Prioridade inválida.' })
      return
    }

    const now = new Date().toISOString()
    ticket.prioridade = prioridade
    ticket.atualizadoEm = now
    history.push({
      id: nextHistoryId++,
      ticketId: ticket.id,
      usuarioId: user.id,
      descricao: `Prioridade alterada para ${PRIORITY_LABELS[prioridade]}`,
      criadoEm: now,
    })

    res.json(serializeTicketDetail(ticket, user))
  })

  app.patch('/api/tickets/:id/tecnico', requireAuth, requireRole('admin', 'tecnico'), (req: AuthedRequest, res) => {
    const user = req.user!
    const ticket = tickets.find((t) => t.id === Number(req.params.id))
    if (!ticket) {
      res.status(404).json({ message: 'Chamado não encontrado.' })
      return
    }
    const tecnicoId = Number(req.body?.tecnicoId)
    const tech = users.find((u) => u.id === tecnicoId && (u.perfil === 'tecnico' || u.perfil === 'admin'))
    if (!tech) {
      res.status(400).json({ message: 'Técnico inválido.' })
      return
    }
    const now = new Date().toISOString()
    ticket.tecnicoId = tech.id
    ticket.atualizadoEm = now
    history.push({
      id: nextHistoryId++,
      ticketId: ticket.id,
      usuarioId: user.id,
      descricao: `Atribuído ao técnico ${tech.nome}`,
      criadoEm: now,
    })
    res.json(serializeTicketDetail(ticket, user))
  })

  app.post('/api/tickets/:id/comentarios', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const ticket = tickets.find((t) => t.id === Number(req.params.id))
    if (!ticket) {
      res.status(404).json({ message: 'Chamado não encontrado.' })
      return
    }
    if (!canParticipateOnTicket(ticket, user)) {
      res.status(403).json({ message: 'Você não pode comentar neste chamado.' })
      return
    }
    const mensagem = typeof req.body?.mensagem === 'string' ? req.body.mensagem.trim() : ''
    if (!mensagem) {
      res.status(400).json({ message: 'Digite uma mensagem.' })
      return
    }

    const now = new Date().toISOString()
    const created: CommentRecord = {
      id: nextCommentId++,
      ticketId: ticket.id,
      autorId: user.id,
      mensagem,
      criadoEm: now,
    }
    comments.push(created)
    ticket.atualizadoEm = now

    res.status(201).json({
      id: created.id,
      mensagem: created.mensagem,
      criadoEm: created.criadoEm,
      autor: sanitizeUser(user),
    })
  })

  app.post('/api/tickets/:id/anexos', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const ticket = tickets.find((t) => t.id === Number(req.params.id))
    if (!ticket) {
      res.status(404).json({ message: 'Chamado não encontrado.' })
      return
    }
    if (!canParticipateOnTicket(ticket, user)) {
      res.status(403).json({ message: 'Você não pode anexar arquivos neste chamado.' })
      return
    }

    upload.single('arquivo')(req, res, (err) => {
      if (err) {
        res.status(400).json({ message: err.message || 'Falha ao enviar anexo.' })
        return
      }
      if (!req.file) {
        res.status(400).json({ message: 'Nenhum arquivo enviado.' })
        return
      }

      const now = new Date().toISOString()
      const safeName = path.basename(req.file.originalname).replace(/[^\w.\-() ]+/g, '_') || 'anexo'
      const record: AttachmentRecord = {
        id: nextAttachmentId++,
        ticketId: ticket.id,
        nome: safeName,
        mimeType: req.file.mimetype,
        tamanho: req.file.size,
        enviadoPorId: user.id,
        criadoEm: now,
        buffer: req.file.buffer,
      }
      attachments.push(record)
      ticket.atualizadoEm = now
      history.push({
        id: nextHistoryId++,
        ticketId: ticket.id,
        usuarioId: user.id,
        descricao: `Anexo adicionado: ${safeName}`,
        criadoEm: now,
      })

      res.status(201).json({
        id: record.id,
        nome: record.nome,
        tamanho: record.tamanho,
        criadoEm: record.criadoEm,
        url: `/tickets/${ticket.id}/anexos/${record.id}`,
        enviadoPor: sanitizeUser(user),
      })
    })
  })

  app.get('/api/tickets/:id/anexos/:anexoId', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const ticketId = Number(req.params.id)
    const anexoId = Number(req.params.anexoId)
    const ticket = tickets.find((t) => t.id === ticketId)
    if (!ticket) {
      res.status(404).json({ message: 'Chamado não encontrado.' })
      return
    }
    if (user.perfil === 'cliente' && ticket.clienteId !== user.id) {
      res.status(403).json({ message: 'Sem permissão para acessar este anexo.' })
      return
    }
    const anexo = attachments.find((a) => a.id === anexoId && a.ticketId === ticketId)
    if (!anexo) {
      res.status(404).json({ message: 'Anexo não encontrado.' })
      return
    }

    res.setHeader('Content-Type', anexo.mimeType)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Disposition', `inline; filename="${anexo.nome.replace(/"/g, '')}"`)
    res.send(anexo.buffer)
  })

  // --- Dashboard ---
  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const scoped = tickets.filter((t) => {
      if (user.perfil === 'cliente') return t.clienteId === user.id
      if (user.perfil === 'tecnico') return t.tecnicoId === user.id
      return true
    })

    const porStatus: Record<TicketStatus, number> = {
      aberto: 0,
      em_andamento: 0,
      aguardando: 0,
      resolvido: 0,
      fechado: 0,
    }
    const porPrioridade: Record<TicketPriority, number> = {
      baixa: 0,
      media: 0,
      alta: 0,
      critica: 0,
    }
    const catTotals = new Map<number, number>()
    let totalHoras = 0
    let resolvidosCount = 0

    for (const t of scoped) {
      porStatus[t.status] = (porStatus[t.status] || 0) + 1
      porPrioridade[t.prioridade] = (porPrioridade[t.prioridade] || 0) + 1
      catTotals.set(t.categoriaId, (catTotals.get(t.categoriaId) || 0) + 1)
      if (t.resolvidoEm) {
        const diffHoras = (new Date(t.resolvidoEm).getTime() - new Date(t.criadoEm).getTime()) / 3600000
        if (diffHoras >= 0) {
          totalHoras += diffHoras
          resolvidosCount += 1
        }
      }
    }

    const porCategoria = categories
      .map((c) => ({ id: c.id, nome: c.nome, total: catTotals.get(c.id) || 0 }))
      .filter((c) => c.total > 0)

    res.json({
      porStatus,
      porPrioridade,
      porCategoria,
      tempoMedioAtendimentoHoras: resolvidosCount > 0 ? totalHoras / resolvidosCount : null,
    })
  })

  // --- Vite Dev / Static Prod ---
  const isProd = process.env.NODE_ENV === 'production'
  const distDir = path.resolve(process.cwd(), 'dist')

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir))
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  }

  const PORT = 3000
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`)
  })
}

startServer()
