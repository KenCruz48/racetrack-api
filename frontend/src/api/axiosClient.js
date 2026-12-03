import axios from 'axios'

export const sessionKey = 'racetrack.jwt'
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
  timeout: 30000,
})

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem(sessionKey)
  if (token && config.url !== '/users/login') {
    config.headers.set('Authorization', `Bearer ${token}`)
  }
  return config
})

// RACE-71: textos para respuestas HTTP que no traen el JSON de la API (por
// ejemplo, la página de error de la plataforma). Nunca se muestra su contenido.
const STATUS_MESSAGE = {
  400: 'Revisa los datos ingresados e intenta nuevamente.',
  401: 'Tu sesión no es válida. Inicia sesión nuevamente.',
  403: 'No tienes permisos para realizar esta acción.',
  404: 'No encontramos la información solicitada.',
  409: 'La información cambió o ya existe. Actualiza la página y revisa los datos.',
  413: 'Los datos enviados superan el tamaño permitido.',
  422: 'Revisa los datos ingresados e intenta nuevamente.',
  429: 'Demasiados intentos. Intenta de nuevo más tarde.',
}

export function errorMessage(error) {
  const response = error?.response

  if (!response) {
    return error?.code === 'ECONNABORTED'
      ? 'RaceTrack tardó demasiado en responder. Espera unos segundos e intenta nuevamente.'
      : 'No pudimos conectar con RaceTrack. Intenta nuevamente.'
  }

  // El mensaje de la API siempre tiene prioridad.
  const message = response.data?.message
  if (typeof message === 'string' && message.trim()) return message

  if (response.status >= 500) return 'El servidor no está disponible en este momento. Intenta nuevamente en unos minutos.'
  return STATUS_MESSAGE[response.status] || 'No pudimos completar la operación. Intenta nuevamente.'
}
