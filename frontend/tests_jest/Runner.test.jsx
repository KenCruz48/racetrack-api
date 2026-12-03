import { fireEvent, screen, within } from '@testing-library/react'
import { open, setupApi } from './support/app'

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const click = name => fireEvent.click(screen.getByRole('button', { name }))
const card = name => within(screen.getByRole('heading', { name }).closest('article'))

describe('RACE-73 - Catálogo, registro e inscripciones', () => {
  const api = setupApi()

  test('el catálogo muestra la carga, los cupos y solo ofrece inscribirse donde quedan', async () => {
    open('/', 'run-1')
    expect(screen.getByText('Cargando carreras…')).toBeInTheDocument()
    await screen.findByRole('heading', { name: 'Carrera del Río' })
    expect(card('Carrera del Río').getByText('49 cupos disponibles')).toBeInTheDocument()
    expect(card('Carrera del Río').getByRole('link', { name: 'Inscribirme' })).toBeInTheDocument()
    expect(card('Carrera Llena').queryByRole('link', { name: 'Inscribirme' })).not.toBeInTheDocument()
  })

  test('al organizador no se le ofrece inscribirse (RACE-71)', async () => {
    open('/', 'org-1')
    await screen.findByRole('link', { name: 'Panel de organización' })
    await screen.findByRole('heading', { name: 'Carrera del Río' })
    expect(screen.queryByRole('link', { name: 'Inscribirme' })).not.toBeInTheDocument()
  })

  test('el catálogo informa un corte de conexión y se recupera', async () => {
    api.state.failures['GET /events'] = { cut: true }
    open('/')
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos conectar con RaceTrack.')
    delete api.state.failures['GET /events']
    click('Reintentar')
    expect(await screen.findByRole('heading', { name: 'Carrera del Río' })).toBeInTheDocument()
  })

  test('muestra el rechazo del duplicado, inscribe y cancela', async () => {
    open('/mi-cuenta?evento=ev-1', 'run-1')
    await screen.findByRole('option', { name: 'Abierta' })
    expect(screen.queryByRole('option', { name: 'Máster' })).not.toBeInTheDocument()
    type('Categoría', 'cat-1')
    click('Inscribirme')
    expect(await screen.findByRole('alert')).toHaveTextContent('ya tiene una inscripcion activa')
    expect(screen.queryByRole('button', { name: 'Cancelar inscripción' })).not.toBeInTheDocument()

    api.state.registrations = []
    click('Inscribirme')
    expect(await screen.findByText('Inscripción confirmada.')).toBeInTheDocument()
    expect(api.sent('POST', '/registrations').at(-1).body).toEqual({ eventId: 'ev-1', categoryId: 'cat-1' })

    click('Cancelar inscripción')
    expect(await screen.findByText('Inscripción cancelada.')).toBeInTheDocument()
    expect(api.state.registrations[0].status).toBe('cancelled')
  })

  test('la clasificación avisa cuando no hay resultados', async () => {
    open('/clasificacion/ev-1')
    expect(await screen.findByText('Todavía no hay resultados.')).toBeInTheDocument()
  })

  test('la clasificación muestra los puestos en el orden que entrega la API', async () => {
    api.state.registrations.push({ id: 'reg-2', event: 'ev-1', user: 'run-2', status: 'active' })
    api.state.results = [
      { eventId: 'ev-1', registrationId: 'reg-1', timeMs: 2000 },
      { eventId: 'ev-1', registrationId: 'reg-2', timeMs: 1000 },
    ]
    open('/clasificacion/ev-1')
    await screen.findByRole('table')
    const rows = screen.getAllByRole('row').slice(1).map(item => [...item.cells].map(cell => cell.textContent))
    expect(rows).toEqual([['1', 'Iván Inactivo', '1,000'], ['2', 'Rita Corredora', '2,000']])
  })

  test('el registro valida la confirmación, avisa del correo repetido y crea la cuenta', async () => {
    open('/registro')
    function submit(email, confirmation) {
      type('Nombre completo', 'Nueva Corredora')
      type('Correo electrónico', email)
      type('Contraseña', 'clave-de-prueba')
      type('Confirmar contraseña', confirmation)
      click('Crear cuenta')
    }
    submit('rita@example.test', 'otra-clave')
    expect(await screen.findByRole('alert')).toHaveTextContent('Las contraseñas no coinciden.')
    expect(api.sent('POST', '/users/register')).toEqual([])

    submit('rita@example.test', 'clave-de-prueba')
    expect(await screen.findByText('Ya existe un usuario con ese correo')).toBeInTheDocument()

    submit('Nueva@Example.test', 'clave-de-prueba')
    expect(await screen.findByText('Cuenta creada correctamente. Ya puedes iniciar sesión.')).toBeInTheDocument()
    // La confirmación y el rol no viajan al servidor.
    expect(api.sent('POST', '/users/register').at(-1).body)
      .toEqual({ name: 'Nueva Corredora', email: 'nueva@example.test', password: 'clave-de-prueba' })
  })
})
