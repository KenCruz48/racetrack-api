import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { api, sessionKey } from '../api/axiosClient'
import { AuthProvider } from '../store/useAuth'

// RACE-68: sección Usuarios y roles del panel. Un adaptador de Axios simula la
// API en memoria (filtros, paginación y validaciones como el backend), así se
// ejecutan los interceptores reales (JWT, 401 y sincronización ante 403).

const organizer = { id: 'u-org', name: 'Olga Organizadora', email: 'olga@racetrack.demo.invalid', role: 'organizador', avatar: null, active: true }
const runner = { id: 'u-run', name: 'Rita Corredora', email: 'rita@racetrack.demo.invalid', role: 'corredor', avatar: null, active: true }
const second = { id: 'u-sec', name: 'Bruno Organizador', email: 'bruno@racetrack.demo.invalid', role: 'organizador', avatar: null, active: true }
const inactive = { id: 'u-off', name: 'Inés Inactiva', email: 'ines@racetrack.demo.invalid', role: 'corredor', avatar: null, active: false }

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

function server({ people = [organizer, runner, second, inactive], tokens = { 'jwt-org': 'u-org', 'jwt-run': 'u-run' } } = {}) {
  const state = { people: people.map((person) => ({ ...person })), requests: [], overrides: [] }
  const find = (id) => state.people.find((person) => person.id === id)

  api.defaults.adapter = async (config) => {
    const method = config.method.toUpperCase()
    const url = config.url
    const body = config.data ? JSON.parse(config.data) : undefined
    const token = config.headers.get?.('Authorization')?.replace('Bearer ', '')
    state.requests.push({ method, url, body, token })
    const ok = (data, message) => ({ data: { status: 'success', message, data }, status: 200, statusText: 'OK', headers: {}, config })

    for (const override of state.overrides) {
      if (override.method === method && override.match(url)) {
        if (override.once) state.overrides.splice(state.overrides.indexOf(override), 1)
        const outcome = await override.handle({ config, body })
        if (outcome !== undefined) return outcome
      }
    }

    const me = find(tokens[token])
    if (method === 'POST' && url === '/users/login') {
      const entry = Object.entries(tokens).find(([, id]) => find(id).email === body.email)
      return entry ? ok({ token: entry[0], user: { ...find(entry[1]) } }) : fail(config, 401, 'Credenciales invalidas')
    }
    if (url === '/users/me') return me ? ok({ user: { ...me } }) : fail(config, 401, 'Credenciales invalidas')
    if (!me) return fail(config, 401, 'Credenciales invalidas')
    if (url.startsWith('/events/mine')) return ok({ events: [], page: 1, limit: 100 })
    if (url.startsWith('/categories')) return ok([])
    if (url.startsWith('/users')) {
      if (me.role !== 'organizador') return fail(config, 403, 'No tienes permisos para realizar esta operación')
      if (method === 'GET') {
        const params = new URL(url, 'http://local').searchParams
        const page = Number(params.get('page') || 1)
        const limit = Number(params.get('limit') || 20)
        const term = (params.get('search') || '').toLowerCase()
        const filtered = state.people
          .filter((person) => !params.get('role') || person.role === params.get('role'))
          .filter((person) => !term || `${person.name} ${person.email}`.toLowerCase().includes(term))
          .sort((a, b) => a.name.localeCompare(b.name))
        return ok({ users: filtered.slice((page - 1) * limit, page * limit), page, limit, total: filtered.length })
      }
      const target = find(url.split('/')[2])
      if (!target) return fail(config, 404, 'Usuario no encontrado')
      if (body.name !== undefined && (body.name.trim().length < 2 || body.name.trim().length > 100)) return fail(config, 400, 'El nombre debe tener entre 2 y 100 caracteres')
      if (target.id === me.id && 'role' in body) return fail(config, 403, 'No puedes cambiar tu propio rol')
      Object.assign(target, body)
      return ok({ user: { ...target } }, 'role' in body ? 'Usuario actualizado. Sus permisos cambian desde su próxima solicitud.' : 'Usuario actualizado correctamente')
    }
    return fail(config, 404, 'Ruta no encontrada')
  }

  state.on = (method, match, handle, once = true) => state.overrides.push({ method, match: typeof match === 'string' ? (url) => url === match : match, handle, once })
  state.calls = (method, prefix) => state.requests.filter((request) => request.method === method && request.url.startsWith(prefix))
  return state
}

