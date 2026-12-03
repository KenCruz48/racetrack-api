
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

// RACE-65: carga del avatar mediante Context API.

describe('RACE-65 - updateAvatar en Context API', () => {
  const avatarUrl = 'https://res.cloudinary.com/racetrack-prueba/image/upload/v1/racetrack/avatars/u/a.webp'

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
      data: { data: { token: 'jwt-de-prueba', user: { ...mockUser, avatar: null } } },
    })

    const view = renderHook(() => useAuth(), { wrapper: AuthProvider })

    await act(async () => {
      await view.result.current.login({})
    })

    return view
  }

  // PRUEBA 16: Enviar FormData y actualizar el estado global.
  it('envia el archivo como FormData y actualiza el avatar global', async () => {
    const { result } = await authenticated()
    const file = new File(['imagen'], 'yo.png', { type: 'image/png' })

    const patch = vi.spyOn(api, 'patch').mockResolvedValue({
      data: { data: { user: { ...mockUser, avatar: { url: avatarUrl } } } },
    })

    await act(async () => {
      await result.current.updateAvatar(file)
    })

    const [url, body, config] = patch.mock.calls[0]
    expect(url).toBe('/users/me/avatar')
    expect(body).toBeInstanceOf(FormData)
    expect(body.get('avatar')).toBe(file)
    // Sin Content-Type manual: el navegador genera el boundary.
    expect(config).toBeUndefined()
    expect(result.current.user.avatar).toEqual({ url: avatarUrl })
    expect(result.current.user.name).toBe(mockUser.name)
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-de-prueba')
  })

  // PRUEBA 17: Errores sin alterar la sesion.
  it('propaga el rechazo sin modificar el usuario ni la sesion', async () => {
    const { result } = await authenticated()

    vi.spyOn(api, 'patch').mockRejectedValue({ response: { status: 413 } })

    await act(async () => {
      await expect(
        result.current.updateAvatar(new File(['x'], 'x.png', { type: 'image/png' }))
      ).rejects.toEqual({ response: { status: 413 } })
    })

    expect(result.current.user.avatar).toBeNull()
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-de-prueba')
  })

  // PRUEBA 18: Respuesta tardia despues del logout.
  it('ignora una carga que termina despues del logout', async () => {
    const { result } = await authenticated()
    const pending = deferred()

    vi.spyOn(api, 'patch').mockReturnValue(pending.promise)

    let update

    act(() => {
      update = result.current.updateAvatar(new File(['x'], 'x.png', { type: 'image/png' }))
    })

    act(() => {
      result.current.logout()
    })

    await act(async () => {
      pending.resolve({
        data: { data: { user: { ...mockUser, avatar: { url: avatarUrl } } } },
      })

      expect(await update).toBeNull()
    })

    expect(result.current.user).toBeNull()
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
  })

  // PRUEBA 19: Respuesta tardia de otra sesion.
  it('no aplica el avatar de una sesion anterior a la sesion nueva', async () => {
    const { result } = await authenticated()
    const pending = deferred()

    vi.spyOn(api, 'patch').mockReturnValue(pending.promise)

    let update

    act(() => {
      update = result.current.updateAvatar(new File(['x'], 'x.png', { type: 'image/png' }))
    })

    const other = { id: 'usuario-2', name: 'Otra Persona', email: 'otra@racetrack.demo.invalid', avatar: null }
    api.post.mockResolvedValue({ data: { data: { token: 'jwt-otra-sesion', user: other } } })

    await act(async () => {
      await result.current.login({})
    })

    await act(async () => {
      pending.resolve({
        data: { data: { user: { ...mockUser, avatar: { url: avatarUrl } } } },
      })

      expect(await update).toBeNull()
    })

    expect(result.current.user).toEqual(other)
  })
})

// RACE-66: rol y sesion expirada en Context API.

describe('RACE-66 - Rol y sesión expirada en Context API', () => {
  const organizer = { ...mockUser, role: 'organizador', avatar: null }
  const avatarUrl = 'https://res.cloudinary.com/racetrack-prueba/image/upload/v1/racetrack/avatars/o/a.webp'

  beforeEach(() => {
    sessionStorage.clear()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    sessionStorage.clear()
  })

  async function authenticated(user = organizer) {
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { data: { token: 'jwt-organizador', user } },
    })
    const view = renderHook(() => useAuth(), { wrapper: AuthProvider })
    await act(async () => {
      await view.result.current.login({})
    })
    return view
  }

  // PRUEBA 20: El rol se conserva al editar nombre y avatar.
  it('conserva el rol al actualizar el nombre y la fotografía', async () => {
    const { result } = await authenticated()

    vi.spyOn(api, 'patch')
      .mockResolvedValueOnce({ data: { data: { user: { ...organizer, name: 'Nombre Nuevo' } } } })
      .mockResolvedValueOnce({ data: { data: { user: { ...organizer, name: 'Nombre Nuevo', avatar: { url: avatarUrl } } } } })

    await act(async () => {
      await result.current.updateProfile({ name: 'Nombre Nuevo' })
    })
    expect(result.current.user.role).toBe('organizador')

    await act(async () => {
      await result.current.updateAvatar(new File(['x'], 'x.png', { type: 'image/png' }))
    })
    expect(result.current.user).toMatchObject({ role: 'organizador', name: 'Nombre Nuevo', avatar: { url: avatarUrl } })
  })

  // PRUEBA 21: Un 401 del token vigente marca la sesión como expirada.
  it('marca la sesion como expirada ante un 401 y lo limpia al iniciar sesion', async () => {
    const { result } = await authenticated()
    expect(result.current.expired).toBe(false)

    await act(async () => {
      await expect(api.get('/events/mine', {
        adapter: async (config) => {
          throw Object.assign(new Error('HTTP 401'), { config, response: { status: 401 } })
        },
      })).rejects.toThrow('HTTP 401')
    })

    expect(result.current.user).toBeNull()
    expect(result.current.expired).toBe(true)

    await act(async () => {
      await result.current.login({})
    })
    expect(result.current.expired).toBe(false)
    expect(result.current.user.role).toBe('organizador')
  })

  // PRUEBA 22: Un 403 no expira ni cierra la sesión.
  it('un 403 no marca la sesion como expirada', async () => {
    const { result } = await authenticated()

    await act(async () => {
      await expect(api.get('/events/mine', {
        adapter: async (config) => {
          throw Object.assign(new Error('HTTP 403'), { config, response: { status: 403 } })
        },
      })).rejects.toThrow('HTTP 403')
    })

    expect(result.current.expired).toBe(false)
    expect(result.current.user.role).toBe('organizador')
    expect(sessionStorage.getItem(sessionKey)).toBe('jwt-organizador')
  })

  // PRUEBA 23: El cierre voluntario no es una expiración.
  it('el cierre voluntario no se informa como expiracion', async () => {
    const { result } = await authenticated()
    act(() => {
      result.current.logout()
    })
    expect(result.current.expired).toBe(false)
  })
})
