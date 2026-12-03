import { describe, expect, it } from 'vitest'
import { canAccess, homeFor, roleOf, safeRedirect } from './access'

const runner = { role: 'corredor' }
const organizer = { role: 'organizador' }

describe('RACE-66 - reglas de navegación por rol', () => {
  it('trata roles históricos o desconocidos como corredor', () => {
    expect(roleOf({})).toBe('corredor')
    expect(roleOf({ role: 'admin' })).toBe('corredor')
    expect(roleOf(organizer)).toBe('organizador')
  })

  it('define el inicio de cada rol', () => {
    expect(homeFor(runner)).toBe('/mi-cuenta')
    expect(homeFor(organizer)).toBe('/organizacion')
    expect(homeFor({ role: 'admin' })).toBe('/mi-cuenta')
  })

  it('evalúa el acceso según los roles permitidos', () => {
    expect(canAccess(runner, undefined)).toBe(true)
    expect(canAccess(runner, ['organizador'])).toBe(false)
    expect(canAccess({ role: 'admin' }, ['organizador'])).toBe(false)
    expect(canAccess(organizer, ['organizador'])).toBe(true)
  })

  it.each([
    [undefined, runner, '/mi-cuenta'],
    [undefined, organizer, '/organizacion'],
    ['/mi-perfil', organizer, '/mi-perfil'],
    ['/mi-cuenta?evento=abc', runner, '/mi-cuenta?evento=abc'],
    ['/organizacion', runner, '/mi-cuenta'],
    ['/mi-cuenta', organizer, '/organizacion'],
    ['/clasificacion/123', runner, '/clasificacion/123'],
    ['https://evil.example/robo', runner, '/mi-cuenta'],
    ['//evil.example', organizer, '/organizacion'],
    ['/\\evil.example', runner, '/mi-cuenta'],
    ['javascript:alert(1)', runner, '/mi-cuenta'],
    ['/ruta-desconocida', runner, '/mi-cuenta'],
    [42, runner, '/mi-cuenta'],
  ])('redirige de forma segura desde %s', (from, user, expected) => {
    expect(safeRedirect(from, user)).toBe(expected)
  })
})
