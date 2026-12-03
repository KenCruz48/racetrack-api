import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/axiosClient'
import { useAuth } from '../store/useAuth'
import Avatar from '../components/Avatar'
import CategoriesSection from '../components/admin/CategoriesSection'
import EventsSection, { EVENTS_PAGE_SIZE } from '../components/admin/EventsSection'
import ResultsSection from '../components/admin/ResultsSection'
import UsersSection from '../components/admin/UsersSection'
import { useResource } from '../components/admin/useResource'

// RACE-67: panel administrativo del organizador (ruta protegida /organizacion,
// rol organizador; RACE-66). Toda operación usa la API real, que vuelve a
// comprobar JWT, usuario activo, rol vigente y propiedad del evento.
export default function AdminDashboard() {
  const { user } = useAuth()
  // Se reinicia por completo al cambiar de cuenta: ninguna respuesta de una
  // sesión anterior puede mostrarse en la siguiente.
  return <Dashboard key={user.id} user={user} />
}

function Dashboard({ user }) {
  const { logout } = useAuth()
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState('')

  const loadEvents = useCallback((signal) => api
    .get(page === 1 ? `/events/mine?limit=${EVENTS_PAGE_SIZE}` : `/events/mine?limit=${EVENTS_PAGE_SIZE}&page=${page}`, { signal })
    .then(({ data }) => data.data.events), [page])
  const loadCategories = useCallback((signal) => api
    .get('/categories?limit=100', { signal })
    .then(({ data }) => data.data), [])

  const events = useResource(loadEvents)
  const categories = useResource(loadCategories)

  function focusHeading(id) {
    const heading = document.getElementById(id)
    if (!heading) return
    if (typeof heading.scrollIntoView === 'function') heading.scrollIntoView({ block: 'start', behavior: 'smooth' })
    heading.focus({ preventScroll: true })
  }

  function manageResults(eventId) {
    setSelectedId(eventId)
    requestAnimationFrame(() => focusHeading('results-title'))
  }

  // RACE-68: navegación interna del panel; mueve también el foco del teclado.
  function jump(click, id) {
    click.preventDefault()
    focusHeading(id)
  }

  const list = events.data || []
  const [now] = useState(() => new Date())
  const summary = [
    ['Carreras', list.length, 'summary-total'],
    ['Activas', list.filter((event) => event.status === 'active').length, 'summary-active'],
    ['Próximas', list.filter((event) => event.status === 'active' && new Date(event.date) > now).length, 'summary-upcoming'],
    ['Canceladas', list.filter((event) => event.status === 'cancelled').length, 'summary-cancelled'],
    ['Inscritos', list.reduce((total, event) => total + (event.registeredCount || 0), 0), 'summary-registered'],
  ]

  return (
    <div className="admin">
      <section className="panel admin-header">
        <div className="admin-account">
          <Avatar user={user} decorative />
          <div>
            <h1 id="organizer-title">Panel de organización</h1>
            <p>Hola, <strong>{user.name}</strong>. Gestiona tus carreras, las categorías, los resultados y los usuarios.</p>
          </div>
        </div>
        <nav className="admin-nav" aria-label="Secciones del panel">
          <a href="#events-title" onClick={(click) => jump(click, 'events-title')}>Mis carreras</a>
          <a href="#categories-title" onClick={(click) => jump(click, 'categories-title')}>Categorías</a>
          <a href="#results-title" onClick={(click) => jump(click, 'results-title')}>Participantes y resultados</a>
          <a href="#users-title" id="dashboard-users-link" onClick={(click) => jump(click, 'users-title')}>Usuarios y roles</a>
        </nav>
        <div className="actions">
          <Link to="/mi-perfil" id="dashboard-profile">Editar mi perfil</Link>
          <button type="button" className="ghost" id="dashboard-logout" onClick={() => logout()}>Cerrar sesión</button>
        </div>
        {events.data && (
          <dl className="summary" id="organizer-summary" aria-label="Resumen de tus carreras">
            {summary.map(([label, value, id]) => (
              <div className="stat" key={id}>
                <dt>{label}</dt>
                <dd id={id}>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <EventsSection resource={events} page={page} onPage={setPage} onManageResults={manageResults} />
      <CategoriesSection resource={categories} />
      <ResultsSection events={events.data} categories={categories.data} selectedId={selectedId} onSelect={setSelectedId} />
      <UsersSection />
    </div>
  )
}
