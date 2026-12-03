// RACE-73: servidor HTTP local con las rutas que usa el frontend. Axios hace
// peticiones reales, así que se prueban cabeceras, JSON, errores y cortes.
// Aplica el rol como el backend (RACE-66) y anota cualquier ruta que no exista.
const http = require('node:http')

const FUTURE = '2031-03-15T13:00:00.000Z'

function initialState() {
  return {
    users: [
      { id: 'org-1', name: 'Olga Organizadora', email: 'olga@example.test', role: 'organizador', active: true, avatar: null },
      { id: 'run-1', name: 'Rita Corredora', email: 'rita@example.test', role: 'corredor', active: true, avatar: null },
      { id: 'run-2', name: 'Iván Inactivo', email: 'ivan@example.test', role: 'corredor', active: false, avatar: null },
    ],
    events: [
      { _id: 'ev-1', name: 'Carrera del Río', date: FUTURE, location: 'Malecón', distance: 10, capacity: 50, registeredCount: 1, status: 'active' },
      { _id: 'ev-2', name: 'Trail Antiguo', date: '2030-01-10T12:00:00.000Z', location: 'Montaña', distance: 21, capacity: 30, registeredCount: 0, status: 'cancelled' },
      { _id: 'ev-3', name: 'Carrera Llena', date: FUTURE, location: 'Parque', distance: 5, capacity: 1, registeredCount: 1, status: 'active' },
    ],
    categories: [
      { _id: 'cat-1', name: 'Abierta', description: 'Todas las edades', status: 'active' },
      { _id: 'cat-2', name: 'Máster', description: '', status: 'inactive' },
    ],
    registrations: [{ id: 'reg-1', event: 'ev-1', user: 'run-1', category: 'cat-1', status: 'active' }],
    results: [],
    failures: {},
    requests: [],
    unknown: [],
  }
}

const fail = (status, message) => { throw Object.assign(new Error(message), { status }) }
const byId = (list, id) => list.find(item => item._id === id) || fail(404, 'No encontrado')

// [método, ruta, rol exigido, respuesta]. null: pública. '*': cualquier sesión.
const routes = [
  ['POST', '/users/login', null, ({ state, body }) => {
    const user = state.users.find(item => item.email === body.email && item.active)
    if (!user || body.password !== 'clave-de-prueba') fail(401, 'Credenciales invalidas')
    return { data: { token: `jwt-${user.id}`, user } }
  }],
  ['POST', '/users/register', null, ({ state, body }) => {
    if (state.users.some(item => item.email === body.email)) fail(409, 'Ya existe un usuario con ese correo')
    const user = { id: 'run-3', name: body.name, email: body.email, role: 'corredor', active: true, avatar: null }
    state.users.push(user)
    return { status: 201, data: user }
  }],
  ['GET', '/users/me', '*', ({ user }) => ({ data: { user } })],
  ['PATCH', '/users/me', '*', ({ user, body }) => ({ data: { user: Object.assign(user, body) } })],
  ['PATCH', '/users/me/avatar', '*', ({ user }) => {
    user.avatar = { url: 'https://res.cloudinary.com/nube-ficticia/image/upload/nuevo.webp' }
    return { data: { user } }
  }],
  ['GET', '/users', 'organizador', ({ state, query }) => {
    const term = (query.get('search') || '').toLowerCase()
    const role = query.get('role')
    const users = state.users.filter(item => (!role || item.role === role)
      && `${item.name} ${item.email}`.toLowerCase().includes(term))
    return { data: { users, total: users.length, page: 1, limit: 20 } }
  }],
  ['PATCH', '/users/:id', 'organizador', ({ state, user, id, body }) => {
    if (id === user.id && 'role' in body) fail(403, 'No puedes cambiar tu propio rol')
    const target = state.users.find(item => item.id === id)
    return { message: 'Usuario actualizado.', data: { user: Object.assign(target, body) } }
  }],
  ['GET', '/events', null, ({ state }) => ({ data: { events: state.events.filter(item => item.status === 'active') } })],
  ['GET', '/events/mine', 'organizador', ({ state }) => ({ data: { events: state.events } })],
  ['POST', '/events', 'organizador', ({ state, body }) => {
    const event = { ...body, registeredCount: 0, status: 'active' }
    state.events.push({ _id: 'ev-4', ...event })
    return { status: 201, data: { id: 'ev-4', ...event } }
  }],
  ['GET', '/events/:id', null, ({ state, id }) => ({ data: byId(state.events, id) })],
  ['PATCH', '/events/:id', 'organizador', ({ state, id, body }) => ({ data: Object.assign(byId(state.events, id), body) })],
  ['PATCH', '/events/:id/cancel', 'organizador', ({ state, id }) => ({
    data: Object.assign(byId(state.events, id), { status: 'cancelled' }),
  })],
  ['GET', '/events/:id/participants', 'organizador', ({ state, id }) => ({
    data: {
      participants: state.registrations.filter(item => item.event === id && item.status === 'active').map(item => ({
        id: item.id, category: item.category,
        participant: { id: item.user, name: state.users.find(user => user.id === item.user).name },
      })),
    },
  })],
  ['GET', '/events/:id/ranking', null, ({ state, id }) => {
    const ranking = state.results.filter(item => item.eventId === id).sort((a, b) => a.timeMs - b.timeMs)
      .map((item, index) => {
        const { user } = state.registrations.find(row => row.id === item.registrationId)
        const { name } = state.users.find(row => row.id === user)
        return { rank: index + 1, registrationId: item.registrationId, timeMs: item.timeMs, participant: { name } }
      })
    return { data: { total: ranking.length, ranking, podium: ranking.slice(0, 3) } }
  }],
  ['GET', '/categories', null, ({ state, query }) => ({
    data: state.categories.filter(item => !query.get('status') || item.status === query.get('status')),
  })],
  ['POST', '/categories', 'organizador', ({ state, body }) => {
    if (state.categories.some(item => item.name.toLowerCase() === body.name.toLowerCase())) {
      fail(409, 'Ya existe una categoria con ese nombre')
    }
    const category = { _id: 'cat-3', description: '', status: 'active', ...body }
    state.categories.push(category)
    return { status: 201, data: category }
  }],
  ['PATCH', '/categories/:id', 'organizador', ({ state, id, body }) => ({ data: Object.assign(byId(state.categories, id), body) })],
  ['PATCH', '/categories/:id/deactivate', 'organizador', ({ state, id }) => ({
    data: Object.assign(byId(state.categories, id), { status: 'inactive' }),
  })],
  ['POST', '/registrations', 'corredor', ({ state, user, body }) => {
    const mine = item => item.event === body.eventId && item.user === user.id && item.status === 'active'
    if (state.registrations.some(mine)) fail(409, 'El participante ya tiene una inscripcion activa en este evento')
    const registration = { id: 'reg-9', event: body.eventId, category: body.categoryId, user: user.id, status: 'active' }
    state.registrations.push(registration)
    return { status: 201, data: registration }
  }],
  ['DELETE', '/registrations/:id', 'corredor', ({ state, id }) => ({
    data: Object.assign(state.registrations.find(item => item.id === id), { status: 'cancelled' }),
  })],
  ['POST', '/results', 'organizador', ({ state, body }) => {
    state.results.push(body)
    return { status: 201, data: body }
  }],
]

