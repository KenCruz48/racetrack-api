import { cleanup, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../../src/App'
import { api, sessionKey } from '../../src/api/axiosClient'
import { AuthProvider } from '../../src/store/useAuth'
import { startApi } from './apiServer.cjs'

// Cada prueba usa la aplicación completa contra su propio servidor local.
export function setupApi() {
  const context = {}
  const { baseURL } = api.defaults

  beforeEach(async () => {
    Object.assign(context, await startApi())
    api.defaults.baseURL = context.url
  })

  afterEach(async () => {
    cleanup()
    await context.stop()
    api.defaults.baseURL = baseURL
    // Llamar a una ruta que la API no ofrece es un error, aunque la pantalla lo disimule.
    expect(context.state.unknown).toEqual([])
  })

  return context
}

export function open(path, userId) {
  if (userId) sessionStorage.setItem(sessionKey, `jwt-${userId}`)
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>)
}
