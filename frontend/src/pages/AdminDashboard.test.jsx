import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { api, sessionKey } from '../api/axiosClient'
import { AuthProvider } from '../store/useAuth'
import { formatTime, toMilliseconds } from '../components/admin/format'

// RACE-67: pruebas del panel administrativo. Un adaptador de Axios simula la
// API en memoria; así se ejecutan los interceptores reales (JWT y 401).

const organizer = { id: 'org-1', name: 'Olga Organizadora', email: 'olga@racetrack.demo.invalid', role: 'organizador', avatar: null }
const otherOrganizer = { id: 'org-2', name: 'Otto Organizador', email: 'otto@racetrack.demo.invalid', role: 'organizador', avatar: null }
const runner = { id: 'run-1', name: 'Rita Corredora', email: 'rita@racetrack.demo.invalid', role: 'corredor', avatar: null }
const FUTURE = '2031-03-15T13:00:00.000Z'

function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

function fail(config, status, message) {
  const error = Object.assign(new Error(`HTTP ${status}`), { config })
  if (status) error.response = { status, data: { status: 'error', message } }
  return Promise.reject(error)
}

// Backend simulado: estado mutable + registro de peticiones.
function server(users = { 'jwt-org': organizer }) {
  const state = {
    events: [
      { _id: 'ev-1', name: 'Carrera del Río 10K', date: FUTURE, location: 'Malecón', distance: 10, capacity: 50, registeredCount: 1, status: 'active' },
      { _id: 'ev-2', name: 'Trail Antiguo 21K', date: '2030-01-10T12:00:00.000Z', location: 'Montaña', distance: 21, capacity: 30, registeredCount: 0, status: 'cancelled' },
    ],
    categories: [
      { _id: 'cat-1', name: 'Abierta', description: 'Todas las edades', status: 'active' },
      { _id: 'cat-2', name: 'Máster', description: '', status: 'inactive' },
    ],
    participants: { 'ev-1': [{ id: 'reg-1', participant: { id: 'run-1', name: 'Rita Corredora' }, category: 'cat-1', status: 'active' }] },
    results: {},
    requests: [],
    overrides: [],
  }
  const ranking = (eventId) => {
    const rows = Object.entries(state.results)
      .filter(([registrationId]) => (state.participants[eventId] || []).some((row) => row.id === registrationId))
      .map(([registrationId, timeMs]) => ({
        registrationId,
        timeMs,
        participant: state.participants[eventId].find((row) => row.id === registrationId).participant,
      }))
      .sort((a, b) => a.timeMs - b.timeMs)
      .map((row, index) => ({ ...row, rank: index + 1 }))
    return { total: rows.length, ranking: rows, podium: rows.slice(0, 3) }
  }

  api.defaults.adapter = async (config) => {
    const method = config.method.toUpperCase()
    const url = config.url
    const body = config.data ? JSON.parse(config.data) : undefined
    const token = config.headers.get?.('Authorization')?.replace('Bearer ', '') || config.headers.Authorization?.replace('Bearer ', '')
    state.requests.push({ method, url, body, token })
    const ok = (data, status = 200) => ({ data: { status: 'success', data }, status, statusText: 'OK', headers: {}, config })

    for (const override of state.overrides) {
      if (override.method === method && override.match(url)) {
        if (override.once) state.overrides.splice(state.overrides.indexOf(override), 1)
        const outcome = await override.handle({ config, body, token })
        if (outcome !== undefined) return outcome
      }
    }

    if (method === 'POST' && url === '/users/login') {
      const entry = Object.entries(users).find(([, user]) => user.email === body.email)
      return entry ? ok({ token: entry[0], user: entry[1] }) : fail(config, 401, 'Credenciales invalidas')
    }
    if (url === '/users/me') return users[token] ? ok({ user: users[token] }) : fail(config, 401, 'Credenciales invalidas')
    if (method === 'GET' && url.startsWith('/events/mine')) return ok({ events: state.events, page: 1, limit: 100 })
    if (method === 'GET' && url.startsWith('/categories')) return ok(state.categories)
    // RACE-68: la sección Usuarios del panel consulta GET /users (vacía en estas pruebas).
    if (method === 'GET' && url.startsWith('/users?')) return ok({ users: [], page: 1, limit: 20, total: 0 })
    let match = url.match(/^\/events\/([\w-]+)\/participants/)
    if (match) return ok({ participants: state.participants[match[1]] || [], page: 1, limit: 100 })
    match = url.match(/^\/events\/([\w-]+)\/ranking/)
    if (match) return ok(ranking(match[1]))
    if (method === 'POST' && url === '/events') {
      const created = { id: `ev-${state.events.length + 1}`, ...body, registeredCount: 0, status: 'active' }
      state.events.push({ ...created, _id: created.id })
      return ok(created, 201)
    }
    match = url.match(/^\/events\/([\w-]+)\/cancel$/)
    if (method === 'PATCH' && match) {
      const event = state.events.find((item) => item._id === match[1])
      event.status = 'cancelled'
      return ok({ ...event })
    }
    match = url.match(/^\/events\/([\w-]+)$/)
    if (method === 'PATCH' && match) {
      const event = state.events.find((item) => item._id === match[1])
      Object.assign(event, body)
      return ok({ ...event })
    }
    if (method === 'POST' && url === '/categories') {
      if (state.categories.some((item) => item.name.toLowerCase() === body.name.toLowerCase())) return fail(config, 409, 'Ya existe una categoría con ese nombre')
      const created = { _id: `cat-${state.categories.length + 1}`, description: '', status: 'active', ...body }
      state.categories.push(created)
      return ok(created, 201)
    }
    match = url.match(/^\/categories\/([\w-]+)\/deactivate$/)
    if (method === 'PATCH' && match) {
      const category = state.categories.find((item) => item._id === match[1])
      category.status = 'inactive'
      return ok({ ...category })
    }
    match = url.match(/^\/categories\/([\w-]+)$/)
    if (method === 'PATCH' && match) {
      const category = state.categories.find((item) => item._id === match[1])
      Object.assign(category, body)
      return ok({ ...category })
    }
    if (method === 'POST' && url === '/results') {
      state.results[body.registrationId] = body.timeMs
      return ok({ id: `res-${Date.now()}`, event: body.eventId, registration: body.registrationId, timeMs: body.timeMs, status: 'finished' }, 201)
    }
    if (method === 'GET' && url.startsWith('/events')) return ok({ events: state.events.filter((item) => item.status === 'active') })
    return fail(config, 404, 'Ruta no encontrada')
  }

  // Respuesta personalizada para la siguiente petición que coincida.
  state.on = (method, match, handle, once = true) => state.overrides.push({ method, match: typeof match === 'string' ? (url) => url === match : match, handle, once })
  state.calls = (method, prefix) => state.requests.filter((request) => request.method === method && request.url.startsWith(prefix))
  return state
}

