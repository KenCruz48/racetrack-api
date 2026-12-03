import { useRef, useState } from 'react'
import { errorMessage } from '../../api/axiosClient'
import Modal from './Modal'

// RACE-67: confirmación explícita para operaciones sensibles (cancelar evento,
// desactivar categoría, reemplazar un tiempo). El botón por defecto es
// "Volver", que descarta la acción; el de confirmación se diferencia visualmente.
// Si la operación falla, el diálogo sigue abierto con el error y permite
// reintentar o cerrar.
export default function ConfirmDialog({ id, title, children, confirmLabel, onConfirm, onClose, danger = true }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)

  async function confirm() {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try {
      await onConfirm()
    } catch (failure) {
      setError(errorMessage(failure))
      running.current = false
      setBusy(false)
    }
  }

  return (
    <Modal id={id} title={title} onClose={onClose} busy={busy}>
      <div className="confirm-body">{children}</div>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="actions modal-actions">
        <button type="button" className="ghost" onClick={onClose} disabled={busy} data-autofocus>
          Volver
        </button>
        <button type="button" className={danger ? 'danger' : undefined} onClick={confirm} disabled={busy} data-confirm>
          {busy ? 'Procesando…' : confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
