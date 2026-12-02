
import { act, renderHook, waitFor, cleanup } from '@testing-library/react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { AuthProvider, useAuth } from './useAuth'
import { api, sessionKey } from '../api/axiosClient'

const mockUser = {
  id: 'usuario-1',
  name: 'Corredor de prueba',
  email: 'corredor@racetrack.demo.invalid',
}

function deferred() {
  let resolve

  const promise = new Promise((done) => {
    resolve = done
  })

  return { promise, resolve }
}

describe('RACE-59 - Context API y gestion de sesion', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    sessionStorage.clear()
  })

  // PRUEBA 1: Inicio sin sesion.
  it('inicia sin usuario cuando no existe JWT', () => {
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    })

    expect(result.current.user).toBeNull()
    expect(result.current.checking).toBe(false)
    expect(result.current.error).toBe(false)
  })

  // PRUEBA 2: Login y almacenamiento del token.
  it('inicia sesion y almacena el JWT', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        data: {
          token: 'jwt-de-prueba',
          user: mockUser,
        },
      },
    })

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    })

    await act(async () => {
      await result.current.login({
        email: mockUser.email,
        password: 'clave-de-prueba',
      })
    })

    expect(result.current.user).toEqual(mockUser)
    expect(result.current.checking).toBe(false)

    expect(sessionStorage.getItem(sessionKey))
      .toBe('jwt-de-prueba')
  })

  // PRUEBA 3: Restauracion de una sesion existente.
  it('restaura una sesion existente al cargar', async () => {
    sessionStorage.setItem(sessionKey, 'jwt-de-prueba')

    const get = vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        data: {
          user: mockUser,
        },
      },
    })

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    })

    await waitFor(() => {
      expect(result.current.user).toEqual(mockUser)
      expect(result.current.checking).toBe(false)
    })

    expect(get).toHaveBeenCalledWith(
      '/users/me',
      expect.objectContaining({
        signal: expect.anything(),
      })
    )
  })

  // PRUEBA 4: Rechazo del JWT invalido.
  it('elimina el JWT cuando el backend responde 401', async () => {
    sessionStorage.setItem(sessionKey, 'jwt-invalido')

    vi.spyOn(api, 'get').mockRejectedValue({
      response: {
        status: 401,
      },
    })

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    })

    await waitFor(() => {
      expect(result.current.checking).toBe(false)
      expect(result.current.user).toBeNull()
      expect(sessionStorage.getItem(sessionKey)).toBeNull()
    })
  })

  // PRUEBA 5: Cierre de sesion.
  it('cierra sesion y limpia el estado global', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        data: {
          token: 'jwt-de-prueba',
          user: mockUser,
        },
      },
    })

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    })

    await act(async () => {
      await result.current.login({})
    })

    act(() => {
      result.current.logout()
    })

    expect(result.current.user).toBeNull()
    expect(result.current.checking).toBe(false)
    expect(result.current.error).toBe(false)
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
  })

  // PRUEBA 6: Recuperacion ante fallos de conexion.
  it('permite reintentar cuando falla la conexion', async () => {
    sessionStorage.setItem(sessionKey, 'jwt-de-prueba')

    vi.spyOn(api, 'get')
      .mockRejectedValueOnce(new Error('Sin conexion'))
      .mockResolvedValueOnce({
        data: {
          data: {
            user: mockUser,
          },
        },
      })

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    })

    await waitFor(() => {
      expect(result.current.error).toBe(true)
      expect(result.current.checking).toBe(false)
    })

    expect(sessionStorage.getItem(sessionKey))
      .toBe('jwt-de-prueba')

    act(() => {
      result.current.retry()
    })

    await waitFor(() => {
      expect(result.current.user).toEqual(mockUser)
      expect(result.current.error).toBe(false)
      expect(result.current.checking).toBe(false)
    })
  })

  // PRUEBA 7: Reintentar sin un token almacenado.
  it('no queda validando cuando reintenta sin JWT', () => {
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    })

    act(() => {
      result.current.retry()
    })

    expect(result.current.user).toBeNull()
    expect(result.current.checking).toBe(false)
    expect(result.current.error).toBe(false)
  })

  // PRUEBA 8: Cancelar una restauracion pendiente.
  it('ignora una restauracion tardia despues del logout', async () => {
    sessionStorage.setItem(sessionKey, 'jwt-de-prueba')

    const pending = deferred()

    const get = vi.spyOn(api, 'get')
      .mockReturnValue(pending.promise)

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    })

    const signal = get.mock.calls[0][1].signal

    act(() => {
      result.current.logout()
    })

    expect(signal.aborted).toBe(true)

    await act(async () => {
      pending.resolve({
        data: {
          data: {
            user: mockUser,
          },
        },
      })

      await pending.promise
    })

    expect(result.current.user).toBeNull()
    expect(result.current.checking).toBe(false)
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
  })

  // PRUEBA 9: Ignorar un login pendiente despues del logout.
  it('ignora una respuesta de login posterior al logout', async () => {
    const pending = deferred()

    vi.spyOn(api, 'post')
      .mockReturnValue(pending.promise)

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    })

    let loginPromise

    act(() => {
      loginPromise = result.current.login({})
    })

    act(() => {
      result.current.logout()
    })

    await act(async () => {
      pending.resolve({
        data: {
          data: {
            token: 'jwt-tardio',
            user: mockUser,
          },
        },
      })

      await loginPromise
    })

    expect(result.current.user).toBeNull()
    expect(result.current.checking).toBe(false)
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
  })
})

