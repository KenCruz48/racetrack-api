
import { describe, it, expect, beforeEach } from 'vitest'
import { api, sessionKey, errorMessage } from './axiosClient'

describe('RACE-57 - Cliente HTTP e interceptor JWT', () => {

  beforeEach(() => {
    sessionStorage.clear()
  })

  it('configura correctamente el tiempo de espera', () => {
    expect(api.defaults.timeout).toBe(30000)
  })

  it('configura una URL base para el backend', () => {
    expect(api.defaults.baseURL).toBeTruthy()
  })

  it('adjunta el token JWT a una peticion autenticada', async () => {
    sessionStorage.setItem(sessionKey, 'token-de-prueba')

    await api.get('/users/me', {
      adapter: async (config) => {
        expect(config.headers.get('Authorization'))
          .toBe('Bearer token-de-prueba')

        return {
          data: {},
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }
      },
    })
  })

  it('no adjunta el token cuando no existe una sesion', async () => {
    await api.get('/events', {
      adapter: async (config) => {
        expect(config.headers.has('Authorization'))
          .toBe(false)

        return {
          data: {},
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }
      },
    })
  })

  it('no adjunta el token en la peticion de login', async () => {
    sessionStorage.setItem(sessionKey, 'token-de-prueba')

    await api.post('/users/login', {}, {
      adapter: async (config) => {
        expect(config.headers.has('Authorization'))
          .toBe(false)

        return {
          data: {},
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }
      },
    })
  })

  it('recupera el mensaje de error del backend', () => {
    const error = {
      response: {
        data: {
          message: 'Credenciales incorrectas',
        },
      },
    }

    expect(errorMessage(error))
      .toBe('Credenciales incorrectas')
  })

  it('muestra un mensaje cuando falla la conexion', () => {
    expect(errorMessage({}))
      .toBe('No pudimos conectar con RaceTrack. Intenta nuevamente.')
  })
})
