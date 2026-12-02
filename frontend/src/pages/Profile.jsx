import { useRef, useState } from 'react'
import { errorMessage } from '../api/axiosClient'
import Avatar from '../components/Avatar'
import { useAuth } from '../store/useAuth'

// RACE-65: misma politica que el backend (que valida el contenido real).
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const AVATAR_MAX_BYTES = 5 * 1024 * 1024
const PREVIEW_SIZE = 128

// RACE-64: consulta y edicion segura del perfil autenticado.
export default function Profile() {
  const { user } = useAuth()
  // Reiniciar el formulario si cambia el usuario autenticado.
  return <ProfileForm key={user.id} user={user} />
}

function ProfileForm({ user }) {
  const { updateProfile } = useAuth()

  const [name, setName] = useState(user.name || '')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)

  const trimmed = name.trim()
  const unchanged = trimmed === (user.name || '')

  async function submit(event) {
    event.preventDefault()
    setError('')
    setMessage('')

    if (pending) return

    if (trimmed.length < 2 || trimmed.length > 100) {
      setError('El nombre debe tener entre 2 y 100 caracteres.')
      return
    }

    if (unchanged) {
      setMessage('No hay cambios para guardar.')
      return
    }

    setPending(true)

    try {
      const updated = await updateProfile({ name: trimmed })

      if (updated) {
        setName(updated.name)
        setMessage('Perfil actualizado correctamente.')
      }
    } catch (failure) {
      // Un 401 cierra la sesion mediante el interceptor del Context API.
      setError(errorMessage(failure))
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="panel form-panel" aria-labelledby="profile-title">
      <h1 id="profile-title">Mi perfil</h1>

      <AvatarForm user={user} />

      <h2 className="section-title">Datos personales</h2>

      <form onSubmit={submit} noValidate>
        <label>
          Nombre completo
          <input
            id="profile-name"
            name="name"
            type="text"
            autoComplete="name"
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? 'profile-error' : undefined}
            required
          />
        </label>

        <label>
          Correo electrónico
          <input
            id="profile-email"
            name="email"
            type="email"
            value={user.email || ''}
            readOnly
            aria-readonly="true"
          />
        </label>

        <button id="profile-save" type="submit" disabled={pending}>
          {pending ? 'Guardando…' : 'Guardar cambios'}
        </button>

        {message && <p role="status">{message}</p>}
        {error && <p id="profile-error" role="alert">{error}</p>}
      </form>
    </section>
  )
}

// RACE-65: seleccion, vista previa y carga del avatar.
// La vista previa se dibuja en <canvas> con createImageBitmap: no requiere
// URLs blob: ni data: y respeta la CSP existente (img-src 'self' Cloudinary).
function AvatarForm({ user }) {
  const { updateAvatar } = useAuth()

  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)

  const inputRef = useRef(null)
  const canvasRef = useRef(null)
  const pendingRef = useRef(false)
  const selectionRef = useRef(0)

  function reset(input) {
    setFile(null)
    setPreview(false)
    if (input) input.value = ''
  }

  async function choose(event) {
    const input = event.currentTarget
    const selected = input.files?.[0] || null
    const selection = ++selectionRef.current

    setError('')
    setMessage('')
    setFile(null)
    setPreview(false)

    if (!selected) return

    if (!AVATAR_TYPES.includes(selected.type)) {
      setError('Formato no permitido. Usa una imagen JPEG, PNG o WebP.')
      reset(input)
      return
    }

    if (selected.size === 0) {
      setError('El archivo seleccionado está vacío.')
      reset(input)
      return
    }

    if (selected.size > AVATAR_MAX_BYTES) {
      setError('La imagen supera el tamaño máximo de 5 MB.')
      reset(input)
      return
    }

    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(selected)
        if (selection !== selectionRef.current) {
          bitmap.close?.()
          return
        }
        drawPreview(canvasRef.current, bitmap)
        bitmap.close?.()
        setPreview(true)
      } catch {
        if (selection !== selectionRef.current) return
        setError('No pudimos leer la imagen seleccionada. Elige otro archivo.')
        reset(input)
        return
      }
    }

    setFile(selected)
  }

  async function upload(event) {
    event.preventDefault()

    // Evitar envios duplicados aunque el boton aun no se haya deshabilitado.
    if (pendingRef.current) return

    if (!file) {
      setError('Selecciona una imagen para tu avatar.')
      return
    }

    pendingRef.current = true
    setPending(true)
    setError('')
    setMessage('')

    try {
      const updated = await updateAvatar(file)

      if (updated) {
        setMessage('Fotografía actualizada correctamente.')
        reset(inputRef.current)
      }
    } catch (failure) {
      // Un 401 cierra la sesion mediante el interceptor del Context API.
      setError(errorMessage(failure))
    } finally {
      pendingRef.current = false
      setPending(false)
    }
  }

  return (
    <section className="avatar-panel" aria-labelledby="avatar-title">
      <h2 id="avatar-title" className="section-title">Fotografía de perfil</h2>

      <div className="avatar-row">
        <figure>
          <Avatar user={user} size="large" />
          <figcaption>Actual</figcaption>
        </figure>

        <figure hidden={!preview}>
          <canvas
            ref={canvasRef}
            id="avatar-preview"
            className="avatar avatar-large"
            width={PREVIEW_SIZE}
            height={PREVIEW_SIZE}
            role="img"
            aria-label="Vista previa de la nueva fotografía"
          />
          <figcaption>Vista previa</figcaption>
        </figure>
      </div>

      <form onSubmit={upload} aria-busy={pending}>
        <label>
          Seleccionar imagen
          <input
            ref={inputRef}
            id="avatar-file"
            name="avatar"
            type="file"
            accept={AVATAR_TYPES.join(',')}
            onChange={choose}
            disabled={pending}
            aria-describedby={error ? 'avatar-help avatar-error' : 'avatar-help'}
            aria-invalid={Boolean(error) || undefined}
          />
        </label>

        <p id="avatar-help" className="hint">
          JPEG, PNG o WebP. Máximo 5 MB. La imagen se recorta a formato cuadrado.
        </p>

        <button id="avatar-save" type="submit" disabled={pending || !file}>
          {pending ? 'Subiendo fotografía…' : 'Guardar fotografía'}
        </button>

        {message && <p id="avatar-status" role="status">{message}</p>}
        {error && <p id="avatar-error" role="alert">{error}</p>}
      </form>
    </section>
  )
}

function drawPreview(canvas, bitmap) {
  const context = canvas?.getContext('2d')
  if (!context) return
  // Recorte central cuadrado, igual que el procesamiento del servidor.
  const side = Math.min(bitmap.width, bitmap.height)
  const x = (bitmap.width - side) / 2
  const y = (bitmap.height - side) / 2
  context.clearRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE)
  context.drawImage(bitmap, x, y, side, side, 0, 0, PREVIEW_SIZE, PREVIEW_SIZE)
}
