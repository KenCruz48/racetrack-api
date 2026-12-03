# RACE-66 — Menú por roles, perfil y rutas protegidas

| Campo | Valor |
|---|---|
| Ticket | [RACE-66](https://kevidavidcruzlamprea.atlassian.net/browse/RACE-66) (épica RACE-60) |
| Responsable | Alexis Erazo Paredes |
| Fecha | 2026-12-02 |
| Rama | `feature/RACE-66-menu-roles`, creada desde `feature/RACE-65-avatar-cloudinary` @ `735f116`. Ese commit ya forma parte de `develop` (PR #58 integrado en `d919305`), así que el PR de RACE-66 apunta a `develop` y contiene solo los cambios de RACE-66. |
| Dependencias | RACE-64 (perfil, PR #57) y RACE-65 (avatar, PR #58), ambas integradas en `develop` |
| Entornos | **Local**: verificado (API y Static Site en orígenes separados). **QA / producción (Render)**: no verificado desde este equipo; queda pendiente tras el despliegue autorizado. |

## Objetivo

Dar a cada rol (corredor y organizador) un menú y unas vistas propias, con "Mi perfil", avatar y cierre de sesión. La autorización se aplica **en el servidor** (MongoDB es la fuente del rol vigente) y la interfaz solo adapta la experiencia. La sesión se restaura al recargar y se cierra automáticamente ante un 401, con un mensaje claro. Las rutas del Static Site funcionan por acceso directo.

Fuera de alcance: el CRUD del organizador desde la interfaz (RACE-67) y la administración de usuarios y roles (RACE-68).

## Criterios de aceptación (Jira)

| # | Criterio | Estado | Evidencia |
|---|---|---|---|
| 1 | Menú de navegación por rol con "Mi perfil", avatar y cerrar sesión | Cumplido | `RoleNavigation.test.jsx`; capturas 01, 03, 07, 12, 13 |
| 2 | El corredor y el organizador navegan a sus vistas, y la autorización también se verifica en el servidor | Cumplido | `test/rbac.test.js`; capturas 05, 08 y 15 (la API responde 403 aunque se omita la interfaz) |
| 3 | Cierre automático ante un 401; recargar conserva una sesión válida; mensaje claro de sesión expirada | Cumplido | `useAuth.test.jsx` (20–23), `RoleNavigation.test.jsx`; capturas 10 y 11 |
| 4 | Vista móvil, estados de carga y error, y navegación directa a rutas del Static Site | Cumplido en local | Pruebas de carga/error/reintento; 22 comprobaciones de diseño a 390/768/1280 px; capturas 12, 13, 14, 16, 17; `curl` de rutas directas |
| 5 | Capturas del mismo flujo para cada rol, sin tokens ni contraseñas | Cumplido | `RACE-66/01–17`; antes de cada captura se comprueba que el DOM no contiene la contraseña ni el JWT |

No se marca el ticket como Listo: queda pendiente la revisión del PR por Kevin Cruz y la validación de QA (Vanessa Ruiz).

## Arquitectura RBAC

```
Cliente (React)                                     Servidor (Express)
──────────────                                      ──────────────────
Navbar / ProtectedRoute / access.js                 authMiddleware
  solo experiencia de usuario                         verifica JWT (HS256, issuer, audience)
  (ocultar enlaces, AccessDenied,                     authService.authenticate → User.findById
   redirección segura tras login)                     activo y rol VIGENTE desde MongoDB
        │  Bearer JWT (sin rol)                                │
        └─────────────────────────────────────────────────────▶ authorizeRoles('organizador' | 'corredor')
                                                               401 sin usuario · 403 rol no permitido
                                                                       │
                                                               servicios: reglas de PROPIEDAD
                                                               (evento ajeno → 403), sin cambios
```

- **El JWT no transporta el rol.** El rol se lee de MongoDB en cada petición, así que una promoción o revocación surte efecto de inmediato con el mismo token, y un usuario desactivado recibe 401.
- **Mínimo privilegio.** `effectiveRole()` (`src/utils/roles.js`) trata un rol ausente o desconocido como `corredor`. El modelo solo admite `corredor` y `organizador` (enum) y por defecto asigna `corredor`.
- **Sin escalamiento.** El registro público ignora cualquier `role` enviado. `PATCH /users/me` solo acepta `name` (lista blanca de RACE-64) y el avatar no admite campos adicionales. En ambos casos un `role` produce 400.
- **Defensa en profundidad.** Encima del rol siguen aplicándose las reglas de propiedad existentes: un organizador no gestiona eventos de otro organizador.
- **Frontend.** `PROTECTED_ROUTES` define qué roles abren cada vista. `ProtectedRoute` muestra *Validando sesión…*, *No pudimos validar tu sesión* (con Reintentar), redirige a `/ingresar` con `state.from`, o muestra `AccessDenied`. `safeRedirect` solo acepta rutas internas conocidas permitidas para el rol, lo que bloquea redirecciones abiertas (`//host`, `https://`, `\`, `javascript:`).

## Matriz de permisos (API `/api/v1`)

| Endpoint | Visitante | Corredor | Organizador | Notas |
|---|---|---|---|---|
| `POST /users/register`, `POST /users/login` | ✔ | ✔ | ✔ | El registro siempre crea un `corredor` |
| `GET /users/me`, `PATCH /users/me`, `PATCH /users/me/avatar` | 401 | ✔ | ✔ | Solo la propia cuenta |
| `GET /events`, `GET /events/:id`, `GET /events/:id/ranking` | ✔ | ✔ | ✔ | Públicos |
| `GET /events/mine` **(nuevo)** | 401 | 403 | ✔ | Solo sus eventos; no expone `owner` |
| `POST /events` | 401 | 403 | ✔ | El evento queda a su nombre |
| `PATCH /events/:id`, `PATCH /events/:id/cancel` | 401 | 403 | ✔ propietario / 403 ajeno | |
| `GET /events/:id/participants` | 401 | 403 | ✔ propietario / 403 ajeno | |
| `GET /categories`, `GET /categories/:id` | ✔ | ✔ | ✔ | Públicos |
| `POST /categories`, `PATCH /categories/:id`, `PATCH /categories/:id/deactivate` | 401 | 403 | ✔ | |
| `POST /registrations` | 401 | ✔ | 403 | La inscripción es una acción del corredor |
| `DELETE /registrations/:id` | 401 | ✔ propia | 403 ajena | Sin cambios: autentica y verifica propiedad |
| `POST /results` | 401 | 403 | ✔ propietario / 403 ajeno | |

Rutas del frontend:

| Ruta | Visitante | Corredor | Organizador |
|---|---|---|---|
| `/`, `/registro`, `/clasificacion/:id` | ✔ | ✔ | ✔ |
| `/ingresar` | ✔ | redirige a su inicio | redirige a su inicio |
| `/mi-cuenta` (Mis inscripciones) | → `/ingresar` | ✔ (inicio) | Acceso no autorizado |
| `/organizacion` (Panel de organización) | → `/ingresar` | Acceso no autorizado | ✔ (inicio) |
| `/mi-perfil` | → `/ingresar` | ✔ | ✔ |

## Contrato de usuario

`POST /users/register`, `POST /users/login`, `GET /users/me`, `PATCH /users/me` y `PATCH /users/me/avatar` devuelven el mismo objeto público (`src/utils/publicUser.js`):

```json
{ "id": "…", "name": "…", "email": "…", "role": "corredor | organizador", "avatar": { "url": "https://…" } | null }
```

Nunca incluye `passwordHash`, `active`, `avatar.publicId`, `__v` ni marcas de tiempo internas. `role` es nuevo en RACE-66 y siempre es un rol válido (efectivo).

## Archivos

Backend
- `src/utils/roles.js` *(nuevo)*: `ROLES`, `DEFAULT_ROLE`, `effectiveRole`.
- `src/middlewares/authorizeRoles.js` *(nuevo)*: middleware 401/403; falla al arrancar si se configura sin roles o con roles inválidos.
- `src/models/userModel.js`: campo `role` (enum, por defecto `corredor`).
- `src/utils/publicUser.js`, `src/services/userService.js`: el contrato incluye `role`; el registro fija `corredor`.
- `src/routes/eventRoutes.js`, `categoryRoutes.js`, `resultRoutes.js`, `registrationRoutes.js`: `authorizeRoles` en las operaciones de la matriz.
- `src/controllers/eventController.js`, `src/services/eventService.js`: `GET /events/mine`.

Frontend
- `frontend/src/routes/access.js` *(nuevo)*: rutas protegidas, inicio por rol y redirección segura.
- `frontend/src/components/AccessDenied.jsx` *(nuevo)*, `ProtectedRoute.jsx` (prop `roles`), `Navbar.jsx` (menú por rol y menú móvil accesible).
- `frontend/src/pages/OrganizerPanel.jsx` *(nuevo)*: vista inicial protegida del organizador, solo lectura.
- `frontend/src/store/useAuth.jsx`: estado `expired`; el interceptor cierra la sesión ante un 401.
- `frontend/src/pages/Login.jsx`, `Register.jsx`, `App.jsx`, `index.css`.

Pruebas y scripts
- `test/rbac.test.js` *(nuevo)*, `test/helpers/avatar.js` (replica set opcional y helper `api`).
- `frontend/src/routes/access.test.js` *(nuevo)*, `frontend/src/components/RoleNavigation.test.jsx` *(nuevo)*, `frontend/src/store/useAuth.test.jsx` (+4).
- `scripts/demo-roles-local.js` *(nuevo)*: demo local con dos cuentas ficticias.
- `scripts/verify-profile-local.js`: la cuenta nueva se verifica como `corredor` (antes `role` era `undefined`).

### Ajustes en pruebas y fixtures existentes (por el nuevo control de rol)

Las operaciones de organizador ahora exigen el rol, así que los dobles de prueba que simulaban a un propietario reciben `role: 'organizador'`. **No se eliminó ni se debilitó ninguna prueba.**

| Archivo | Propietario | Cambio |
|---|---|---|
| `test/category-routes.test.js`, `event-create-api.test.js`, `event-update-cancel-api.test.js`, `result-create.test.js`, `participants.test.js`, `auth-middleware.test.js` | Equipo | `role: 'organizador'` en el usuario simulado |
| `test/authentication.test.js`, `user-profile*.test.js`, `user-avatar-persistence.test.js` | Alexis | El contrato incluye `role: 'corredor'` (la aserción `undefined` pasó a ser `'corredor'`, que es más estricta) |
| `jest-suite/integration/alexis-integration.spec.cjs` | Alexis | `mockUser('organizador')` en las pruebas 1 y 10 |
| `qa/fixture.js` | Vanessa (QA) | El propietario del evento de QA recibe `organizador` mediante `User.updateOne`, **solo en su BD aislada**. Selenium usa la cuenta corredora y no cambia. |
| `scripts/demo.js` | Kevin | Las cuentas de demostración con `role: 'organizador'` lo reciben en su BD de demo |
| `scripts/verify-kevin-atlas.js` | Kevin | El propietario del evento de prueba se inserta con `role: 'organizador'` y el segundo usuario con `corredor` (solo BD `racetrack_qa_*`). Lo detectó la etapa *integration* de `qa:acceptance` en CI: el propietario sin rol recibía 403 en `/participants` |

## Impacto en usuarios existentes y asignación autorizada del rol

- Los usuarios creados antes de RACE-66 no tienen `role`: se comportan como `corredor` (mínimo privilegio). **No se promovió a nadie automáticamente** ni se ejecutaron migraciones.
- Un organizador histórico dueño de eventos **pierde** las operaciones de organizador hasta que se le asigne el rol. Sus eventos y datos no cambian.
- Procedimiento: mientras llega RACE-68 (administración de roles), la asignación la debe hacer una persona autorizada sobre la BD del entorno correspondiente, actualizando únicamente `role` a `organizador` en el usuario verificado (`updateOne({ _id }, { $set: { role: 'organizador' } })`). El cambio surte efecto en la siguiente petición, sin volver a iniciar sesión. Desde este equipo **no se accedió** a MongoDB Atlas ni a datos de producción.

## Seguridad

- La autorización se aplica en el servidor en todas las operaciones de la matriz; ocultar enlaces en React es solo experiencia de usuario. Se probó con peticiones directas a la API: 403.
- El JWT no contiene el rol (prueba explícita en `rbac.test.js`), así que modificar el token no otorga privilegios.
- Un rol inválido se rechaza en el modelo (`Rol no permitido`); un rol desconocido en la BD se trata como `corredor`.
- La redirección tras el login no admite destinos externos ni rutas no permitidas para el rol.
- El cierre de sesión por 401 elimina el JWT de `sessionStorage`. Un 403 **no** cierra la sesión (está probado).
- Sin secretos en el código, las pruebas ni la evidencia; ninguna variable `VITE_*` contiene secretos. Las cuentas de la demo usan contraseñas aleatorias guardadas solo en `evidence/private/` (ignorado por Git), y el archivo se eliminó al terminar.
- No se modificaron `render.yaml`, GitHub Actions, Render, Atlas ni Cloudinary.

## Pruebas: cobertura funcional

`test/rbac.test.js` (MongoDB en memoria con replica set y JWT real):
1. Registro con `role: 'organizador'` → se guarda y se devuelve `corredor`.
2. Escalamiento por `PATCH /me` (solo o junto con `name`) y por el avatar → 400.
3. Rol inválido → error de validación del modelo.
4. Usuario histórico sin rol y rol desconocido (`admin`) → `corredor`, 403 en operaciones de organizador.
5. Organizador: crea un evento y una categoría, edita la categoría y lista `/events/mine`.
6. Inscripción del corredor 201; del organizador 403.
7. Corredor contra cada ruta administrativa → 403.
8. Sin JWT, JWT expirado y usuario inactivo → 401.
9. Organizador rival → 403 al editar, cancelar, ver participantes o registrar resultados de un evento ajeno; el propietario → 200/201.
10. Promoción y revocación en la BD aplicadas al mismo JWT.
11. El rol se conserva al editar el nombre o el avatar, en `/me` y en un nuevo login; el JWT no contiene el rol.
12. Ninguna respuesta incluye información sensible.

Frontend (Vitest + Testing Library): menús de visitante, corredor y organizador; cierre de sesión; redirección por rol tras el login; menú móvil (`aria-expanded`, Escape devuelve el foco); acceso no autorizado en ambos sentidos; rol desconocido; reintento ante error de conexión; restauración con el rol del servidor; mensaje de sesión expirada ante 401; página 404; carga, error 403 (conserva la sesión y permite reintentar) y 401 (cierra la sesión) en el panel del organizador; 13 casos de redirección segura.

## Resultados (2026-12-02, Windows 11, Node 24.22.1)

| Comando | Resultado |
|---|---|
| `npm test` | 172/172 (línea base 170 + 2 de RACE-66; `rbac.test.js` contiene 57 aserciones, varias dentro de bucles sobre rutas) |
| `npm run test:jest` | 2 suites, 20/20 |
| `npm --prefix frontend test` (desde PowerShell) | 9 archivos, 91/91 (línea base 53 + 38) |
| `npm --prefix frontend run lint` | Código de salida 0, sin diagnósticos |
| `npm --prefix frontend run build` | Correcto |
| `npm audit --omit=dev` (backend y frontend) | 0 vulnerabilidades |
| `git diff --check` | Correcto; con `core.whitespace=cr-at-eol` en dos archivos que el repositorio guarda con CRLF (`eventService.js`, `event-update-cancel-api.test.js`); se conservaron sus finales de línea |
| `npm run demo:local` + `demo:verify-local` (demo de Kevin) | passed (organizador y participante) |
| `node scripts/verify-profile-local.js` (RACE-64) | passed |
| Captura Selenium RACE-66 | passed, 17 capturas, 22 comprobaciones de diseño |
| Etapa *integration* de `qa:acceptance` (`verify-ranking-atlas.js` + `verify-kevin-atlas.js` con MongoDB en memoria, BD `racetrack_qa_acceptance`) | passed tras el ajuste del fixture; la suite completa (Postman, Selenium, JMeter) se ejecuta en CI |

Static Site local (build con `VITE_BASE_PATH=/` servido con `vite preview` en `:4173`, API en `:3200`):

| Comprobación | Resultado |
|---|---|
| Acceso directo a `/`, `/ingresar`, `/registro`, `/mi-perfil`, `/mi-cuenta`, `/organizacion`, `/clasificacion/abc`, `/ruta-inexistente` | 200 `text/html` con la SPA (fallback) |
| Backend `/app/organizacion`, `/app/mi-cuenta` | 200 `text/html` (fallback SPA conservado) |
| `GET /api/v1/no-existe` | 404 JSON `{"status":"error","message":"Ruta no encontrada"}` |
| `GET /api/v1/events/mine` sin token | 401 JSON |
| Preflight CORS desde `:4173` / origen ajeno | 204 / 403 |

## Reproducir

```bash
npm test && npm run test:jest
npm --prefix frontend test        # en Windows, desde PowerShell
npm --prefix frontend run lint && npm --prefix frontend run build

# Demo visual (dos terminales)
node scripts/demo-roles-local.js                     # API :3200, BD en memoria, Cloudinary SIMULADO
# frontend/: VITE_BASE_PATH=/ VITE_API_URL=http://localhost:3200/api/v1 npx vite build --outDir <dir>
#            VITE_BASE_PATH=/ npx vite preview --outDir <dir> --port 4173
```

## Capturas (`evidence/sprint4/RACE-66/`, Chrome headless, local)

Mismo flujo para ambos roles: login → menú → perfil con avatar → acceso a la vista del otro rol → cierre de sesión. El correo es visible y la contraseña nunca se escribe antes de capturar. Detalle en `RACE-66/ui-capturas.json`.

| Archivo | Contenido |
|---|---|
| `01-visitante-menu.png` | Menú público: Carreras, Iniciar sesión, Registrarse |
| `02-corredor-login.png` | Login del corredor (solo el correo) |
| `03-corredor-menu.png` | Mis inscripciones, avatar + Mi perfil, insignia CORREDOR, Cerrar sesión |
| `04-corredor-perfil-avatar.png` | Mi perfil del corredor con el avatar en el perfil y en el menú |
| `05-corredor-acceso-denegado.png` | `/organizacion` → Acceso no autorizado (API: `GET /events/mine`, `POST /events` y `POST /categories` → 403) |
| `06-organizador-login.png` | Login del organizador (solo el correo) |
| `07-organizador-menu.png` | Panel de organización, avatar + Mi perfil, insignia ORGANIZADOR, Cerrar sesión |
| `08-organizador-vista-autorizada.png` | Panel con sus dos carreras reales desde `GET /events/mine`; aviso de alcance (CRUD en RACE-67) |
| `09-organizador-perfil-avatar.png` | Mi perfil del organizador con avatar |
| `10-sesion-restaurada.png` | Tras recargar, la sesión se conserva con el rol y el avatar vigentes |
| `11-sesion-expirada.png` | JWT inválido durante la navegación → 401 → cierre automático y mensaje |
| `12-corredor-menu-movil.png` | Menú móvil del corredor (390 px) |
| `13-organizador-menu-movil.png` | Menú móvil del organizador (390 px) |
| `14-navegacion-directa.png` | Acceso directo a `/organizacion` sin sesión → Iniciar sesión; tras el login vuelve a `/organizacion` |
| `15-organizador-acceso-denegado.png` | `/mi-cuenta` → Acceso no autorizado (API: `POST /registrations` → 403) |
| `16-corredor-tableta.png`, `17-organizador-tableta.png` | Vistas a 768 px |

Diseño: sin desbordamiento horizontal a 390, 768 y 1280 px en el inicio, Mi perfil y la vista principal de cada rol. La tabla del panel se desplaza dentro de su propio contenedor.

## Entorno

Windows 11 Home, Node 24.22.1, Chrome headless (selenium-webdriver del proyecto), MongoDB 7.0.14 en memoria (mongodb-memory-server), Cloudinary **simulado** en la demo. No se usó ninguna base de datos ni servicio de producción.

## Limitaciones y pendientes

- **Render no verificado**: la navegación directa se comprobó con un Static Site local equivalente. Falta repetirla en QA/producción después del despliegue que autorice Kevin.
- **Organizadores históricos**: necesitan la asignación autorizada del rol (ver procedimiento). No hay interfaz para hacerlo hasta RACE-68.
- **Panel del organizador**: es de solo lectura. La creación, edición y cancelación desde la interfaz es RACE-67.
- **Sesión expirada sin peticiones**: la expiración se detecta en la siguiente petición al servidor (401) o al recargar. No hay un temporizador en el cliente.
- **Selenium de QA (Vanessa)**: compatible (usa la cuenta corredora). La suite completa de QA no se ejecutó contra Render.

## Estado de integración

- Base: `develop` @ `d919305` (incluye RACE-64 y RACE-65).
- El PR de RACE-66 apunta a `develop` y queda pendiente de la revisión de Kevin Cruz. El número del PR y los checks de CI se registran en el propio PR.
- Sin merge, sin cambios en `prod` y sin promoción de entornos.
