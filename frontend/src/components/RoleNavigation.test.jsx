import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { api, sessionKey } from '../api/axiosClient'
import { AuthProvider } from '../store/useAuth'

const runner = { id: 'corredor-1', name: 'Carla Corredora', email: 'carla@racetrack.demo.invalid', role: 'corredor', avatar: null }
const organizer = {
  id: 'organizador-1', name: 'Oscar Organizador', email: 'oscar@racetrack.demo.invalid', role: 'organizador',
  avatar: { url: 'https://res.cloudinary.com/racetrack-prueba/image/upload/v1/racetrack/avatars/o/a.webp' },
}
const ownEvents = [{ _id: 'evento-1', name: 'Carrera Nocturna 5K', date: '2030-05-10T12:00:00.000Z', status: 'active', registeredCount: 3, capacity: 50 }]

function deferred() {
  let resolve
  let reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

// Respuestas simuladas por URL; /users/me usa el usuario de la sesión.
function mockApi(user, overrides = {}) {
  return vi.spyOn(api, 'get').mockImplementation((url) => {
    if (url in overrides) return overrides[url]()
    if (url === '/users/me') return Promise.resolve({ data: { data: { user } } })
    if (url.startsWith('/events/mine')) return Promise.resolve({ data: { data: { events: ownEvents } } })
    if (url.startsWith('/events')) return Promise.resolve({ data: { data: { events: [] } } })
    if (url.startsWith('/categories')) return Promise.resolve({ data: { data: [] } })
    return Promise.resolve({ data: { data: {} } })
  })
}

function visit(path, user) {
  if (user) sessionStorage.setItem(sessionKey, 'jwt-de-prueba')
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>)
}

const menu = () => within(screen.getByRole('navigation', { name: 'Principal' }))

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.restoreAllMocks()
})

describe('RACE-66 - Menú por rol', () => {
  it('muestra Carreras, Iniciar sesión y Registrarse al visitante', async () => {
    mockApi(null)
    visit('/')
    expect(menu().getByRole('link', { name: 'Carreras' })).toBeTruthy()
    expect(menu().getByRole('link', { name: 'Iniciar sesión' })).toBeTruthy()
    expect(menu().getByRole('link', { name: 'Registrarse' })).toBeTruthy()
    expect(menu().queryByRole('link', { name: 'Mi perfil' })).toBeNull()
    expect(menu().queryByRole('button', { name: 'Cerrar sesión' })).toBeNull()
  })

  it('muestra al corredor sus inscripciones, perfil con avatar, rol y cierre de sesión', async () => {
    mockApi(runner)
    visit('/mi-cuenta', runner)
    await screen.findByRole('heading', { name: 'Mi cuenta' })
    expect(menu().getByRole('link', { name: 'Mis inscripciones' }).getAttribute('href')).toBe('/mi-cuenta')
    const profile = menu().getByRole('link', { name: 'Mi perfil' })
    expect(profile.querySelector('.avatar-initials').textContent).toBe('CC')
    expect(menu().getByText('Corredor')).toBeTruthy()
    expect(menu().queryByRole('link', { name: 'Panel de organización' })).toBeNull()
    expect(menu().getByRole('button', { name: 'Cerrar sesión' })).toBeTruthy()
  })

  it('muestra al organizador su panel, avatar con imagen y sin inscripciones', async () => {
    mockApi(organizer)
    visit('/organizacion', organizer)
    await screen.findByRole('heading', { name: 'Panel de organización' })
    expect(menu().getByRole('link', { name: 'Panel de organización' }).getAttribute('href')).toBe('/organizacion')
    expect(menu().getByRole('link', { name: 'Mi perfil' }).querySelector('img').getAttribute('src')).toBe(organizer.avatar.url)
    expect(menu().getByText('Organizador')).toBeTruthy()
    expect(menu().queryByRole('link', { name: 'Mis inscripciones' })).toBeNull()
    expect(await screen.findByText('Carrera Nocturna 5K')).toBeTruthy()
    expect(screen.getByText('3 / 50')).toBeTruthy()
  })

  it('cierra la sesión y actualiza el menú', async () => {
    mockApi(runner)
    visit('/mi-perfil', runner)
    await screen.findByRole('heading', { name: 'Mi perfil' })
    fireEvent.click(menu().getByRole('button', { name: 'Cerrar sesión' }))
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeTruthy()
    expect(menu().getByRole('link', { name: 'Iniciar sesión' })).toBeTruthy()
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
    // Un cierre voluntario no se presenta como sesión expirada.
    expect(screen.queryByText(/Tu sesión expiró/)).toBeNull()
  })

  it('actualiza el menú tras iniciar sesión según el rol y redirige a su inicio', async () => {
    mockApi(organizer)
    vi.spyOn(api, 'post').mockResolvedValue({ data: { data: { token: 'jwt-organizador', user: organizer } } })
    visit('/ingresar')
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: organizer.email } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave-de-prueba' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }))
    expect(await screen.findByRole('heading', { name: 'Panel de organización' })).toBeTruthy()
    expect(menu().getByRole('link', { name: 'Panel de organización' })).toBeTruthy()
  })

  it('el menú móvil expone aria-expanded y se cierra con Escape devolviendo el foco', async () => {
    mockApi(runner)
    visit('/mi-perfil', runner)
    await screen.findByRole('heading', { name: 'Mi perfil' })
    const toggle = screen.getByRole('button', { name: 'Menú' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(toggle.getAttribute('aria-controls')).toBe('main-menu')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById('main-menu').className).toContain('open')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(toggle)
    // Navegar también cierra el menú.
    fireEvent.click(toggle)
    fireEvent.click(menu().getByRole('link', { name: 'Mis inscripciones' }))
    expect(await screen.findByRole('heading', { name: 'Mi cuenta' })).toBeTruthy()
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
  })
})

