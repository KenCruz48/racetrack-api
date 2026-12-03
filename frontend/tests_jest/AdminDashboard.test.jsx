import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { sessionKey } from '../src/api/axiosClient'
import { open, setupApi } from './support/app'

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const click = name => fireEvent.click(screen.getByRole('button', { name }))
const row = name => within(screen.getByRole('row', { name: new RegExp(name) }))

async function openPanel() {
  open('/organizacion', 'org-1')
  await screen.findByRole('table', { name: 'Carreras que organizas' })
  await screen.findByRole('table', { name: 'Categorías' })
  await screen.findByRole('table', { name: 'Usuarios de RaceTrack' })
}

describe('RACE-73 - AdminDashboard', () => {
  const api = setupApi()

  describe('carga y errores', () => {
    test('muestra el estado de carga y después el resumen calculado con los datos', async () => {
      let release
      api.state.failures['GET /events/mine'] = { wait: new Promise(resolve => { release = resolve }) }
      open('/organizacion', 'org-1')
      expect(await screen.findByText('Cargando tus carreras…')).toBeInTheDocument()
      expect(screen.queryByRole('table', { name: 'Carreras que organizas' })).not.toBeInTheDocument()

      release()
      await screen.findByRole('table', { name: 'Carreras que organizas' })
      expect(screen.queryByText('Cargando tus carreras…')).not.toBeInTheDocument()
      const values = ['total', 'active', 'upcoming', 'cancelled', 'registered']
        .map(id => document.getElementById(`summary-${id}`).textContent)
      expect(values).toEqual(['3', '2', '2', '1', '2'])
      expect(api.sent('GET', '/events/mine')[0].token).toBe('Bearer jwt-org-1')
    })

    test('sin datos muestra los avisos de listas vacías', async () => {
      Object.assign(api.state, { events: [], categories: [] })
      open('/organizacion', 'org-1')
      expect(await screen.findByText('Todavía no tienes carreras registradas.')).toBeInTheDocument()
      expect(await screen.findByText('Todavía no hay categorías.')).toBeInTheDocument()
      expect(screen.getByLabelText('Carrera')).toBeDisabled()
    })

    test.each([
      ['una página 502 de la plataforma, sin mostrar su HTML', { status: 502, html: '<h1>Bad Gateway</h1>' },
        'El servidor no está disponible en este momento. Intenta nuevamente en unos minutos.'],
      ['un corte de conexión', { cut: true }, 'No pudimos conectar con RaceTrack. Intenta nuevamente.'],
      ['un error con mensaje de la API', { status: 500, message: 'Error interno del servidor' }, 'Error interno del servidor'],
    ])('informa %s y se recupera al reintentar', async (_case, failure, message) => {
      api.state.failures['GET /events/mine'] = failure
      open('/organizacion', 'org-1')
      expect(await screen.findByText(message)).toHaveAttribute('role', 'alert')
      expect(document.body).not.toHaveTextContent('Bad Gateway')
      // Las demás secciones siguen disponibles.
      expect(await screen.findByRole('table', { name: 'Categorías' })).toBeInTheDocument()

      delete api.state.failures['GET /events/mine']
      click('Reintentar')
      expect(await screen.findByRole('table', { name: 'Carreras que organizas' })).toBeInTheDocument()
      expect(screen.queryByText(message)).not.toBeInTheDocument()
    })

    test('los enlaces del panel y el botón Participantes llevan el foco a su sección', async () => {
      await openPanel()
      for (const name of ['Mis carreras', 'Categorías', 'Participantes y resultados', 'Usuarios y roles']) {
        fireEvent.click(screen.getByRole('link', { name }))
        expect(screen.getByRole('heading', { name })).toHaveFocus()
      }
      click('Participantes de Carrera del Río')
      expect(await screen.findByRole('table', { name: 'Inscritos en Carrera del Río' })).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('heading', { name: 'Participantes y resultados' })).toHaveFocus())
      expect(screen.getByLabelText('Carrera')).toHaveValue('ev-1')
    })

    test('una sesión rechazada durante una operación vuelve al inicio de sesión', async () => {
      await openPanel()
      api.state.users[0].active = false
      click('Cancelar Carrera del Río')
      click('Sí, cancelar carrera')
      expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
      expect(sessionStorage.getItem(sessionKey)).toBeNull()
      expect(api.state.events[0].status).toBe('active')
    })
  })

  describe('carreras', () => {
    test('valida el formulario sin llamar a la API y crea la carrera con los datos exactos', async () => {
      await openPanel()
      click('Nueva carrera')
      click('Crear carrera')
      expect(screen.getByText('El nombre debe tener entre 2 y 150 caracteres.')).toBeInTheDocument()
      expect(api.sent('POST', '/events')).toEqual([])

      type('Nombre', '  Nocturna 5K ')
      type('Fecha y hora', '2031-05-01T19:30')
      type('Lugar', 'Plaza')
      type('Distancia (km)', '5')
      type('Cupo', '80')
      click('Crear carrera')

      expect(await screen.findByText('Carrera «Nocturna 5K» creada y publicada en el catálogo.')).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      // El dueño y el estado los decide el servidor: no se envían.
      expect(api.sent('POST', '/events').map(item => item.body)).toEqual([
        { name: 'Nocturna 5K', date: new Date('2031-05-01T19:30').toISOString(), location: 'Plaza', distance: 5, capacity: 80 },
      ])
      expect(row('Nocturna 5K').getByText('0 / 80')).toBeInTheDocument()
    })

    test('si el servidor rechaza la edición, conserva los datos y permite reintentar', async () => {
      await openPanel()
      api.state.failures['PATCH /events/ev-1'] = { status: 409, message: 'El cupo no puede ser menor que los inscritos' }
      click('Editar Carrera del Río')
      type('Lugar', 'Puente')
      click('Guardar cambios')
      expect(await screen.findByRole('alert')).toHaveTextContent('El cupo no puede ser menor que los inscritos')
      expect(screen.getByLabelText('Lugar')).toHaveValue('Puente')

      delete api.state.failures['PATCH /events/ev-1']
      click('Guardar cambios')
      expect(await screen.findByText('Cambios de «Carrera del Río» guardados.')).toBeInTheDocument()
      expect(api.sent('PATCH', '/events/ev-1').at(-1).body).toEqual({ location: 'Puente' })
    })

    test('cancela solo después de confirmar y retira las acciones de edición', async () => {
      await openPanel()
      click('Cancelar Carrera del Río')
      click('Volver')
      expect(api.sent('PATCH', '/events/ev-1/cancel')).toEqual([])

      click('Cancelar Carrera del Río')
      click('Sí, cancelar carrera')
      expect(await screen.findByText(/quedó cancelada/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Editar Carrera del Río' })).not.toBeInTheDocument()
      expect(row('Carrera del Río').getByText('Cancelada')).toBeInTheDocument()
    })

    test('si la operación se guarda y falla la recarga, lo distingue', async () => {
      await openPanel()
      click('Cancelar Carrera del Río')
      api.state.failures['GET /events/mine'] = { cut: true }
      click('Sí, cancelar carrera')
      expect(await screen.findByText(/Los cambios se guardaron, pero no pudimos actualizar el listado/)).toBeInTheDocument()
      expect(screen.getByText(/quedó cancelada/)).toBeInTheDocument()
    })
  })

  test('crea una categoría, avisa si el nombre se repite, la edita y la desactiva', async () => {
    await openPanel()
    click('Nueva categoría')
    type('Nombre', 'ABIERTA')
    click('Crear categoría')
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe una categoria con ese nombre')

    type('Nombre', 'Juvenil')
    click('Crear categoría')
    expect(await screen.findByText('Categoría «Juvenil» creada.')).toBeInTheDocument()

    click('Editar Juvenil')
    type('Descripción (opcional)', 'Hasta 17 años')
    click('Guardar cambios')
    expect(await screen.findByText('Categoría «Juvenil» actualizada.')).toBeInTheDocument()
    expect(api.sent('PATCH', '/categories/cat-3')[0].body).toEqual({ description: 'Hasta 17 años' })

    click('Desactivar Juvenil')
    click('Sí, desactivar')
    expect(await screen.findByText('La categoría «Juvenil» quedó inactiva.')).toBeInTheDocument()
    expect(api.state.categories.at(-1)).toMatchObject({ name: 'Juvenil', status: 'inactive' })
  })

  describe('participantes y resultados', () => {
    test('registra un tiempo en milisegundos y actualiza la clasificación', async () => {
      await openPanel()
      type('Carrera', 'ev-1')
      fireEvent.click(await screen.findByRole('button', { name: 'Registrar tiempo de Rita Corredora' }))
      click('Registrar tiempo')
      expect(screen.getByRole('alert')).toHaveTextContent('El tiempo debe ser mayor que cero.')
      expect(api.sent('POST', '/results')).toEqual([])

      type('Minutos', '42')
      type('Segundos', '10.5')
      click('Registrar tiempo')
      expect(await screen.findByText('Tiempo 0:42:10.500 registrado para Rita Corredora.')).toBeInTheDocument()
      expect(api.sent('POST', '/results')[0].body).toEqual({ eventId: 'ev-1', registrationId: 'reg-1', timeMs: 2530500 })
      expect(await screen.findByRole('button', { name: 'Corregir tiempo de Rita Corredora' })).toBeInTheDocument()
    })

    test('en una carrera cancelada no permite registrar tiempos', async () => {
      api.state.events[0].status = 'cancelled'
      await openPanel()
      type('Carrera', 'ev-1')
      expect(await screen.findByRole('table', { name: 'Inscritos en Carrera del Río' })).toBeInTheDocument()
      expect(screen.getByText(/Esta carrera está cancelada/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Registrar tiempo/ })).not.toBeInTheDocument()
    })
  })

  describe('usuarios y roles', () => {
    test('lista los datos del servidor y no permite editar cuentas inactivas', async () => {
      await openPanel()
      expect(screen.getByText('3 usuarios')).toBeInTheDocument()
      expect(row('ivan@example.test').getByText('No editable')).toBeInTheDocument()
      expect(row('olga@example.test').getByText('Tu cuenta')).toBeInTheDocument()
    })

    test('busca y filtra en el servidor', async () => {
      await openPanel()
      type('Buscar por nombre o correo', ' rita ')
      click('Buscar')
      expect(await screen.findByText('1 usuario')).toBeInTheDocument()
      expect(api.sent('GET', '/users').at(-1).query.get('search')).toBe('rita')

      type('Rol', 'organizador')
      expect(await screen.findByText('Ningún usuario coincide con la búsqueda.')).toBeInTheDocument()
    })

    test('cambia un rol solo después de confirmarlo', async () => {
      await openPanel()
      click('Editar usuario Rita Corredora')
      const dialog = within(screen.getByRole('dialog'))
      fireEvent.change(dialog.getByLabelText('Rol'), { target: { value: 'organizador' } })
      click('Guardar')
      expect(screen.getByRole('dialog', { name: '¿Confirmas el cambio de rol?' })).toBeInTheDocument()
      expect(api.sent('PATCH', '/users/run-1')).toEqual([])

      click('Sí, cambiar rol')
      expect(await screen.findByText(/Rita Corredora: Organizador/)).toBeInTheDocument()
      expect(api.sent('PATCH', '/users/run-1')[0].body).toEqual({ role: 'organizador' })
    })

    test('no ofrece cambiar el rol propio', async () => {
      await openPanel()
      click('Editar usuario Olga Organizadora')
      expect(within(screen.getByRole('dialog')).getByLabelText('Rol')).toBeDisabled()
      expect(screen.getByText(/No puedes cambiar tu propio rol/)).toBeInTheDocument()
    })

    test('un error al guardar conserva el formulario y no cambia los datos', async () => {
      await openPanel()
      api.state.failures['PATCH /users/run-1'] = { status: 500, message: 'detalle interno' }
      click('Editar usuario Rita Corredora')
      type('Nombre', 'Rita Nueva')
      click('Guardar')
      expect(await screen.findByRole('alert')).toHaveTextContent('no se guardaron los cambios')
      expect(screen.getByLabelText('Nombre')).toHaveValue('Rita Nueva')
      expect(api.state.users[1].name).toBe('Rita Corredora')
    })
  })
})
