import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, errorMessage } from '../api/axiosClient'
import { useAuth } from '../store/useAuth'

// RACE-66: vista inicial protegida del organizador.
// Muestra datos reales (sus carreras). La gestion completa llega en RACE-67.
export default function OrganizerPanel() {
  const { user } = useAuth()
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    api.get('/events/mine?limit=100', { signal: controller.signal })
      .then(({ data }) => {
        setEvents(data.data.events)
        setError('')
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(errorMessage(failure))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [attempt])

  function retry() {
    setLoading(true)
    setError('')
    setAttempt((value) => value + 1)
  }

  const dateFormat = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' })

  return (
    <section className="panel" aria-labelledby="organizer-title">
      <h1 id="organizer-title">Panel de organización</h1>
      <p>Hola, <strong>{user.name}</strong>. Aquí ves las carreras que organizas.</p>
      <p className="hint" id="organizer-scope">
        La creación, edición y cancelación de carreras, la gestión de categorías y el registro
        de resultados desde este panel se habilitarán en la siguiente entrega (RACE-67).
      </p>

      <h2 className="section-title">Mis carreras</h2>

      {loading && <p role="status">Cargando tus carreras…</p>}

      {error && (
        <div>
          <p role="alert">{error}</p>
          <button type="button" onClick={retry}>Reintentar</button>
        </div>
      )}

      {!loading && !error && events.length === 0 && (
        <p id="organizer-empty">Todavía no tienes carreras registradas.</p>
      )}

      {!loading && !error && events.length > 0 && (
        <div className="table-scroll">
          <table id="organizer-events">
            <caption className="visually-hidden">Carreras que organizas</caption>
            <thead>
              <tr>
                <th scope="col">Carrera</th>
                <th scope="col">Fecha</th>
                <th scope="col">Estado</th>
                <th scope="col">Inscritos</th>
                <th scope="col"><span className="visually-hidden">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event._id}>
                  <td>{event.name}</td>
                  <td>{dateFormat.format(new Date(event.date))}</td>
                  <td>{event.status === 'active' ? 'Activa' : 'Cancelada'}</td>
                  <td>{event.registeredCount} / {event.capacity}</td>
                  <td>
                    <Link to={`/clasificacion/${event._id}`}>
                      Clasificación<span className="visually-hidden"> de {event.name}</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
