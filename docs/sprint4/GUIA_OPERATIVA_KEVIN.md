# Guía operativa de infraestructura y liberación — Kevin / Sprint 4

Responsable: Kevin Cruz (RACE-61, RACE-62, RACE-63, RACE-69, RACE-70 y RACE-78).
Actualización de integración del 03/12/2026 (GMT-5). Complementa el [manual técnico](MANUAL_TECNICO.md)
y el [procedimiento de release y rollback](RELEASE_Y_ROLLBACK.md). Aquí se explica
**cómo operar** el flujo, paso a paso. Ver también el [guion de presentación](PRESENTACION_KEVIN.md).

## Datos de referencia

| Elemento | Valor |
| --- | --- |
| Repositorio | `KenCruz48/racetrack-api` |
| Rama de integración | `develop` |
| Rama estable y predeterminada | `prod` (antes `main`, con su historial conservado) |
| API | `racetrack-api`, servicio web de Render, plan Free: <https://racetrack-api-e832.onrender.com> |
| Frontend | `racetrack-web`, sitio estático de Render: <https://racetrack-web.onrender.com> |
| Identificadores de Render | API `srv-dc6rts7f3r2c73crne8g`; frontend `srv-dc83nj3m8hqs73e3hg5g` |
| Base de datos | MongoDB Atlas, Cluster0 (plan gratuito) |
| Imágenes | Cloudinary, solo desde la API |
| Node.js | 22 o superior; Render usa 24.22.1 |
| Despliegue nativo de Render | Apagado (`autoDeployTrigger: off`); publica el workflow de GitHub |

## Reglas de seguridad

- Contraseñas, cadena de conexión a Atlas, `JWT_SECRET` y claves de Cloudinary se escriben
  solo en Render o en archivos privados. Nunca en chats, tickets, capturas ni diapositivas.
- Los archivos `.env.*` y `.demo-credentials.json` los ignora Git. No se suben.
- Las variables `VITE_*` son públicas: nunca llevan secretos.
- Para comprobar que una variable existe se miran sus nombres, no sus valores.
- Si un secreto se mostró por error, se reemplaza por uno nuevo.

## Guía 1: publicar un cambio de `develop` a `prod`

**Cuándo:** los cambios de varios tickets ya están en `develop` con sus pruebas aprobadas.

1. Confirmar que cada cambio entró a `develop` con su PR, la clave de Jira y evidencia de revisión.
2. En GitHub → **Actions**, comprobar que las pruebas de `develop` pasan: backend con
   Node 22 y 24, frontend, aceptación y ensayo de recuperación.
3. Abrir un PR con base `prod` y origen `develop`. **Release Policy** rechaza cualquier PR
   a `prod` que no venga de `develop` del mismo repositorio.
4. Revisar el diff completo y anotar el commit candidato.
5. Esperar y comprobar las comprobaciones del PR.
6. Integrar el PR. No borrar `develop`.
7. Seguir en **Actions** el trabajo **Deploy production**: publica el commit aprobado en los
   dos servicios, espera a que ambos queden **Live** y ejecuta la verificación.
8. Registrar el commit y el identificador del despliegue de cada servicio (pestaña **Deploys**).
9. Ejecutar la Guía 2.

`scripts/deploy-render.js` espera hasta 20 intentos de 15 s a que pasen las comprobaciones
requeridas `frontend` y `release-source`. Si `prod` ya apunta a otro commit, no despliega
(`superseded`). Crea un despliegue del commit exacto en cada servicio y consulta su estado
hasta 120 veces cada 10 s. Guarda su informe en `evidence/generated/sprint4/deploy-production.json`.

**Salió bien si:** el trabajo termina en verde y ambos servicios muestran el mismo commit como **Live**.

**Si falla:** una comprobación que no aprobó se corrige en `develop` y se promueve de nuevo, sin
forzar el merge. Un despliegue `failed` se diagnostica en el registro de Render. Durante un
incidente no se integra a `prod`: un merge nuevo vuelve a publicar.

## Guía 2: verificar producción

**Cuándo:** después de publicar, después de un rollback y antes de presentar.

