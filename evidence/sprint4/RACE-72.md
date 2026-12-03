# RACE-72 — Cobertura final del backend

| Campo | Valor |
|---|---|
| Ticket | RACE-72 · Sprint 4 |
| Responsable | Vanessa Ruiz, con asistencia de Claude Code |
| Fecha de ejecución | 2026-12-02 (hora de Colombia) |
| Rama | `feature/RACE-72-cobertura-final`, sobre `develop` @ `e2aed23` (incluye RACE-61 a RACE-68 y RACE-71) |
| Ambiente | **Local**: Windows 11, Node v25.9.0, MongoDB 7.0.14 en memoria, Cloudinary sustituido. No usa Atlas, Render ni cuentas reales |
| Criterios usados | `docs/sprint4/RELEASE_NOTES.md` («Jest/RTL y cobertura final») y la solicitud del ticket. Jira no se pudo consultar |

Las 207 pruebas de Jest pasan y ejecutan el 96,26 % de las líneas de `src/`. El código que Jest no ejecuta está explicado más abajo, archivo por archivo.

## Qué contiene

- `jest-suite/integration/race72-flujos.spec.cjs`: arranca el servidor real contra una réplica de MongoDB en memoria. Recorre usuarios y sesión, perfil, avatar, categorías, carreras, inscripciones, cupos, resultados y clasificación.
- `jest-suite/unit/race72-middlewares.spec.cjs`: errores, límite de intentos, CORS, cabeceras, paginación, JWT, perfil, administración de usuarios, Cloudinary, imágenes y arranque.
- Script `npm run test:jest:coverage`: pruebas y cobertura en un solo comando, sin dependencias nuevas.

No se cambió nada de `src/` ni de las pruebas de otros integrantes.

## Actualización por RACE-66, RACE-67 y RACE-68

Al pasar a `e2aed23` fallaron 67 de las 133 pruebas de RACE-72. Había dos causas, ambas por cambios previstos del producto:

| Causa | Ajuste |
|---|---|
| Crear categorías y carreras ahora exige el rol organizador | La cuenta organizadora de la prueba recibe ese rol en la base temporal |
| La API devuelve también `role` | Las respuestas esperadas incluyen `role: 'corredor'` |

También se reforzó la regla de propiedad. Antes, «otra cuenta» era un corredor y ahora se rechazaría solo por el rol. Por eso se añadió una segunda cuenta organizadora, que tampoco puede editar, cancelar, ver participantes ni registrar resultados de una carrera ajena.

Se añadieron cinco casos para ramas que ninguna suite ejecutaba: un multipart sin delimitador y cuatro formas de cuerpo inválido al editar un usuario. Los roles, los permisos, la concurrencia entre organizadores y los filtros de usuarios **no se repiten**, porque ya están en `test/rbac.test.js`, `test/user-admin.test.js`, `race67-admin.spec.cjs` y `race68-users.spec.cjs`.

## Resultados

| Ejecución | Pruebas | Sentencias | Ramas | Funciones | Líneas | Registro |
|---|---|---|---|---|---|---|
| Jest, `develop` sin RACE-72 | 69/69 | 47,27 % | 33,12 % | 38,05 % | 49,30 % | `03-develop-sin-race72.txt` |
| **Jest, con RACE-72** | **207/207** | **94,64 %** | **85,50 %** | **90,29 %** | **96,26 %** | `01b` y `01c` (dos ejecuciones iguales) |
| `node:test` (suite ya existente) | 193/193 | — | 93,72 % | 95,52 % | 97,35 % | `02-node-test-cobertura.txt` |

Jest y `node:test` miden de forma distinta y ejecutan muchas líneas en común. Sus porcentajes **no se suman ni se promedian**.

Los registros están en `evidence/generated/RACE-72/sobre-e2aed23/`, carpeta que Git ignora.

## Código que Jest no ejecuta

| Archivo | Líneas (Jest) | Qué falta | ¿Lo ejecuta `node:test`? |
|---|---|---|---|
| `server.js` | 76,19 % | Cierre tras un fallo de conexión y arranque directo con `node src/server.js` | Solo el cierre. El arranque directo corre en un proceso aparte, que la cobertura no mide |
| `config/database.js` | 77,27 % | Diagnóstico cuando MongoDB rechaza la conexión | Sí |
| `middlewares/authorizeRoles.js` | 80 % | Configuración con un rol inexistente y petición sin usuario | Sí, en `test/rbac.test.js` |
| `app.js` | 82,92 % | Entrega del frontend compilado, `/ready`, `/health` y cuerpos que no son un objeto | Sí |
| `controllers/eventController.js` | 71,42 % | Ruta de ejemplo y consulta de carreras propias | Sí |
| `services/registrationCancellationService.js` | 90,9 % | Cambios de estado simultáneos durante una cancelación | Sí |
| `config/environment.js` | 92,3 % | Lectura de `.env` en desarrollo | Sí |
| `services/eventService.js` | 94,56 % | Consulta de carreras propias | Sí |
| `services/avatarImageService.js` | 95 % | Límite de píxeles de sharp y formato que contradice la firma | La primera, sí. La segunda no la ejecuta ninguna suite: es una defensa adicional tras validar la firma |
| `middlewares/avatarUpload.js` | 96,29 % | Rechazo por tamaño declarado | Sí |

## Limitación encontrada

En una de las ejecuciones falló `alexis-integration.spec.cjs` (caso 4) con `fetch failed: bad port`. La prueba pide un puerto al azar en cada caso y el `fetch` de Node prohíbe algunos, como 6000 o 6667. En este equipo, Windows reparte puertos desde el 1024, así que de vez en cuando entrega uno prohibido. **No es un defecto de la API.** El registro se conserva en `01a-jest-fallo-puerto-bloqueado.txt` y las dos ejecuciones siguientes pasaron completas.

Corresponde a Alexis decidir si sus pruebas reutilizan un solo servidor o piden otro puerto. No se modificaron.

## Cómo repetirlo

```bash
npm ci
npm run test:jest:coverage
```

El informe navegable queda en `coverage/index.html`. La primera ejecución descarga MongoDB 7.0.14.

## Pendiente

- Commit, push y PR hacia `develop`: requieren autorización de Vanessa.
- Ejecución en CI: el flujo actual corre `npm run test:jest`, que incluirá estas pruebas al publicar la rama. Todavía no se ha ejecutado allí.
