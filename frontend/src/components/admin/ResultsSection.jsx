import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api/axiosClient'
import ResultForm from './ResultForm'
import { dateFormat, formatTime } from './format'
import { useResource } from './useResource'

const LIMIT = 100

// RACE-67: participantes y resultados de una carrera propia.
// GET /events/:id/participants (solo el propietario), GET /events/:id/ranking
// (público) y POST /results (solo el propietario, carrera activa).
export default function ResultsSection({ events, categories, selectedId, onSelect }) {
  const event = events?.find((item) => item._id === selectedId)

  return (
    <section className="panel admin-section" aria-labelledby="results-title" id="results-section">
      <h2 id="results-title" className="section-title" tabIndex={-1}>Participantes y resultados</h2>
      <div className="field narrow">
        <label htmlFor="results-event">Carrera</label>
        <select id="results-event" value={event ? selectedId : ''} onChange={(change) => onSelect(change.target.value)} disabled={!events?.length}>
          <option value="">Selecciona una carrera</option>
          {events?.map((item) => (
            <option key={item._id} value={item._id}>
              {`${item.name} · ${dateFormat.format(new Date(item.date))}${item.status === 'cancelled' ? ' (cancelada)' : ''}`}
            </option>
          ))}
        </select>
      </div>
      {!event && <p className="hint">Elige una de tus carreras para consultar sus inscritos y registrar tiempos.</p>}
      {event && <EventResults key={event._id} event={event} categories={categories} />}
    </section>
  )
}

function EventResults({ event, categories }) {
  const load = useCallback((signal) => Promise.all([
    api.get(`/events/${event._id}/participants?limit=${LIMIT}`, { signal }),
    api.get(`/events/${event._id}/ranking?limit=${LIMIT}`, { signal }),
  ]).then(([participants, ranking]) => ({
    participants: participants.data.data.participants,
    ranking: ranking.data.data,
  })), [event._id])
  const { data, loading, error, retry, reload } = useResource(load)
  const [selected, setSelected] = useState(null)
  const [message, setMessage] = useState('')
  const [refreshFailed, setRefreshFailed] = useState(false)

  const categoryName = (id) => categories?.find((item) => item._id === id)?.name || 'Sin categoría'
  const times = new Map((data?.ranking.ranking || []).map((row) => [String(row.registrationId), row]))
  const cancelled = event.status === 'cancelled'

  async function saved(result) {
    const name = selected.participant?.name || 'el participante'
    setSelected(null)
    setMessage(`Tiempo ${formatTime(result.timeMs)} registrado para ${name}.`)
    setRefreshFailed(false)
    const ok = await reload()
    setRefreshFailed(!ok)
  }

  return (
    <div className="results-body">
      {cancelled && (
        <p className="notice" id="results-cancelled">
          Esta carrera está cancelada: puedes consultar sus inscritos y su clasificación, pero no registrar nuevos tiempos.
        </p>
      )}
      {message && <p role="status" id="results-status" className="success">{message}</p>}
      {loading && <p role="status">Cargando participantes…</p>}
      {error && !data && (
        <div>
          <p role="alert">{error}</p>
          <button type="button" onClick={retry}>Reintentar participantes</button>
        </div>
      )}
      {error && data && refreshFailed && (
        <div className="notice">
          <p role="alert">El tiempo se guardó, pero no pudimos actualizar la lista: {error}</p>
          <button type="button" className="ghost" onClick={retry}>Actualizar lista</button>
        </div>
      )}

      {!loading && data && (
        <>
          <h3 className="subsection-title">Inscritos ({data.participants.length})</h3>
          {data.participants.length === 0 ? (
            <p id="participants-empty">Esta carrera todavía no tiene inscripciones activas.</p>
          ) : (
            <div className="table-scroll">
              <table id="admin-participants">
                <caption className="visually-hidden">Inscritos en {event.name}</caption>
                <thead>
                  <tr>
                    <th scope="col">Participante</th>
                    <th scope="col">Categoría</th>
                    <th scope="col">Tiempo vigente</th>
                    <th scope="col">Puesto</th>
                    <th scope="col"><span className="visually-hidden">Acciones</span></th>
                  </tr>
                </thead>
                <tbody>
                  {data.participants.map((row) => {
                    const time = times.get(String(row.id))
                    const name = row.participant?.name || 'Participante'
                    return (
                      <tr key={row.id} data-registration-id={row.id}>
                        <td>{name}</td>
                        <td>{categoryName(row.category)}</td>
                        <td>{time ? formatTime(time.timeMs) : <span className="hint">Sin tiempo</span>}</td>
                        <td>{time ? time.rank : '—'}</td>
                        <td>
                          {!cancelled && (
                            <button type="button" className="ghost small" onClick={() => { setMessage(''); setSelected(row) }} aria-label={`${time ? 'Corregir tiempo' : 'Registrar tiempo'} de ${name}`}>
                              {time ? 'Corregir tiempo' : 'Registrar tiempo'}
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {data.participants.length === LIMIT && <p className="hint">Se muestran los primeros {LIMIT} inscritos.</p>}

          <h3 className="subsection-title">Clasificación actual</h3>
          {data.ranking.total === 0 ? (
            <p id="ranking-empty">Todavía no hay resultados registrados.</p>
          ) : (
            <ol className="ranking-list" id="admin-ranking">
              {data.ranking.ranking.map((row) => (
                <li key={row.registrationId}>
                  <span className="rank">{row.rank}.</span> {row.participant.name} — {formatTime(row.timeMs)}
                </li>
              ))}
            </ol>
          )}
          <p><Link to={`/clasificacion/${event._id}`}>Ver la clasificación pública</Link></p>
        </>
      )}

      {selected && (
        <ResultForm
          event={event}
          row={selected}
          currentTime={times.get(String(selected.id))?.timeMs}
          onClose={() => setSelected(null)}
          onSaved={saved}
        />
      )}
    </div>
  )
}
