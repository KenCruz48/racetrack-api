import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../../api/axiosClient'

// RACE-67: carga un recurso de la API con estados de carga y error.
// - Cancela la petición anterior al recargar o desmontar (AbortController),
//   así una respuesta tardía nunca sobrescribe datos más recientes.
// - reload() devuelve una promesa que indica si la recarga funcionó, para
//   distinguir "la operación se guardó" de "no se pudo refrescar el listado".
export function useResource(load) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const waiters = useRef([])

  useEffect(() => {
    const controller = new AbortController()
    const settle = (ok) => {
      const pending = waiters.current
      waiters.current = []
      pending.forEach((resolve) => resolve(ok))
    }

    load(controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return
        setData(value)
        setError('')
        setLoading(false)
        settle(true)
      })
      .catch((failure) => {
        if (controller.signal.aborted) return
        setError(errorMessage(failure))
        setLoading(false)
        settle(false)
      })

    return () => controller.abort()
  }, [load, attempt])

  const reload = useCallback(() => new Promise((resolve) => {
    waiters.current.push(resolve)
    setAttempt((value) => value + 1)
  }), [])

  const retry = useCallback(() => {
    setLoading(true)
    setError('')
    setAttempt((value) => value + 1)
  }, [])

  return { data, setData, error, loading, reload, retry }
}