function visit(token = 'jwt-org', path = '/organizacion') {
  if (token) sessionStorage.setItem(sessionKey, token)
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>)
}

const usersTable = async () => within(await screen.findByRole('table', { name: 'Usuarios de RaceTrack' }))
const usersSection = () => within(screen.getByRole('region', { name: 'Usuarios y roles' }))
const dialog = () => within(screen.getByRole('dialog'))
async function openEdit(name) {
  const table = await usersTable()
  const button = table.getByRole('button', { name: `Editar usuario ${name}` })
  button.focus()
  fireEvent.click(button)
  return dialog()
}

beforeEach(() => sessionStorage.clear())
afterEach(() => {
  cleanup()
  sessionStorage.clear()
  delete api.defaults.adapter
})

describe('RACE-68 - listado de usuarios', () => {
  it('muestra la sección al organizador con los datos de la API', async () => {
    const backend = server()
    visit()
    const table = await usersTable()
    expect(backend.calls('GET', '/users?')[0].url).toBe('/users?limit=20&page=1')
    const rita = within(table.getByText('Rita Corredora').closest('tr'))
    expect(rita.getByText('rita@racetrack.demo.invalid')).toBeTruthy()
    expect(rita.getByText('Corredor')).toBeTruthy()
    expect(rita.getByText('RC')).toBeTruthy()
    expect(within(table.getByText('Olga Organizadora').closest('tr')).getByText('Tu cuenta')).toBeTruthy()
    expect(screen.getByText('4 usuarios')).toBeTruthy()
    // Cuenta inactiva: sin acción de edición.
    const ines = within(table.getByText('Inés Inactiva').closest('tr'))
    expect(ines.getByText('Inactiva')).toBeTruthy()
    expect(ines.queryByRole('button')).toBeNull()
  })

  it('no está disponible para el corredor ni consulta la API de usuarios', async () => {
    const backend = server()
    visit('jwt-run')
    expect(await screen.findByRole('heading', { name: 'Acceso no autorizado' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Usuarios y roles' })).toBeNull()
    expect(backend.calls('GET', '/users?')).toHaveLength(0)
  })

  it('muestra el estado de carga y luego el listado', async () => {
    const backend = server()
    const gate = deferred()
    backend.on('GET', (url) => url.startsWith('/users?'), async () => { await gate.promise })
    visit()
    expect(await screen.findByText('Cargando usuarios…')).toBeTruthy()
    gate.resolve()
    expect((await usersTable()).getByText('Rita Corredora')).toBeTruthy()
    expect(screen.queryByText('Cargando usuarios…')).toBeNull()
  })

  it('informa un error recuperable y permite reintentar', async () => {
    const backend = server()
    backend.on('GET', (url) => url.startsWith('/users?'), ({ config }) => fail(config))
    visit()
    expect((await screen.findByRole('alert')).textContent).toBe('No pudimos conectar con RaceTrack. Intenta nuevamente.')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar usuarios' }))
    expect((await usersTable()).getByText('Rita Corredora')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Panel de organización' })).toBeTruthy()
  })

  it('busca en el servidor y muestra el estado vacío', async () => {
    const backend = server()
    visit()
    await usersTable()
    fireEvent.change(screen.getByLabelText('Buscar por nombre o correo'), { target: { value: '  rita ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }))
    await waitFor(() => expect(backend.calls('GET', '/users?').at(-1).url).toBe('/users?limit=20&page=1&search=rita'))
    const table = await usersTable()
    await waitFor(() => expect(table.queryByText('Olga Organizadora')).toBeNull())
    expect(table.getByText('Rita Corredora')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Buscar por nombre o correo'), { target: { value: 'nadie' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(await screen.findByText('Ningún usuario coincide con la búsqueda.')).toBeTruthy()
  })

  it('filtra por rol en el servidor', async () => {
    const backend = server()
    visit()
    await usersTable()
    fireEvent.change(screen.getByLabelText('Rol'), { target: { value: 'organizador' } })
    await waitFor(() => expect(backend.calls('GET', '/users?').at(-1).url).toBe('/users?limit=20&page=1&role=organizador'))
    const table = await usersTable()
    await waitFor(() => expect(table.queryByText('Rita Corredora')).toBeNull())
    expect(table.getByText('Bruno Organizador')).toBeTruthy()
    expect(screen.getByText('2 usuarios')).toBeTruthy()
  })

  it('pagina con la API', async () => {
    const many = Array.from({ length: 23 }, (_, index) => ({
      id: `u-${String(index).padStart(2, '0')}`, name: `Corredor ${String(index).padStart(2, '0')}`, email: `c${index}@racetrack.demo.invalid`, role: 'corredor', avatar: null, active: true,
    }))
    const backend = server({ people: [organizer, ...many] })
    visit()
    await usersTable()
    expect(screen.getByText('Página 1 de 2')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Anterior' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(await screen.findByText('Página 2 de 2')).toBeTruthy()
    expect(backend.calls('GET', '/users?').at(-1).url).toBe('/users?limit=20&page=2')
    const table = await usersTable()
    await waitFor(() => expect(table.getByText('Olga Organizadora')).toBeTruthy())
    expect(screen.getByRole('button', { name: 'Siguiente' }).disabled).toBe(true)
  })

  it('ignora una respuesta tardía de un filtro anterior', async () => {
    const backend = server()
    const gate = deferred()
    backend.on('GET', '/users?limit=20&page=1', async ({ config }) => {
      await gate.promise
      return { data: { status: 'success', data: { users: [runner], page: 1, limit: 20, total: 1 } }, status: 200, statusText: 'OK', headers: {}, config }
    })
    visit()
    await screen.findByText('Cargando usuarios…')
    fireEvent.change(screen.getByLabelText('Rol'), { target: { value: 'organizador' } })
    const table = await usersTable()
    expect(table.getByText('Bruno Organizador')).toBeTruthy()
    gate.resolve()
    await new Promise((done) => setTimeout(done, 20))
    expect(table.queryByText('Rita Corredora')).toBeNull()
  })
})

describe('RACE-68 - modal de edición', () => {
  it('abre el modal con los datos actuales y lo cierra devolviendo el foco', async () => {
    const backend = server()
    visit()
    const modal = await openEdit('Rita Corredora')
    expect(screen.getByRole('dialog', { name: 'Editar Rita Corredora' })).toBeTruthy()
    expect(modal.getByLabelText('Nombre').value).toBe('Rita Corredora')
    expect(modal.getByLabelText('Rol').value).toBe('corredor')
    expect(modal.getByText(/rita@racetrack.demo.invalid · Rol actual: Corredor/)).toBeTruthy()
    expect(document.activeElement).toBe(modal.getByLabelText('Nombre'))

    fireEvent.click(modal.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Editar usuario Rita Corredora' }))

    // Escape también cierra cuando no hay una petición en curso.
    fireEvent.keyDown((await openEdit('Rita Corredora')).getByLabelText('Nombre'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(backend.calls('PATCH', '/users/')).toHaveLength(0)
  })

  it('valida nombre y rol sin enviar la petición', async () => {
    const backend = server()
    visit()
    const modal = await openEdit('Rita Corredora')
    fireEvent.change(modal.getByLabelText('Nombre'), { target: { value: ' A ' } })
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))
    expect(modal.getByText('El nombre debe tener entre 2 y 100 caracteres.')).toBeTruthy()
    expect(modal.getByLabelText('Nombre').getAttribute('aria-invalid')).toBe('true')

    fireEvent.change(modal.getByLabelText('Nombre'), { target: { value: 'Rita Corredora' } })
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))
    expect(modal.getByRole('alert').textContent).toBe('No hay cambios para guardar.')

    // Un valor manipulado en el selector no es un rol válido.
    const select = modal.getByLabelText('Rol')
    const forged = document.createElement('option')
    forged.value = 'admin'
    select.appendChild(forged)
    fireEvent.change(select, { target: { value: 'admin' } })
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))
    expect(modal.getByText('Selecciona un rol válido.')).toBeTruthy()
    expect(backend.calls('PATCH', '/users/')).toHaveLength(0)
  })

  it('guarda solo el nombre modificado, actualiza la fila y recarga el listado', async () => {
    const backend = server()
    visit()
    const modal = await openEdit('Rita Corredora')
    const listCalls = backend.calls('GET', '/users?').length
    fireEvent.change(modal.getByLabelText('Nombre'), { target: { value: '  Rita Renombrada ' } })
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(backend.calls('PATCH', '/users/u-run')[0].body).toEqual({ name: 'Rita Renombrada' })
    expect((await screen.findByText(/Usuario actualizado correctamente Rita Renombrada: Corredor/)).id).toBe('users-status')
    const table = await usersTable()
    expect(table.getByText('Rita Renombrada')).toBeTruthy()
    await waitFor(() => expect(backend.calls('GET', '/users?').length).toBe(listCalls + 1))
  })

  it('pide confirmación explícita antes de cambiar el rol y permite volver', async () => {
    const backend = server()
    visit()
    let modal = await openEdit('Rita Corredora')
    fireEvent.change(modal.getByLabelText('Rol'), { target: { value: 'organizador' } })
    expect(modal.getByText(/Organizador: accede al panel de organización/)).toBeTruthy()
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))

    const confirm = within(screen.getByRole('dialog', { name: '¿Confirmas el cambio de rol?' }))
    expect(confirm.getByText('Modificar el rol cambia los permisos del usuario.')).toBeTruthy()
    expect(confirm.getByText(/pasará de/).textContent).toBe('Rita Corredora pasará de Corredor a Organizador.')
    expect(backend.calls('PATCH', '/users/')).toHaveLength(0)

    // Volver conserva los datos ingresados.
    fireEvent.click(confirm.getByRole('button', { name: 'Volver' }))
    modal = dialog()
    expect(modal.getByLabelText('Rol').value).toBe('organizador')
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))
    fireEvent.click(dialog().getByRole('button', { name: 'Sí, cambiar rol' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(backend.calls('PATCH', '/users/u-run')[0].body).toEqual({ role: 'organizador' })
    expect((await screen.findByText(/Sus permisos cambian desde su próxima solicitud. Rita Corredora: Organizador/)).id).toBe('users-status')
    expect(within((await usersTable()).getByText('Rita Corredora').closest('tr')).getByText('Organizador')).toBeTruthy()
  })

  it('cancelar el cambio no envía nada', async () => {
    const backend = server()
    visit()
    const modal = await openEdit('Bruno Organizador')
    fireEvent.change(modal.getByLabelText('Rol'), { target: { value: 'corredor' } })
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))
    fireEvent.keyDown(dialog().getByRole('button', { name: 'Volver' }), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(backend.calls('PATCH', '/users/')).toHaveLength(0)
    expect(within((await usersTable()).getByText('Bruno Organizador').closest('tr')).getByText('Organizador')).toBeTruthy()
  })

  it('muestra los errores 400 y 409 sin cerrar el modal ni perder los datos', async () => {
    const backend = server()
    backend.on('PATCH', '/users/u-run', ({ config }) => fail(config, 400, 'Solo se pueden modificar el nombre y el rol'))
    visit()
    const modal = await openEdit('Rita Corredora')
    fireEvent.change(modal.getByLabelText('Nombre'), { target: { value: 'Rita Nueva' } })
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))
    expect((await modal.findByRole('alert')).textContent).toBe('Solo se pueden modificar el nombre y el rol')
    expect(modal.getByLabelText('Nombre').value).toBe('Rita Nueva')

    backend.on('PATCH', '/users/u-run', ({ config }) => fail(config, 409, 'La cuenta está inactiva y no se puede modificar desde la administración'))
    fireEvent.change(modal.getByLabelText('Rol'), { target: { value: 'organizador' } })
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))
    fireEvent.click(dialog().getByRole('button', { name: 'Sí, cambiar rol' }))
    expect((await dialog().findByRole('alert')).textContent).toBe('La cuenta está inactiva y no se puede modificar desde la administración')
    expect(dialog().getByLabelText('Rol').value).toBe('organizador')

    backend.on('PATCH', '/users/u-run', ({ config }) => fail(config, 500, 'Error interno del servidor'))
    fireEvent.click(dialog().getByRole('button', { name: 'Guardar' }))
    fireEvent.click(dialog().getByRole('button', { name: 'Sí, cambiar rol' }))
    expect((await dialog().findByRole('alert')).textContent).toMatch(/error interno.*intenta nuevamente/)

    // El panel sigue operativo tras cerrar el modal.
    fireEvent.click(dialog().getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Editar usuario Rita Corredora' })).toBeTruthy()
    expect(document.body.style.overflow).toBe('')
  })

  it('evita el doble envío y bloquea Escape mientras guarda', async () => {
    const backend = server()
    const gate = deferred()
    backend.on('PATCH', '/users/u-run', async () => { await gate.promise })
    visit()
    const modal = await openEdit('Rita Corredora')
    fireEvent.change(modal.getByLabelText('Nombre'), { target: { value: 'Rita Doble' } })
    const form = modal.getByLabelText('Nombre').closest('form')
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(modal.getByRole('button', { name: 'Guardando…' }).disabled).toBe(true)
    fireEvent.keyDown(modal.getByLabelText('Nombre'), { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBeTruthy()
    gate.resolve()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(backend.calls('PATCH', '/users/')).toHaveLength(1)
  })

  it('separa un fallo al recargar de la operación ya guardada', async () => {
    const backend = server()
    visit()
    const modal = await openEdit('Rita Corredora')
    backend.on('GET', (url) => url.startsWith('/users?'), ({ config }) => fail(config, 500, 'Error interno del servidor'))
    fireEvent.change(modal.getByLabelText('Nombre'), { target: { value: 'Rita Guardada' } })
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))
    expect((await screen.findByText(/Los cambios se guardaron, pero no pudimos actualizar el listado de usuarios/))).toBeTruthy()
    expect((await usersTable()).getByText('Rita Guardada')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar usuarios' }))
    await waitFor(() => expect(screen.queryByText(/no pudimos actualizar el listado de usuarios/)).toBeNull())
  })

  it('no permite cambiar el propio rol y sincroniza el propio nombre', async () => {
    const backend = server()
    visit()
    const modal = await openEdit('Olga Organizadora')
    expect(modal.getByLabelText('Rol').disabled).toBe(true)
    expect(modal.getByText(/No puedes cambiar tu propio rol/)).toBeTruthy()
    fireEvent.change(modal.getByLabelText('Nombre'), { target: { value: 'Olga Jefa' } })
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(backend.calls('PATCH', '/users/u-org')[0].body).toEqual({ name: 'Olga Jefa' })
    expect(screen.getByText('Olga Jefa', { selector: '.admin-account strong' })).toBeTruthy()
  })
})

describe('RACE-68 - sesión y permisos', () => {
  it('un 403 conserva la sesión y actualiza los permisos del usuario autenticado', async () => {
    const backend = server()
    visit()
    const modal = await openEdit('Rita Corredora')
    // Otro organizador revocó a Olga mientras tenía el panel abierto.
    backend.people.find((person) => person.id === 'u-org').role = 'corredor'
    fireEvent.change(modal.getByLabelText('Nombre'), { target: { value: 'Rita Intento' } })
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('heading', { name: 'Acceso no autorizado' })).toBeTruthy()
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-org')
    expect(backend.calls('GET', '/users/me').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByRole('link', { name: 'Panel de organización' })).toBeNull()
  })

  it('un 401 cierra la sesión', async () => {
    const backend = server()
    visit()
    const modal = await openEdit('Rita Corredora')
    backend.on('PATCH', '/users/u-run', ({ config }) => fail(config, 401, 'Credenciales invalidas'))
    fireEvent.change(modal.getByLabelText('Nombre'), { target: { value: 'Rita Expirada' } })
    fireEvent.click(modal.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeTruthy()
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
  })

  it('una promoción se refleja en el menú del usuario promovido al recargar', async () => {
    const backend = server()
    backend.people.find((person) => person.id === 'u-run').role = 'organizador'
    visit('jwt-run')
    expect((await usersTable()).getByText('Rita Corredora')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Panel de organización' })).toBeTruthy()
  })

  it('permite llegar a la sección con el teclado desde la navegación del panel', async () => {
    server()
    visit()
    await usersTable()
    const link = screen.getByRole('link', { name: 'Usuarios y roles' })
    fireEvent.click(link)
    expect(document.activeElement).toBe(usersSection().getByRole('heading', { name: 'Usuarios y roles' }))
  })
})
