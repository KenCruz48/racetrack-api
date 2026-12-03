# RACE-68 — Administración segura de usuarios y roles

| Campo | Valor |
|---|---|
| Ticket | [RACE-68](https://kevidavidcruzlamprea.atlassian.net/browse/RACE-68) · Épica RACE-60 · Sprint 4 |
| Responsable | Alexis Erazo Paredes (`aerazop`) |
| Fecha | 2026-12-02 |
| Rama | `feature/RACE-68-gestion-usuarios-roles` (desde `develop` @ `7aed70b`, que incluye RACE-67 #62) |
| Dependencias | RACE-64 (perfil), RACE-67 (panel administrativo) |
| Ambiente de las evidencias | **Local**: API real sobre MongoDB en memoria (replica set desechable) + frontend compilado servido con `vite preview`. Cuentas ficticias `*.demo.invalid`. **No** se usó QA, Render ni MongoDB Atlas. |

## 1. Objetivo
Permitir que el rol autorizado liste usuarios y actualice su nombre y su rol con los roles existentes de RaceTrack (`corredor` / `organizador`), sin abrir caminos de elevación de privilegios ni exponer datos sensibles.

## 2. Criterios de aceptación (oficiales de Jira)

| # | Criterio | Estado | Evidencia |
|---|---|---|---|
| 1 | Definir y documentar los permisos administrativos con los roles existentes corredor/organizador (sin copiar admin/user) | ✔ | §4 y §5; no se agregaron roles |
| 2 | El rol autorizado lista usuarios y actualiza nombre/rol mediante campos explícitamente permitidos | ✔ | `GET /users`, `PATCH /users/:id` con lista blanca `name`, `role`; capturas 02–08 |
| 3 | Impedir la elevación de privilegios por registro público, edición del propio perfil o solicitudes del corredor | ✔ | Pruebas 26–30 y JU-02; Flujo D; captura 12 y 17 |
| 4 | No exponer passwordHash, tokens ni datos innecesarios | ✔ | Proyección explícita; pruebas 6, 7, 37 y JU-09 |
| 5 | Comprobar cambios de permisos, errores de validación y modal de edición con pruebas y capturas | ✔ en local | Flujos A–E; capturas 05–14; Vitest (21 casos) |

## 3. Arquitectura
```
GET   /api/v1/users      authMiddleware → authorizeRoles('organizador') → userController.listUsers  → userAdminService.listUsers
PATCH /api/v1/users/:id  authMiddleware → authorizeRoles('organizador') → userController.updateUser → userAdminService.updateUser (transacción)
```
- `authMiddleware` (RACE-59/66) valida el JWT y **lee el usuario vigente de MongoDB en cada petición** (activo y rol actual). El JWT no contiene el rol.
- `/me` y `/me/avatar` se declaran antes de `/:id`; además, `:id` se valida como ObjectId, por lo que `me` nunca se interpreta como un usuario.
- Frontend: nueva sección **Usuarios y roles** dentro del `AdminDashboard` de RACE-67, que reutiliza `Modal`, `useResource`, `Avatar`, `axiosClient` y el Context API (`useAuth`).

## 4. Matriz de permisos

| Operación | Visitante | Corredor | Organizador |
|---|---|---|---|
| Registrarse (`POST /users/register`) | ✔ (siempre crea **corredor**) | — | — |
| Ver y editar su nombre y avatar (`/users/me`, `/users/me/avatar`) | ✖ 401 | ✔ (solo `name` / avatar) | ✔ (solo `name` / avatar) |
| Consultar carreras y clasificaciones | ✔ | ✔ | ✔ |
| Gestionar sus inscripciones | ✖ | ✔ | — |
| Panel de organización, eventos propios, categorías y resultados (RACE-66/67) | ✖ 401 | ✖ 403 | ✔ |
| **Listar usuarios** (`GET /users`) | ✖ 401 | ✖ 403 | ✔ |
| **Cambiar el nombre de otro usuario** (`PATCH /users/:id {name}`) | ✖ 401 | ✖ 403 | ✔ |
| **Cambiar el rol de otro usuario** (`PATCH /users/:id {role}`) | ✖ 401 | ✖ 403 | ✔ (con confirmación en la UI) |
| Cambiar su propio rol | ✖ | ✖ 400 por `/me`, 403 por `/:id` | ✖ 403 |
| Cambiar correo, contraseña, `active`, avatar ajeno u otros campos | ✖ | ✖ | ✖ 400 |
| Habilitar o deshabilitar cuentas | ✖ | ✖ | ✖ (no existe en esta API) |

## 5. Política administrativa (decisiones de RACE-68)
1. **Sin roles nuevos.** El organizador es el rol con capacidad administrativa. **Riesgo aceptado y documentado:** al permitir que un organizador gestione roles, cualquier organizador puede promover o revocar a otros. Es una capacidad sensible: promover a alguien a organizador le da acceso al listado de usuarios (nombre, correo y rol) y a la gestión de roles. Separarla (p. ej. un rol `administrador`) requiere una decisión del equipo; queda propuesta para Kevin.
2. **Nadie cambia su propio rol** (403) por el endpoint administrativo. Por `/users/me` el rol nunca es un campo aceptado (400). El propio nombre sí se puede cambiar por ambas vías.
3. **Siempre queda al menos un organizador activo.** Ver §8 (concurrencia).
4. **Cuentas inactivas:** se listan con `active: false` para explicar por qué no se pueden editar. `PATCH` sobre una cuenta inactiva responde 409. Un usuario inactivo no puede autenticarse (401) y, por tanto, no administra.
5. **Usuarios históricos** sin rol o con un valor desconocido se tratan como corredor (`effectiveRole`, RACE-66): nunca reciben privilegios implícitos y aparecen al filtrar por corredor.
6. **Confirmación explícita** en el frontend para todo cambio de rol, con la explicación de los permisos resultantes.
7. Las medidas 2, 3 y 6 son **decisiones de seguridad propias** de esta implementación, no requisitos textuales del ticket.

## 6. Contratos

### `GET /api/v1/users`
Parámetros permitidos: `page` (1–10000), `limit` (1–100, por defecto 20), `search` (texto literal ≤ 100, busca en nombre o correo sin distinguir mayúsculas), `role` (`corredor` | `organizador`). Cualquier otro parámetro, operador (`role[$ne]`) o valor repetido → **400**.
```json
{ "status": "success",
  "data": { "users": [ { "id": "…", "name": "Lucía Fernández Demo", "email": "lucia@racetrack.demo.invalid",
                          "role": "corredor", "avatar": null, "active": true } ],
            "page": 1, "limit": 20, "total": 8 } }
```
- Proyección explícita en MongoDB: `name email role active avatar.url` (passwordHash, `avatar.publicId`, fechas y `__v` no se leen).
- Orden estable `{ name: 1, _id: 1 }`, `maxTimeMS(5000)`. La búsqueda escapa los metacaracteres (`escapeRegex`): sin ReDoS ni comodines.

### `PATCH /api/v1/users/:id`
Cuerpo: objeto con **solo** `name` (string, 2–100 tras recortar espacios) y/o `role` (`corredor` | `organizador`).

| Respuesta | Caso |
|---|---|
| 200 `{ data: { user } }` | Cambio aplicado. Si cambió el rol: «Usuario actualizado. Sus permisos cambian desde su próxima solicitud.» |
| 400 | ID no válido, cuerpo vacío o no objeto, campos no permitidos (`passwordHash`, `password`, `email`, `active`, `avatar`, `_id`, `id`, `$set`, `createdAt`…), nombre o rol inválidos |
| 401 | Sin token, JWT inválido, expirado o manipulado, o solicitante inactivo |
| 403 | Solicitante sin rol organizador vigente, o intento de cambiar el propio rol |
| 404 | Usuario inexistente |
| 409 | Cuenta inactiva, o cambio que dejaría el sistema sin organizadores activos |

## 7. Protección contra la elevación de privilegios
| Vector | Control | Prueba |
|---|---|---|
| Registro con `role: organizador` | `registerUser` fija `DEFAULT_ROLE` | backend 28 |
| `PATCH /users/me` con `role` | lista blanca `['name']` → 400 | backend 29, Flujo D |
| Avatar con rol | multipart con un único archivo y `fields: 0` (RACE-65) | suites RACE-65 |
| Corredor lista o modifica usuarios | `authorizeRoles('organizador')` → 403 | backend 2, 26, 27; JU-02 |
| Corredor se autopromueve por HTTP | 403 antes de tocar la BD | backend 26; Flujo D |
| Rol alterado en `sessionStorage` | el backend ignora el cliente | Flujo D (403) |
| JWT manipulado o `alg: none` | firma HS256, `issuer` y `audience` → 401 | backend 4; JU-03 |
| Rol desconocido en la BD | `effectiveRole` → corredor | backend «rol vigente» |
| Usuario inactivo | `authenticate` → 401 | backend 5 |
| Rol revocado entre `authMiddleware` y la escritura | se vuelve a leer el rol del solicitante **dentro** de la transacción | backend 32 |
| Mismo ID en mayúsculas para cambiar el propio rol | comparación normalizada → 403 | backend 30 |

## 8. Concurrencia y protección del último organizador
**Problema:** con la regla «nadie cambia su propio rol», el único modo de quedarse sin organizadores es que **dos organizadores se degraden mutuamente a la vez** (A degrada a B mientras B degrada a A). Un `countDocuments` seguido de un `update`, e incluso un recuento dentro de la transacción, **no lo evita**: cada transacción ve su propia instantánea (*write skew*).

**Estrategia:** cada `PATCH /users/:id` se ejecuta en una transacción (`mongoose.connection.transaction`, la misma utilidad que RACE-16/RACE-18) que primero incrementa un documento compartido `adminlocks/{_id: "user-roles"}`. Dos cambios simultáneos escriben el mismo documento, MongoDB detecta el conflicto y el controlador reintenta el segundo. Al reintentarse, vuelve a leer el rol del solicitante con los datos ya confirmados: si fue degradado, recibe 403. Como defensa adicional, si el cambio degrada a un organizador, la transacción comprueba que quede al menos uno activo (409).

**Verificación:**
- La prueba 32 ejecuta 5 rondas de degradación mutua simultánea: en todas, una solicitud responde 200, la otra 403, y queda exactamente 1 organizador.
- **Prueba negativa:** con el incremento del bloqueo desactivado temporalmente, la misma prueba **falló**. Las dos solicitudes respondieron 200 y el sistema quedó con 0 organizadores, aunque existía el recuento dentro de la transacción. Se restauró el código y la prueba volvió a pasar.

**Compatibilidad e impacto:**
- Requiere un replica set, que el proyecto ya exige para inscripciones y cancelaciones (Atlas lo es).
- El documento de bloqueo se crea fuera de la transacción con un `upsert` idempotente. Al desplegarse aparecerá una colección nueva, `adminlocks`, con un único documento que solo contiene un contador y ningún dato personal. **Kevin debe conocerlo antes de integrar.**
- **Límite:** la invariante se garantiza para los cambios hechos por esta API. Una edición manual en Atlas o un script que desactive cuentas pueden dejar el sistema sin organizadores.

## 9. Sincronización de permisos en el frontend
- Un 401 cierra la sesión (RACE-59/66, sin cambios).
- **Un 403 conserva la sesión** y, además (RACE-68), el interceptor de `useAuth` llama a `refreshUser()`. Esta función consulta `/users/me` una sola vez a la vez, nunca reacciona a un 403 de `/users/me` y sus errores no cierran la sesión, así que no hay bucles. Si el rol cambió, `ProtectedRoute` muestra «Acceso no autorizado» y el menú pasa al del nuevo rol (Flujo C, captura 11).
- Al recargar, la sesión se restaura con `/users/me`: el promovido ve el menú de organizador (Flujo B, captura 09).
- Al editar su propio nombre, `syncUser` actualiza el saludo y el menú sin otra petición.
- No se cierran todas las sesiones ante un cambio de rol: el nuevo rol se aplica desde la siguiente solicitud.

## 10. Archivos

**Creados**
- `src/services/userAdminService.js` (listado, actualización y transacción).
- `src/models/adminLockModel.js` (documento de serialización).
- `frontend/src/components/admin/UsersSection.jsx`, `UserForm.jsx` y `roles.js`.
- Pruebas:
  - `test/user-admin.test.js` (node:test con replica set, 37 escenarios en 14 subpruebas).
  - `jest-suite/integration/race68-users.spec.cjs` (JU-01 a JU-09, 24 ejecuciones).
  - `frontend/src/pages/AdminUsers.test.jsx` (21 pruebas Vitest).
- Evidencias: `evidence/sprint4/RACE-68.md` y `evidence/sprint4/RACE-68/` (17 PNG y `ui-capturas.json`).

**Modificados**
- `src/routes/userRoutes.js`: `GET /` y `PATCH /:id`.
- `src/controllers/userController.js`: `listUsers` y `updateUser`.
- `src/utils/publicUser.js`: `adminUser`.
- `frontend/src/store/useAuth.jsx`: `refreshUser`, `syncUser` y sincronización ante 403.
- `frontend/src/pages/AdminDashboard.jsx`: sección Usuarios y navegación interna accesible.
- `EventsSection.jsx` y `CategoriesSection.jsx`: títulos enfocables (`tabIndex=-1`) para esa navegación.
- `frontend/src/index.css`: estilos de la tabla de usuarios y de las etiquetas de rol.
- `frontend/src/pages/AdminDashboard.test.jsx`: el servidor simulado de RACE-67 responde `GET /users` con una lista vacía. No se modificó ninguna aserción.

## 11. Resultados reales de las pruebas (local, 2026-12-02)

| Comando | Resultado | Línea base RACE-67 |
|---|---|---|
| `npm test` (node:test) | **188/188**, 0 fallidas | 173 |
| `npm run test:jest` | **69/69** (4 suites) | 45 |
| `npm --prefix frontend test` (Vitest) | **134/134** (11 archivos) | 113 |
| `npm --prefix frontend run lint` (oxlint) | 0 avisos, 0 errores | OK |
| `npm --prefix frontend run build` | OK | OK |
| `npm audit --omit=dev` (backend y frontend) | 0 vulnerabilidades | 0 |
| Etapa *integration* de `qa:acceptance` (`verify-ranking-atlas` y `verify-kevin-atlas` contra MongoDB en memoria) | passed | passed |
| Demo Selenium (flujos A–E) | 17 capturas, 21 comprobaciones HTTP, 7 en MongoDB, 4 de diseño: todas correctas | — |

Al detener MongoDB en memoria en Windows aparece un `MongoNetworkError: read ECONNRESET`, posterior a las pruebas y sin afectar a los resultados. Ya ocurría en RACE-67.

## 12. Flujos demostrados (local)
Los detalles de cada paso están en `RACE-68/ui-capturas.json` (`pasos`, `http`, `mongo`, `layout`).

**A. Administración**
- Oscar (organizador) abre el panel, va a «Usuarios y roles», busca «lucía» y cambia el nombre a «Lucía Fernández Demo».
- Tras recargar la página, el listado y MongoDB muestran el nombre nuevo.

**B. Promoción**
- Mateo (corredor) obtiene su JWT y `GET /users` responde 403.
- Oscar lo promueve a organizador, con confirmación. MongoDB muestra `role: organizador`.
- Con **el mismo JWT**, `GET /users` responde 200 y `/users/me` devuelve organizador.
- Al iniciar sesión, Mateo entra directamente al panel con el menú de organizador.

**C. Revocación**
- Paula (organizadora) tiene el panel abierto en otro navegador. Oscar la cambia a corredora; MongoDB muestra `role: corredor`.
- Con el mismo JWT: `GET /users` 403, `PATCH` 403, `GET /events/mine` 403, y `/users/me` devuelve corredor.
- En el navegador de Paula, su siguiente acción recibe 403, la interfaz pasa a «Acceso no autorizado», la sesión se conserva y el menú cambia a «Mis inscripciones».

**D. Intento de escalamiento**
- Carla (corredora) abre `/organizacion` y ve «Acceso no autorizado».
- Por HTTP directo:
  - `GET /users` → 403.
  - `PATCH /users/:propio {role}` → 403.
  - `PATCH /users/:otro {name}` → 403.
  - `PATCH /users/me {role}` → 400.
  - Con un rol alterado en `sessionStorage`, la API sigue respondiendo 403.
- MongoDB no registra cambios.

**E. Error recuperable**
- **Validación:** un nombre «A» muestra el error en el formulario, sin enviar ninguna petición.
- **Error del servidor (409):** en la BD local se desactivó a Sofía mientras el modal estaba abierto. Fue un cambio concurrente **simulado** de forma deliberada. Al guardar, el modal muestra el 409 y conserva lo escrito.
- Al cancelar, el panel sigue operativo y el listado recargado muestra a Sofía como «Inactiva», sin acción Editar.

## 13. Capturas (`evidence/sprint4/RACE-68/`)
Ancho real del viewport, registrado en `ui-capturas.json`:
- Escritorio: ventana de 1280 px (viewport 1262 px).
- Tableta: ventana de 768 px (viewport 750 px).
- Móvil: **390 px reales**, mediante emulación de dispositivo por CDP.

Antes de cada captura se comprobó que el DOM no contuviera las contraseñas ficticias ni el JWT.

| Archivo | Contenido |
|---|---|
| 01-admin-dashboard-usuarios.png | Panel con la navegación «Usuarios y roles» |
| 02-listado-usuarios.png | Listado desde `GET /users` (iniciales, correo, rol, estado, Editar; cuenta inactiva no editable) |
| 03-busqueda-usuario.png | Búsqueda «lucía» en el servidor |
| 04-filtro-por-rol.png | Filtro de organizadores |
| 05-modal-editar-usuario.png | Modal de edición con los datos actuales |
| 06-nombre-actualizado.png | Nombre persistido tras recargar |
| 07-cambio-rol-confirmacion.png | Confirmación de la promoción con la explicación de permisos |
| 08-corredor-promovido.png | Mensaje y fila con el rol Organizador |
| 09-menu-nuevo-organizador.png | Sesión del promovido con el menú de organizador |
| 10-revocacion-rol.png | Confirmación de la revocación (botón de peligro) |
| 11-permisos-revocados.png | Sesión de la revocada tras su siguiente acción (403 → interfaz de corredor) |
| 12-corredor-acceso-denegado.png | Corredora que abre `/organizacion` |
| 13-validacion-nombre.png | Validación del nombre en el modal |
| 14-error-modal-recuperable.png | 409 del servidor dentro del modal, datos conservados |
| 15-usuarios-movil-390px.png | 390 px reales: la tabla se desplaza dentro de su contenedor |
| 16-usuarios-tableta-768px.png | Tableta |
| 17-pruebas-rbac.png | Reporte generado con las 21 respuestas HTTP y los 7 documentos de MongoDB de esa ejecución |

**Diseño:** a 390, 768 y 1280 px no hay desbordamiento horizontal global. A 390 px se comprobó también el modal de edición. La comprobación se hace por rectángulos de elementos, no solo por `scrollWidth`.

## 14. Casos reproducibles para QA (Vanessa)

### Jest — `jest-suite/integration/race68-users.spec.cjs`
Ejecución: `npx cross-env NODE_ENV=test jest jest-suite/integration/race68-users.spec.cjs --runInBand`.
- **Tipo:** integración ruta → `authMiddleware` con JWT real (secreto aleatorio) → `authorizeRoles` → controlador → servicio.
- **Modelo:** `User` simulado. El rol se lee del documento simulado en cada petición.
- **Resultado observado:** 24/24.

| ID | Objetivo | Resultado esperado |
|---|---|---|
| JU-01 | Listado autorizado con proyección explícita y filtros saneados | 200; `select('name email role active avatar.url')`; filtro `$and` con rol y regex escapada |
| JU-02 | Bloqueo del corredor (listar, editar ajeno, promover ajeno, autopromoverse) | 403 sin escrituras |
| JU-03 | Sin token o con firma manipulada | 401 |
| JU-04 | Edición de nombre | 200; `$set` solo con el nombre recortado |
| JU-05 | Promoción con el mismo JWT del promovido | 403 → 200 en `GET /users`; `/users/me` devuelve organizador |
| JU-06 | Revocación con el mismo JWT del revocado | 200 → 403; `/users/me` devuelve corredor |
| JU-07 | Campos inválidos o no permitidos (12 cuerpos) | 400 sin escrituras |
| JU-08 | Propio rol | 403; el propio nombre sí se puede cambiar |
| JU-09 | Ausencia de datos sensibles e inyección en filtros | sin `passwordHash`, `publicId` ni `token`; `role[$ne]` y otros → 400 |

### Selenium (selectores estables)
| Elemento | Selector |
|---|---|
| Sección | `#users`, título `#users-title`, enlace `#dashboard-users-link` |
| Búsqueda y filtro | `#user-search`, `#user-search-submit`, `#user-role-filter` |
| Tabla y filas | `#admin-users`, `tr[data-user-id="<id>"]`, botón `[aria-label="Editar usuario <nombre>"]` |
| Estados | `#users-loading`, `#users-empty`, `#users-status`, `#users-count`, `#users-retry` |
| Paginación | `#users-prev`, `#users-next` |
| Modal | `#user-modal`, `#user-name`, `#user-role`, `#user-save`, `#user-name-error`, `#user-form-error`, ayuda `#user-role-self` |
| Confirmación de rol | `#user-role-dialog`, `#user-role-confirm` |

**Datos ficticios:** cuentas `*@racetrack.demo.invalid` creadas en una BD local desechable, con contraseñas aleatorias que nunca se imprimen. **Precondición común:** API local + frontend compilado.

| ID | Objetivo | Pasos | Resultado esperado | Observado (2026-12-02, local) |
|---|---|---|---|---|
| SU-01 | Listado autorizado | Iniciar sesión como organizador → `#dashboard-users-link` | Foco en `#users-title`; filas con nombre, correo, rol y estado | ✔ 8 usuarios; foco correcto |
| SU-02 | Búsqueda y filtro | Escribir en `#user-search` → `#user-search-submit`; cambiar `#user-role-filter` | Solo coincidencias; petición con `search` y `role` | ✔ |
| SU-03 | Edición de nombre | Editar → `#user-name` → `#user-save` → recargar | `#users-status` y nombre persistido | ✔ |
| SU-04 | Nombre inválido y cierre del modal | `#user-name` = «A» → `#user-save` → Cancelar | `#user-name-error`; el modal se cierra y el body vuelve a desplazarse | ✔ |
| SU-05 | Promoción | `#user-role` = organizador → `#user-save` → `#user-role-confirm` | Fila «Organizador»; el promovido ve «Panel de organización» | ✔ |
| SU-06 | Revocación con la sesión abierta | Sesión B abierta; A revoca a B; B cambia el filtro | B ve `#denied-title`, conserva su JWT y el menú pasa a corredor | ✔ |
| SU-07 | Mismo JWT | Guardar el JWT antes del cambio y llamar a `GET /users` antes y después | 403 → 200 (promoción) o 200 → 403 (revocación) | ✔ |
| SU-08 | Bloqueo del corredor | Corredor abre `/organizacion`; `GET /users` y `PATCH /users/me {role}` | `#denied-title`; 403 y 400 | ✔ |
| SU-09 | Propio rol | Organizador edita su fila | `#user-role` deshabilitado con `#user-role-self` | ✔ en Vitest; por API 403 |
| SU-10 | Ausencia de datos sensibles | `GET /users` | Claves exactas `id, name, email, role, avatar, active` | ✔ |
| SU-11 | Responsive | Emulación CDP de 390 px; 768 y 1280 px | Sin desbordamiento global; la tabla se desplaza dentro de `.table-scroll` | ✔ |

## 15. Auditoría
- **JWT:** sin cambios en la emisión ni la validación (HS256, `issuer`/`audience`, expiración); el rol no viaja en el token.
- **RBAC:** las dos rutas nuevas exigen `authMiddleware` y `authorizeRoles('organizador')`, y el servicio vuelve a comprobar el rol dentro de la transacción. No hay rutas administrativas abiertas.
- **Datos sensibles:** proyección explícita más una representación `adminUser` con campos fijos; las pruebas buscan `passwordHash`, `publicId`, `token`, `__v` y fechas en el texto de las respuestas. **Decisión:** el correo se expone al organizador porque identifica administrativamente a la persona; promover a alguien le da acceso a esos correos (§5.1).
- **Inyección NoSQL:** parámetros de consulta en lista blanca, tipos string obligatorios, operadores rechazados y regex escapada con longitud máxima.
- **Coste:** paginación obligatoria (≤ 100), `maxTimeMS` de 5 s. Limitación: la búsqueda «contiene» no usa índices; es adecuada para el volumen actual, pero conviene revisarla si crece la base de usuarios.
- **Asignación masiva:** cuerpo en lista blanca y `$set` construido por el servidor.
- **Compatibilidad:** sin cambios en `/users/me`, `/users/me/avatar`, registro ni login; todas las suites anteriores pasan. Las vistas, rutas y pruebas de RACE-66/67 se conservan.
- **Dependencias:** ninguna nueva. 0 vulnerabilidades en producción, lo que **no** implica seguridad absoluta.
- **Límite de peticiones:** el limitador existente de `/api/v1/users` aplica solo a POST. `GET /users` y `PATCH /users/:id` no tienen un límite propio. El riesgo es bajo, porque exigen el rol organizador; queda anotado como mejora posible.

## 16. Comandos reproducibles
```powershell
npm test
npm run test:jest
cd frontend; npx vitest run; npm run lint; npm run build; cd ..
npm audit --omit=dev; npm --prefix frontend audit --omit=dev
node --test test/user-admin.test.js                 # escenarios RACE-68 (requiere NODE_ENV=test)
npx cross-env NODE_ENV=test jest jest-suite/integration/race68-users.spec.cjs --runInBand
```
Demo visual: `node scripts/demo-roles-local.js` (RACE-66) levanta la API local con un corredor y un organizador ficticios. Las capturas de RACE-68 se generaron con un lanzador equivalente, con más cuentas ficticias, y un script Selenium de dos navegadores. Ambos son auxiliares locales que no forman parte del repositorio.

## 17. Limitaciones y estado de integración
- **Verificado solo en local** (BD en memoria). **No** se ha verificado en QA ni en Render, y no se tocó Atlas.
- Antes de integrar, Kevin debe revisar:
  - La colección `adminlocks` (§8).
  - El riesgo de que todo organizador administre roles (§5.1).
- La API no ofrece activar ni desactivar cuentas, por diseño de este ticket.
- Estado: PR abierto hacia `develop`, pendiente de la revisión de Kevin Cruz. **No** marcar RACE-68 como Listo hasta su aprobación.
