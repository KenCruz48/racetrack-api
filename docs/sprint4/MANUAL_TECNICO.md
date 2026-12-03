# RaceTrack — manual técnico del Sprint 4

Responsable de infraestructura y liberación: Kevin Cruz. Revisión: 03/12/2026.

## Arquitectura y publicación

El navegador recibe React/Vite desde `https://racetrack-web.onrender.com` (Static
Site). Axios consulta `https://racetrack-api-e832.onrender.com/api/v1` (Express,
Web Service Free). La API persiste datos en Atlas Cluster0, FREE, y la integración
de imágenes utiliza Cloudinary. Las credenciales de Atlas, JWT y Cloudinary viven
solo en el backend. La carga funcional de avatar corresponde a RACE-65.

```mermaid
flowchart LR
  B[Navegador] --> W[Render Static Site: React/Vite]
  W -->|HTTPS /api/v1 y Bearer JWT| A[Render Web Service Free: Express]
  A -->|Mongoose y usuario técnico limitado| D[MongoDB Atlas Cluster0 FREE]
  A -->|Credenciales privadas; integración de avatar RACE-65| C[Cloudinary]
  C -->|URL HTTPS de imagen| B
```

`src/routes` define las rutas; `controllers` adapta HTTP; `services` concentra las
reglas de negocio; `models` declara esquemas e índices. `config` contiene entorno,
conexión y contrato de Cloudinary. `middlewares` controla autenticación, errores,
cabeceras, límites de acceso y CORS. React está en `frontend/src` y sus pruebas
Selenium/POM en `frontend/tests_ui_selenium`.

Stack real: Node.js 22+, Express 5, Mongoose/MongoDB, bcryptjs, JWT; React, Vite,
Axios, React Router y Context API. Se conserva Context API: el ejemplo con Zustand
del docente no cambia automáticamente el stack implementado. Las pruebas de
componentes usan Vitest/RTL y Jest/RTL, incluida la ampliación RACE-73 de Login,
ProtectedRoute, navegación, perfil, corredor y AdminDashboard. CI conserva sus
informes de cobertura por separado; no suma porcentajes de distintas herramientas.

## Ramas y CI

- `develop`: integración y pruebas. PR de cada tarea con su identificador Jira.
- `prod`: rama estable y rama predeterminada; `main` se renombró conservando su
  historial. Promover mediante PR **develop → prod**.
- Las ramas temporales/históricas de tickets conservan la participación del equipo.
- `Release Policy` rechaza PR a prod cuyo origen no sea develop del mismo repositorio.
- `Continuous Testing`: Node 22/24, pruebas existentes, Jest, aceptación y ensayo
  aislado de promoción/rollback. `Frontend Validation`: lint, componentes y builds
  para `/app/` y `/`. GitHub Actions publica automáticamente el SHA probado en
  ambos servicios mediante una clave limitada a **Deploys: Run**. El despliegue
  nativo de Render se deja Off para evitar builds duplicados del repositorio público.

Kevin conserva el rol de Scrum Master. Una revisión técnica asistida se identifica
como tal; no equivale a una aprobación personal ni a una revisión formal previa
de otro integrante. GitHub no permite aprobar el propio PR con la misma cuenta.

## Ambientes y datos

| Ambiente | Acceso | Datos y finalidad |
|---|---|---|
| Desarrollo | Vite local y API local | Perfil `.env.development`; trabajo del equipo. |
| QA | Pruebas locales/CI; Atlas para prueba de restauración | `racetrack_qa_render`, cuenta técnica con readWrite; colecciones de recuperación con prefijo aleatorio y limpieza final. |
| Staging de ensayo | API en modo production, dos procesos y proxy local | MongoDB temporal `racetrack_qa_release`; reproduce la política de promoción y reversión. No se presenta como un tercer servicio público. |
| Producción académica | Las dos URLs Render anteriores | `racetrack_demo_render`, datos ficticios de sustentación. |

La cuenta `racetrack_render` tiene readWrite solo en las bases de QA y demostración.
La lista de red de Atlas incluye los rangos del servicio Render y direcciones de
desarrollo; no incluye `0.0.0.0/0`. Kevin administra Atlas. No se requiere acceso
administrativo de Alexis ni Vanessa. El ensayo local no sustituye la UAT remota.

## Variables

| Variable | Dónde | Uso |
|---|---|---|
| NODE_ENV | API | `production` en Render. |
| PORT | API | Lo asigna Render; local 3000 por defecto. |
| MONGODB_URI / MONGODB_DB | API | URI privada y base explícita del ambiente. |
| JWT_SECRET / JWT_EXPIRES_IN | API | Firma y vigencia de tokens. |
| ALLOWED_ORIGINS | API | `https://racetrack-web.onrender.com`; lista separada por comas si se habilitan más clientes. |
| CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET | API | Configuración privada del proveedor. |
| VITE_API_URL | Build frontend | `https://racetrack-api-e832.onrender.com/api/v1`; es una URL pública. |
| VITE_BASE_PATH | Build frontend | `/` para Static Site; por defecto `/app/` para el cliente combinado histórico. |

Nunca usar variables `VITE_*` para secretos. `.env.production.example` documenta
nombres sin valores privados. `npm start` respeta NODE_ENV; Render arranca con
`node src/server.js`. El frontend separado tiene rewrite `/* → /index.html`,
cabeceras de seguridad y permiso CSP para la API y las imágenes de Cloudinary.

## Instalación y comprobación

