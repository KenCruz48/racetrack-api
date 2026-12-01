# Despliegue en Render

Estado verificado el 30/11/2026 (GMT-5). Esta nota actualiza, para el servicio publicado,
la decisión del 26/10/2026 de no ampliar la red de Atlas.

## Servicio

- URL: <https://racetrack-api-e832.onrender.com/app/>
- Rama: `develop`; commit verificado: `89645ac`. Auto-Deploy: **On Commit**.
- Plan gratuito: se suspende sin uso y la primera petición puede tardar.
- El servicio se configuró en el panel de Render con los valores de `render.yaml`:

| Campo | Valor |
| --- | --- |
| Build Command | `MONGOMS_DISABLE_POSTINSTALL=1 npm ci --omit=dev && npm --prefix frontend ci --include=dev && npm --prefix frontend run build` |
| Start Command | `node src/server.js` |
| Health Check Path | `/ready` |

Variables: `NODE_VERSION=24.22.1`, `NODE_ENV=production`, `VITE_API_URL=/api/v1`,
`MONGODB_DB=racetrack_demo_render`. `MONGODB_URI` y `JWT_SECRET` son secretos y se
guardan solo en Render.

## MongoDB Atlas

- Rangos de salida agregados a la lista de acceso: `74.220.48.0/24` y `74.220.56.0/24`,
  con el comentario `Render racetrack-api`. Render comparte estos rangos entre servicios
  de la misma región. No se agregó `0.0.0.0/0`.
- La aplicación usa un usuario dedicado, con `readWrite` limitado a sus bases
  de demostración y QA.
- Si el servicio deja de usarse, retirar ambos rangos y el usuario.

## Datos de demostración

Se cargaron con `npm run demo:prepare` desde un equipo local, usando un archivo
`.env.demo` privado (ignorado por Git).

## Regresión Selenium contra Render

`npm --prefix frontend run test:e2e`, ejecutada desde un equipo local el 30/11/2026
a las 7:49 p. m.: **5 de 5 comprobaciones aprobadas**. No se ejecutó mediante el job
`render-regression` de GitHub Actions. El resultado se comentó en RACE-58.

Después de esa ejecución se reemplazó `JWT_SECRET`; el servicio volvió a desplegarse
y `/ready` y `/app/` respondieron 200. La suite no se repitió tras ese cambio.
