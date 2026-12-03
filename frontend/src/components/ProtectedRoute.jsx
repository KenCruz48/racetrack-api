import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { canAccess } from '../routes/access'
import { useAuth } from '../store/useAuth'
import AccessDenied from './AccessDenied'

// RACE-57/59/66: protege rutas privadas y, opcionalmente, por rol.
export default function ProtectedRoute({ roles }) {
  const { user, checking, error, retry } = useAuth()
  const location = useLocation()

  if (checking) return <p role="status">Validando sesión…</p>

  if (error) {
    return (
      <div className="panel form-panel">
        <p role="alert">No pudimos validar tu sesión.</p>
        <button type="button" onClick={retry}>Reintentar</button>
      </div>
    )
  }

  if (!user) {
    return <Navigate replace to="/ingresar" state={{ from: location.pathname + location.search }} />
  }

  return canAccess(user, roles) ? <Outlet /> : <AccessDenied />
}
