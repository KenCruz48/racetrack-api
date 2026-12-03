import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { sessionKey } from '../src/api/axiosClient'
import { open, setupApi } from './support/app'

const menu = () => within(document.getElementById('main-menu'))
const links = () => menu().getAllByRole('link').map(link => link.textContent.trim())

describe('RACE-73 - Navegación y permisos por rol', () => {
  const api = setupApi()

  test('el visitante solo ve carreras, inicio de sesión y registro', async () => {
    open('/')
    expect(await screen.findByRole('heading', { name: 'Carrera del Río' })).toBeInTheDocument()
    expect(links()).toEqual(['Carreras', 'Iniciar sesión', 'Registrarse'])
    expect(menu().queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument()
  })

  test.each([
    ['corredor', 'run-1', 'Mis inscripciones', 'Panel de organización'],
    ['organizador', 'org-1', 'Panel de organización', 'Mis inscripciones'],
  ])('el menú del %s muestra su sección y oculta la del otro rol', async (_role, id, own, other) => {
    open('/', id)
    expect(await screen.findByRole('link', { name: own })).toBeInTheDocument()
    expect(menu().queryByRole('link', { name: other })).not.toBeInTheDocument()
    expect(menu().getByRole('link', { name: /Mi perfil/ })).toBeInTheDocument()
  })

  test.each([
    ['corredor', 'run-1', '/organizacion', ['/events/mine', '/users']],
    ['organizador', 'org-1', '/mi-cuenta', ['/categories']],
  ])('el %s recibe un aviso en la ruta del otro rol, sin cerrar su sesión ni pedir sus datos', async (_role, id, path, data) => {
    open(path, id)
    expect(await screen.findByRole('heading', { name: 'Acceso no autorizado' })).toBeInTheDocument()
    expect(sessionStorage.getItem(sessionKey)).toBe(`jwt-${id}`)
    expect(api.state.requests.filter(item => data.includes(item.path))).toEqual([])
  })

  test.each([
    ['rita@example.test', 'Mi cuenta'],
    ['olga@example.test', 'Panel de organización'],
  ])('tras iniciar sesión, %s llega a la página de su rol', async (email, heading) => {
    open('/ingresar')
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: email } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave-de-prueba' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }))
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
  })

  test('cerrar sesión borra el token, cambia el menú y protege la ruta', async () => {
    open('/mi-perfil', 'run-1')
    await screen.findByRole('heading', { name: 'Mi perfil' })
    fireEvent.click(menu().getByRole('button', { name: 'Cerrar sesión' }))
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
    expect(links()).toEqual(['Carreras', 'Iniciar sesión', 'Registrarse'])
  })

  test('si el servidor retira el rol durante la sesión, el panel deja de mostrarse', async () => {
    open('/organizacion', 'org-1')
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar Carrera del Río' }))
    api.state.users[0].role = 'corredor'
    fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar carrera' }))
    expect(await screen.findByRole('heading', { name: 'Acceso no autorizado' })).toBeInTheDocument()
    expect(api.state.events[0].status).toBe('active')
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-org-1')
  })

  test('una ruta inexistente ofrece volver a las carreras', async () => {
    open('/no-existe')
    fireEvent.click(await screen.findByRole('link', { name: 'Volver a carreras' }))
    expect(await screen.findByRole('heading', { name: 'Carreras' })).toBeInTheDocument()
  })

  test('al navegar cambia el título y lleva el foco a la página nueva (RACE-71)', async () => {
    open('/')
    await screen.findByRole('heading', { name: 'Carrera del Río' })
    const before = document.title
    fireEvent.click(menu().getByRole('link', { name: 'Registrarse' }))
    await screen.findByRole('heading', { name: 'Crear cuenta' })
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus())
    expect(document.title).not.toBe(before)
  })

  test('volver con el botón Atrás a una página guardada no muestra la sesión cerrada (RACE-71)', async () => {
    open('/mi-perfil', 'run-1')
    await screen.findByRole('heading', { name: 'Mi perfil' })
    sessionStorage.removeItem(sessionKey)
    act(() => { window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })) })
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.queryByDisplayValue('rita@example.test')).not.toBeInTheDocument()
  })
})
