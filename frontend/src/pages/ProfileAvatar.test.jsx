import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { api, sessionKey } from '../api/axiosClient'
import Navbar from '../components/Navbar'
import ProtectedRoute from '../components/ProtectedRoute'
import { AuthProvider } from '../store/useAuth'
import Profile from './Profile'

const user = { id: 'usuario-1', name: 'Corredor Demo', email: 'corredor@racetrack.demo.invalid', avatar: null }
const cloudUrl = 'https://res.cloudinary.com/racetrack-prueba/image/upload/v1/racetrack/avatars/u/nueva.webp'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

function image(name = 'foto.png', type = 'image/png', size = 2048) {
  return new File([new Uint8Array(size)], name, { type })
}

let context

beforeEach(() => {
  context = { clearRect: vi.fn(), drawImage: vi.fn() }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context)
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 300, height: 200, close: vi.fn() })))
})

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function visit(current = user) {
  sessionStorage.setItem(sessionKey, 'jwt-de-prueba')
  vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { user: current } } })
  render(<MemoryRouter initialEntries={['/mi-perfil']}><AuthProvider><Navbar /><Routes>
    <Route path="/ingresar" element={<h1>Acceso público</h1>} />
    <Route element={<ProtectedRoute />}><Route path="/mi-perfil" element={<Profile />} /></Route>
  </Routes></AuthProvider></MemoryRouter>)
  await screen.findByRole('heading', { name: 'Mi perfil' })
}

async function select(file) {
  await act(async () => {
    fireEvent.change(screen.getByLabelText('Seleccionar imagen'), { target: { files: [file] } })
  })
}

const saveButton = () => screen.getByRole('button', { name: /Guardar fotografía|Subiendo fotografía/ })
const section = () => screen.getByRole('region', { name: 'Fotografía de perfil' })

describe('RACE-65 - Avatar en el perfil', () => {
  it('muestra iniciales accesibles cuando no hay fotografía', async () => {
    await visit()
    const avatar = within(section()).getByRole('img', { name: 'Avatar de Corredor Demo' })
    expect(avatar.textContent).toBe('CD')
    expect(saveButton().disabled).toBe(true)
    expect(screen.getByLabelText('Seleccionar imagen').getAttribute('accept')).toBe('image/jpeg,image/png,image/webp')
  })

  it('muestra la fotografía existente con texto alternativo', async () => {
    await visit({ ...user, avatar: { url: cloudUrl } })
    const avatar = within(section()).getByRole('img', { name: 'Avatar de Corredor Demo' })
    expect(avatar.tagName).toBe('IMG')
    expect(avatar.getAttribute('src')).toBe(cloudUrl)
    // En el menú el avatar es decorativo: el enlace conserva su nombre.
    expect(screen.getByRole('link', { name: 'Mi perfil' }).querySelector('img').getAttribute('alt')).toBe('')
  })

  it.each([
    [image('foto.gif', 'image/gif'), 'Formato no permitido. Usa una imagen JPEG, PNG o WebP.'],
    [image('foto.svg', 'image/svg+xml'), 'Formato no permitido. Usa una imagen JPEG, PNG o WebP.'],
    [image('vacia.png', 'image/png', 0), 'El archivo seleccionado está vacío.'],
    [image('enorme.jpg', 'image/jpeg', 5 * 1024 * 1024 + 1), 'La imagen supera el tamaño máximo de 5 MB.'],
  ])('rechaza archivos inválidos sin llamar a la API (%#)', async (file, message) => {
    await visit()
    const patch = vi.spyOn(api, 'patch')
    await select(file)
    expect((await screen.findByRole('alert')).textContent).toBe(message)
    expect(screen.getByLabelText('Seleccionar imagen').getAttribute('aria-invalid')).toBe('true')
    expect(saveButton().disabled).toBe(true)
    expect(screen.getByRole('img', { name: 'Vista previa de la nueva fotografía', hidden: true }).closest('figure').hidden).toBe(true)
    expect(patch).not.toHaveBeenCalled()
  })

  it('rechaza imágenes que el navegador no puede decodificar', async () => {
    createImageBitmap.mockRejectedValueOnce(new Error('decode'))
    await visit()
    await select(image())
    expect((await screen.findByRole('alert')).textContent).toBe('No pudimos leer la imagen seleccionada. Elige otro archivo.')
    expect(saveButton().disabled).toBe(true)
  })

  it('muestra la vista previa recortada de un archivo válido', async () => {
    await visit()
    await select(image('foto.webp', 'image/webp'))
    const preview = screen.getByRole('img', { name: 'Vista previa de la nueva fotografía' })
    expect(preview.closest('figure').hidden).toBe(false)
    expect(context.drawImage).toHaveBeenCalledWith(expect.anything(), 50, 0, 200, 200, 0, 0, 128, 128)
    expect(saveButton().disabled).toBe(false)
  })

  it('envía FormData, muestra el estado de carga, evita duplicados y actualiza el avatar', async () => {
    await visit()
    const pending = deferred()
    const patch = vi.spyOn(api, 'patch').mockReturnValue(pending.promise)
    const file = image('yo.jpg', 'image/jpeg')
    await select(file)

    const form = saveButton().closest('form')
    act(() => { fireEvent.submit(form) })
    act(() => { fireEvent.submit(form) })

    expect(patch).toHaveBeenCalledTimes(1)
    const [url, body] = patch.mock.calls[0]
    expect(url).toBe('/users/me/avatar')
    expect(body).toBeInstanceOf(FormData)
    expect([...body.keys()]).toEqual(['avatar'])
    expect(body.get('avatar')).toBe(file)
    expect(saveButton().textContent).toBe('Subiendo fotografía…')
    expect(saveButton().disabled).toBe(true)
    expect(form.getAttribute('aria-busy')).toBe('true')

    await act(async () => {
      pending.resolve({ data: { data: { user: { ...user, avatar: { url: cloudUrl } } } } })
      await pending.promise
    })

    expect((await screen.findByRole('status')).textContent).toBe('Fotografía actualizada correctamente.')
    expect(within(section()).getByRole('img', { name: 'Avatar de Corredor Demo' }).getAttribute('src')).toBe(cloudUrl)
    expect(screen.getByRole('link', { name: 'Mi perfil' }).querySelector('img').getAttribute('src')).toBe(cloudUrl)
    expect(screen.getByLabelText('Nombre completo').value).toBe(user.name)
    expect(saveButton().disabled).toBe(true)
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-de-prueba')
  })

  it('muestra el rechazo del backend y conserva la sesión', async () => {
    await visit()
    vi.spyOn(api, 'patch').mockRejectedValue({ response: { status: 415, data: { message: 'El contenido del archivo no corresponde a una imagen permitida.' } } })
    await select(image())
    await act(async () => { fireEvent.click(saveButton()) })
    expect((await screen.findByRole('alert')).textContent).toBe('El contenido del archivo no corresponde a una imagen permitida.')
    expect(saveButton().disabled).toBe(false)
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-de-prueba')
  })

  it('cierra la sesión si el JWT expiró durante la carga (HTTP 401)', async () => {
    await visit()
    const original = api.patch.bind(api)
    vi.spyOn(api, 'patch').mockImplementation((url, body) => original(url, body, {
      adapter: async (config) => {
        throw Object.assign(new Error('HTTP 401'), { config, response: { status: 401, data: { message: 'Credenciales invalidas' } } })
      },
    }))
    await select(image())
    await act(async () => { fireEvent.click(saveButton()) })
    expect(await screen.findByText('Acceso público')).toBeTruthy()
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
  })
})
