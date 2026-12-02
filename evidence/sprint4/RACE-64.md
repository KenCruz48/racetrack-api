# RACE-64 — Registro, consulta y edición segura del perfil

| Campo | Valor |
|---|---|
| Ticket | [RACE-64](https://kevidavidcruzlamprea.atlassian.net/browse/RACE-64) (épica RACE-60) |
| Responsable | Alexis Erazo Paredes |
| Fecha | 2026-12-02 |
| Rama | `feature/RACE-64-registro-perfil` (desde `develop` @ `da688f4`) |
| Commit | Pendiente de autorización |
| Entorno | Local (Windows 11, Node ≥ 22). **No** verificado en Render ni en Atlas. |

## Objetivo

Registro público en React conectado a la API, y consulta y edición del perfil del usuario autenticado sin asignación masiva, con JWT, persistencia de sesión y el Context API del Sprint 3.

## Archivos

**Creados**
- `frontend/src/pages/Register.jsx`: formulario de registro con validaciones.
- `frontend/src/pages/Profile.jsx`: consulta y edición del perfil (`/mi-perfil`).
- `frontend/src/pages/Register.test.jsx`, `frontend/src/pages/Profile.test.jsx`: pruebas Vitest.
- `test/user-profile.test.js`: pruebas unitarias y HTTP con mocks (9).
- `test/user-profile-persistence.test.js`: integración con JWT real y MongoDB local en memoria (`racetrack_test_race64`).
- `scripts/verify-profile-local.js`: verificación funcional contra la demo local (solo admite hosts locales).
- `evidence/sprint4/RACE-64/*`: capturas y reportes JSON.

**Modificados**
- `src/services/userService.js`: `updateProfile` con lista blanca (`name`), `returnDocument: 'after'` y `runValidators`.
- `src/controllers/userController.js`, `src/routes/userRoutes.js`: `PATCH /api/v1/users/me` protegido por `authMiddleware`.
- `frontend/src/store/useAuth.jsx`: `updateProfile` expuesto por el Context; ignora respuestas tardías tras un logout o un cambio de sesión.
- `frontend/src/store/useAuth.test.jsx`: 3 pruebas nuevas (13–15).
- `frontend/src/App.jsx`: rutas `/registro` (pública) y `/mi-perfil` (dentro de `ProtectedRoute`).
- `frontend/src/components/Navbar.jsx`: enlaces «Registrarse» y «Mi perfil».
- `frontend/src/pages/Login.jsx`: aviso de cuenta creada y enlace al registro.

## Criterios de aceptación

| # | Criterio | Estado | Evidencia |
|---|---|---|---|
| 1 | Registro en React conectado a la API | Cumplido | `Register.test.jsx`, capturas 01–02 |
| 2 | Validaciones y mensajes de error | Cumplido | Cliente (nombre, longitud, confirmación, 72 bytes) y API (400/409); `role="alert"` |
| 3 | Consultar y actualizar el perfil propio | Cumplido | `GET`/`PATCH /users/me`, `Profile.jsx`, capturas 03–06 |
| 4 | Sin asignación masiva (rol, passwordHash, admin, perfiles ajenos) | Cumplido | Lista blanca en el servicio; filtro por `req.user.id`; pruebas con BD real |
| 5 | JWT y persistencia de sesión | Cumplido | Recarga conserva la sesión (captura 06) |
| 6 | Conservar el Context API del Sprint 3 | Cumplido | Las 12 pruebas RACE-59 siguen aprobadas |
| 7 | Pruebas de datos inválidos, sesión expirada y acceso no autorizado | Cumplido | JWT expirado, firmado con otra clave, manipulado, sin token y cuenta inactiva → 401 |
| 8 | Persistencia real en BD local aislada | Cumplido | `user-profile-persistence.test.js` (lectura directa de MongoDB y tras reconexión) |
| 9 | Evidencias | Cumplido | Este documento y `evidence/sprint4/RACE-64/` |

## Seguridad

- `PATCH /users/me` solo acepta `{ name }` (2–100 caracteres). Cualquier otra clave (`role`, `passwordHash`, `email`, `active`, `_id`, `id`, `$set`, `__proto__`) o un cuerpo vacío o no objeto → 400, **sin escritura** (se comprobó en la BD).
- El filtro de actualización es `{ _id: req.user.id, active: true }`: el identificador nunca proviene del cuerpo.
- Las respuestas solo contienen `id`, `name` y `email`; `passwordHash` tiene `select: false`.
- El registro público ignora `role`, `active` y `passwordHash` enviados por el cliente (comprobado en la BD: sin rol, `active: true`, hash bcrypt de coste 12).
- En el frontend, un 401 del perfil cierra la sesión mediante el interceptor existente y redirige a `/ingresar`.
- El modelo `User` **aún no tiene campo `role`**: queda para RACE-66 y RACE-68.

## Pruebas ejecutadas (resultados reales, 2026-12-02)

| Comando | Resultado |
|---|---|
| `node --test test/user-profile.test.js test/user-profile-persistence.test.js` | 10/10 aprobadas |
| `npm test` | 157/157 aprobadas (línea base 156 + 1 de persistencia) |
| `npm run test:jest` | 2 suites, 20/20 aprobadas |
| `npm --prefix frontend test` (PowerShell) | 6 archivos, 38/38 aprobadas (línea base 23 + 15) |
| `npm --prefix frontend run lint` | 0 errores, 0 advertencias |
| `npm --prefix frontend run build` | Correcto |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| `git diff --check` | Sin problemas |
| `npm run demo:local` + `npm run demo:verify-local` | `passed` (BD `racetrack_demo_local`, en memoria) |
| `node scripts/verify-profile-local.js` | `passed`: `RACE-64-verificacion-local.json` |
| Capturas Selenium (Chrome headless, `http://localhost:3000/app`) | `passed`: `RACE-64/ui-capturas.json` |

## Reproducir

```powershell
npx cross-env NODE_ENV=test node --test test/user-profile.test.js test/user-profile-persistence.test.js
npm test
npm --prefix frontend test
# Terminal 1
npm run demo:local
# Terminal 2
npm run demo:verify-local
node scripts/verify-profile-local.js
```

## Capturas (`evidence/sprint4/RACE-64/`)

1. `01-registro-validacion.png`: contraseñas que no coinciden.
2. `02-registro-exitoso-login.png`: redirección al login con confirmación.
3. `03-perfil-consulta.png`: perfil del usuario autenticado.
4. `04-perfil-validacion.png`: nombre inválido.
5. `05-perfil-actualizado.png`: actualización correcta.
6. `06-perfil-tras-recarga.png`: el cambio y la sesión persisten tras recargar.
7. `07-sesion-rechazada-redirige.png`: un JWT rechazado (401) cierra la sesión.
8. `08-registro-movil.png`: registro a 390 px.

Todas las cuentas usan el dominio reservado `racetrack.demo.invalid` y contraseñas aleatorias que no se guardan.

## Limitaciones y observaciones

- Solo se ha verificado en local. No hay pruebas en Render ni en Atlas.
- El correo no es editable desde el perfil: es la credencial de acceso y cambiarlo exigiría verificación.
- Con sesión iniciada, el menú tiene 4 elementos; su comportamiento móvil se resolverá en RACE-66 (menú por rol, responsive).
- En Git Bash, `npm --prefix frontend test` falla al cargar Vitest (se carga dos veces por las rutas `/c/...`). Desde PowerShell o desde `frontend/` pasa 38/38. Es un problema del entorno, no del código.
- La sesión expirada en la UI se simula con un token inválido (mismo 401). El JWT realmente expirado se prueba en el backend.
