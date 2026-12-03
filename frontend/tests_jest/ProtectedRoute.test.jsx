import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { api, sessionKey } from '../src/api/axiosClient'
import ProtectedRoute from '../src/components/ProtectedRoute'
import { AuthProvider } from '../src/store/useAuth'

const validSession = { data: { data: { user: { id: 'usuario-1', name: 'Corredor' } } } }

function PublicPage() {
  const { state } = useLocation()
  return <><h1>Acceso público</h1><p data-testid="from">{state?.from}</p></>
}

function visit(url = '/mi-cuenta') {
  render(<MemoryRouter initialEntries={[url]}><AuthProvider><Routes>
    <Route path="/ingresar" element={<PublicPage />} />
    <Route element={<ProtectedRoute />}>
      <Route path="/mi-cuenta" element={<h1>Área privada</h1>} />
      <Route path="/mi-perfil" element={<h1>Perfil privado</h1>} />
    </Route>
    <Route element={<ProtectedRoute roles={['organizador']} />}>
      <Route path="/organizacion" element={<h1>Panel privado</h1>} />
    </Route>
  </Routes></AuthProvider></MemoryRouter>)
}

const privatePage = () => screen.queryByRole('heading', { name: 'Área privada' })
const publicPage = () => screen.queryByRole('heading', { name: 'Acceso público' })

describe('RACE-73 - ProtectedRoute: sesión', () => {
  test('redirige al visitante sin sesión y conserva la ruta solicitada', () => {
    const get = jest.spyOn(api, 'get').mockResolvedValue(validSession)
    visit('/mi-cuenta?evento=evento-1')

    expect(publicPage()).toBeInTheDocument()
    expect(privatePage()).not.toBeInTheDocument()
    expect(screen.getByTestId('from')).toHaveTextContent('/mi-cuenta?evento=evento-1')
    expect(get).not.toHaveBeenCalled()
  })

  test('protege también el perfil y lo abre con una sesión válida', async () => {
    visit('/mi-perfil')
    expect(publicPage()).toBeInTheDocument()
    expect(screen.getByTestId('from')).toHaveTextContent('/mi-perfil')
    cleanup()

    sessionStorage.setItem(sessionKey, 'jwt-de-prueba')
    jest.spyOn(api, 'get').mockResolvedValue(validSession)
    visit('/mi-perfil')
    expect(await screen.findByRole('heading', { name: 'Perfil privado' })).toBeInTheDocument()
  })

  test('valida la sesión guardada antes de mostrar la ruta privada', async () => {
    sessionStorage.setItem(sessionKey, 'jwt-de-prueba')
    const get = jest.spyOn(api, 'get').mockResolvedValue(validSession)
    visit()

    expect(screen.getByRole('status')).toHaveTextContent('Validando sesión…')
    expect(privatePage()).not.toBeInTheDocument()
    expect(publicPage()).not.toBeInTheDocument()

    expect(await screen.findByRole('heading', { name: 'Área privada' })).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith('/users/me', { signal: expect.any(AbortSignal) })
  })

  test('elimina el token rechazado con 401 y redirige', async () => {
    sessionStorage.setItem(sessionKey, 'jwt-vencido')
    jest.spyOn(api, 'get').mockRejectedValue({ response: { status: 401 } })
    visit()

    expect(await screen.findByRole('heading', { name: 'Acceso público' })).toBeInTheDocument()
    expect(privatePage()).not.toBeInTheDocument()
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
  })

  test('ante un error de conexión avisa y conserva el token', async () => {
    sessionStorage.setItem(sessionKey, 'jwt-de-prueba')
    jest.spyOn(api, 'get').mockRejectedValue(new Error('Network Error'))
    visit()

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos validar tu sesión.')
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()
    expect(privatePage()).not.toBeInTheDocument()
    expect(publicPage()).not.toBeInTheDocument()
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-de-prueba')
  })

  test('permite reintentar y entra cuando la conexión se recupera', async () => {
    sessionStorage.setItem(sessionKey, 'jwt-de-prueba')
    const get = jest.spyOn(api, 'get')
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValueOnce(validSession)
    visit()

    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))

    expect(screen.getByRole('status')).toHaveTextContent('Validando sesión…')
    expect(await screen.findByRole('heading', { name: 'Área privada' })).toBeInTheDocument()
    expect(get).toHaveBeenCalledTimes(2)
  })
})

describe('RACE-73 - ProtectedRoute: roles (RACE-66)', () => {
  const openAs = role => {
    sessionStorage.setItem(sessionKey, 'jwt-de-prueba')
    jest.spyOn(api, 'get').mockResolvedValue({ data: { data: { user: { id: 'usuario-1', name: 'Cuenta', role } } } })
    visit('/organizacion')
  }

  test('abre la ruta al rol autorizado', async () => {
    openAs('organizador')
    expect(await screen.findByRole('heading', { name: 'Panel privado' })).toBeInTheDocument()
  })

  // Una cuenta antigua sin rol, o con uno desconocido, nunca recibe permisos de organizador.
  test.each(['corredor', undefined, 'administrador'])('con el rol %s avisa y conserva la sesión', async role => {
    openAs(role)
    expect(await screen.findByRole('alert')).toHaveTextContent('Tu cuenta no tiene permisos')
    expect(screen.queryByRole('heading', { name: 'Panel privado' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a mi inicio' })).toHaveAttribute('href', '/mi-cuenta')
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-de-prueba')
  })

  test('sin sesión pide ingresar antes de comprobar el rol', () => {
    visit('/organizacion')
    expect(publicPage()).toBeInTheDocument()
    expect(screen.getByTestId('from')).toHaveTextContent('/organizacion')
  })
})
