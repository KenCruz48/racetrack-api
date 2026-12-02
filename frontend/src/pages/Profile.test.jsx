import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { api, sessionKey } from '../api/axiosClient'
import ProtectedRoute from '../components/ProtectedRoute'
import Navbar from '../components/Navbar'
import { AuthProvider } from '../store/useAuth'
import Profile from './Profile'

const user = { id: 'usuario-1', name: 'Corredor Demo', email: 'corredor@racetrack.demo.invalid' }

afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks() })

function rejectedAdapter(status, message) {
  return async (config) => {
    throw Object.assign(new Error(`HTTP ${status}`), { config, response: { status, data: { message } } })
  }
}

async function visit() {
  render(<MemoryRouter initialEntries={['/mi-perfil']}><AuthProvider><Navbar /><Routes>
    <Route path="/ingresar" element={<h1>Acceso público</h1>} />
    <Route element={<ProtectedRoute />}><Route path="/mi-perfil" element={<Profile />} /></Route>
  </Routes></AuthProvider></MemoryRouter>)
}

async function visitAuthenticated() {
  sessionStorage.setItem(sessionKey, 'jwt-de-prueba')
  vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { user } } })
  await visit()
  await screen.findByRole('heading', { name: 'Mi perfil' })
}

function submitName(value) {
  fireEvent.change(screen.getByLabelText('Nombre completo'), { target: { value } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
}

describe('RACE-64 - Perfil del usuario autenticado', () => {
  it('redirige al login cuando no existe sesión', async () => {
    await visit()
    expect(await screen.findByText('Acceso público')).toBeTruthy()
  })

  it('consulta el perfil y muestra el correo como solo lectura', async () => {
    await visitAuthenticated()
    expect(screen.getByLabelText('Nombre completo').value).toBe(user.name)
    const email = screen.getByLabelText('Correo electrónico')
    expect(email.value).toBe(user.email)
    expect(email.readOnly).toBe(true)
    expect(screen.getByRole('link', { name: 'Mi perfil' })).toBeTruthy()
  })

  it('actualiza el nombre enviando solo el campo autorizado', async () => {
    await visitAuthenticated()
    const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: { data: { user: { ...user, name: 'Corredor Editado' } } } })
    submitName('  Corredor Editado  ')
    expect((await screen.findByRole('status')).textContent).toBe('Perfil actualizado correctamente.')
    expect(patch).toHaveBeenCalledWith('/users/me', { name: 'Corredor Editado' })
    expect(screen.getByLabelText('Nombre completo').value).toBe('Corredor Editado')
  })

  it('valida el nombre en el cliente sin llamar a la API', async () => {
    await visitAuthenticated()
    const patch = vi.spyOn(api, 'patch')
    submitName(' A ')
    expect((await screen.findByRole('alert')).textContent).toBe('El nombre debe tener entre 2 y 100 caracteres.')
    expect(screen.getByLabelText('Nombre completo').getAttribute('aria-invalid')).toBe('true')
    expect(patch).not.toHaveBeenCalled()
  })

  it('muestra el rechazo del backend (HTTP 400)', async () => {
    await visitAuthenticated()
    vi.spyOn(api, 'patch').mockRejectedValue({ response: { status: 400, data: { message: 'El perfil contiene campos no permitidos' } } })
    submitName('Nombre Válido')
    expect((await screen.findByRole('alert')).textContent).toBe('El perfil contiene campos no permitidos')
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-de-prueba')
  })

  it('cierra la sesión y redirige cuando el JWT expiró (HTTP 401)', async () => {
    await visitAuthenticated()
    const original = api.patch.bind(api)
    vi.spyOn(api, 'patch').mockImplementation((url, body) =>
      original(url, body, { adapter: rejectedAdapter(401, 'Credenciales invalidas') }))
    submitName('Nombre Válido')
    expect(await screen.findByText('Acceso público')).toBeTruthy()
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
  })
})
