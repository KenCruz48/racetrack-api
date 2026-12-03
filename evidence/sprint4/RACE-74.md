# RACE-74 — Selenium con Page Object Model

| Campo | Valor |
|---|---|
| Responsable | Vanessa Ruiz, con asistencia de Claude Code |
| Fecha | 2026-12-02 (hora de Colombia) |
| Rama y PR | `feature/RACE-74-selenium-pom`, PR #53 hacia `develop` |
| Base probada | `develop` @ `e2aed23`, con RACE-61 a RACE-68 y RACE-71 |
| Ambiente | **Local**: Windows 11, Google Chrome, `npm run demo:local` y base de datos temporal |

Los 27 casos pasan en dos ejecuciones seguidas en local. **La suite no se ha ejecutado en producción**: falta una cuenta de QA autorizada.

## Qué cambió

Los 18 casos anteriores siguen pasando en `e2aed23` sin cambiar sus selectores. Se añadieron nueve:

- El botón Atrás no muestra una sesión cerrada.
- El corredor ve su menú y no puede abrir el panel.
- El organizador ve su panel, crea y edita una carrera y una categoría, y registra un tiempo.
- El cambio de rol pide confirmación y se revierte. El organizador no puede cambiar su propio rol.
- Cancelar la carrera y desactivar la categoría las retira del catálogo.

Archivos nuevos: `cases/roles.cjs`, `pages/AdminPage.cjs` y `pages/MenuPage.cjs`, dentro de `frontend/tests_ui_selenium/`.

## Resultados

| Ejecución | Superados | Fallidos | Omitidos | Carpeta |
|---|---|---|---|---|
| Suite anterior sobre `e2aed23` | 18 | 0 | 0 | `sobre-e2aed23-1-suite-anterior` |
| **Suite actual, primera vez** | **27** | 0 | 0 | `sobre-e2aed23-2` |
| **Suite actual, segunda vez** | **27** | 0 | 0 | `sobre-e2aed23-3` |
| Sin cuenta de organizador | 20 | 0 | 7 | `sobre-e2aed23-sin-organizador` |

Las carpetas están en `evidence/generated/RACE-74/`, que Git ignora.

Dos controles comprueban que la suite detecta fallos. Sus fallos son provocados:

| Control | Superados | Fallidos | Omitidos | Qué demuestra |
|---|---|---|---|---|
| `sobre-e2aed23-control-duplicado` | 22 | 2 | 3 | La limpieza cancela la inscripción y el cupo vuelve a 100 |
| `control-frontend-sin-race71` | 19 | 2 | 6 | Sin las correcciones de RACE-71 fallan el botón Atrás y la inscripción ofrecida al organizador |

## Fallos anteriores y defectos nuevos

| Fallo | Estado |
|---|---|
| La suite del Sprint 3 fallaba al cerrar sesión desde RACE-66 | Corregido en esta rama. Era un fallo de la prueba |
| El botón Atrás mostraba la sesión cerrada | Corregido en `develop` por RACE-71 |

No se encontraron defectos nuevos del producto en esta actualización.

## Cómo repetirla

Las variables del corredor y los comandos están en `frontend/README.md`. Para incluir los casos del organizador, defina también `E2E_ORGANIZER_EMAIL` y `E2E_ORGANIZER_PASSWORD`. Sin ellas, esos casos se omiten y el informe lo indica.

## Antes de ejecutarla en producción

- Publicar los roles y el panel: `prod` (`5afe8ad`) no los incluye.
- Obtener una cuenta de QA de corredor, una carrera y una categoría autorizadas.
- Definir `E2E_ALLOW_HOST` con el host exacto. Sin esa variable, la suite rechaza cualquier servidor que no sea local.
- Los casos que crean carreras o cambian roles solo se ejecutan en local.
- Coordinar con Kevin el workflow `render-regression`, que usa secretos de GitHub.
