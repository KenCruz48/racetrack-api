# RACE-73 — Pruebas de frontend con Jest y React Testing Library

| Campo | Valor |
|---|---|
| Ticket | RACE-73 · Sprint 4 |
| Responsable | Vanessa Ruiz, con asistencia de Claude Code |
| Fecha de ejecución | 2026-12-02 (hora de Colombia) |
| Rama y PR | `feature/RACE-73-jest-rtl`, PR #52 hacia `develop` |
| Código probado | `develop` @ `e2aed23` (RACE-61 a RACE-68 y RACE-71) más los cambios de esta rama |
| Ambiente | **Local**: Windows 11, Node v25.9.0, Jest 30 con jsdom. Sin navegador, sin Render y sin base de datos |
| Criterios usados | `docs/sprint4/RELEASE_NOTES.md` («Jest/RTL y cobertura final») y la solicitud del ticket. Jira no se pudo consultar |

Las 75 pruebas de Jest pasan. Ejecutan el 89,05 % de las líneas de `frontend/src/` y el 96,96 % de `AdminDashboard.jsx`.

## Cómo se prueba

Las pruebas de Vitest que ya existían sustituyen la respuesta de Axios dentro del navegador simulado. Para no repetirlas, las pruebas nuevas montan la **aplicación completa** y hacen **peticiones HTTP reales** a un servidor local (`tests_jest/support/apiServer.cjs`). Así se comprueban también el token, el cuerpo enviado, las páginas de error que no son JSON y los cortes de conexión.

Ese servidor aplica las reglas de rol de RACE-66 y anota cualquier ruta que la API no ofrece. Si una pantalla llama a una ruta inexistente, la prueba falla aunque la pantalla lo disimule.

| Archivo | Pruebas | Qué comprueba |
|---|---|---|
| `Login.test.jsx` (actualizado) | 18 | Formulario, errores, envío, sesión guardada, sesión vencida y redirecciones seguras |
| `ProtectedRoute.test.jsx` (actualizado) | 11 | Sesión, reintento y permisos por rol, incluidas cuentas sin rol |
| `Navigation.test.jsx` (nuevo) | 12 | Menú por rol, acceso denegado, pérdida del rol durante la sesión, cierre de sesión, foco y botón Atrás |
| `AdminDashboard.test.jsx` (nuevo) | 19 | Carga, vacíos, errores, carreras, categorías, resultados, usuarios y roles |
| `Profile.test.jsx` (nuevo) | 8 | Datos, validación, fotografía, sesión vencida y fallo del proveedor |
| `Runner.test.jsx` (nuevo) | 7 | Catálogo, registro, inscripción, cancelación y clasificación |

## Resultados

| Comando (en `frontend/`) | Resultado | Registro |
|---|---|---|
| `npm run test:jest:coverage` | **75/75** | `01-jest-cobertura.txt` |
| `npm run test:vitest` | 156/156 | `02-vitest.txt` |
| `npm run lint` | Sin avisos | `03-lint.txt` |
| `npm run build` | Correcto | `04-build.txt` |
| Errores introducidos a propósito en una copia del código | **10 de 10 detectados** | `mutaciones.txt` |

Los registros están en `evidence/generated/RACE-73/sobre-e2aed23/`, carpeta que Git ignora.

Los errores de control fueron, entre otros, permitir cualquier rol, no enviar el token, ignorar un 401, cambiar un rol sin confirmación, guardar el tiempo en segundos y llamar a una ruta inexistente.

## Cobertura de Jest por componente

