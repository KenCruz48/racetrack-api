// RACE-67: utilidades de formato y conversión del panel administrativo.
export const dateFormat = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota',
})

export const STATUS_LABEL = { active: 'Activa', cancelled: 'Cancelada', inactive: 'Inactiva' }

// ISO -> valor de <input type="datetime-local"> en la hora local del navegador.
export function toLocalInput(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// Milisegundos -> "h:mm:ss.mmm" (mismo dato que consume la clasificación).
export function formatTime(ms) {
  const hours = Math.floor(ms / 3600000)
  const minutes = Math.floor((ms % 3600000) / 60000)
  const seconds = Math.floor((ms % 60000) / 1000)
  const millis = ms % 1000
  const pad = (value, size = 2) => String(value).padStart(size, '0')
  return `${hours}:${pad(minutes)}:${pad(seconds)}.${pad(millis, 3)}`
}

// Horas, minutos y segundos (con hasta 3 decimales) -> milisegundos enteros.
// Devuelve un mensaje de error si los valores no son válidos.
export function toMilliseconds({ hours, minutes, seconds }) {
  const parts = [hours, minutes, seconds].map((value) => (value === '' ? 0 : Number(value)))
  if (parts.some((value) => !Number.isFinite(value) || value < 0)) return { error: 'El tiempo debe contener números positivos.' }
  const [h, m, s] = parts
  if (!Number.isInteger(h) || !Number.isInteger(m)) return { error: 'Horas y minutos deben ser números enteros.' }
  if (m > 59 || s >= 60) return { error: 'Los minutos y segundos deben ser menores que 60.' }
  if (!/^\d+(\.\d{1,3})?$/.test(String(seconds || '0'))) return { error: 'Los segundos admiten hasta 3 decimales.' }
  const ms = Math.round((h * 3600 + m * 60 + s) * 1000)
  if (ms <= 0) return { error: 'El tiempo debe ser mayor que cero.' }
  if (!Number.isSafeInteger(ms)) return { error: 'El tiempo es demasiado grande.' }
  return { ms }
}
