import { useRef, useState } from 'react'
import { api, errorMessage } from '../../api/axiosClient'
import Modal from './Modal'
import { toLocalInput } from './format'

// RACE-67: crear o editar un evento con los campos reales de la API
// (name, date, location, distance, capacity). El propietario lo asigna el
// backend desde el JWT; el estado solo cambia mediante la cancelación.
export default function EventForm({ event, onSaved, onClose }) {
  const editing = Boolean(event)
  const initial = {
    name: event?.name ?? '',
    date: toLocalInput(event?.date),
    location: event?.location ?? '',
    distance: event ? String(event.distance) : '',
    capacity: event ? String(event.capacity) : '',
  }
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)

  function change(field) {
    return (changeEvent) => {
      setValues((current) => ({ ...current, [field]: changeEvent.target.value }))
      setErrors((current) => ({ ...current, [field]: undefined }))
    }
  }

  function validate() {
    const found = {}
    const name = values.name.trim()
    if (name.length < 2 || name.length > 150) found.name = 'El nombre debe tener entre 2 y 150 caracteres.'
    const location = values.location.trim()
    if (!location || location.length > 200) found.location = 'Indica el lugar (máximo 200 caracteres).'
    const date = new Date(values.date)
    if (!values.date || Number.isNaN(date.getTime())) found.date = 'Indica una fecha y hora válidas.'
    else if ((!editing || values.date !== initial.date) && date <= new Date()) {
      found.date = 'La fecha debe ser futura para que los corredores puedan inscribirse.'
    }
    const distance = Number(values.distance)
    if (values.distance === '' || !Number.isFinite(distance) || distance < 0.1) found.distance = 'La distancia debe ser de al menos 0,1 km.'
    const capacity = Number(values.capacity)
    if (values.capacity === '' || !Number.isSafeInteger(capacity) || capacity < 1) found.capacity = 'El cupo debe ser un número entero mayor que cero.'
    else if (editing && capacity < event.registeredCount) {
      found.capacity = `El cupo no puede ser menor que los ${event.registeredCount} inscritos actuales.`
    }
    return found
  }

  function payload() {
    const body = {
      name: values.name.trim(),
      date: new Date(values.date).toISOString(),
      location: values.location.trim(),
      distance: Number(values.distance),
      capacity: Number(values.capacity),
    }
    if (!editing) return body
    // PATCH solo admite campos modificados de la lista permitida.
    const changed = {}
    if (body.name !== event.name) changed.name = body.name
    if (values.date !== initial.date) changed.date = body.date
    if (body.location !== event.location) changed.location = body.location
    if (body.distance !== event.distance) changed.distance = body.distance
    if (body.capacity !== event.capacity) changed.capacity = body.capacity
    return changed
  }

  async function submit(submitEvent) {
    submitEvent.preventDefault()
    if (sending.current) return
    setServerError('')
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0) return

    const body = payload()
    if (editing && Object.keys(body).length === 0) {
      setServerError('No hay cambios para guardar.')
      return
    }

    sending.current = true
    setBusy(true)
    try {
      const { data } = editing
        ? await api.patch(`/events/${event._id}`, body)
        : await api.post('/events', body)
      // POST devuelve "id"; el listado usa "_id".
      const saved = { ...data.data, _id: data.data._id ?? data.data.id }
      onSaved(saved)
    } catch (failure) {
      // Se conservan los datos escritos para corregir o reintentar.
      setServerError(errorMessage(failure))
      sending.current = false
      setBusy(false)
    }
  }

  const field = (name) => ({
    id: `event-${name}`,
    name,
    value: values[name],
    onChange: change(name),
    disabled: busy,
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `event-${name}-error` : undefined,
  })
  const fieldError = (name) => errors[name] && <span id={`event-${name}-error`} className="field-error">{errors[name]}</span>

  return (
    <Modal
      id="event-modal"
      title={editing ? `Editar ${event.name}` : 'Nueva carrera'}
      description={editing
        ? 'Solo se guardan los campos que cambies. El estado y el propietario no se editan aquí.'
        : 'La carrera quedará a tu nombre y visible en el catálogo mientras esté activa.'}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="event-name">Nombre</label>
          <input {...field('name')} maxLength={150} required data-autofocus />
          {fieldError('name')}
        </div>
        <div className="field">
          <label htmlFor="event-date">Fecha y hora</label>
          <input {...field('date')} type="datetime-local" required />
          {fieldError('date')}
        </div>
        <div className="field">
          <label htmlFor="event-location">Lugar</label>
          <input {...field('location')} maxLength={200} required />
          {fieldError('location')}
        </div>
        <div className="form-row">
          <div className="field">
            <label htmlFor="event-distance">Distancia (km)</label>
            <input {...field('distance')} type="number" min="0.1" step="0.1" inputMode="decimal" required />
            {fieldError('distance')}
          </div>
          <div className="field">
            <label htmlFor="event-capacity">Cupo</label>
            <input {...field('capacity')} type="number" min={editing ? Math.max(1, event.registeredCount) : 1} step="1" inputMode="numeric" required />
            {fieldError('capacity')}
          </div>
        </div>
        {editing && <p className="hint">Inscritos actuales: {event.registeredCount}.</p>}
        {serverError && <p role="alert" id="event-form-error" className="form-error">{serverError}</p>}
        <div className="actions modal-actions">
          <button type="button" className="ghost" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" id="event-save" disabled={busy}>
            {busy ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear carrera'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
