# RACE-76 — Incidentes y métricas de calidad

| Campo | Valor |
|---|---|
| Responsable | Vanessa Ruiz, con asistencia de Claude Code |
| Corte | 2026-12-02 (hora de Colombia) |
| Versiones | `develop` @ `e2aed23` y `prod` @ `5afe8ad` |
| Registro y tablero | [Registro_Incidentes_Metricas_RACE-76.xlsx](Registro_Incidentes_Metricas_RACE-76.xlsx) |

El Sprint 4 tiene 17 incidentes registrados: 11 cerrados y 6 abiertos. **Ninguna de las 10 correcciones de defectos del producto está publicada todavía.** «Cerrado» significa que la corrección está integrada en `develop`.

## Indicadores

| Indicador | Valor | Fórmula |
|---|---|---|
| Porcentaje resuelto | 64,7 % | 11 cerrados / 17 registrados |
| Defectos del producto resueltos en `develop` | 83,3 % | 10 cerrados / 12 defectos |
| Detectados antes de producción | 14 | Observados en local o en CI |
| Observados en producción | 2 | INC-04 e INC-05, ambos de severidad baja |
| Del proceso de publicación | 1 | INC-16 |
| Tiempo medio de corrección en `develop` | 1,42 h | Promedio de (cierre − detección) en 11 incidentes |
| MTTR de producción | No medido | No hay caídas registradas con inicio y fin |

El tiempo de 1,42 horas no es un MTTR de producción. Ocho de los 11 incidentes comparten la misma hora de detección y de cierre, así que pesan mucho en el promedio.

| Severidad propuesta | Abiertos | Cerrados | Total |
|---|---|---|---|
| Alta | 1 | 1 | 2 |
| Media | 2 | 7 | 9 |
| Baja | 3 | 3 | 6 |

## Incidentes abiertos

| ID | Incidente | Siguiente paso sugerido |
|---|---|---|
| INC-02 | Una inscripción hecha en otra sesión no se puede cancelar desde la aplicación | Decidir en el equipo si se añade un endpoint |
| INC-04 | Mensajes del API sin tilde | Alexis: cambiar los mensajes y las pruebas que los comparan |
| INC-05 | La clasificación pública muestra el tiempo en segundos | Decidir en el equipo; es una mejora |
| INC-14 | La suite Selenium del Sprint 3 falla desde RACE-66 | Integrar el PR #53 de RACE-74 |
| INC-16 | El PR #60 se integró en `prod` con una comprobación fallida | Kevin: decidir si se protegen las ramas |
| INC-17 | Fallo intermitente en `alexis-integration.spec.cjs` | Alexis: revisar el uso de puertos dinámicos |

## Pruebas, por herramienta

Todas las ejecuciones son **locales**. Cada herramienta mide un conjunto distinto, por lo que sus porcentajes no se suman ni se promedian.

| Herramienta | Pruebas | Líneas cubiertas |
|---|---|---|
| Jest, backend (RACE-72) | 207/207 | 96,26 % |
| `node:test`, backend | 193/193 | 97,35 % |
| Jest y React Testing Library, frontend (RACE-73) | 75/75 | 89,05 % |
| Vitest, frontend | 156/156 | No medida |
| Selenium (RACE-74) | 27/27 | No aplica |

## UAT (RACE-75)

De 49 casos, 9 están aprobados, ninguno ha fallado y 40 están bloqueados. El avance de ejecución es del 18,4 %. Los 9 aprobados no usan una cuenta, así que este resultado no respalda los flujos con sesión en producción. No hay aceptación firmada.

## Duplicados unificados

| ID | Nombres anteriores |
|---|---|
| INC-01 | DEF-01 de RACE-75, ERR-01 de RACE-71 y el hallazgo de RACE-74 |
| INC-02 | DEF-02 y PEN-01 |
| INC-04 | DEF-04 y PEN-03 |
| INC-05 | OBS-01 y PEN-04 |

## Datos que faltan

- Los incidentes que solo estén en Jira. No se pudo consultar.
- La severidad y la prioridad aprobadas por el equipo. Las del registro son propuestas.
- La hora de detección de INC-14 e INC-17.
- Los responsables de los incidentes sin un ticket que los corrija.

Los seis riesgos sin incidente confirmado y la lista de fuentes están en el archivo Excel. Parte de la evidencia citada está en ramas que aún no se han integrado o en carpetas locales que Git ignora.
