import { useRef, useState } from 'react'
import { api, errorMessage } from '../../api/axiosClient'
import Modal from './Modal'
import { ROLE_LABEL, ROLE_PERMISSIONS } from './roles'

// RACE-68: editar nombre y rol de un usuario (PATCH /users/:id).
// - Solo se envían los campos modificados; el backend acepta únicamente
//   name y role y vuelve a comprobar el rol vigente del solicitante.
// - Un cambio de rol exige un segundo paso de confirmación explícita.
// - El propio rol no se puede cambiar: el selector queda deshabilitado.
// - Ante un error el modal sigue abierto con los datos ingresados.
function failureMessage(failure) {
  const status = failure.response?.status
  if (status === 403) return `${errorMessage(failure)}. Actualizamos tus permisos con los datos del servidor.`
  if (status === 404) return 'El usuario ya no existe. Cierra este formulario y actualiza el listado.'
  if (status >= 500) return 'Ocurrió un error interno y no se guardaron los cambios. Tus datos siguen en el formulario: intenta nuevamente.'
  return errorMessage(failure)
}

export default function UserForm({ target, isSelf, onSaved, onClose }) {
  const [name, setName] = useState(target.name)
  const [role, setRole] = useState(target.role)
  const [step, setStep] = useState('edit') // 'edit' | 'confirm'
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)

  function changes() {
    const body = {}
    const trimmed = name.trim()
    if (trimmed !== target.name) body.name = trimmed
    if (!isSelf && role !== target.role) body.role = role
    return body
  }

  async function send() {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setServerError('')
    try {
      const { data } = await api.patch(`/users/${target.id}`, changes())
      onSaved(data.data.user, data.message)
    } catch (failure) {
      setServerError(failureMessage(failure))
      setStep('edit')
      sending.current = false
      setBusy(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    if (sending.current) return
    setServerError('')
    const found = {}
    const trimmed = name.trim()
    if (trimmed.length < 2 || trimmed.length > 100) found.name = 'El nombre debe tener entre 2 y 100 caracteres.'
    if (!ROLE_LABEL[role]) found.role = 'Selecciona un rol válido.'
    setErrors(found)
    if (Object.keys(found).length > 0) return

    const body = changes()
    if (Object.keys(body).length === 0) {
      setServerError('No hay cambios para guardar.')
      return
    }
    if (body.role) {
      setStep('confirm')
      return
    }
    send()
  }

  if (step === 'confirm') {
    return (
      <Modal
        id="user-role-dialog"
        title="¿Confirmas el cambio de rol?"
        description="Modificar el rol cambia los permisos del usuario."
        onClose={onClose}
        busy={busy}
      >
        <div className="confirm-body">
          <p>
            <strong>{name.trim()}</strong> pasará de <strong>{ROLE_LABEL[target.role]}</strong> a <strong>{ROLE_LABEL[role]}</strong>.
          </p>
          <p>{ROLE_PERMISSIONS[role]}</p>
          <p className="hint">El cambio se aplica desde su próxima solicitud, sin cerrar su sesión.</p>
        </div>
        <div className="actions modal-actions">
          <button type="button" className="ghost" onClick={() => setStep('edit')} disabled={busy} data-autofocus>
            Volver
          </button>
          <button type="button" id="user-role-confirm" className={role === 'organizador' ? undefined : 'danger'} onClick={send} disabled={busy}>
            {busy ? 'Guardando…' : 'Sí, cambiar rol'}
          </button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      id="user-modal"
      title={`Editar ${target.name}`}
      description={`${target.email} · Rol actual: ${ROLE_LABEL[target.role]}`}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="user-name">Nombre</label>
          <input
            id="user-name"
            value={name}
            maxLength={100}
            disabled={busy}
            required
            data-autofocus
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? 'user-name-error' : undefined}
            onChange={(change) => { setName(change.target.value); setErrors((current) => ({ ...current, name: undefined })) }}
          />
          {errors.name && <span id="user-name-error" className="field-error">{errors.name}</span>}
        </div>
        <div className="field">
          <label htmlFor="user-role">Rol</label>
          <select
            id="user-role"
            value={role}
            disabled={busy || isSelf}
            aria-invalid={errors.role ? true : undefined}
            aria-describedby={[isSelf && 'user-role-self', errors.role && 'user-role-error'].filter(Boolean).join(' ') || 'user-role-help'}
            onChange={(change) => { setRole(change.target.value); setErrors((current) => ({ ...current, role: undefined })) }}
          >
            {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {isSelf
            ? <span id="user-role-self" className="hint">No puedes cambiar tu propio rol; pídeselo a otro organizador. Así el sistema nunca se queda sin organizadores.</span>
            : <span id="user-role-help" className="hint">{ROLE_PERMISSIONS[role]}</span>}
          {errors.role && <span id="user-role-error" className="field-error">{errors.role}</span>}
        </div>
        {serverError && <p role="alert" id="user-form-error" className="form-error">{serverError}</p>}
        <div className="actions modal-actions">
          <button type="button" className="ghost" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" id="user-save" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  )
}
