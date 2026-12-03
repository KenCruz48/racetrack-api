import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { sessionKey } from '../src/api/axiosClient'
import { open, setupApi } from './support/app'

const image = (name = 'foto.png', type = 'image/png', content = 'imagen') => new File([content], name, { type })
const choose = file => act(async () => {
  fireEvent.change(screen.getByLabelText('Seleccionar imagen'), { target: { files: [file] } })
})
function save(name) {
  fireEvent.change(screen.getByLabelText('Nombre completo'), { target: { value: name } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
}

describe('RACE-73 - Perfil y fotografía', () => {
  const api = setupApi()

  beforeEach(async () => {
    open('/mi-perfil', 'run-1')
    await screen.findByRole('heading', { name: 'Mi perfil' })
  })

  test('muestra los datos de la cuenta; el correo no se edita', () => {
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('Rita Corredora')
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('rita@example.test')
    expect(screen.getByLabelText('Correo electrónico')).toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: 'Guardar fotografía' })).toBeDisabled()
  })

  test('valida el nombre, guarda solo ese campo y confirma', async () => {
    save(' R ')
    expect(screen.getByRole('alert')).toHaveTextContent('El nombre debe tener entre 2 y 100 caracteres.')
    save('Rita Corredora ')
    expect(screen.getByText('No hay cambios para guardar.')).toBeInTheDocument()
    expect(api.sent('PATCH', '/users/me')).toEqual([])

    save(' Rita Veloz ')
    expect(await screen.findByText('Perfil actualizado correctamente.')).toBeInTheDocument()
    expect(api.sent('PATCH', '/users/me')[0].body).toEqual({ name: 'Rita Veloz' })
  })

  test('si la sesión venció al guardar, vuelve al inicio de sesión', async () => {
    api.state.users[1].active = false
    save('Rita Veloz')
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
  })

  test.each([
    ['un formato no permitido', image('a.pdf', 'application/pdf'), 'Formato no permitido. Usa una imagen JPEG, PNG o WebP.'],
    ['un archivo vacío', image('a.png', 'image/png', ''), 'El archivo seleccionado está vacío.'],
    ['más de 5 MB', image('a.png', 'image/png', 'x'.repeat(5 * 1024 * 1024 + 1)), 'La imagen supera el tamaño máximo de 5 MB.'],
  ])('rechaza %s sin enviarlo', async (_case, file, message) => {
    await choose(file)
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('button', { name: 'Guardar fotografía' })).toBeDisabled()
    expect(api.sent('PATCH', '/users/me/avatar')).toEqual([])
  })

  test('envía la imagen como multipart y actualiza la fotografía en la página y en el menú', async () => {
    await choose(image())
    fireEvent.click(screen.getByRole('button', { name: 'Guardar fotografía' }))
    expect(await screen.findByText('Fotografía actualizada correctamente.')).toBeInTheDocument()
    const [request] = api.sent('PATCH', '/users/me/avatar')
    expect(request.type).toMatch(/^multipart\/form-data; boundary=/)
    const source = 'https://res.cloudinary.com/nube-ficticia/image/upload/nuevo.webp'
    await waitFor(() => expect([...document.images].map(item => item.src)).toEqual([source, source]))
  })

  test('si falla el proveedor de imágenes, conserva la selección para reintentar', async () => {
    api.state.failures['PATCH /users/me/avatar'] = { status: 502, message: 'No pudimos guardar la imagen.' }
    await choose(image())
    fireEvent.click(screen.getByRole('button', { name: 'Guardar fotografía' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos guardar la imagen.')
    expect(screen.getByRole('button', { name: 'Guardar fotografía' })).toBeEnabled()
  })
})