1. Abrir [la API](https://racetrack-api-e832.onrender.com/ready) y
   [el frontend](https://racetrack-web.onrender.com) para despertar el plan gratuito
   (la primera carga puede tardar 50 s o más).
2. En PowerShell, dentro del proyecto:

```powershell
$env:SMOKE_API_URL="https://racetrack-api-e832.onrender.com"; $env:SMOKE_FRONTEND_URL="https://racetrack-web.onrender.com"
```

```powershell
npm run smoke
```

3. Registrar el resultado con la fecha y el commit verificado.
4. Hacer las comprobaciones manuales de la tabla. El smoke no sustituye el inicio de sesión,
   los flujos por rol ni la aceptación del usuario.

El smoke comprueba `/health`, `/ready`, el catálogo y las categorías, el rechazo 401 sin token,
el HTML del frontend y de `/ingresar` y la solicitud previa de CORS. No crea datos.

| Comprobación manual | Resultado esperado |
| --- | --- |
| `/health` de la API | 200 con `{"status":"ok"}` |
| `/ready` de la API | 200; `"demonstration": true` indica base de demostración |
| `/api/v1/events` | 200 con la lista de eventos |
| `/api/v1/users/me` sin sesión | 401 |
| Frontend, inicio | 200 y se ven las carreras |
| Frontend, `/ingresar` | 200 y se ve el formulario |
| Preflight CORS frontend → API | 204 con `access-control-allow-origin: https://racetrack-web.onrender.com` |
| Consola del navegador | Sin errores |

## Guía 3: rollback en Render

**Cuándo:** una versión ya publicada produce errores críticos o falla el smoke. Una candidata
que no compila o no supera `/ready` se rechaza antes y no requiere rollback.

Antes de empezar: anotar hora, ambiente y evidencia; detener la promoción (el rollback del panel
desactiva el despliegue nativo de Render pero **no** el workflow de GitHub: un merge nuevo a
`prod` vuelve a publicar); si el frontend cambió su contrato con la API, revertir también el frontend.

1. Abrir el servicio afectado en Render → **Deploys**.
2. Elegir el último despliegue exitoso y verificado.
3. Pulsar **Rollback** y confirmar. Si el artefacto ya no está retenido, volver a desplegar el commit estable.
4. Revisar las variables del despliegue elegido sin mostrar sus valores (Atlas, JWT, Cloudinary, orígenes).
5. Ejecutar la Guía 2 y registrar detección, reversión, hora de recuperación y resultado.
6. Corregir mediante un PR a `develop` y promover de nuevo (Guía 1).

**No se revierten** los datos de Atlas ni las imágenes de Cloudinary. Los despliegues anteriores a
la configuración del Sprint 4 no tienen Cloudinary ni CORS: revertir a uno de ellos puede romper la
conexión entre frontend y API. Si no hubo un incidente real con tiempos medidos, el tiempo de
recuperación de producción se informa como **no medido**.

## Guía 4: variables y secretos en Render

**API (`racetrack-api`)**

| Variable | Qué es | Tipo |
| --- | --- | --- |
| `NODE_VERSION` | `24.22.1` | Pública |
| `NODE_ENV` | `production` | Pública |
| `VITE_API_URL` | `/api/v1` | Pública |
| `MONGODB_URI` | Cadena de conexión de Atlas | **Secreta** |
| `MONGODB_DB` | Base de datos del ambiente | Configuración |
| `JWT_SECRET` | Firma de tokens, mínimo 32 caracteres aleatorios | **Secreta** |
| `ALLOWED_ORIGINS` | `https://racetrack-web.onrender.com` (varios, separados por comas) | Configuración |
| `CLOUDINARY_CLOUD_NAME` | Nombre de la nube | Configuración |
| `CLOUDINARY_API_KEY` | Clave de la API | **Secreta** |
| `CLOUDINARY_API_SECRET` | Secreto de la API | **Secreta** |

**Frontend (`racetrack-web`):** `NODE_VERSION=24.22.1`, `SKIP_INSTALL_DEPS=true`, `VITE_BASE_PATH=/`
y `VITE_API_URL=https://racetrack-api-e832.onrender.com/api/v1` (URL pública).

Para cambiar una variable: servicio → **Environment** → **Edit** (los valores aparecen ocultos) →
cambiar solo la fila necesaria → **Save, rebuild, and deploy** (obligatorio si cambian variables
`VITE_*`) o **Save only** para guardar sin desplegar → verificar con la Guía 2. Un secreto
aleatorio se genera con **Generate**, sin copiarlo. Al rotar `JWT_SECRET`, las sesiones abiertas
dejan de ser válidas.

## Guía 5: MongoDB Atlas

**Crear un usuario para la API:** **Database Access** → **Add New Database User** → contraseña
autogenerada guardada en privado → **Specific Privileges** con `readWrite` sobre la base necesaria
(colección vacía) → **Add User**. No usar `atlasAdmin` ni `readWriteAnyDatabase`.

**Dar acceso a otra base:** **Edit** en el usuario → agregar otra fila `readWrite` → **Update User**.

**Cadena de conexión:** **Connect** → **Drivers**, reemplazar usuario y contraseña **sin** los signos
`< >`, y pegarla solo en `MONGODB_URI` de Render o en un `.env` privado.

**Acceso de red:** **Network Access** → **Add IP Address** con cada rango de **Connect → Outbound**
del servicio de Render (hoy `74.220.48.0/24` y `74.220.56.0/24`). No usar `0.0.0.0/0`. Render comparte
esos rangos con otros servicios de su región; el usuario y la contraseña siguen siendo necesarios.
Si Render deja de usarse, retirar los rangos y el usuario.

**Salió bien si:** `/ready` responde 200 y el registro muestra `MongoDB conectado correctamente`.
La producción actual responde `"demonstration": true`: usa una base de demostración.

## Guía 6: verificar Cloudinary

1. Obtener el **Cloud name**, la **API Key** y el **API Secret** en la consola de Cloudinary.
2. Crear un archivo privado, por ejemplo `.env.cloudinary` (Git ignora `.env.*`), con tres líneas,
   sin comillas ni espacios: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
3. Ejecutar:

```powershell
npm run verify:cloudinary -- .env.cloudinary
```

4. Debe aparecer `{"status":"passed",...}` y crearse `evidence/generated/sprint4/cloudinary.json`.

La verificación hace una llamada autenticada de comprobación (`ping`); no sube imágenes y no revela
credenciales. Si falla, el mensaje es genérico: revisar que las tres variables estén llenas, sin
marcadores, comillas ni espacios, y que haya conexión. Valida las credenciales del archivo local, no
las de Render: la carga real del avatar (RACE-65) es la prueba definitiva de las de Render.

## Guía 7: ensayo local de release y rollback

```powershell
npm run release:rehearse
```

Usa un MongoDB temporal en memoria (7.0.14): rechaza una candidata sin base de datos, promueve una
candidata válida solo con `/ready` en 200, simula un fallo, vuelve a la estable y comprueba la
respuesta. Guarda `evidence/generated/sprint4/release-rehearsal.json`. Es un simulacro local, no un
incidente de Render; `recoveryMilliseconds` no es el tiempo de recuperación de producción
(`mttrProduction: null`).

## Problemas frecuentes

| Síntoma | Causa probable | Qué hacer |
| --- | --- | --- |
| Compila pero falla al arrancar con `MONGODB_URI es obligatoria` | Falta la variable | Agregarla en **Environment** y desplegar |
| `No se pudo conectar a MongoDB` con `code: 8000` | Usuario o contraseña no coinciden; a veces quedaron `< >` o `db_password` | Revisar la cadena; si hay duda, cambiar la contraseña en Atlas (**Update User**) y actualizar `MONGODB_URI` |
| La conexión a Atlas no se establece | El rango de salida de Render no está en **Network Access** | Agregarlo y esperar **Active** |
| La página tarda mucho | El plan gratuito de Render se suspende | Esperar 50 s o más; abrir el sitio antes de presentar |
| Error de CORS en el navegador | `ALLOWED_ORIGINS` no incluye el origen exacto del frontend | Ajustarlo y volver a desplegar la API |
| El frontend usa una API vieja | `VITE_API_URL` es de compilación | Cambiarla en el sitio estático y volver a desplegarlo |
| Todos deben iniciar sesión otra vez | Se cambió `JWT_SECRET` | Es lo esperado; avisar al equipo |
| Tras un rollback, un merge vuelve a publicar | El rollback del panel no apaga el workflow de GitHub | No integrar a `prod` durante el incidente |
| Se desplegó al guardar una variable | Se eligió **Save, rebuild, and deploy** | Usar **Save only** |
| Decenas de vulnerabilidades tras `npm ci` | Herramientas de desarrollo | No ejecutar `npm audit fix --force`; revisar `npm audit --omit=dev` |
| `$GIT_DIR too big` | Ruta de carpeta demasiado larga en Windows | Trabajar desde una ruta más corta |

## Estado y límites de la liberación

| Tema | Estado | Evidencia |
| --- | --- | --- |
| API y frontend en Render | Verificado | Live en `prod`, commit `82400ad`; el smoke pasó (ver [evidencia](evidencia/smoke.json)) |
| CORS entre frontend y API | Verificado | Solicitud previa con 204 y el origen del frontend permitido |
| Cloudinary | Verificado en parte | [Reporte](evidencia/cloudinary.json): pasó con las credenciales locales; el nombre de la nube coincide con Render; la clave y el secreto de Render no se compararon |
| Ensayo local de release y rollback | Verificado | [Reporte](evidencia/release-rehearsal.json): 3 de 3, simulacro local |
| Rollback real en Render | No ensayado | El botón existe; no se ejecutó en producción |
| Tiempo de recuperación de producción | No medido | No hubo incidente real |
| Base de producción | Demostración | `/ready` responde `"demonstration": true` |
| Despliegue automático desde GitHub | Verificado | [Ejecución 46976802404](https://github.com/KenCruz48/racetrack-api/actions/runs/46976802404), push de prod `82400ad`, ambos servicios live y smoke aprobado. Las ejecuciones posteriores conservan su SHA propio |
| Respaldo BSON y restauración de prueba | Verificado el 02/12 | [Reporte nativo](evidencia/atlas-restauracion-20261202.json): 14 documentos, cinco colecciones, índices y limpieza en QA |
| Registro, perfil, avatar, roles y panel | Integrados para liberación | La promoción del conjunto utiliza PR develop → prod; comprobar el SHA y la regresión remota de esa publicación |
| Pruebas finales y manual visual | Integrados desde las ramas del equipo | RACE-72–RACE-77; los archivos conservan sus fechas y ambientes originales |
| UAT y aceptación | Parcial | Corte RACE-75: 9/49 casos sin cuenta y 40 bloqueados, sin acta firmada. La regresión técnica posterior no sustituye la aceptación humana |