| Componente | Sentencias | Ramas | Funciones | Líneas |
|---|---|---|---|---|
| **Total** | **85,56 %** | **77,81 %** | **87,69 %** | **89,05 %** |
| `App.jsx` | 100,00 % | 100,00 % | 100,00 % | 100,00 % |
| `api/axiosClient.js` | 94,11 % | 77,77 % | 100,00 % | 93,33 % |
| `components/AccessDenied.jsx` | 100,00 % | 100,00 % | 100,00 % | 100,00 % |
| `components/Avatar.jsx` | 100,00 % | 78,26 % | 100,00 % | 100,00 % |
| `components/Navbar.jsx` | 65,21 % | 72,22 % | 42,85 % | 70,00 % |
| `components/ProtectedRoute.jsx` | 100,00 % | 100,00 % | 100,00 % | 100,00 % |
| `components/RouteFocus.jsx` | 93,10 % | 94,44 % | 85,71 % | 96,00 % |
| `components/admin/CategoriesSection.jsx` | 90,32 % | 81,81 % | 83,33 % | 96,15 % |
| `components/admin/CategoryForm.jsx` | 86,04 % | 76,00 % | 100,00 % | 93,93 % |
| `components/admin/ConfirmDialog.jsx` | 92,85 % | 77,77 % | 100,00 % | 100,00 % |
| `components/admin/EventForm.jsx` | 87,83 % | 89,15 % | 100,00 % | 92,98 % |
| `components/admin/EventsSection.jsx` | 85,36 % | 81,25 % | 72,72 % | 88,57 % |
| `components/admin/Modal.jsx` | 67,85 % | 47,61 % | 90,00 % | 69,38 % |
| `components/admin/ResultForm.jsx` | 85,71 % | 75,00 % | 100,00 % | 88,00 % |
| `components/admin/ResultsSection.jsx` | 96,96 % | 80,00 % | 93,33 % | 96,29 % |
| `components/admin/UserForm.jsx` | 83,33 % | 72,41 % | 90,90 % | 92,30 % |
| `components/admin/UsersSection.jsx` | 89,36 % | 74,13 % | 78,57 % | 89,47 % |
| `components/admin/format.js` | 82,85 % | 77,77 % | 100,00 % | 100,00 % |
| `components/admin/roles.js` | 100,00 % | 100,00 % | 100,00 % | 100,00 % |
| `components/admin/useResource.js` | 97,29 % | 75,00 % | 100,00 % | 100,00 % |
| `main.jsx` | 0,00 % | 100,00 % | 100,00 % | 0,00 % |
| `pages/AdminDashboard.jsx` | 92,30 % | 78,57 % | 95,23 % | 96,96 % |
| `pages/Dashboard.jsx` | 95,00 % | 94,11 % | 93,75 % | 98,11 % |
| `pages/Events.jsx` | 89,28 % | 88,23 % | 81,81 % | 87,50 % |
| `pages/Login.jsx` | 100,00 % | 100,00 % | 100,00 % | 100,00 % |
| `pages/Profile.jsx` | 76,36 % | 71,87 % | 88,88 % | 79,80 % |
| `pages/Ranking.jsx` | 63,15 % | 60,00 % | 55,55 % | 73,33 % |
| `pages/Register.jsx` | 79,59 % | 75,00 % | 100,00 % | 80,43 % |
| `routes/access.js` | 92,85 % | 90,90 % | 100,00 % | 92,85 % |
| `store/useAuth.jsx` | 86,71 % | 70,00 % | 88,88 % | 89,07 % |

Esta cobertura es solo la de Jest. Vitest no está configurado para medirla, así que no hay un porcentaje combinado.

## Qué no cubre Jest y por qué

| Componente | Motivo |
|---|---|
| `Modal.jsx` | Falta el recorrido del foco con Tab. Está en `src/pages/AdminDashboard.test.jsx` (Vitest) y en la verificación de RACE-71 con Chrome |
| `Navbar.jsx` | Falta el menú móvil. Está en `src/components/RoleNavigation.test.jsx` (Vitest) |
| `Profile.jsx` | La vista previa usa `canvas` y `createImageBitmap`, que jsdom no ofrece. Está en `ProfileAvatar.test.jsx` (Vitest) y se comprobó en Chrome |
| `Ranking.jsx`, `Events.jsx`, `EventsSection.jsx`, `UsersSection.jsx` | Falta el cambio de página y algún filtro |
| `main.jsx` | Solo monta la aplicación en la página |

## Limitaciones

- Son pruebas de interfaz en un navegador simulado. No demuestran el funcionamiento en Render ni la carga real en Cloudinary.
- El servidor local reproduce el contrato de la API, pero no es la API. Que las rutas existan de verdad lo comprueba `test/race71-contract.test.js`.

## Pendiente

- Confirmar el merge de `develop` y los cambios, y publicarlos en el PR #52: requieren autorización de Vanessa.
- El CI del PR #52 todavía no ha ejecutado esta versión.
