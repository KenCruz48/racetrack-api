import { useState } from 'react'
import { errorMessage } from '../api/axiosClient'
import { useAuth } from '../store/useAuth'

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
