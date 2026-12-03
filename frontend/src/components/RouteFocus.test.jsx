import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { api, errorMessage, sessionKey } from '../api/axiosClient'
import { AuthProvider } from '../store/useAuth'
import Modal from './admin/Modal'

const runner = { id: 'c-1', name: 'Carla Corredora', email: 'carla@racetrack.demo.invalid', role: 'corredor', avatar: null }
const organizer = { ...runner, id: 'o-1', name: 'Oscar Organizador', role: 'organizador' }
const race = { _id: 'e-1', name: 'Carrera Abierta', date: '2099-01-01T12:00:00.000Z', location: 'Parque', distance: 5, status: 'active', registeredCount: 0, capacity: 10 }

function visit(path, user) {
  vi.spyOn(api, 'get').mockImplementation((url) => Promise.resolve({
    data: { data: url === '/users/me' ? { user } : url.startsWith('/events') ? { events: [race] } : [] },
  }))
  if (user) sessionStorage.setItem(sessionKey, 'jwt-de-prueba')
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>)
}

const menu = () => within(screen.getByRole('navigation', { name: 'Principal' }))

beforeEach(() => { document.title = '' })
afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks() })

describe('RACE-71 - Navegación accesible', () => {
  it('actualiza el título y lleva el foco al contenido al cambiar de página', async () => {
    visit('/')
    await screen.findByText('Carrera Abierta')
    expect(document.title).toBe('Carreras e inscripciones | RaceTrack')
    expect(document.activeElement).toBe(document.body)

    fireEvent.click(menu().getByRole('link', { name: 'Registrarse' }))
    expect(await screen.findByRole('heading', { name: 'Crear cuenta' })).toBeTruthy()
    expect(document.title).toBe('Crear cuenta | RaceTrack')
    expect(document.activeElement).toBe(screen.getByRole('main'))
  })

  it('el enlace para saltar lleva el foco al contenido', async () => {
    visit('/')
    await screen.findByText('Carrera Abierta')
    fireEvent.click(screen.getByRole('link', { name: 'Saltar al contenido' }))
    expect(document.activeElement).toBe(screen.getByRole('main'))
  })

  it('titula el acceso denegado y conserva el foco al cerrar sesión', async () => {
    visit('/organizacion', runner)
    expect(await screen.findByRole('heading', { name: 'Acceso no autorizado' })).toBeTruthy()
    expect(document.title).toBe('Acceso no autorizado | RaceTrack')
    fireEvent.click(menu().getByRole('link', { name: 'Carreras' }))
    await screen.findByText('Carrera Abierta')
    const logout = menu().getByRole('button', { name: 'Cerrar sesión' })
    logout.focus()
    fireEvent.click(logout)
    expect(document.activeElement).toBe(screen.getByRole('main'))
  })
})

describe('RACE-71 - Catálogo según el rol', () => {
  it.each([['visitante', null, true], ['corredor', runner, true], ['organizador', organizer, false]])(
    'el %s ve "Inscribirme" solo si puede usarlo', async (_, user, visible) => {
      visit('/', user)
      await screen.findByText('Carrera Abierta')
      if (user) await menu().findByRole('link', { name: 'Mi perfil' })
      expect(Boolean(screen.queryByRole('link', { name: 'Inscribirme' }))).toBe(visible)
    })
})

describe('RACE-71 - Página restaurada por el navegador', () => {
  const restore = () => act(async () => {
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
  })

  it('no muestra el perfil si la sesión ya se cerró', async () => {
    visit('/mi-perfil', runner)
    expect(await screen.findByRole('heading', { name: 'Mi perfil' })).toBeTruthy()
    sessionStorage.clear()
    await restore()
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeTruthy()
  })

  it('conserva la sesión vigente y consulta de nuevo al usuario', async () => {
    visit('/mi-perfil', runner)
    await screen.findByRole('heading', { name: 'Mi perfil' })
    const before = api.get.mock.calls.length
    await restore()
    await waitFor(() => expect(api.get.mock.calls.length).toBe(before + 1))
    expect(screen.getByRole('heading', { name: 'Mi perfil' })).toBeTruthy()
  })
})

describe('RACE-71 - Formularios', () => {
  it('asocia el error del registro a su campo y lo enfoca', async () => {
    visit('/registro')
    const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
    fill('Nombre completo', 'Ana Prueba')
    fill('Correo electrónico', 'ana@racetrack.demo.invalid')
    fill('Contraseña', 'clave-segura-1')
    fill('Confirmar contraseña', 'clave-segura-2')
    const form = screen.getByRole('button', { name: 'Crear cuenta' }).closest('form')
    fireEvent.submit(form)
    const confirmation = screen.getByLabelText('Confirmar contraseña')
    expect(confirmation.getAttribute('aria-invalid')).toBe('true')
    expect(confirmation.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id)
    expect(document.activeElement).toBe(confirmation)

    // Un correo repetido (409) señala el correo y limpia la marca anterior.
    vi.spyOn(api, 'post').mockRejectedValue({ response: { status: 409, data: { message: 'Ya existe un usuario con ese correo' } } })
    fill('Confirmar contraseña', 'clave-segura-1')
    fireEvent.submit(form)
    const email = screen.getByLabelText('Correo electrónico')
    await waitFor(() => expect(email.getAttribute('aria-invalid')).toBe('true'))
    expect(confirmation.hasAttribute('aria-invalid')).toBe(false)
    expect(document.activeElement).toBe(email)
  })

  it('el modal conserva el foco mientras envía, tras un error y al cambiar de paso', () => {
    const view = (busy, id = 'uno', label = 'Guardar') => (
      <Modal id={id} title="Prueba" onClose={() => {}} busy={busy}>
        <button key={id} type="button" disabled={busy}>{label}</button>
      </Modal>
    )
    const { rerender } = render(view(false))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Guardar' }))
    rerender(view(true))
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    rerender(view(false))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Guardar' }))
    rerender(view(false, 'dos', 'Volver'))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Volver' }))
  })
})

describe('RACE-71 - Mensajes de error', () => {
  const html = '<html><body>upstream 10.0.0.7</body></html>'

  it.each([
    [400, /Revisa los datos/], [401, /sesión no es válida/], [403, /No tienes permisos/], [404, /No encontramos/],
    [409, /cambió o ya existe/], [413, /tamaño permitido/], [422, /Revisa los datos/], [429, /Demasiados intentos/],
    [500, /servidor no está disponible/], [502, /servidor no está disponible/], [418, /No pudimos completar/],
  ])('HTTP %i sin JSON usa un texto propio', (status, expected) => {
    expect(errorMessage({ response: { status, data: html } })).toMatch(expected)
  })

  it('da prioridad al mensaje de la API y distingue la espera agotada', () => {
    expect(errorMessage({ response: { status: 409, data: { message: 'Cupo agotado' } } })).toBe('Cupo agotado')
    expect(errorMessage({ response: { status: 500, data: { message: { detalle: 'interno' } } } })).toMatch(/servidor no está disponible/)
    expect(errorMessage({ code: 'ECONNABORTED' })).toMatch(/tardó demasiado/)
    expect(errorMessage({ code: 'ERR_NETWORK' })).toBe('No pudimos conectar con RaceTrack. Intenta nuevamente.')
  })
})
