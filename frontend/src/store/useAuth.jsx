
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'

import { api, sessionKey } from '../api/axiosClient'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)

  const [checking, setChecking] = useState(
    () => Boolean(sessionStorage.getItem(sessionKey))
  )

  const [error, setError] = useState(false)

  // RACE-66: distinguir una sesion expirada (401) de un cierre voluntario.
  const [expired, setExpired] = useState(false)
  const [attempt, setAttempt] = useState(0)

  // RACE-59: controlar las validaciones pendientes.
  const validationRef = useRef(null)

  // Identificar operaciones de autenticacion vigentes.
  const operationRef = useRef(0)

  // RACE-68: consulta de /users/me en curso (una sola a la vez).
  const refreshRef = useRef(null)

  useEffect(() => {
    const token = sessionStorage.getItem(sessionKey)

    // Evitar actualizaciones innecesarias dentro del efecto.
    if (!token) return

    const controller = new AbortController()
    const operation = operationRef.current

    validationRef.current = controller

    api.get('/users/me', {
      signal: controller.signal,
    })
      .then(({ data }) => {
        // Ignorar respuestas canceladas o de sesiones anteriores.
        if (
          controller.signal.aborted ||
          operation !== operationRef.current ||
          sessionStorage.getItem(sessionKey) !== token
        ) {
          return
        }

        setUser(data.data.user)
        setError(false)
        setChecking(false)
      })
      .catch((failure) => {
        if (
          controller.signal.aborted ||
          operation !== operationRef.current ||
          sessionStorage.getItem(sessionKey) !== token
        ) {
          return
        }

        setUser(null)

        if (failure.response?.status === 401) {
          sessionStorage.removeItem(sessionKey)
          setError(false)
          setExpired(true)
        } else {
          setError(true)
        }

        setChecking(false)
      })

    return () => {
      controller.abort()

      if (validationRef.current === controller) {
        validationRef.current = null
      }
    }
  }, [attempt])

  // Reintentar la validacion de la sesion.
  function retry() {
    validationRef.current?.abort()
    operationRef.current += 1

    if (!sessionStorage.getItem(sessionKey)) {
      setUser(null)
      setChecking(false)
      setError(false)
      return
    }

    setError(false)
    setChecking(true)
    setAttempt((value) => value + 1)
  }

  // Iniciar sesion y guardar el JWT.
  async function login(credentials) {
    validationRef.current?.abort()

    const operation = ++operationRef.current

    setChecking(false)
    setError(false)

    const { data } = await api.post(
      '/users/login',
      credentials
    )

    // Evitar que un login anterior reactive la sesion.
    if (operation !== operationRef.current) {
      return
    }

    sessionStorage.setItem(
      sessionKey,
      data.data.token
    )

    setUser(data.data.user)
    setChecking(false)
    setError(false)
    setExpired(false)
  }

  // RACE-64: actualizar el perfil del usuario autenticado.
  // Solo se envian los campos editables; el backend rechaza el resto.
  async function updateProfile({ name }) {
    const operation = operationRef.current
    const token = sessionStorage.getItem(sessionKey)

    const { data } = await api.patch('/users/me', { name })

    // Ignorar respuestas de una sesion cerrada o reemplazada.
    if (
      operation !== operationRef.current ||
      sessionStorage.getItem(sessionKey) !== token
    ) {
      return null
    }

    const updated = data.data.user
    setUser((current) => (current ? { ...current, ...updated } : current))
    return updated
  }

  // RACE-65: cargar el avatar mediante el backend (multipart/form-data).
  // Axios genera el boundary a partir de FormData; el JWT lo agrega el interceptor.
  async function updateAvatar(file) {
    const operation = operationRef.current
    const token = sessionStorage.getItem(sessionKey)

    const form = new FormData()
    form.append('avatar', file)

    const { data } = await api.patch('/users/me/avatar', form)

    // Ignorar respuestas de una sesion cerrada o reemplazada.
    if (
      operation !== operationRef.current ||
      sessionStorage.getItem(sessionKey) !== token
    ) {
      return null
    }

    const updated = data.data.user
    setUser((current) => (current ? { ...current, ...updated } : current))
    return updated
  }

  // RACE-68: volver a consultar el usuario vigente (rol incluido) sin cerrar
  // la sesion. Se usa cuando el backend responde 403: el rol pudo cambiar
  // despues de iniciar sesion. Solo hay una consulta en curso a la vez y sus
  // errores no cierran la sesion (un 401 ya lo gestiona el interceptor).
  const refreshUser = useCallback(() => {
    const token = sessionStorage.getItem(sessionKey)
    if (!token) return Promise.resolve(null)
    if (refreshRef.current) return refreshRef.current

    const operation = operationRef.current
    const pending = api.get('/users/me')
      .then(({ data }) => {
        if (
          operation !== operationRef.current ||
          sessionStorage.getItem(sessionKey) !== token
        ) {
          return null
        }
        setUser(data.data.user)
        return data.data.user
      })
      .catch(() => null)
      .finally(() => {
        refreshRef.current = null
      })

    refreshRef.current = pending
    return pending
  }, [])

  // RACE-68: aplicar al usuario autenticado los datos que un organizador
  // acaba de guardar sobre su propia cuenta (solo el nombre es editable).
  const syncUser = useCallback((updated) => {
    setUser((current) => (
      current && updated && current.id === updated.id
        ? { ...current, name: updated.name }
        : current
    ))
  }, [])

  // Cerrar sesion y limpiar todos los estados.
  // RACE-66: { expired: true } cuando el backend rechaza el token vigente.
  function logout(options) {
    operationRef.current += 1

    validationRef.current?.abort()
    validationRef.current = null

    sessionStorage.removeItem(sessionKey)

    setUser(null)
    setChecking(false)
    setError(false)
    setExpired(options?.expired === true)
  }

  // Cerrar la sesion cuando el backend rechace
  // el token correspondiente a la sesion actual.
  useEffect(() => {
    const interceptor = api.interceptors.response.use(
      undefined,
      (failure) => {
        const sent =
          failure.config?.headers?.get('Authorization')

        const currentToken =
          sessionStorage.getItem(sessionKey)

        if (
          failure.response?.status === 401 &&
          currentToken &&
          sent === `Bearer ${currentToken}`
        ) {
          // 401: sesion expirada o revocada. Un 403 conserva la sesion.
          logout({ expired: true })
        } else if (
          failure.response?.status === 403 &&
          currentToken &&
          sent === `Bearer ${currentToken}` &&
          failure.config?.url !== '/users/me'
        ) {
          // RACE-68: el rol pudo cambiar; actualizar permisos y menu.
          refreshUser()
        }

        return Promise.reject(failure)
      }
    )

    return () => {
      api.interceptors.response.eject(interceptor)
    }
  }, [refreshUser])

  // RACE-71: el botón Atrás puede restaurar una página completa desde la
  // memoria del navegador, con el usuario de una sesión que ya se cerró.
  useEffect(() => {
    function onPageShow(event) {
      if (!event.persisted) return
      if (sessionStorage.getItem(sessionKey)) refreshUser()
      else logout()
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [refreshUser])

  return (
    <AuthContext.Provider
      value={{
        user,
        checking,
        error,
        expired,
        retry,
        login,
        logout,
        updateProfile,
        updateAvatar,
        refreshUser,
        syncUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// oxlint-disable-next-line react/only-export-components
export function useAuth() {
  return useContext(AuthContext)
}
