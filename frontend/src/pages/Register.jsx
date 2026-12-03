import { useRef, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { api, errorMessage } from '../api/axiosClient'
import { homeFor } from '../routes/access'
import { useAuth } from '../store/useAuth'

export default function Register() {
  const { user, checking } = useAuth()
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  // RACE-71: campo que debe corregirse; el error se asocia a él y recibe el foco.
  const [invalid, setInvalid] = useState('')
  const formRef = useRef(null)
  const [pending, setPending] = useState(false)

  function reject(field, message) {
    setError(message)
    setInvalid(field)
    formRef.current?.elements[field]?.focus()
  }

  const validity = (field, help) => ({
    'aria-invalid': invalid === field || undefined,
    'aria-describedby': [help, invalid === field && 'register-error'].filter(Boolean).join(' ') || undefined,
  })

  async function submit(event) {
    event.preventDefault()
    setError('')
    setInvalid('')

    if (pending) return

    if (name.trim().length < 2 || name.trim().length > 100) {
      reject('name', 'El nombre debe tener entre 2 y 100 caracteres.')
      return
    }

    if (password.length < 8) {
      reject('password', 'La contraseña debe tener al menos 8 caracteres.')
      return
    }

    if (new TextEncoder().encode(password).length > 72) {
      reject('password', 'La contraseña supera la longitud permitida.')
      return
    }

    if (password !== confirmation) {
      reject('confirmation', 'Las contraseñas no coinciden.')
      return
    }

    setPending(true)

    try {
      await api.post('/users/register', {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
      })

      navigate('/ingresar', {
        replace: true,
        state: {
          registered: true,
        },
      })
    } catch (failure) {
      if (failure.response?.status === 409) reject('email', errorMessage(failure))
      else setError(errorMessage(failure))
    } finally {
      setPending(false)
    }
  }

  if (checking) {
    return <p role="status">Validando sesión…</p>
  }

  if (user) {
    return <Navigate replace to={homeFor(user)} />
  }

  return (
    <section className="panel form-panel">
      <h1>Crear cuenta</h1>

      <p>
        Regístrate en RaceTrack para participar en eventos
        deportivos y consultar tus resultados.
      </p>

      <form ref={formRef} onSubmit={submit}>
        <label>
          Nombre completo
          <input
            id="register-name"
            name="name"
            type="text"
            autoComplete="name"
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            {...validity('name')}
            required
          />
        </label>

        <label>
          Correo electrónico
          <input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            {...validity('email')}
            required
          />
        </label>

        <label>
          Contraseña
          <input
            id="register-password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={72}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            {...validity('password', 'register-password-help')}
            required
          />
        </label>
        <p id="register-password-help" className="hint">Mínimo 8 caracteres.</p>

        <label>
          Confirmar contraseña
          <input
            id="register-confirmation"
            name="confirmation"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={72}
            value={confirmation}
            onChange={(event) =>
              setConfirmation(event.target.value)
            }
            {...validity('confirmation')}
            required
          />
        </label>

        <button type="submit" disabled={pending}>
          {pending ? 'Registrando…' : 'Crear cuenta'}
        </button>

        {error && <p id="register-error" role="alert">{error}</p>}
      </form>

      <p>
        ¿Ya tienes una cuenta?{' '}
        <Link to="/ingresar">Iniciar sesión</Link>
      </p>
    </section>
  )
}