describe('RACE-66 - Rutas protegidas por rol', () => {
  it('redirige al visitante al login y vuelve a la ruta solicitada si su rol lo permite', async () => {
    mockApi(organizer)
    vi.spyOn(api, 'post').mockResolvedValue({ data: { data: { token: 'jwt-organizador', user: organizer } } })
    visit('/mi-perfil')
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: organizer.email } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }))
    expect(await screen.findByRole('heading', { name: 'Mi perfil' })).toBeTruthy()
  })

  it('tras el login no envía al corredor a una ruta de organizador', async () => {
    mockApi(runner)
    vi.spyOn(api, 'post').mockResolvedValue({ data: { data: { token: 'jwt-corredor', user: runner } } })
    visit('/organizacion')
    await screen.findByRole('heading', { name: 'Iniciar sesión' })
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: runner.email } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }))
    expect(await screen.findByRole('heading', { name: 'Mi cuenta' })).toBeTruthy()
  })

  it('niega al corredor el panel de organización sin cerrar su sesión', async () => {
    const get = mockApi(runner)
    visit('/organizacion', runner)
    expect(await screen.findByRole('heading', { name: 'Acceso no autorizado' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ir a mi inicio' }).getAttribute('href')).toBe('/mi-cuenta')
    expect(get).not.toHaveBeenCalledWith(expect.stringContaining('/events/mine'), expect.anything())
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-de-prueba')
    expect(menu().getByRole('button', { name: 'Cerrar sesión' })).toBeTruthy()
  })

  it('niega al organizador la vista de inscripciones del corredor', async () => {
    mockApi(organizer)
    visit('/mi-cuenta', organizer)
    expect(await screen.findByRole('heading', { name: 'Acceso no autorizado' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ir a mi inicio' }).getAttribute('href')).toBe('/organizacion')
  })

  it('trata un rol desconocido como corredor (sin acceso de organizador)', async () => {
    mockApi({ ...runner, role: 'admin' })
    visit('/organizacion', runner)
    expect(await screen.findByRole('heading', { name: 'Acceso no autorizado' })).toBeTruthy()
  })

  it('muestra el estado de validación y permite reintentar tras un error de conexión', async () => {
    const restore = deferred()
    let calls = 0
    mockApi(organizer, {
      '/users/me': () => (++calls === 1 ? Promise.reject(new Error('Sin conexión')) : restore.promise),
    })
    visit('/organizacion', organizer)
    expect(screen.getByRole('status').textContent).toBe('Validando sesión…')
    expect((await screen.findByRole('alert')).textContent).toBe('No pudimos validar tu sesión.')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(screen.getByRole('status').textContent).toBe('Validando sesión…')
    await act(async () => { restore.resolve({ data: { data: { user: organizer } } }) })
    expect(await screen.findByRole('heading', { name: 'Panel de organización' })).toBeTruthy()
  })

  it('restaura la sesión al recargar con el rol vigente del servidor', async () => {
    // El servidor es la fuente del rol: aunque el usuario hubiera sido corredor, /users/me manda.
    mockApi(organizer)
    visit('/organizacion', runner)
    expect(await screen.findByRole('heading', { name: 'Panel de organización' })).toBeTruthy()
  })

  it('informa una sesión expirada al restaurar (HTTP 401)', async () => {
    mockApi(runner, { '/users/me': () => Promise.reject({ response: { status: 401 } }) })
    visit('/mi-perfil', runner)
    expect(await screen.findByText('Tu sesión expiró o ya no es válida. Inicia sesión nuevamente.')).toBeTruthy()
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
  })

  it('una ruta inexistente muestra la página 404 sin redirecciones', async () => {
    mockApi(null)
    visit('/no-existe')
    expect(await screen.findByRole('heading', { name: 'Página no encontrada' })).toBeTruthy()
  })
})

describe('RACE-66 - Panel del organizador: carga, error y 403', () => {
  it('muestra el estado de carga y luego las carreras', async () => {
    const pending = deferred()
    mockApi(organizer, { '/events/mine?limit=100': () => pending.promise })
    visit('/organizacion', organizer)
    expect(await screen.findByText('Cargando tus carreras…')).toBeTruthy()
    await act(async () => { pending.resolve({ data: { data: { events: [] } } }) })
    expect(await screen.findByText('Todavía no tienes carreras registradas.')).toBeTruthy()
  })

  it('un 403 del servidor muestra el error y conserva la sesión; permite reintentar', async () => {
    let calls = 0
    const original = api.get.bind(api)
    mockApi(organizer, {
      '/events/mine?limit=100': () => (++calls === 1
        ? original('/events/mine?limit=100', {
          adapter: async (config) => {
            throw Object.assign(new Error('HTTP 403'), { config, response: { status: 403, data: { message: 'No tienes permisos para realizar esta operación' } } })
          },
        })
        : Promise.resolve({ data: { data: { events: ownEvents } } })),
    })
    visit('/organizacion', organizer)
    expect((await screen.findByRole('alert')).textContent).toBe('No tienes permisos para realizar esta operación')
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-de-prueba')
    expect(menu().getByRole('button', { name: 'Cerrar sesión' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Carrera Nocturna 5K')).toBeTruthy()
  })

  it('un 401 durante la navegación cierra la sesión e informa la expiración', async () => {
    const original = api.get.bind(api)
    mockApi(organizer, {
      '/events/mine?limit=100': () => original('/events/mine?limit=100', {
        adapter: async (config) => {
          throw Object.assign(new Error('HTTP 401'), { config, response: { status: 401, data: { message: 'Credenciales invalidas' } } })
        },
      }),
    })
    visit('/organizacion', organizer)
    expect(await screen.findByText('Tu sesión expiró o ya no es válida. Inicia sesión nuevamente.')).toBeTruthy()
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
    expect(menu().getByRole('link', { name: 'Iniciar sesión' })).toBeTruthy()
  })
})
