import { useRef, useState } from 'react'
import { api, errorMessage } from '../../api/axiosClient'
import Modal from './Modal'
import { formatTime, toMilliseconds } from './format'

// RACE-67: registrar el tiempo de una inscripción (POST /results con
// eventId, registrationId y timeMs). Regla existente (RACE-19/RACE-20): si la
// inscripción ya tiene tiempo, el nuevo registro prevalece en la clasificación
// y el anterior se conserva como historial; por eso se pide confirmación.
export default function ResultForm({ event, row, currentTime, onSaved, onClose }) {
  const [values, setValues] = useState({ hours: '', minutes: '', seconds: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const replacing = currentTime !== undefined

  const change = (field) => (input) => {
    setValues((current) => ({ ...current, [field]: input.target.value }))
    setError('')
  }

  async function submit(submitEvent) {
    submitEvent.preventDefault()
    if (sending.current) return
    const { ms, error: invalid } = toMilliseconds(values)
    if (invalid) {
      setError(invalid)
      return
    }
    sending.current = true
    setBusy(true)
    setError('')
    try {
      const { data } = await api.post('/results', { eventId: event._id, registrationId: row.id, timeMs: ms })
      onSaved(data.data)
    } catch (failure) {
      setError(errorMessage(failure))
      sending.current = false
      setBusy(false)
    }
  }

  const name = row.participant?.name || 'Participante'

  return (
    <Modal
      id="result-modal"
      title={`Registrar tiempo de ${name}`}
      description={`${event.name}. El tiempo se guarda en milisegundos, como lo usa la clasificación.`}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit} noValidate>
        {replacing && (
          <p className="notice" id="result-replace-warning">
            Ya tiene un tiempo de <strong>{formatTime(currentTime)}</strong>. Al guardar, el nuevo tiempo
            reemplaza al anterior en la clasificación; el registro anterior se conserva.
          </p>
        )}
        <fieldset className="time-fields" aria-describedby={error ? 'result-form-error' : undefined}>
          <legend>Tiempo oficial</legend>
          <div className="field">
            <label htmlFor="result-hours">Horas</label>
            <input id="result-hours" type="number" min="0" step="1" inputMode="numeric" value={values.hours} onChange={change('hours')} disabled={busy} data-autofocus />
          </div>
          <div className="field">
            <label htmlFor="result-minutes">Minutos</label>
            <input id="result-minutes" type="number" min="0" max="59" step="1" inputMode="numeric" value={values.minutes} onChange={change('minutes')} disabled={busy} />
          </div>
          <div className="field">
            <label htmlFor="result-seconds">Segundos</label>
            <input id="result-seconds" type="number" min="0" max="59.999" step="0.001" inputMode="decimal" value={values.seconds} onChange={change('seconds')} disabled={busy} />
          </div>
        </fieldset>
        {error && <p role="alert" id="result-form-error" className="form-error">{error}</p>}
        <div className="actions modal-actions">
          <button type="button" className="ghost" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" id="result-save" disabled={busy}>
            {busy ? 'Guardando…' : replacing ? 'Reemplazar tiempo' : 'Registrar tiempo'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
