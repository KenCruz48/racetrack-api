import { Link } from 'react-router-dom'
import { homeFor } from '../routes/access'
import { useAuth } from '../store/useAuth'

// RACE-66: rol insuficiente. No se cierra la sesion (403 no es 401).
export default function AccessDenied() {
  const { user } = useAuth()

  return (
    <section className="panel form-panel" aria-labelledby="denied-title">
      <h1 id="denied-title">Acceso no autorizado</h1>
      <p role="alert">
        Tu cuenta no tiene permisos para abrir esta sección.
      </p>
      <div className="actions">
        <Link className="button" to={homeFor(user)}>Ir a mi inicio</Link>
        <Link to="/">Ver carreras</Link>
      </div>
    </section>
  )
}