```shell
npm ci
npm --prefix frontend ci
npm test
npm run test:jest
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

Copiar la plantilla del ambiente a un archivo privado y completar la conexión.
`npm run demo:prepare -- RUTA_PRIVADA_ATLAS` prepara solo datos reservados de
demostración; exige una base `racetrack_demo_*`. No usar ese seed sobre datos reales.
`npm run demo:local` inicia una réplica MongoDB temporal y datos ficticios sin Atlas.

Para el Static Site, definir VITE_BASE_PATH=/ y VITE_API_URL antes del build. Durante
desarrollo Vite utiliza proxy local para `/api`. El cliente combinado `/app/` se
conserva para compatibilidad; no reemplaza el Static Site exigido en el parcial.

## API principal

| Método y ruta bajo /api/v1 | Uso |
|---|---|
| POST /users/register, POST /users/login | Registro y token JWT. |
| GET /users/me | Usuario autenticado; sin token devuelve 401. |
| PATCH /users/me | Actualizar el nombre del perfil propio. |
| PATCH /users/me/avatar | Imagen multipart propia validada y recodificada; almacenamiento en Cloudinary. |
| GET /users, PATCH /users/:id | Consulta y administración de usuarios; exige organizador vigente. |
| GET /events, GET /events/:id | Catálogo y detalle. |
| POST /events, PATCH /events/:id, PATCH /events/:id/cancel | Crear/actualizar/cancelar conservando historial. |
| GET /events/:id/participants | Participantes; requiere autenticación y permisos de propietario. |
| GET /events/:id/ranking | Clasificación pública y empates por competición. |
| GET /categories, POST /categories | Consultar/crear categorías. |
| PATCH /categories/:id, PATCH /categories/:id/deactivate | Actualizar/desactivar categorías. |
| POST /registrations, DELETE /registrations/:id | Inscripción y cancelación, cupos y duplicados. |
| POST /results | Registrar tiempos del evento. |

`GET /health` comprueba el proceso; `GET /ready` devuelve 200 con MongoDB conectado
y 503 sin conexión. HTTP 400/401/403/404/409/413/429 se maneja según validación,
autenticación, permisos, inexistencia, conflictos, tamaño y límite de intentos.
La ampliación RACE-64–RACE-71 incorpora perfiles, RBAC y panel administrativo.
El corredor utiliza `/mi-cuenta`; el organizador utiliza `/organizacion`. Los
permisos se comprueban en la API y no dependen únicamente del menú de React.

## Respaldo y recuperación

```shell
npm run db:snapshot -- backup RUTA_ENV_PRIVADO RUTA_RESPALDO.ejson
npm run db:snapshot -- restore-check RUTA_ENV_PRIVADO RUTA_RESPALDO.ejson racetrack_qa_render
```

El export conserva tipos BSON, documentos, opciones e índices. Es un respaldo
lógico por colección, no un snapshot atómico entre colecciones: coordinar una
ventana sin escrituras para un respaldo consistente del negocio. No usarlo como
reemplazo de una estrategia empresarial de recuperación en un sistema real.
La restauración de prueba crea colecciones nuevas con prefijo aleatorio, compara
hashes y número de índices, y elimina únicamente esas colecciones. No borra la base
ni sobrescribe colecciones existentes. Los respaldos contienen datos sensibles:
guardarlos fuera del repositorio y fuera de la entrega al docente.

El 02/12/2026 se respaldaron 14 documentos de cinco colecciones de Atlas y se
restauraron en la base QA del mismo clúster, con comparación de datos e índices y
limpieza final. Reportes sin documentos en `evidence/generated/sprint4/`.

## Cloudinary y contrato para Alexis

`src/config/cloudinary.js` exporta `cloudinaryConfig()` con los nombres del SDK
`cloud_name`, `api_key`, `api_secret`, `secure`. Solo puede importarse en el servidor.
`npm run verify:cloudinary -- RUTA_ENV_PRIVADO` ejecuta ping autenticado y guarda
un reporte sin claves. El proveedor confirmó autenticación el 02/12/2026.

RACE-65 implementa carga autenticada, validación y recodificación con sharp,
persistencia del avatar y sustitución del recurso propio. No hay endpoint público
que entregue secretos o firmas sin autorización. Diferenciar la prueba local con
proveedor sustituido de una carga real contra Cloudinary en la publicación.

## Liberación, recuperación y evidencia

Seguir [el procedimiento de release y rollback](RELEASE_Y_ROLLBACK.md). La política
descrita en `render.yaml` fue validada con la CLI oficial de Render 2.40.0.
El job Deploy production depende de backend y aceptación, verifica además frontend
y Release Policy para el mismo SHA y comprueba que prod aún apunta a ese commit.
Publica el SHA exacto, espera ambos servicios live y ejecuta smoke. La clave vive
solo en el secreto GitHub RENDER_DEPLOY_KEY, con permiso Deploys: Run para el
workspace del proyecto. No puede cambiar planes, recursos ni variables de entorno.
El token local de la CLI no se copia a GitHub. Comprobar el commit de cada servicio.
Las credenciales, snapshots y cuentas de QA se excluyen de Git y de las diapositivas.

Fuentes técnicas: [Blueprint Render](https://render.com/docs/blueprint-spec),
[health-checks](https://render.com/docs/health-checks),
[rollback](https://render.com/docs/rollbacks),
[Cloudinary Admin API](https://cloudinary.com/documentation/admin_api#ping).
