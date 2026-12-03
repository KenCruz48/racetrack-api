import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api/axiosClient'
import ConfirmDialog from './ConfirmDialog'
import EventForm from './EventForm'
import { STATUS_LABEL, dateFormat } from './format'

export const EVENTS_PAGE_SIZE = 100

// RACE-67: gestión de las carreras del organizador (GET /events/mine,
// POST /events, PATCH /events/:id y PATCH /events/:id/cancel).
export default function EventsSection({ resource, page, onPage, onManageResults }) {
  const { data: events, loading, error, retry, reload, setData } = resource
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [dialog, setDialog] = useState(null) // { type: 'create' | 'edit' | 'cancel', event }
  const [message, setMessage] = useState('')
  const [refreshFailed, setRefreshFailed] = useState(false)

  // Aplica el resultado de la operación ya confirmada por la API y luego
  // refresca el listado; un fallo al refrescar no anula la operación.
  async function applied(saved, text) {
    setDialog(null)
    setData((current) => {
      const list = current || []
      return list.some((item) => item._id === saved._id)
        ? list.map((item) => (item._id === saved._id ? { ...item, ...saved } : item))
        : [...list, saved]
    })
    setMessage(text)
    setRefreshFailed(false)
    const ok = await reload()
    setRefreshFailed(!ok)
  }

  async function cancelEvent(event) {
    const { data } = await api.patch(`/events/${event._id}/cancel`)
    await applied(data.data, `La carrera «${event.name}» quedó cancelada. Su historial se conserva.`)
  }

  const term = query.trim().toLocaleLowerCase('es')
  const visible = (events || []).filter((event) =>
    (status === 'all' || event.status === status)
    && (!term || `${event.name} ${event.location}`.toLocaleLowerCase('es').includes(term)))

  return (
    <section className="panel admin-section" aria-labelledby="events-title">
      <div className="section-head">
        <h2 id="events-title" className="section-title" tabIndex={-1}>Mis carreras</h2>
        <button type="button" id="event-create" onClick={() => { setMessage(''); setDialog({ type: 'create' }) }}>
          Nueva carrera
        </button>
      </div>

      {message && <p role="status" id="events-status" className="success">{message}</p>}

      {loading && <p role="status">Cargando tus carreras…</p>}

      {error && !events && (
        <div>
          <p role="alert">{error}</p>
          <button type="button" onClick={retry}>Reintentar</button>
        </div>
      )}

      {error && events && refreshFailed && (
        <div className="notice">
          <p role="alert">Los cambios se guardaron, pero no pudimos actualizar el listado: {error}</p>
          <button type="button" className="ghost" onClick={retry}>Actualizar listado</button>
        </div>
      )}

      {!loading && events && events.length === 0 && (
        <p id="organizer-empty">Todavía no tienes carreras registradas.</p>
      )}

      {!loading && events && events.length > 0 && (
        <>
          <div className="toolbar" role="search" aria-label="Filtrar carreras">
            <div className="field">
              <label htmlFor="event-search">Buscar por nombre o lugar</label>
              <input id="event-search" type="search" value={query} onChange={(change) => setQuery(change.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="event-filter">Estado</label>
              <select id="event-filter" value={status} onChange={(change) => setStatus(change.target.value)}>
                <option value="all">Todas</option>
                <option value="active">Activas</option>
                <option value="cancelled">Canceladas</option>
              </select>
            </div>
          </div>
          <p className="hint" aria-live="polite">{visible.length} de {events.length} carreras</p>

          <div className="table-scroll">
            <table id="organizer-events">
              <caption className="visually-hidden">Carreras que organizas</caption>
              <thead>
                <tr>
                  <th scope="col">Carrera</th>
                  <th scope="col">Fecha</th>
                  <th scope="col">Lugar</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Inscritos</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((event) => (
                  <tr key={event._id} data-event-id={event._id}>
                    <td>{event.name}<span className="cell-meta">{event.distance} km</span></td>
                    <td>{dateFormat.format(new Date(event.date))}</td>
                    <td>{event.location}</td>
                    <td><span className={`status status-${event.status}`}>{STATUS_LABEL[event.status]}</span></td>
                    <td>{event.registeredCount} / {event.capacity}</td>
                    <td>
                      <div className="row-actions">
                        {event.status === 'active' && (
                          <>
                            <button type="button" className="ghost small" onClick={() => { setMessage(''); setDialog({ type: 'edit', event }) }} aria-label={`Editar ${event.name}`}>
                              Editar
                            </button>
                            <button type="button" className="ghost small danger-text" onClick={() => { setMessage(''); setDialog({ type: 'cancel', event }) }} aria-label={`Cancelar ${event.name}`}>
                              Cancelar
                            </button>
                          </>
                        )}
                        <button type="button" className="ghost small" onClick={() => onManageResults(event._id)} aria-label={`Participantes de ${event.name}`}>
                          Participantes
                        </button>
                        <Link to={`/clasificacion/${event._id}`} aria-label={`Clasificación de ${event.name}`}>
                          Clasificación
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {visible.length === 0 && <p>Ninguna carrera coincide con el filtro.</p>}
        </>
      )}

      {(page > 1 || events?.length === EVENTS_PAGE_SIZE) && (
        <div className="actions pagination">
          <button type="button" className="ghost" disabled={page === 1 || loading} onClick={() => onPage(page - 1)}>Anterior</button>
          <span>Página {page}</span>
          <button type="button" className="ghost" disabled={loading || events?.length !== EVENTS_PAGE_SIZE} onClick={() => onPage(page + 1)}>Siguiente</button>
        </div>
      )}

      {dialog?.type === 'create' && (
        <EventForm onClose={() => setDialog(null)} onSaved={(saved) => applied(saved, `Carrera «${saved.name}» creada y publicada en el catálogo.`)} />
      )}
      {dialog?.type === 'edit' && (
        <EventForm event={dialog.event} onClose={() => setDialog(null)} onSaved={(saved) => applied(saved, `Cambios de «${saved.name}» guardados.`)} />
      )}
      {dialog?.type === 'cancel' && (
        <ConfirmDialog
          id="event-cancel-dialog"
          title="¿Cancelar esta carrera?"
          confirmLabel="Sí, cancelar carrera"
          onClose={() => setDialog(null)}
          onConfirm={() => cancelEvent(dialog.event)}
        >
          <p><strong>{dialog.event.name}</strong> · {dateFormat.format(new Date(dialog.event.date))} · {dialog.event.registeredCount} inscritos</p>
          <p>Dejará de aparecer en el catálogo y no aceptará nuevas inscripciones ni resultados.
            Las inscripciones, los resultados y la clasificación se conservan. Esta acción no se puede deshacer desde el panel.</p>
        </ConfirmDialog>
      )}
    </section>
  )
}