function findRoute(method, path) {
  for (const [verb, pattern, role, handler] of routes) {
    const match = verb === method && path.match(new RegExp(`^${pattern.replace(':id', '([^/]+)')}$`))
    if (match) return { role, handler, id: match[1] }
  }
  return null
}

async function startApi() {
  const state = initialState()

  function respond(req, path, query, raw) {
    const type = req.headers['content-type'] || ''
    const body = type.includes('application/json') && raw.length ? JSON.parse(raw) : undefined
    const token = req.headers.authorization
    state.requests.push({ method: req.method, path, query, token, type, body, size: raw.length })

    const route = findRoute(req.method, path)
    if (!route) {
      state.unknown.push(`${req.method} ${path}`)
      fail(404, 'Ruta no encontrada')
    }
    const user = state.users.find(item => token === `Bearer jwt-${item.id}` && item.active)
    if (route.role && !user) fail(401, 'Autenticación requerida')
    if (route.role && route.role !== '*' && user.role !== route.role) fail(403, 'No tienes permisos para realizar esta operación')
    return route.handler({ state, user, id: route.id, body, query })
  }

  const server = http.createServer(async (req, res) => {
    // jsdom aplica CORS: la página de prueba y este servidor son orígenes distintos.
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE')
    if (req.method === 'OPTIONS') return res.writeHead(204).end()

    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const url = new URL(req.url, 'http://local')
    const path = url.pathname.replace('/api/v1', '')

    // Fallos que cada prueba provoca: espera, corte, página HTML o error de la API.
    const failure = state.failures[`${req.method} ${path}`]
    if (failure?.wait) await failure.wait
    if (failure?.cut) return req.socket.destroy()
    if (failure?.html) return res.writeHead(failure.status, { 'Content-Type': 'text/html' }).end(failure.html)

    let reply
    try {
      if (failure?.status) fail(failure.status, failure.message)
      reply = { status: 200, ...respond(req, path, url.searchParams, Buffer.concat(chunks)) }
    } catch (error) {
      reply = { status: error.status || 500, message: error.message }
    }
    const { status, ...payload } = reply
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(payload))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))

  return {
    state,
    url: `http://127.0.0.1:${server.address().port}/api/v1`,
    sent: (method, path) => state.requests.filter(item => item.method === method && item.path === path),
    stop: () => {
      server.closeAllConnections()
      return new Promise(resolve => server.close(resolve))
    },
  }
}

module.exports = { startApi }