function visit(path, token = 'jwt-org') {
  if (token) sessionStorage.setItem(sessionKey, token)
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>)
}

const eventsTable = async () => within(await screen.findByRole('table', { name: 'Carreras que organizas' }))
const dialog = () => within(screen.getByRole('dialog'))
const menu = () => within(screen.getByRole('navigation', { name: 'Principal' }))

let originalAdapter
beforeEach(() => { originalAdapter = api.defaults.adapter })
afterEach(() => {
  cleanup()
  sessionStorage.clear()
  api.defaults.adapter = originalAdapter
  document.body.style.overflow = ''
})

describe('RACE-67 - acceso y carga del panel', () => {
  it('muestra al organizador el resumen, sus carreras y las categorías con datos de la API', async () => {
    const api = server()
    visit('/organizacion')
    expect(await screen.findByRole('heading', { level: 1, name: 'Panel de organización' })).toBeTruthy()
    const table = await eventsTable()
    expect(table.getByText('Carrera del Río 10K')).toBeTruthy()
    expect(table.getByText('Cancelada')).toBeTruthy()
    expect(screen.getByText('Carreras', { selector: 'dt' }).nextSibling.textContent).toBe('2')
    expect(document.getElementById('summary-active').textContent).toBe('1')
    expect(document.getElementById('summary-cancelled').textContent).toBe('1')
    expect(document.getElementById('summary-registered').textContent).toBe('1')
    const categories = within(await screen.findByRole('table', { name: 'Categorías' }))
    expect(categories.getByText('Abierta')).toBeTruthy()
    expect(categories.getByText('Inactiva')).toBeTruthy()
    // Las carreras canceladas no ofrecen editar ni cancelar.
    expect(table.queryByRole('button', { name: 'Editar Trail Antiguo 21K' })).toBeNull()
    expect(table.getByRole('button', { name: 'Editar Carrera del Río 10K' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Editar mi perfil' }).getAttribute('href')).toBe('/mi-perfil')
    expect(api.calls('GET', '/events/mine')[0].token).toBe('jwt-org')
  })

  it('niega el panel al corredor sin pedir datos administrativos', async () => {
    const api = server({ 'jwt-run': runner })
    visit('/organizacion', 'jwt-run')
    expect(await screen.findByRole('heading', { name: 'Acceso no autorizado' })).toBeTruthy()
    expect(api.calls('GET', '/events/mine')).toHaveLength(0)
    expect(api.calls('GET', '/categories')).toHaveLength(0)
  })

  it('muestra el listado vacío de categorías', async () => {
    const api = server()
    api.categories.length = 0
    visit('/organizacion')
    expect(await screen.findByText('Todavía no hay categorías.')).toBeTruthy()
  })

  it('informa un error de conexión y permite reintentar sin bloquear la pantalla', async () => {
    const api = server()
    api.on('GET', (url) => url.startsWith('/events/mine'), ({ config }) => fail(config))
    visit('/organizacion')
    expect((await screen.findByRole('alert')).textContent).toBe('No pudimos conectar con RaceTrack. Intenta nuevamente.')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect((await eventsTable()).getByText('Carrera del Río 10K')).toBeTruthy()
  })

  it('filtra las carreras por texto y estado', async () => {
    server()
    visit('/organizacion')
    const table = await eventsTable()
    fireEvent.change(screen.getByLabelText('Buscar por nombre o lugar'), { target: { value: 'montaña' } })
    expect(table.queryByText('Carrera del Río 10K')).toBeNull()
    expect(table.getByText('Trail Antiguo 21K')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Buscar por nombre o lugar'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'active' } })
    expect(table.getByText('Carrera del Río 10K')).toBeTruthy()
    expect(table.queryByText('Trail Antiguo 21K')).toBeNull()
  })
})

describe('RACE-67 - eventos', () => {
  it('valida el formulario sin enviar datos incompletos', async () => {
    const api = server()
    visit('/organizacion')
    await eventsTable()
    fireEvent.click(screen.getByRole('button', { name: 'Nueva carrera' }))
    fireEvent.click(dialog().getByRole('button', { name: 'Crear carrera' }))
    expect(dialog().getByText('El nombre debe tener entre 2 y 150 caracteres.')).toBeTruthy()
    expect(dialog().getByText('Indica una fecha y hora válidas.')).toBeTruthy()
    expect(dialog().getByText('El cupo debe ser un número entero mayor que cero.')).toBeTruthy()
    expect(dialog().getByLabelText('Nombre').getAttribute('aria-invalid')).toBe('true')
    fireEvent.change(dialog().getByLabelText('Fecha y hora'), { target: { value: '2001-01-01T10:00' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Crear carrera' }))
    expect(dialog().getByText('La fecha debe ser futura para que los corredores puedan inscribirse.')).toBeTruthy()
    expect(api.calls('POST', '/events')).toHaveLength(0)
  })

  it('crea una carrera sin enviar propietario ni estado, cierra el modal y actualiza el listado', async () => {
    const api = server()
    visit('/organizacion')
    await eventsTable()
    const opener = screen.getByRole('button', { name: 'Nueva carrera' })
    opener.focus()
    fireEvent.click(opener)
    expect(document.activeElement).toBe(dialog().getByLabelText('Nombre'))
    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.change(dialog().getByLabelText('Nombre'), { target: { value: '  Media Maratón Costa  ' } })
    fireEvent.change(dialog().getByLabelText('Fecha y hora'), { target: { value: '2031-06-01T07:30' } })
    fireEvent.change(dialog().getByLabelText('Lugar'), { target: { value: 'Costanera' } })
    fireEvent.change(dialog().getByLabelText('Distancia (km)'), { target: { value: '21.1' } })
    fireEvent.change(dialog().getByLabelText('Cupo'), { target: { value: '200' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Crear carrera' }))

    expect((await screen.findByText('Carrera «Media Maratón Costa» creada y publicada en el catálogo.'))).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    const [request] = api.calls('POST', '/events')
    expect(Object.keys(request.body).sort()).toEqual(['capacity', 'date', 'distance', 'location', 'name'])
    expect(request.body).toMatchObject({ name: 'Media Maratón Costa', distance: 21.1, capacity: 200 })
    expect(new Date(request.body.date).getTime()).toBe(new Date('2031-06-01T07:30').getTime())
    expect((await eventsTable()).getByText('Media Maratón Costa')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Nueva carrera' }))
    expect(document.body.style.overflow).toBe('')
    await waitFor(() => expect(api.calls('GET', '/events/mine').length).toBeGreaterThan(1))
  })

  it('evita envíos duplicados y no se cierra con Escape mientras guarda', async () => {
    const api = server()
    const pending = deferred()
    api.on('POST', '/events', async () => { await pending.promise; return undefined })
    visit('/organizacion')
    await eventsTable()
    fireEvent.click(screen.getByRole('button', { name: 'Nueva carrera' }))
    fireEvent.change(dialog().getByLabelText('Nombre'), { target: { value: 'Carrera Rápida' } })
    fireEvent.change(dialog().getByLabelText('Fecha y hora'), { target: { value: '2031-06-01T07:30' } })
    fireEvent.change(dialog().getByLabelText('Lugar'), { target: { value: 'Centro' } })
    fireEvent.change(dialog().getByLabelText('Distancia (km)'), { target: { value: '5' } })
    fireEvent.change(dialog().getByLabelText('Cupo'), { target: { value: '10' } })
    const form = dialog().getByRole('button', { name: 'Crear carrera' }).closest('form')
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(dialog().getByRole('button', { name: 'Guardando…' }).disabled).toBe(true)
    expect(dialog().getByRole('button', { name: 'Cancelar' }).disabled).toBe(true)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBeTruthy()
    await act(async () => { pending.resolve() })
    await screen.findByText('Carrera «Carrera Rápida» creada y publicada en el catálogo.')
    expect(api.calls('POST', '/events')).toHaveLength(1)
  })

  it('un error del servidor se muestra en el modal, conserva los datos y permite cerrar', async () => {
    const api = server()
    api.on('POST', '/events', ({ config }) => fail(config, 400, 'La distancia debe ser mayor que cero'))
    visit('/organizacion')
    await eventsTable()
    const opener = screen.getByRole('button', { name: 'Nueva carrera' })
    opener.focus()
    fireEvent.click(opener)
    fireEvent.change(dialog().getByLabelText('Nombre'), { target: { value: 'Carrera con error' } })
    fireEvent.change(dialog().getByLabelText('Fecha y hora'), { target: { value: '2031-06-01T07:30' } })
    fireEvent.change(dialog().getByLabelText('Lugar'), { target: { value: 'Centro' } })
    fireEvent.change(dialog().getByLabelText('Distancia (km)'), { target: { value: '5' } })
    fireEvent.change(dialog().getByLabelText('Cupo'), { target: { value: '10' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Crear carrera' }))
    expect((await dialog().findByRole('alert')).textContent).toBe('La distancia debe ser mayor que cero')
    expect(dialog().getByLabelText('Nombre').value).toBe('Carrera con error')
    expect(dialog().getByRole('button', { name: 'Crear carrera' }).disabled).toBe(false)
    fireEvent.click(dialog().getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
    expect(document.body.style.overflow).toBe('')
    // Al abrir de nuevo, el formulario empieza limpio.
    fireEvent.click(opener)
    expect(dialog().getByLabelText('Nombre').value).toBe('')
  })

  it('edita solo los campos modificados y avisa cuando no hay cambios', async () => {
    const api = server()
    visit('/organizacion')
    const table = await eventsTable()
    fireEvent.click(table.getByRole('button', { name: 'Editar Carrera del Río 10K' }))
    expect(dialog().getByLabelText('Nombre').value).toBe('Carrera del Río 10K')
    fireEvent.click(dialog().getByRole('button', { name: 'Guardar cambios' }))
    expect(dialog().getByRole('alert').textContent).toBe('No hay cambios para guardar.')
    expect(api.calls('PATCH', '/events/')).toHaveLength(0)
    fireEvent.change(dialog().getByLabelText('Cupo'), { target: { value: '0' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Guardar cambios' }))
    expect(dialog().getByText('El cupo debe ser un número entero mayor que cero.')).toBeTruthy()
    fireEvent.change(dialog().getByLabelText('Cupo'), { target: { value: '50' } })
    fireEvent.change(dialog().getByLabelText('Nombre'), { target: { value: 'Carrera del Río 12K' } })
    fireEvent.change(dialog().getByLabelText('Distancia (km)'), { target: { value: '12' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Cambios de «Carrera del Río 12K» guardados.')).toBeTruthy()
    expect(api.calls('PATCH', '/events/ev-1')[0].body).toEqual({ name: 'Carrera del Río 12K', distance: 12 })
    expect((await eventsTable()).getByText('Carrera del Río 12K')).toBeTruthy()
  })

  it('cancela una carrera solo tras confirmar y conserva la fila como cancelada', async () => {
    const api = server()
    visit('/organizacion')
    const table = await eventsTable()
    fireEvent.click(table.getByRole('button', { name: 'Cancelar Carrera del Río 10K' }))
    expect(dialog().getByText('Carrera del Río 10K')).toBeTruthy()
    // El foco inicial está en la opción segura.
    expect(document.activeElement).toBe(dialog().getByRole('button', { name: 'Volver' }))
    fireEvent.click(dialog().getByRole('button', { name: 'Sí, cancelar carrera' }))
    expect(await screen.findByText('La carrera «Carrera del Río 10K» quedó cancelada. Su historial se conserva.')).toBeTruthy()
    expect(api.calls('PATCH', '/events/ev-1/cancel')).toHaveLength(1)
    const row = (await eventsTable()).getByText('Carrera del Río 10K').closest('tr')
    expect(within(row).getByText('Cancelada')).toBeTruthy()
    expect(within(row).queryByRole('button', { name: /^Cancelar/ })).toBeNull()
    expect(document.getElementById('summary-cancelled').textContent).toBe('2')
  })

  it('descartar la cancelación (Volver o Escape) no llama a la API', async () => {
    const api = server()
    visit('/organizacion')
    const table = await eventsTable()
    const button = table.getByRole('button', { name: 'Cancelar Carrera del Río 10K' })
    button.focus()
    fireEvent.click(button)
    fireEvent.click(dialog().getByRole('button', { name: 'Volver' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(button)
    fireEvent.click(button)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.calls('PATCH', '/events/ev-1/cancel')).toHaveLength(0)
  })

  it('distingue la operación guardada de un fallo al refrescar el listado', async () => {
    const api = server()
    visit('/organizacion')
    const table = await eventsTable()
    api.on('GET', (url) => url.startsWith('/events/mine'), ({ config }) => fail(config, 500, 'Error interno del servidor'))
    fireEvent.click(table.getByRole('button', { name: 'Cancelar Carrera del Río 10K' }))
    fireEvent.click(dialog().getByRole('button', { name: 'Sí, cancelar carrera' }))
    expect(await screen.findByText('La carrera «Carrera del Río 10K» quedó cancelada. Su historial se conserva.')).toBeTruthy()
    expect((await screen.findByText(/Los cambios se guardaron, pero no pudimos actualizar el listado/))).toBeTruthy()
    expect(within(table.getByText('Carrera del Río 10K').closest('tr')).getByText('Cancelada')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar listado' }))
    await waitFor(() => expect(screen.queryByText(/no pudimos actualizar el listado/)).toBeNull())
  })
})

describe('RACE-67 - categorías', () => {
  it('crea, rechaza duplicados, edita y desactiva categorías', async () => {
    const api = server()
    visit('/organizacion')
    const categories = within(await screen.findByRole('table', { name: 'Categorías' }))
    fireEvent.click(screen.getByRole('button', { name: 'Nueva categoría' }))
    fireEvent.change(dialog().getByLabelText('Nombre'), { target: { value: 'abierta' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Crear categoría' }))
    expect((await dialog().findByRole('alert')).textContent).toBe('Ya existe una categoría con ese nombre')
    fireEvent.change(dialog().getByLabelText('Nombre'), { target: { value: 'Juvenil' } })
    fireEvent.change(dialog().getByLabelText('Descripción (opcional)'), { target: { value: 'Menores de 18' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Crear categoría' }))
    expect(await screen.findByText('Categoría «Juvenil» creada.')).toBeTruthy()
    expect(api.calls('POST', '/categories').at(-1).body).toEqual({ name: 'Juvenil', description: 'Menores de 18' })
    expect(categories.getByText('Juvenil')).toBeTruthy()

    fireEvent.click(categories.getByRole('button', { name: 'Editar Juvenil' }))
    fireEvent.change(dialog().getByLabelText('Nombre'), { target: { value: 'Juvenil Sub-18' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Categoría «Juvenil Sub-18» actualizada.')).toBeTruthy()
    expect(api.calls('PATCH', '/categories/').at(-1).body).toEqual({ name: 'Juvenil Sub-18' })

    fireEvent.click(categories.getByRole('button', { name: 'Desactivar Abierta' }))
    expect(dialog().getByText(/no permite reactivarla/)).toBeTruthy()
    fireEvent.click(dialog().getByRole('button', { name: 'Sí, desactivar' }))
    expect(await screen.findByText('La categoría «Abierta» quedó inactiva.')).toBeTruthy()
    const row = categories.getByText('Abierta').closest('tr')
    expect(within(row).getByText('Inactiva')).toBeTruthy()
    expect(within(row).queryByRole('button', { name: 'Desactivar Abierta' })).toBeNull()
  })

  it('valida la categoría en el cliente', async () => {
    const api = server()
    visit('/organizacion')
    await screen.findByRole('table', { name: 'Categorías' })
    fireEvent.click(screen.getByRole('button', { name: 'Nueva categoría' }))
    fireEvent.change(dialog().getByLabelText('Nombre'), { target: { value: 'X' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Crear categoría' }))
    expect(dialog().getByText('El nombre debe tener entre 2 y 150 caracteres.')).toBeTruthy()
    expect(api.calls('POST', '/categories')).toHaveLength(0)
  })
})

describe('RACE-67 - participantes y resultados', () => {
  it('consulta participantes, registra un tiempo y actualiza la clasificación', async () => {
    const api = server()
    visit('/organizacion')
    const table = await eventsTable()
    fireEvent.click(table.getByRole('button', { name: 'Participantes de Carrera del Río 10K' }))
    const participants = within(await screen.findByRole('table', { name: 'Inscritos en Carrera del Río 10K' }))
    expect(participants.getByText('Rita Corredora')).toBeTruthy()
    expect(participants.getByText('Abierta')).toBeTruthy()
    expect(participants.getByText('Sin tiempo')).toBeTruthy()
    expect(screen.getByText('Todavía no hay resultados registrados.')).toBeTruthy()

    fireEvent.click(participants.getByRole('button', { name: 'Registrar tiempo de Rita Corredora' }))
    fireEvent.click(dialog().getByRole('button', { name: 'Registrar tiempo' }))
    expect(dialog().getByRole('alert').textContent).toBe('El tiempo debe ser mayor que cero.')
    fireEvent.change(dialog().getByLabelText('Minutos'), { target: { value: '75' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Registrar tiempo' }))
    expect(dialog().getByRole('alert').textContent).toBe('Los minutos y segundos deben ser menores que 60.')
    fireEvent.change(dialog().getByLabelText('Horas'), { target: { value: '0' } })
    fireEvent.change(dialog().getByLabelText('Minutos'), { target: { value: '48' } })
    fireEvent.change(dialog().getByLabelText('Segundos'), { target: { value: '12.5' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Registrar tiempo' }))
    expect(await screen.findByText('Tiempo 0:48:12.500 registrado para Rita Corredora.')).toBeTruthy()
    expect(api.calls('POST', '/results')[0].body).toEqual({ eventId: 'ev-1', registrationId: 'reg-1', timeMs: 2892500 })
    const ranking = within(await waitFor(() => {
      const list = document.getElementById('admin-ranking')
      if (!list) throw new Error('Clasificación aún no disponible')
      return list
    }))
    expect(ranking.getByText(/Rita Corredora — 0:48:12.500/)).toBeTruthy()

    // Un nuevo tiempo para la misma inscripción se presenta como reemplazo.
    fireEvent.click(participants.getByRole('button', { name: 'Corregir tiempo de Rita Corredora' }))
    expect(dialog().getByText(/reemplaza al anterior en la clasificación/)).toBeTruthy()
    expect(dialog().getByRole('button', { name: 'Reemplazar tiempo' })).toBeTruthy()
  })

  it('no ofrece registrar tiempos en una carrera cancelada', async () => {
    const api = server()
    api.participants['ev-2'] = [{ id: 'reg-9', participant: { id: 'run-1', name: 'Rita Corredora' }, category: 'cat-1', status: 'active' }]
    visit('/organizacion')
    await eventsTable()
    fireEvent.change(screen.getByLabelText('Carrera'), { target: { value: 'ev-2' } })
    expect(await screen.findByText(/Esta carrera está cancelada/)).toBeTruthy()
    const participants = within(await screen.findByRole('table', { name: 'Inscritos en Trail Antiguo 21K' }))
    expect(participants.queryByRole('button', { name: /tiempo/ })).toBeNull()
  })
})

describe('RACE-67 - sesión, permisos y teclado', () => {
  it('un 403 en una operación muestra el error en el diálogo y conserva la sesión', async () => {
    const api = server()
    api.on('PATCH', '/events/ev-1/cancel', ({ config }) => fail(config, 403, 'No tienes permiso para cancelar este evento'))
    visit('/organizacion')
    fireEvent.click((await eventsTable()).getByRole('button', { name: 'Cancelar Carrera del Río 10K' }))
    fireEvent.click(dialog().getByRole('button', { name: 'Sí, cancelar carrera' }))
    expect((await dialog().findByRole('alert')).textContent).toBe('No tienes permiso para cancelar este evento')
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-org')
    expect(menu().getByRole('button', { name: 'Cerrar sesión' })).toBeTruthy()
    fireEvent.click(dialog().getByRole('button', { name: 'Volver' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('un 401 en una operación cierra la sesión y muestra el aviso de expiración', async () => {
    const api = server()
    api.on('POST', '/categories', ({ config }) => fail(config, 401, 'Token expirado'))
    visit('/organizacion')
    await screen.findByRole('table', { name: 'Categorías' })
    fireEvent.click(screen.getByRole('button', { name: 'Nueva categoría' }))
    fireEvent.change(dialog().getByLabelText('Nombre'), { target: { value: 'Élite' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Crear categoría' }))
    expect(await screen.findByText('Tu sesión expiró o ya no es válida. Inicia sesión nuevamente.')).toBeTruthy()
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('mantiene el foco dentro del modal con Tab y Shift+Tab', async () => {
    server()
    visit('/organizacion')
    await eventsTable()
    fireEvent.click(screen.getByRole('button', { name: 'Nueva categoría' }))
    const name = dialog().getByLabelText('Nombre')
    const save = dialog().getByRole('button', { name: 'Crear categoría' })
    expect(document.activeElement).toBe(name)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(save)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Tab' })
    expect(document.activeElement).toBe(name)
    expect(screen.getByRole('dialog').getAttribute('aria-modal')).toBe('true')
  })

  it('una respuesta tardía de otra cuenta no aparece en el panel de la sesión nueva', async () => {
    const api = server({ 'jwt-org': organizer, 'jwt-org-2': otherOrganizer })
    const late = deferred()
    api.on('GET', (url) => url.startsWith('/events/mine'), async ({ config, token }) => {
      if (token !== 'jwt-org') return undefined
      await late.promise
      return { data: { data: { events: [{ ...api.events[0], _id: 'ev-olga', name: 'Carrera de Olga' }] } }, status: 200, headers: {}, config }
    }, false)
    visit('/organizacion')
    expect(await screen.findByText('Cargando tus carreras…')).toBeTruthy()
    // Olga cierra sesión con su petición todavía pendiente; entra Otto.
    fireEvent.click(menu().getByRole('button', { name: 'Cerrar sesión' }))
    fireEvent.click(await screen.findByRole('link', { name: 'Iniciar sesión' }))
    fireEvent.change(await screen.findByLabelText('Correo electrónico'), { target: { value: otherOrganizer.email } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave-ficticia' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }))
    api.events.splice(0, api.events.length, { ...api.events[0], _id: 'ev-otto', name: 'Carrera de Otto' })
    expect((await eventsTable()).getByText('Carrera de Otto')).toBeTruthy()
    await act(async () => { late.resolve() })
    expect(screen.queryByText('Carrera de Olga')).toBeNull()
    expect(screen.getByText('Otto Organizador')).toBeTruthy()
  })
})

describe('RACE-67 - conversión de tiempos', () => {
  it('convierte horas, minutos y segundos a milisegundos enteros', () => {
    expect(toMilliseconds({ hours: '1', minutes: '02', seconds: '03.456' })).toEqual({ ms: 3723456 })
    expect(toMilliseconds({ hours: '', minutes: '', seconds: '59.999' })).toEqual({ ms: 59999 })
    expect(toMilliseconds({ hours: '0', minutes: '0', seconds: '0' }).error).toBeTruthy()
    expect(toMilliseconds({ hours: '1.5', minutes: '0', seconds: '0' }).error).toBeTruthy()
    expect(toMilliseconds({ hours: '0', minutes: '0', seconds: '1.2345' }).error).toBeTruthy()
    expect(toMilliseconds({ hours: '-1', minutes: '0', seconds: '5' }).error).toBeTruthy()
    expect(formatTime(3723456)).toBe('1:02:03.456')
  })
})
