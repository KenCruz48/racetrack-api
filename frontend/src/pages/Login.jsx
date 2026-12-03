import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { errorMessage } from '../api/axiosClient'
import { safeRedirect } from '../routes/access'
import { useAuth } from '../store/useAuth'

export default function Login() {
  const { user, login, checking, expired } = useAuth()
  const { state } = useLocation()

  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setPending(true)
    setError('')

    try {
      await login(
        Object.fromEntries(new FormData(event.currentTarget))
      )
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setPending(false)
    }
  }

  if (checking) {
    return <p role="status">Validando sesión…</p>
  }

  if (user) {
    return (
      <Navigate
        replace
        to={safeRedirect(state?.from, user)}
      />
    )
  }

  return (
    <section className="panel form-panel">
      <h1>Iniciar sesión</h1>

      {expired && !state?.registered && (
        <p role="alert" id="session-expired">
          Tu sesión expiró o ya no es válida. Inicia sesión nuevamente.
        </p>
      )}

      {state?.registered && (
        <p role="status">
          Cuenta creada correctamente. Ya puedes iniciar sesión.
        </p>
      )}

      <form onSubmit={submit}>
        <label>
          Correo electrónico
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            maxLength={254}
            aria-describedby={error ? 'login-error' : undefined}
            required
          />
        </label>

        <label>
          Contraseña
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            aria-describedby={error ? 'login-error' : undefined}
            required
          />
        </label>

        <button id="login" disabled={pending}>
          {pending ? 'Ingresando…' : 'Ingresar'}
        </button>

        {error && <p id="login-error" role="alert">{error}</p>}
      </form>

      <p>
        ¿Todavía no tienes una cuenta?{' '}
        <Link to="/registro">Registrarse</Link>
      </p>
    </section>
  )
}
