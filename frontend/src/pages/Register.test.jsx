import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { api } from '../api/axiosClient'
import { AuthProvider } from '../store/useAuth'
import Register from './Register'

afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks() })

function LoginProbe() {
  const { state } = useLocation()
  return <h1>{state?.registered ? 'Login con registro' : 'Login'}</h1>
}

function visit() {
  render(<MemoryRouter initialEntries={['/registro']}><AuthProvider><Routes>
    <Route path="/registro" element={<Register />} />
    <Route path="/ingresar" element={<LoginProbe />} />
  </Routes></AuthProvider></MemoryRouter>)
}

function fill({ name = 'Corredor Demo', email = 'Corredor@Example.TEST ', password = 'clave-segura-1', confirmation = password } = {}) {
  fireEvent.change(screen.getByLabelText('Nombre completo'), { target: { value: name } })
  fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: password } })
  fireEvent.change(screen.getByLabelText('Confirmar contraseña'), { target: { value: confirmation } })
  fireEvent.submit(screen.getByRole('button', { name: 'Crear cuenta' }).closest('form'))
}

describe('RACE-64 - Registro en React', () => {
  it('registra con datos normalizados y redirige al login', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { status: 'success' } })
    visit()
    fill()
    expect(await screen.findByText('Login con registro')).toBeTruthy()
    // Solo se envian campos publicos: nunca rol ni confirmacion.
    expect(post).toHaveBeenCalledWith('/users/register', {
      name: 'Corredor Demo', email: 'corredor@example.test', password: 'clave-segura-1',
    })
  })

  it.each([
    [{ name: 'A' }, 'El nombre debe tener entre 2 y 100 caracteres.'],
    [{ password: 'corta', confirmation: 'corta' }, 'La contraseña debe tener al menos 8 caracteres.'],
    [{ confirmation: 'otra-clave-1' }, 'Las contraseñas no coinciden.'],
    [{ password: 'ñ'.repeat(40) }, 'La contraseña supera la longitud permitida.'],
  ])('rechaza datos inválidos sin llamar a la API (%#)', async (data, message) => {
    const post = vi.spyOn(api, 'post')
    visit()
    fill(data)
    expect((await screen.findByRole('alert')).textContent).toBe(message)
    expect(post).not.toHaveBeenCalled()
  })

  it('muestra el error devuelto por la API (correo duplicado)', async () => {
    vi.spyOn(api, 'post').mockRejectedValue({ response: { status: 409, data: { message: 'Ya existe un usuario con ese correo' } } })
    visit()
    fill()
    expect((await screen.findByRole('alert')).textContent).toBe('Ya existe un usuario con ese correo')
    expect(screen.getByRole('button', { name: 'Crear cuenta' }).disabled).toBe(false)
  })
})
