# RACE-67 — AdminDashboard: panel administrativo del organizador

| Campo | Valor |
|---|---|
| Ticket | [RACE-67](https://kevidavidcruzlamprea.atlassian.net/browse/RACE-67) (épica RACE-60) |
| Responsable | Alexis Erazo Paredes |
| Fecha | 2026-12-02 |
| Rama | `feature/RACE-67-admin-dashboard`, creada desde `feature/RACE-66-menu-roles` @ `9c63a90` porque el PR #59 seguía abierto. El PR #59 se integró en `develop` (`a5e1e80`) durante el desarrollo y `9c63a90` forma parte de `develop`, así que el PR de RACE-67 apunta a `develop` y contiene solo cambios de RACE-67. |
| Dependencia | RACE-66 (navegación por roles y RBAC, PR #59) |
| Entornos | **Local**: verificado de extremo a extremo. **QA / producción (Render, Atlas)**: no verificado; ninguna operación se ejecutó contra datos reales. |

## Objetivo

Dar al organizador un panel (`/organizacion`) para gestionar sus carreras, las categorías y los resultados con las operaciones **reales** de la API, y comprobar que lo que publica aparece en el catálogo, en las inscripciones y en la clasificación del corredor. El backend sigue siendo quien autoriza cada operación.

## Criterios de aceptación (Jira)

| # | Criterio | Estado | Evidencia |
|---|---|---|---|
| 1 | `AdminDashboard.jsx` para el rol organizador, enlazado a las operaciones reales de eventos, categorías y resultados | Cumplido | `frontend/src/pages/AdminDashboard.jsx` y `components/admin/`; capturas 01–16 |
| 2 | Crear, actualizar y cancelar eventos y gestionar categorías respetando el historial y las reglas de la API | Cumplido | `test/admin-dashboard-flow.test.js`; capturas 03–13; cancelación y desactivación lógicas |
| 3 | Los cambios aparecen en el catálogo, las inscripciones y la clasificación del corredor | Cumplido en local | Flujos 1–4 (abajo); capturas 17, 18, 19 |
| 4 | Acceso administrativo prohibido al corredor también por solicitudes directas | Cumplido | 9 operaciones → 403 por HTTP directo (prueba de backend, Jest JA-01, demo); captura 20 |
| 5 | Cierre de modales y errores sin bloquear la pantalla; casos reproducibles para Jest y Selenium | Cumplido | `AdminDashboard.test.jsx`; captura 21; secciones *Casos Jest* y *Casos Selenium* |

RACE-67 no debe marcarse como Listo hasta la revisión de Kevin Cruz y la integración de RACE-66.

## Arquitectura

```
/organizacion  (ProtectedRoute roles=['organizador'] — RACE-66)
└─ pages/AdminDashboard.jsx        cuenta, Mi perfil, cerrar sesión, resumen; key=user.id
   ├─ admin/EventsSection.jsx      listado, búsqueda/filtro, crear, editar, cancelar
   │   └─ admin/EventForm.jsx      modal de creación/edición (solo campos de la API)
   ├─ admin/CategoriesSection.jsx  listado, crear, editar, desactivar
   │   └─ admin/CategoryForm.jsx
   ├─ admin/ResultsSection.jsx     participantes, tiempos vigentes y clasificación
   │   └─ admin/ResultForm.jsx     registro de tiempo (h/m/s → timeMs)
   ├─ admin/Modal.jsx              diálogo accesible (foco, Escape, scroll)
   ├─ admin/ConfirmDialog.jsx      confirmación de operaciones sensibles
   ├─ admin/useResource.js         carga con AbortController, reintento y recarga
   └─ admin/format.js              fechas, tiempos y estados
        │ axiosClient existente (JWT, cierre de sesión ante 401)
        ▼
API existente: authMiddleware → authorizeRoles('organizador') → servicios (propiedad, validaciones)
```

- **Sin cambios en el backend.** Todas las operaciones ya existían, con validaciones, propiedad y RBAC (RACE-66). No se crearon servicios ni endpoints duplicados.
- `OrganizerPanel.jsx` (RACE-66) se transformó en `AdminDashboard.jsx` con `git mv`, conservando la ruta, el encabezado y los textos de carga y vacío que validan las pruebas de RACE-66.
- **Sesiones:** el panel se monta con `key={user.id}`, así que al cambiar de cuenta se reinicia por completo. Las cargas se cancelan con `AbortController` y una respuesta tardía de otra sesión no se muestra (está probado).
- **Operación guardada frente a listado no actualizado:** tras una operación confirmada por la API se aplica su respuesta al listado y después se refresca. Si el refresco falla, se muestra "Los cambios se guardaron, pero no pudimos actualizar el listado", con un botón para actualizar, sin presentarlo como fallo de la operación.

## Archivos

Creados
- `frontend/src/pages/AdminDashboard.jsx` (renombrado desde `OrganizerPanel.jsx`)
- `frontend/src/components/admin/`: `Modal.jsx`, `ConfirmDialog.jsx`, `EventsSection.jsx`, `EventForm.jsx`, `CategoriesSection.jsx`, `CategoryForm.jsx`, `ResultsSection.jsx`, `ResultForm.jsx`, `useResource.js`, `format.js`
- `frontend/src/pages/AdminDashboard.test.jsx` (22 pruebas Vitest)
- `test/admin-dashboard-flow.test.js` (flujo de backend con JWT real y MongoDB en memoria)
- `jest-suite/integration/race67-admin.spec.cjs` (25 casos Jest reproducibles)
- `evidence/sprint4/RACE-67.md` y `evidence/sprint4/RACE-67/` (23 capturas + `ui-capturas.json`)

Modificados
- `frontend/src/App.jsx`: la ruta `/organizacion` usa `AdminDashboard`.
- `frontend/src/index.css`: estilos del panel, modales, estados y versión responsive, con la misma paleta de RaceTrack.

## Endpoints utilizados (existentes)

| Operación | Endpoint | Respuestas manejadas |
|---|---|---|
| Mis carreras | `GET /events/mine?limit=100[&page=n]` | 200, 401, 403 |
| Crear carrera | `POST /events` `{name, date, location, distance, capacity}` | 201, 400, 401, 403 |
| Editar carrera | `PATCH /events/:id` (solo los campos modificados) | 200, 400, 403, 404, 409 (cupo < inscritos) |
| Cancelar carrera | `PATCH /events/:id/cancel` | 200, 403, 404, 409 (ya cancelada) |
| Categorías | `GET /categories?limit=100` | 200 |
| Crear / editar categoría | `POST /categories`, `PATCH /categories/:id` `{name, description}` | 201/200, 400, 409 (duplicado) |
| Desactivar categoría | `PATCH /categories/:id/deactivate` | 200, 404 |
| Participantes | `GET /events/:id/participants?limit=100` | 200, 403 (evento ajeno) |
| Clasificación | `GET /events/:id/ranking?limit=100` | 200 |
| Registrar tiempo | `POST /results` `{eventId, registrationId, timeMs}` | 201, 400, 403, 404, 409 (cancelado / inscripción inactiva) |

## Matriz de permisos (verificada por HTTP directo)

| Operación | Sin JWT / expirado / inactivo | Corredor | Organizador propietario | Organizador ajeno |
|---|---|---|---|---|
| Ver `/organizacion` | → `/ingresar` | Acceso no autorizado | ✔ | ✔ (solo sus carreras) |
| `GET /events/mine` | 401 | 403 | ✔ | ✔ (solo las suyas) |
| `POST /events` | 401 | 403 | ✔ (propietario = JWT) | — |
| `PATCH /events/:id`, `/cancel` | 401 | 403 | ✔ | 403 |
| `GET /events/:id/participants` | 401 | 403 | ✔ | 403 |
| `POST /categories`, `PATCH /categories/:id`, `/deactivate` | 401 | 403 | ✔ (globales) | ✔ (globales) |
| `POST /results` | 401 | 403 | ✔ | 403 |

Las categorías son **globales** en el backend: no tienen propietario ni relación con eventos. RACE-67 respeta ese diseño y no inventa una relación nueva.

## Validaciones

Cliente (orientativas; el servidor vuelve a validar todo):
- **Carrera:** nombre de 2 a 150 caracteres; lugar obligatorio de hasta 200; fecha válida y futura al crear o al cambiarla; distancia ≥ 0,1 km; cupo entero ≥ 1 y, al editar, no menor que los inscritos.
- **Categoría:** nombre de 2 a 150 caracteres y descripción de hasta 500.
- **Tiempo:** horas y minutos enteros, minutos y segundos menores que 60, hasta 3 decimales y un total mayor que 0.
- Al editar solo se envían los campos modificados; sin cambios no se hace la petición.

Servidor (existentes, cubiertos por las pruebas):
- Lista blanca en `PATCH /events/:id`: `owner`, `status` o `registeredCount` → 400.
- El propietario sale del JWT; el `owner` del cuerpo se ignora.
- Cupo menor que los inscritos → 409.
- Categoría duplicada sin distinguir mayúsculas → 409.
- Resultado en carrera cancelada o con inscripción inactiva o de otro evento → 409.
- `timeMs` debe ser un entero positivo.

## Flujos administrativos

- **Carreras:** crear (modal) → aparece en el listado y en el resumen; editar → solo los campos cambiados; cancelar → confirmación que identifica la carrera, sus inscritos y el efecto. La cancelación es **lógica** (`status: cancelled`): no se elimina ningún documento, las inscripciones y resultados se conservan, y la carrera queda visible en el panel como "Cancelada", sin acciones de edición.
- **Categorías:** crear, editar y desactivar con confirmación. La desactivación es lógica: los corredores ya no pueden elegirla, pero las inscripciones existentes se conservan. La API no ofrece reactivación, y el panel lo indica.
- **Participantes y resultados:** se elige una carrera propia, se ven sus inscritos con su categoría y su tiempo vigente, se registra un tiempo y se actualiza la clasificación. En carreras canceladas solo se consulta.

### Regla existente sobre tiempos repetidos (decisión a revisar por Kevin)

La API no rechaza un segundo resultado para la misma inscripción. La clasificación (`rankingService`, RACE-20) agrupa por inscripción y usa el **más reciente**, con un índice `{registration, updatedAt}` dedicado; los anteriores se conservan. RACE-67 **no cambia esa regla**: añadir un 409 o un índice único alteraría el dominio y podría fallar al construirse sobre datos existentes en Atlas. En el panel, registrar otro tiempo se presenta como **"Corregir tiempo"**, con un aviso explícito y el botón "Reemplazar tiempo". Las pruebas verifican que la clasificación muestra el tiempo más reciente y que el historial conserva ambos registros. Si el equipo prefiere prohibir los duplicados, debe abordarse en un ticket de backend propio, con una migración revisada.

## Integración con las vistas del corredor (local)

| Flujo | Pasos ejecutados | Resultado observado |
|---|---|---|
| 1. Creación | Organizador crea «Carrera Demo Panel 8K» → corredor abre el catálogo → Inscribirme | Aparece en el catálogo con el enlace de inscripción; inscripción confirmada (capturas 17 y 18) |
| 2. Modificación | Organizador cambia el nombre a «Carrera Demo Panel 10K» y la distancia a 10 km | El catálogo del corredor muestra el nombre, la distancia y el lugar actualizados |
| 3. Cancelación | Corredor inscrito en «Media Maratón Demo 21K» → organizador la cancela | `GET /events/:id` = 200 `cancelled`; 1 inscrito conservado; ya no aparece en el catálogo; nueva inscripción → 409 "Evento cancelado"; resultado → 409 |
| 4. Resultados | Organizador registra 0:42:10.250 → corredor abre la clasificación pública | Puesto 1, «Carla Corredora Demo», 2.530,250 s (captura 19) |
| Extra | Organizador desactiva «Juvenil Demo» | Inscripción con esa categoría → 409 "La categoría no está activa"; la inscripción previa se conserva |

Todo se ejecutó contra una base de datos MongoDB **en memoria** (`scripts/demo-roles-local.js`), con cuentas ficticias. **No se afirma nada sobre producción.**

## Resultados de pruebas (2026-12-02, Windows 11, Node 24.22.1)

| Comando | Resultado | Línea base RACE-66 |
|---|---|---|
| `npm test` | **173/173** | 172 (+1 flujo RACE-67) |
| `npm run test:jest` | **45/45**, 3 suites | 20 (+25 casos RACE-67) |
| `npm --prefix frontend test` (PowerShell) | **113/113**, 10 archivos | 91 (+22) |
| Total de ejecuciones | **331** | 283 |
| `npm --prefix frontend run lint` | Código de salida 0, sin diagnósticos | |
| `npm --prefix frontend run build` | Correcto | |
| `npm audit --omit=dev` (backend y frontend) | 0 vulnerabilidades | |
| `git diff --check` | Correcto | |
| Etapa *integration* de `qa:acceptance` (`verify-ranking-atlas` + `verify-kevin-atlas`, MongoDB en memoria) | passed | |
| Demo Selenium RACE-67 | passed: 23 capturas y 18 comprobaciones de diseño | |

`test/admin-dashboard-flow.test.js` cubre los 26 escenarios pedidos en una sola historia coherente:
- Crear, listar, editar y cancelar carreras propias; historial conservado.
- Carreras ajenas rechazadas; corredor rechazado en las 9 operaciones.
- Categorías: crear, editar, desactivar, duplicadas e inválidas.
- Participantes propios y ajenos.
- Resultados válidos, inválidos y la regla de reemplazo.
- Reflejo en el catálogo; restricción de inscripción en carreras canceladas; clasificación.
- Sin JWT, JWT expirado y usuario inactivo.
- Ninguna respuesta incluye información sensible.

No se eliminaron ni debilitaron pruebas. Las dos pruebas de RACE-66 que encontraban el nombre de la carrera en dos lugares se resolvieron mejorando la interfaz: el selector de resultados incluye la fecha y los botones de fila usan `aria-label`.

## Casos Jest reproducibles (`jest-suite/integration/race67-admin.spec.cjs`)

Ejecutar: `npx cross-env NODE_ENV=test jest --runInBand jest-suite/integration/race67-admin.spec.cjs`. Usa modelos simulados, sin base de datos; los IDs son ficticios.

| ID | Objetivo | Precondición | Resultado esperado | Observado |
|---|---|---|---|---|
| JA-01 (×9) | El corredor no ejecuta operaciones administrativas | `authenticate` simulado con rol `corredor` | 403 "No tienes permisos…"; no se llama a `Event.create` ni a `findOneAndUpdate` | 9/9 ✔ |
| JA-02 (×9) | Las mismas rutas sin token | Sin `Authorization` | 401 | 9/9 ✔ |
| JA-03 | Un organizador no edita ni cancela un evento ajeno | Evento con otro `owner` | 403; ninguna escritura | ✔ |
| JA-04 | La cancelación es lógica | Evento propio activo | 200, `$set {status:'cancelled'}`; no se llama a ningún método de borrado | ✔ |
| JA-05 | Asignación masiva en la edición | Evento propio | `owner`, `status`, `registeredCount` → 400 | ✔ |
| JA-06 | Cupo menor que los inscritos | 3 inscritos, cupo 2 | 409 | ✔ |
| JA-07 | Categoría duplicada | `findOne` devuelve una existente | 409, sin crear | ✔ |
| JA-08 | Resultado en una carrera cancelada | Evento propio cancelado | 409 | ✔ |
| JA-09 | Propietario tomado del JWT | `owner` ajeno en el cuerpo | 201; `owner` = usuario autenticado; no se expone en la respuesta | ✔ |

## Casos Selenium reproducibles (para la automatización de QA)

Precondición común: `node scripts/demo-roles-local.js` (API :3200, BD en memoria) y el frontend compilado con `VITE_API_URL=http://localhost:3200/api/v1` en :4173. Las cuentas ficticias y sus contraseñas aleatorias quedan en `evidence/private/race66-demo-accounts.json`, ignorado por Git. Resultado observado: el de la ejecución local del 2026-12-02 (`RACE-67/ui-capturas.json`).

| ID | Objetivo | Pasos | Selectores estables | Resultado esperado = observado |
|---|---|---|---|---|
| S-01 | Login del organizador y acceso al panel | `/ingresar` → correo y contraseña → Ingresar | `#email`, `#password`, `#login`, `#organizer-title`, `#organizer-summary` | Redirige a `/organizacion` y muestra el resumen ✔ |
| S-02 | Crear carrera | `#event-create` → Nombre, Fecha y hora, Lugar, Distancia (km), Cupo → `#event-save` | `#event-modal`, `#event-name`, `#event-date`, `#event-location`, `#event-distance`, `#event-capacity`, `#events-status`, `tr[data-event-id]` | Mensaje «… creada y publicada en el catálogo» y fila nueva ✔ |
| S-03 | Editar carrera | Botón con `aria-label="Editar <nombre>"` → cambiar el nombre y la distancia → `#event-save` | `#events-status` | «Cambios de … guardados»; la fila se actualiza ✔ |
| S-04 | Cancelar carrera | `aria-label="Cancelar <nombre>"` → «Sí, cancelar carrera» | `#event-cancel-dialog`, `.status-cancelled` | Estado «Cancelada», sin Editar ni Cancelar ✔ |
| S-05 | Crear y editar categoría | `#category-create` → `#category-name`, `#category-description` → `#category-save`; luego `aria-label="Editar <nombre>"` | `#category-modal`, `#categories-status`, `#admin-categories` | «Categoría … creada / actualizada» ✔ |
| S-06 | Desactivar categoría | `aria-label="Desactivar <nombre>"` → «Sí, desactivar» | `#category-deactivate-dialog` | Estado «Inactiva» ✔ |
| S-07 | Registrar resultado | `aria-label="Participantes de <carrera>"` → `aria-label="Registrar tiempo de <corredor>"` → `#result-hours`, `#result-minutes`, `#result-seconds` → `#result-save` | `#admin-participants`, `#results-status`, `#admin-ranking` | «Tiempo h:mm:ss.mmm registrado…» y puesto 1 ✔ |
| S-08 | Catálogo del corredor | Corredor → `/` | `article h2` con el nombre editado | Aparece con los datos editados y el enlace «Inscribirme» ✔ |
| S-09 | Clasificación | Corredor → `/clasificacion/<id>` | `main table tbody tr` | Participante y tiempo registrados ✔ |
| S-10 | Acceso denegado al corredor | Corredor → `/organizacion` y llamadas HTTP directas | `main h1` = «Acceso no autorizado» | UI denegada y 9 operaciones → 403 ✔ |
| S-11 | Error de formulario sin bloquear el modal | `#category-create` → nombre duplicado (`abierta demo`) → `#category-save` → Cancelar | `#category-form-error` | Error 409 dentro del modal; conserva el valor; Cancelar cierra y la página sigue operativa ✔ |

Se añadieron selectores `id` y `data-*` solo donde ayudan a QA. La accesibilidad no depende de ellos: etiquetas, roles y `aria-label` describen cada control.

## Capturas (`evidence/sprint4/RACE-67/`, Chrome headless, local)

| Archivo | Contenido |
|---|---|
| `01-admin-dashboard.png` | Panel: cuenta, Editar mi perfil, Cerrar sesión y resumen real |
| `02-listado-eventos.png` | Mis carreras con búsqueda, filtro y acciones |
| `03-modal-crear-evento.png` | Modal de creación |
| `04-evento-creado.png` | Confirmación y fila nueva |
| `05-modal-editar-evento.png` | Modal de edición con los datos actuales |
| `06-evento-actualizado.png` | Carrera actualizada |
| `07-confirmacion-cancelacion.png` | Confirmación explícita de la cancelación |
| `08-evento-cancelado.png` | Estado «Cancelada» |
| `09-listado-categorias.png` | Categorías |
| `10-crear-categoria.png`, `11-categoria-creada.png` | Creación de categoría |
| `12-editar-categoria.png` | Edición de categoría |
| `13-categoria-desactivada.png` | Categoría inactiva |
| `14-participantes-evento.png` | Inscritos con su categoría |
| `15-registro-resultado.png`, `16-resultado-registrado.png` | Registro de tiempo y clasificación del panel |
| `17-catalogo-corredor-evento-nuevo.png` | Catálogo del corredor con la carrera nueva |
| `18-inscripciones-corredor.png` | Inscripción del corredor |
| `19-clasificacion-actualizada.png` | Clasificación pública con el tiempo |
| `20-corredor-acceso-denegado.png` | El corredor no accede al panel |
| `21-error-modal-recuperable.png` | Error 409 recuperable dentro del modal |
| `22-dashboard-movil.png` | Panel a **390 px reales** (emulación de dispositivo) |
| `23-dashboard-tableta.png` | Panel a 768 px |

Antes de cada captura se comprobó que el DOM no contiene contraseñas ni el JWT.

## Auditoría

**Seguridad y RBAC**
- Sin cambios en el backend: se conservan íntegros JWT, usuario activo, rol vigente desde MongoDB (RACE-66), `authorizeRoles` y las reglas de propiedad. Verificado por HTTP directo, no solo ocultando botones.
- El frontend no envía `owner` ni `status`; la edición envía solo los campos permitidos y modificados.
- Un 401 cierra la sesión y desmonta el panel, incluidos los modales, y restaura el desplazamiento. Un 403 muestra el error y conserva la sesión. Ambos casos están probados.
- No se usa `dangerouslySetInnerHTML`; React escapa todo el contenido.

**Integridad del historial**
- La cancelación y la desactivación son lógicas: no se elimina ningún documento.
- Las inscripciones, los resultados y la clasificación se conservan tras cancelar.
- Las reglas de cupo, duplicados de inscripción y carreras canceladas siguen en el servidor.

**Concurrencia y envíos dobles**
- Cada formulario tiene una guarda (`ref`) y botones deshabilitados; Escape no cierra mientras hay una petición en curso.
- La edición del cupo mantiene la condición atómica existente (`registeredCount <= capacity`).

**Calidad y accesibilidad**
- Componentes de 40 a 175 líneas con responsabilidades separadas.
- Diálogos con `role="dialog"`, `aria-modal`, foco inicial (en la opción segura en las confirmaciones), foco atrapado, Escape y retorno del foco.
- Errores ligados a los campos con `aria-invalid` y `aria-describedby`; mensajes con `role="status"` y `role="alert"`.
- La acción destructiva se distingue visualmente de las normales.

**Responsive:** sin desbordamiento horizontal a 390, 768 y 1280 px en el panel y en sus modales. Durante la verificación apareció un desbordamiento real del encabezado a 390 px, por elementos de grid con `min-width: auto`; se corrigió con `minmax(0, 1fr)` y `min-width: 0`.

**Dependencias:** ninguna nueva; 0 vulnerabilidades de producción.

**Git:** diff exclusivo de RACE-67. Sin `COMANDOS.txt`, sin archivos `.env` y sin credenciales; `evidence/private/` está ignorado y el archivo temporal se borró.

## Comandos reproducibles

```bash
npm test && npm run test:jest
npm --prefix frontend test                     # en Windows, desde PowerShell
npm --prefix frontend run lint && npm --prefix frontend run build
npm audit --omit=dev && npm --prefix frontend audit --omit=dev

# Demo local (dos terminales)
node scripts/demo-roles-local.js               # API :3200, MongoDB en memoria, cuentas ficticias
# frontend/: VITE_BASE_PATH=/ VITE_API_URL=http://localhost:3200/api/v1 npx vite build --outDir <dir>
#            VITE_BASE_PATH=/ npx vite preview --outDir <dir> --port 4173
```

## Limitaciones

- **Producción y QA no verificados:** los flujos se comprobaron solo en local con datos ficticios.
- **Tiempos repetidos:** se aplica la regla existente («el más reciente prevalece»); prohibir duplicados requiere una decisión y un ticket de backend.
- **Sin reactivación de categorías ni edición o eliminación de resultados:** la API no las ofrece y no se inventaron.
- **Paginación:** el listado de carreras pagina de 100 en 100. Categorías, participantes y clasificación del panel muestran los primeros 100 registros (la clasificación pública completa sigue disponible).
- **Edición de carreras canceladas:** el servidor la permite, pero el panel la oculta para no alterar el historial. Si se quiere imponer en el servidor, debe hacerse en un ticket propio.
- **Fecha futura:** es una validación del cliente; el servidor acepta cualquier fecha válida.
- **Hallazgo sobre la evidencia de RACE-66:** sus vistas rotuladas «390 px» se midieron con un viewport real de **504 px**, porque Chrome no reduce la ventana por debajo de unos 500 px (`ui-capturas.json` de RACE-66 registra `ancho: 504`). RACE-67 usa emulación de dispositivo y volvió a comprobar a 390 px reales las vistas de ambos roles (inicio, Mi perfil, Mis inscripciones, clasificación, acceso denegado y panel), sin desbordamiento. Corregir el texto de `RACE-66.md` corresponde a la rama de RACE-66.

## Ambiente

Windows 11 Home, Node 24.22.1, Chrome headless (selenium-webdriver del proyecto), MongoDB 7.0.14 en memoria (mongodb-memory-server), Cloudinary simulado en la demo. Ninguna conexión a Atlas, Render ni Cloudinary real.

## Estado de integración

- Base: `develop` @ `a5e1e80` (incluye RACE-64, RACE-65 y RACE-66). Entre `9c63a90` y `develop` solo hay commits de merge, sin cambios de contenido.
- El PR de RACE-67 apunta a `develop` y queda pendiente de la revisión de Kevin Cruz; el número del PR y los checks de CI se registran en el propio PR.
- Sin merge, sin cambios en `prod` y sin promoción de entornos.
