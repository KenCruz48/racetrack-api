# RACE-71 — Integración frontend/API, accesibilidad y evidencias

| Campo | Valor |
|---|---|
| Ticket | RACE-71 · Sprint 4 |
| Responsable del ticket | Alexis Erazo Paredes |
| Ejecución | En el equipo de Vanessa Ruiz, como apoyo a Alexis, con asistencia de Claude Code |
| Fecha | 2026-12-02 21:46 (hora de Colombia) |
| Rama | `feature/RACE-71-integracion-accesibilidad`, creada desde `develop` @ `c1509ba` |
| Ambiente local | Frontend `http://localhost:4173`, API `http://localhost:3200` (pasarela `:3201`), MongoDB en memoria, Cloudinary **simulado**, Chrome 158.0.8127.89, Node v25.9.0 |
| Producción | `https://racetrack-web.onrender.com` y `https://racetrack-api-e832.onrender.com`, solo lectura y sin cuentas |

Los flujos de RACE-64 a RACE-68 funcionan de extremo a extremo en local. RACE-71 corrige nueve defectos del frontend sin cambiar el contrato del API. En producción aún no están publicados RACE-66, RACE-67 ni RACE-68.

| Funcionalidad | Ticket origen | Estado de integración | Prueba | Capturas | Pendiente |
|---|---|---|---|---|---|
| Registro | RACE-64 | Conectado | F01, A07 | `F01-*`, `A07-*` | — |
| Inicio de sesión y sesión persistente | RACE-64 / RACE-66 | Conectado | F02, E07, E08 | `F02-*`, `E07-*` | — |
| Consulta y edición de perfil | RACE-64 | Conectado | F03, F04 | `F03-*`, `F04-*` | Probar en producción con cuenta de QA |
| Avatar | RACE-65 | Conectado en local con Cloudinary simulado | F05 | `F05-*` | Carga real en Cloudinary con cuenta de QA |
| Navegación por rol y rutas protegidas | RACE-66 | Conectado | F06, F07 | `F06-*`, `F07-*` | Publicar en producción |
| AdminDashboard | RACE-67 | Conectado | F08 | `F08-*` | Publicar en producción |
| Gestión deportiva: carreras, categorías y resultados | RACE-67 | Conectado | F09 | `F09-*` | Publicar en producción |
| Usuarios y roles | RACE-68 | Conectado | F10, A11 | `F10-*` | Publicar en producción |
| Cancelar la inscripción desde otra sesión | Anterior al Sprint 4 | **No conectado**: falta un endpoint para listar las inscripciones propias | L01 | `L01-*` | Decidir en qué ticket se hace |
| Contrato frontend/API | RACE-71 | Conectado: 22 operaciones usadas, 22 con ruta | `test/race71-contract.test.js` | `pruebas/backend-node-test.txt` | — |
| Manejo de errores | RACE-71 | Conectado | E01–E09 | `E0*` | — |
| Accesibilidad | RACE-71 | Corregida en el alcance revisado | A01–A13 | `A*` | Revisión con un lector de pantalla |

## Pruebas

| Comando | `develop` antes | Con RACE-71 | Registro |
|---|---|---|---|
| `npm test` (node:test) | 188/188 | **193/193** | `pruebas/backend-node-test.txt` |
| `npm run test:jest` | 69/69 | **69/69** | `pruebas/backend-jest.txt` |
| `npm test` en `frontend/` (Vitest + RTL) | 134/134 | **156/156** | `pruebas/frontend-test.txt` |
| `npm run lint` en `frontend/` | Sin avisos | Sin avisos | `pruebas/frontend-lint.txt` |
| `npm run build` en `frontend/` | Correcto | Correcto | `pruebas/frontend-build.txt` |
| `node scripts/verify-race71-local.js` (Chrome) | 21 aprobados, 11 fallidos, 1 limitación | **32 aprobados, 0 fallidos, 1 limitación** | `antes/` y `local/resultados.json` |
| `npm run test:e2e` en `frontend/` (Selenium del Sprint 3) | **Falla** al cerrar sesión | **Falla igual** | `pruebas/selenium-existente-*.txt` |

## Defectos corregidos

1. Atrás volvía a mostrar el perfil después de cerrar sesión.
2. El foco salía de los diálogos del panel tras un error del API.
3. El foco no entraba en la confirmación del cambio de rol.
4. El foco no iba al primer campo inválido en el panel.
5. Los errores de registro e ingreso no estaban asociados a sus campos.
6. El título y el foco no cambiaban al navegar.
7. No había enlace para saltar al contenido.
8. El catálogo ofrecía «Inscribirme» al organizador.
9. Un 502 o un 422 sin JSON se mostraba como falta de conexión.

## Vigencia

Revisado el 2 de diciembre de 2026 a las 22:12. `develop` sigue en `c1509ba`, la base de esta rama, así que los resultados siguen siendo válidos y no hubo que cambiar el código. La rama se combina sin conflictos con `develop`, `prod` y los PR #52, #53 y #61.

## Pendientes

- Publicar en producción RACE-66, RACE-67, RACE-68 y RACE-71.
- Asignar el primer organizador en la base de producción después de publicar RACE-66. Las cuentas existentes se tratarán como corredor.
- Validar en producción con cuentas de QA y una carga real en Cloudinary.
- Integrar RACE-74 antes de ejecutar `render-regression`: la suite Selenium actual falla al cerrar sesión desde RACE-66.
- Decidir dónde se implementa el listado de inscripciones propias.
- Probar con un lector de pantalla.

## Reproducir

```
node scripts/verify-race71-local.js
```

Las capturas, los registros y los seis informes se guardan en `evidence/generated/RACE-71/`, que Git ignora. Se entregan por separado.
