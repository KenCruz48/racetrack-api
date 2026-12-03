import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { api, sessionKey } from '../src/api/axiosClient'
import Login from '../src/pages/Login'
import { AuthProvider } from '../src/store/useAuth'

const credentials = { email: 'corredor@example.test', password: 'clave-de-prueba' }
const session = { data: { data: { token: 'jwt-de-prueba', user: { id: 'usuario-1', name: 'Corredor' } } } }

function PrivatePage() {
  const { pathname, search } = useLocation()
  return <><h1>Área privada</h1><p data-testid="location">{pathname + search}</p></>
}

function renderLogin(state) {
  render(<MemoryRouter initialEntries={[{ pathname: '/ingresar', state }]}><AuthProvider><Routes>
    <Route path="/ingresar" element={<Login />} />
    <Route path="/mi-cuenta" element={<PrivatePage />} />
    <Route path="/mi-perfil" element={<PrivatePage />} />
    <Route path="/registro" element={<h1>Crear cuenta</h1>} />
  </Routes></AuthProvider></MemoryRouter>)
}

function submit({ email, password } = credentials) {
  fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }))
}

describe('RACE-73 - Login', () => {
  test('muestra el formulario con sus campos obligatorios', () => {
    renderLogin()

    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.getByLabelText('Correo electrónico')).toBeRequired()
    expect(screen.getByLabelText('Correo electrónico')).toHaveAttribute('type', 'email')
    expect(screen.getByLabelText('Contraseña')).toBeRequired()
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'password')
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  test.each([
    ['ambos campos vacíos', { email: '', password: '' }],
    ['la contraseña vacía', { ...credentials, password: '' }],
    ['un correo sin formato válido', { ...credentials, email: 'corredor' }],
  ])('no llama a la API con %s', (_case, values) => {
    const post = jest.spyOn(api, 'post').mockResolvedValue(session)
    renderLogin()

    submit(values)

    expect(post).not.toHaveBeenCalled()
  })

  test('envía las credenciales y muestra el rechazo de la API', async () => {
    const post = jest.spyOn(api, 'post').mockRejectedValue({
      response: { status: 401, data: { message: 'Credenciales inválidas' } },
    })
    renderLogin()

    submit()

    expect(await screen.findByRole('alert')).toHaveTextContent('Credenciales inválidas')
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/users/login', credentials)
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeEnabled()
  })

  test('muestra un mensaje general si falla la conexión', async () => {
    jest.spyOn(api, 'post').mockRejectedValue(new Error('Network Error'))
    renderLogin()

    submit()

    expect(await screen.findByRole('alert'))
      .toHaveTextContent('No pudimos conectar con RaceTrack. Intenta nuevamente.')
  })

  test('deshabilita el botón durante el envío y retira el error anterior', async () => {
    let finish
    jest.spyOn(api, 'post')
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    renderLogin()
    submit()
    await screen.findByRole('alert')

    submit()

    expect(screen.getByRole('button', { name: 'Ingresando…' })).toBeDisabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await act(async () => finish(session))
    expect(screen.getByRole('heading', { name: 'Área privada' })).toBeInTheDocument()
  })

  test('guarda el token y redirige a mi cuenta', async () => {
    jest.spyOn(api, 'post').mockResolvedValue(session)
    renderLogin()

    submit()

    expect(await screen.findByTestId('location')).toHaveTextContent(/^\/mi-cuenta$/)
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-de-prueba')
  })

  test('vuelve a la ruta que el usuario intentaba abrir', async () => {
    jest.spyOn(api, 'post').mockResolvedValue(session)
    renderLogin({ from: '/mi-cuenta?evento=evento-1' })

    submit()

    expect(await screen.findByTestId('location')).toHaveTextContent('/mi-cuenta?evento=evento-1')
  })

  test('vuelve al perfil si era la ruta solicitada', async () => {
    jest.spyOn(api, 'post').mockResolvedValue(session)
    renderLogin({ from: '/mi-perfil' })

    submit()

    expect(await screen.findByTestId('location')).toHaveTextContent(/^\/mi-perfil$/)
  })

  test('confirma la cuenta creada solo al llegar desde el registro', () => {
    renderLogin({ registered: true })

    expect(screen.getByRole('status')).toHaveTextContent('Cuenta creada correctamente. Ya puedes iniciar sesión.')
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeEnabled()
  })

  test('sin registro previo no muestra la confirmación y enlaza a crear cuenta', () => {
    renderLogin()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Registrarse' }))

    expect(screen.getByRole('heading', { name: 'Crear cuenta' })).toBeInTheDocument()
  })

  test('con una sesión guardada, valida y redirige sin mostrar el formulario', async () => {
    sessionStorage.setItem(sessionKey, 'jwt-de-prueba')
    jest.spyOn(api, 'get').mockResolvedValue({ data: { data: { user: session.data.data.user } } })
    renderLogin()

    expect(screen.getByRole('status')).toHaveTextContent('Validando sesión…')
    expect(screen.queryByLabelText('Contraseña')).not.toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Área privada' })).toBeInTheDocument()
  })
  test('avisa que la sesión venció y enlaza el error con los campos', async () => {
    sessionStorage.setItem(sessionKey, 'jwt-vencido')
    jest.spyOn(api, 'get').mockRejectedValue({ response: { status: 401 } })
    jest.spyOn(api, 'post').mockRejectedValue({ response: { status: 401, data: { message: 'Credenciales inválidas' } } })
    renderLogin()
    expect(await screen.findByRole('alert')).toHaveTextContent('Tu sesión expiró o ya no es válida.')

    submit()
    expect(await screen.findByText('Credenciales inválidas')).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña')).toHaveAccessibleDescription('Credenciales inválidas')
  })

  test.each(['https://ajeno.example.com', '//ajeno.example.com', '/organizacion', '/ruta-inexistente'])(
    'tras ingresar, un corredor no es enviado a %s', async from => {
      jest.spyOn(api, 'post').mockResolvedValue(session)
      renderLogin({ from })
      submit()
      expect(await screen.findByTestId('location')).toHaveTextContent(/^\/mi-cuenta$/)
    })
})
