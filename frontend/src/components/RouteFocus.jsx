import { useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import { canAccess, PROTECTED_ROUTES } from '../routes/access'
import { useAuth } from '../store/useAuth'

// oxlint-disable-next-line react/only-export-components
export const CONTENT_ID = 'contenido'

const TITLES = {
  '/': 'Carreras e inscripciones',
  '/ingresar': 'Iniciar sesión',
  '/registro': 'Crear cuenta',
  '/mi-cuenta': 'Mis inscripciones',
  '/mi-perfil': 'Mi perfil',
  '/organizacion': 'Panel de organización',
}

function titleFor(path, user) {
  if (user && !canAccess(user, PROTECTED_ROUTES[path])) return 'Acceso no autorizado'
  if (path.startsWith('/clasificacion/')) return 'Clasificación'
  return TITLES[path] || 'Página no encontrada'
}

function focusContent() {
  document.getElementById(CONTENT_ID)?.focus({ preventScroll: true })
}

// RACE-71: en una SPA el navegador no anuncia el cambio de página. Se actualiza
// el título y se lleva el foco al contenido, salvo en la carga inicial.
export default function RouteFocus() {
  const { user } = useAuth()
  const location = useLocation()
  const navigation = useNavigationType()
  const path = location.pathname.replace(/\/+$/, '') || '/'
  const previous = useRef({ path, signedIn: false })

  useEffect(() => {
    document.title = `${titleFor(path, user)} | RaceTrack`
  }, [path, user])

  useEffect(() => {
    const before = previous.current
    const signedIn = Boolean(user)
    previous.current = { path, signedIn }

    if (before.path !== path) {
      focusContent()
      // Atrás y Adelante conservan la posición que restaura el navegador.
      if (navigation !== 'POP') document.documentElement.scrollTop = 0
    } else if (before.signedIn && !signedIn) {
      // «Cerrar sesión» desaparece del menú: no dejar el foco perdido.
      focusContent()
    }
  }, [path, user, navigation])

  return null
}

export function SkipLink() {
  return (
    <a
      className="skip-link"
      href={`#${CONTENT_ID}`}
      onClick={(event) => { event.preventDefault(); focusContent() }}
    >
      Saltar al contenido
    </a>
  )
}
