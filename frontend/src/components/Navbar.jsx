import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { roleOf } from '../routes/access'
import { useAuth } from '../store/useAuth'
import Avatar from './Avatar'

const ROLE_LABEL = { corredor: 'Corredor', organizador: 'Organizador' }

// RACE-66: menu segun autenticacion y rol, adaptable a moviles.
export default function Navbar() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const toggleRef = useRef(null)
  const role = user ? roleOf(user) : null

  // Cerrar el menu movil al navegar.
  const [lastPath, setLastPath] = useState(location.pathname)
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname)
    setOpen(false)
  }

  // Escape cierra el menu y devuelve el foco al boton.
  useEffect(() => {
    if (!open) return undefined
    function onKey(event) {
      if (event.key === 'Escape') {
        setOpen(false)
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header className="top">
      <nav className="shell nav" aria-label="Principal">
        <Link to="/" className="brand">
          RaceTrack<span>.</span>
        </Link>

        <button
          ref={toggleRef}
          type="button"
          className="ghost menu-toggle"
          aria-expanded={open}
          aria-controls="main-menu"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? 'Cerrar menú' : 'Menú'}
        </button>

        <div id="main-menu" className={`nav-links${open ? ' open' : ''}`} data-role={role || 'visitante'}>
          <NavLink to="/" end>Carreras</NavLink>

          {user ? (
            <>
              {role === 'organizador' ? (
                <NavLink to="/organizacion">Panel de organización</NavLink>
              ) : (
                <NavLink to="/mi-cuenta">Mis inscripciones</NavLink>
              )}

              <NavLink to="/mi-perfil" className="profile-link">
                <Avatar user={user} decorative />
                Mi perfil
              </NavLink>

              <span className="role-badge" id="current-role">
                <span className="visually-hidden">Rol: </span>{ROLE_LABEL[role]}
              </span>

              <button
                type="button"
                className="ghost"
                onClick={() => logout()}
              >
                Cerrar sesión
              </button>
            </>
          ) : (
            <>
              <NavLink to="/ingresar">Iniciar sesión</NavLink>
              <NavLink to="/registro">Registrarse</NavLink>
            </>
          )}
        </div>
      </nav>
    </header>
  )
}
