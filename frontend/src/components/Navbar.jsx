import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../store/useAuth'
import Avatar from './Avatar'

export default function Navbar() {
  const { user, logout } = useAuth()

  return (
    <header className="top">
      <nav className="shell nav" aria-label="Principal">

        <Link to="/" className="brand">
          RaceTrack<span>.</span>
        </Link>

        <div className="nav-links">
          <NavLink to="/">Carreras</NavLink>

          {user ? (
            <>
              <NavLink to="/mi-cuenta">
                Mi cuenta
              </NavLink>

              <NavLink to="/mi-perfil" className="profile-link">
                <Avatar user={user} decorative />
                Mi perfil
              </NavLink>

              <button
                type="button"
                className="ghost"
                onClick={logout}
              >
                Cerrar sesión
              </button>
            </>
          ) : (
            <>
              <NavLink to="/ingresar">
                Iniciar sesión
              </NavLink>

              <NavLink to="/registro">
                Registrarse
              </NavLink>
            </>
          )}
        </div>

      </nav>
    </header>
  )
}
