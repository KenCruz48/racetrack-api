import { useRef, useState } from 'react'
import { api, errorMessage } from '../../api/axiosClient'
import Modal from './Modal'

// RACE-67: crear o editar una categoría (name, description). Las categorías
// son globales en el backend: no pertenecen a un evento ni a un organizador.
export default function CategoryForm({ category, onSaved, onClose }) {
  const editing = Boolean(category)
  const [name, setName] = useState(category?.name ?? '')
  const [description, setDescription] = useState(category?.description ?? '')
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)

  async function submit(event) {
    event.preventDefault()
    if (sending.current) return
    setServerError('')
    const found = {}
    const trimmed = name.trim()
    if (trimmed.length < 2 || trimmed.length > 150) found.name = 'El nombre debe tener entre 2 y 150 caracteres.'
    if (description.length > 500) found.description = 'La descripción admite máximo 500 caracteres.'
    setErrors(found)
    if (Object.keys(found).length > 0) return

    const body = {}
    if (!editing || trimmed !== category.name) body.name = trimmed
    if (!editing ? description.trim() !== '' : description.trim() !== (category.description ?? '')) body.description = description.trim()
    if (editing && Object.keys(body).length === 0) {
      setServerError('No hay cambios para guardar.')
      return
    }

    sending.current = true
    setBusy(true)
    try {
      const { data } = editing
        ? await api.patch(`/categories/${category._id}`, body)
        : await api.post('/categories', body)
      onSaved(data.data)
    } catch (failure) {
      setServerError(errorMessage(failure))
      sending.current = false
      setBusy(false)
    }
  }

  return (
    <Modal
      id="category-modal"
      title={editing ? `Editar ${category.name}` : 'Nueva categoría'}
      description="Las categorías son compartidas por todas las carreras. El nombre no puede repetirse."
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="category-name">Nombre</label>
          <input
            id="category-name"
            value={name}
            maxLength={150}
            disabled={busy}
            required
            data-autofocus
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? 'category-name-error' : undefined}
            onChange={(change) => { setName(change.target.value); setErrors((current) => ({ ...current, name: undefined })) }}
          />
          {errors.name && <span id="category-name-error" className="field-error">{errors.name}</span>}
        </div>
        <div className="field">
          <label htmlFor="category-description">Descripción (opcional)</label>
          <textarea
            id="category-description"
            value={description}
            rows={3}
            maxLength={500}
            disabled={busy}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={errors.description ? 'category-description-error' : undefined}
            onChange={(change) => { setDescription(change.target.value); setErrors((current) => ({ ...current, description: undefined })) }}
          />
          {errors.description && <span id="category-description-error" className="field-error">{errors.description}</span>}
        </div>
        {serverError && <p role="alert" id="category-form-error" className="form-error">{serverError}</p>}
        <div className="actions modal-actions">
          <button type="button" className="ghost" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" id="category-save" disabled={busy}>
            {busy ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear categoría'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