// RACE-59: pruebas adicionales del interceptor HTTP.

describe('RACE-59 - Interceptor de respuestas HTTP', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    sessionStorage.clear()
  })

  async function authenticate(result) {
    vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        data: {
          token: 'jwt-sesion-actual',
          user: mockUser,
        },
      },
    })

    await act(async () => {
      await result.current.login({})
    })
  }

  function rejectedAdapter(status) {
    return async (config) => {
      throw Object.assign(new Error(`HTTP ${status}`), {
        config,
        response: { status },
      })
    }
  }

  // PRUEBA 10: El interceptor cierra una sesion rechazada.
  it('cierra la sesion actual ante una respuesta HTTP 401', async () => {
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    })

    await authenticate(result)

    expect(result.current.user).toEqual(mockUser)

    await act(async () => {
      await expect(
        api.get('/users/me', {
          adapter: rejectedAdapter(401),
        })
      ).rejects.toThrow('HTTP 401')
    })

    expect(result.current.user).toBeNull()
    expect(result.current.checking).toBe(false)
    expect(result.current.error).toBe(false)
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
  })

  // PRUEBA 11: Un error 403 no elimina la sesion.
  it('conserva la sesion cuando el backend responde HTTP 403', async () => {
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    })

    await authenticate(result)

    await act(async () => {
      await expect(
        api.get('/users/me', {
          adapter: rejectedAdapter(403),
        })
      ).rejects.toThrow('HTTP 403')
    })

    expect(result.current.user).toEqual(mockUser)

    expect(sessionStorage.getItem(sessionKey))
      .toBe('jwt-sesion-actual')
  })

  // PRUEBA 12: Un rechazo antiguo no elimina una sesion nueva.
  it('ignora un HTTP 401 correspondiente a una sesion anterior', async () => {
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    })

    await authenticate(result)

    const started = deferred()
    const pending = deferred()

    const request = api.get('/users/me', {
      adapter: async (config) => {
        started.resolve()

        await pending.promise

        throw Object.assign(new Error('HTTP 401'), {
          config,
          response: { status: 401 },
        })
      },
    })

    const rejected = expect(request)
      .rejects.toThrow('HTTP 401')

    await started.promise

    const newUser = {
      ...mockUser,
      id: 'usuario-2',
    }

    api.post.mockResolvedValue({
      data: {
        data: {
          token: 'jwt-sesion-nueva',
          user: newUser,
        },
      },
    })

    await act(async () => {
      await result.current.login({})
    })

    await act(async () => {
      pending.resolve()
      await rejected
    })

    expect(result.current.user).toEqual(newUser)

    expect(sessionStorage.getItem(sessionKey))
      .toBe('jwt-sesion-nueva')
  })
})

// RACE-64: actualizacion del perfil mediante Context API.

describe('RACE-64 - updateProfile en Context API', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    sessionStorage.clear()
  })

  async function authenticated() {
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { data: { token: 'jwt-de-prueba', user: mockUser } },
    })

    const view = renderHook(() => useAuth(), { wrapper: AuthProvider })

    await act(async () => {
      await view.result.current.login({})
    })

    return view
  }

  // PRUEBA 13: Actualizar el usuario global.
  it('envia solo el nombre y actualiza el usuario global', async () => {
    const { result } = await authenticated()

    const patch = vi.spyOn(api, 'patch').mockResolvedValue({
      data: { data: { user: { ...mockUser, name: 'Nombre Editado' } } },
    })

    await act(async () => {
      await result.current.updateProfile({
        name: 'Nombre Editado',
        role: 'organizador',
        passwordHash: 'no-autorizado',
      })
    })

    expect(patch).toHaveBeenCalledWith('/users/me', { name: 'Nombre Editado' })
    expect(result.current.user.name).toBe('Nombre Editado')
    expect(result.current.user.id).toBe(mockUser.id)
  })

  // PRUEBA 14: Propagar errores sin alterar la sesion.
  it('propaga errores de validacion sin modificar la sesion', async () => {
    const { result } = await authenticated()

    vi.spyOn(api, 'patch').mockRejectedValue({
      response: { status: 400 },
    })

    await act(async () => {
      await expect(
        result.current.updateProfile({ name: 'A' })
      ).rejects.toEqual({ response: { status: 400 } })
    })

    expect(result.current.user).toEqual(mockUser)
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-de-prueba')
  })

  // PRUEBA 15: Ignorar respuestas despues del logout.
  it('ignora una actualizacion tardia despues del logout', async () => {
    const { result } = await authenticated()
    const pending = deferred()

    vi.spyOn(api, 'patch').mockReturnValue(pending.promise)

    let update

    act(() => {
      update = result.current.updateProfile({ name: 'Nombre Tardio' })
    })

    act(() => {
      result.current.logout()
    })

    await act(async () => {
      pending.resolve({
        data: { data: { user: { ...mockUser, name: 'Nombre Tardio' } } },
      })

      expect(await update).toBeNull()
    })

    expect(result.current.user).toBeNull()
  })
})
