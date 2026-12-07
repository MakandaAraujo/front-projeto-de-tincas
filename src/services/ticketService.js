import api from './api'

export const listTickets = (params) => api.get('/tickets', { params }).then((r) => r.data)
export const createTicket = (data) => api.post('/tickets', data).then((r) => r.data)

export const getTicket = (id) => api.get(`/tickets/${id}`).then((r) => r.data)

export const changeStatus = (id, status) => api.patch(`/tickets/${id}/status`, { status }).then((r) => r.data)
export const changePriority = (id, prioridade) =>
  api.patch(`/tickets/${id}/prioridade`, { prioridade }).then((r) => r.data)
export const assignTechnician = (id, tecnicoId) =>
  api.patch(`/tickets/${id}/tecnico`, { tecnicoId }).then((r) => r.data)

export const addComment = (id, mensagem) => api.post(`/tickets/${id}/comentarios`, { mensagem }).then((r) => r.data)

export function uploadAttachment(id, arquivo) {
  const form = new FormData()
  form.append('arquivo', arquivo)
  return api.post(`/tickets/${id}/anexos`, form).then((r) => r.data)
}

async function attachmentUrl(anexo) {
  const { data } = await api.get(anexo.url, { responseType: 'blob' })
  const url = URL.createObjectURL(data)
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return url
}

export async function openAttachment(anexo) {
  const aba = window.open('', '_blank')
  try {
    aba.location.href = await attachmentUrl(anexo)
  } catch (err) {
    aba.close()
    throw err
  }
}

export async function downloadAttachment(anexo) {
  const link = document.createElement('a')
  link.href = await attachmentUrl(anexo)
  link.download = anexo.nome
  link.click()
}
