
# RACE-57 - Enrutamiento y cliente HTTP

## Información general

- Proyecto: RaceTrack API
- Sprint: 3
- Responsable: Alexis Erazo Paredes
- Rama: feature/RACE-57-enrutamiento-axios
- Scrum Master: Kevin Cruz

## Objetivo

Validar el enrutamiento de la aplicación React,
el cliente HTTP Axios y el interceptor JWT,
garantizando la correcta comunicación entre
el frontend y el backend.

## Contribuciones realizadas

### 1. Corrección del enrutamiento SPA

Archivo: src/app.js

Se identificó que Express devolvía un error JSON
cuando el usuario ingresaba directamente a una
ruta desconocida del frontend.

Se implementó un fallback SPA que permite a
React Router gestionar las rutas del frontend,
conservando los errores 404 de la API y de
los archivos estáticos inexistentes.

### 2. Validación de Axios e interceptor JWT

Archivo: frontend/src/api/axiosClient.test.js

Se desarrollaron siete pruebas automatizadas:

1. Configuración del tiempo de espera.
2. Configuración de la URL base.
3. Envío del token JWT.
4. Peticiones sin sesión.
5. Login sin adjuntar el token JWT.
6. Mensajes de error del backend.
7. Mensajes de error de conexión.

Resultado: 7 pruebas aprobadas, 0 fallos.

### 3. Pruebas del enrutamiento SPA

Archivo: test/frontend-routing.test.js

Se desarrollaron seis pruebas automatizadas:

1. Entrega del HTML del frontend.
2. Acceso directo a la ruta de login.
3. Gestión de rutas inexistentes del frontend.
4. Conservación del error 404 de la API.
5. Manejo de archivos estáticos inexistentes.
6. Exclusión de solicitudes JSON del fallback SPA.

Las pruebas utilizan un directorio temporal
independiente de la compilación de React.

Resultado: 6 pruebas aprobadas, 0 fallos.

### 4. Separación de ejecutores de pruebas

Archivos:

- package.json
- scripts/regression-report.js

Se corrigió la selección de archivos de pruebas
para evitar que Node Test Runner ejecute las
pruebas correspondientes a Vitest.

## Resultados de validación local

| Herramienta | Aprobadas | Fallidas |
|-------------|-----------|----------|
| Node Test Runner | 139 | 0 |
| Vitest | 11 | 0 |
| Jest | 20 | 0 |
| Total | 170 | 0 |

Validaciones adicionales:

- Oxlint: 0 errores y 0 advertencias.
- Vite: compilación exitosa.
- Reporte de regresión: aprobado.
- Estado: ready-for-team-review.

## Comandos de verificación

npm test

npm --prefix frontend test

npm run test:jest

npm --prefix frontend run lint

npm --prefix frontend run build

npm run regression

## Conclusión

Se corrigió el enrutamiento SPA y se agregaron
13 pruebas automatizadas para validar el
enrutamiento HTTP, Axios y el interceptor JWT.

Las 170 pruebas ejecutadas localmente fueron
aprobadas sin fallos.

La validación remota de GitHub Actions y la
revisión del Scrum Master quedan pendientes
hasta la publicación del Pull Request.
