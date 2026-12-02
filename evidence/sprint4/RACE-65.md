# RACE-65 — Carga segura de avatar en Cloudinary

| Campo | Valor |
|---|---|
| Ticket | [RACE-65](https://kevidavidcruzlamprea.atlassian.net/browse/RACE-65) (épica RACE-60) |
| Responsable | Alexis Erazo Paredes |
| Fecha | 2026-12-02 |
| Rama | `feature/RACE-65-avatar-cloudinary`, creada desde `feature/RACE-64-registro-perfil` @ `8c3f772`. El PR #57 se integró en `develop` (`ceec2f6`) durante el desarrollo, así que el PR de RACE-65 apunta a `develop` y contiene solo los cambios de RACE-65. |
| Dependencias | RACE-63 (configuración Cloudinary, Kevin) y RACE-64 (perfil, PR #57) |
| Entornos | **Local**: verificado. **QA / producción (Render + Cloudinary real)**: pendiente, sin credenciales autorizadas en local. |

## Objetivo

Permitir que cualquier usuario autenticado (corredor u organizador, cuando existan los roles de RACE-66/68) cargue su fotografía a través del backend. El backend valida la imagen, la sube a Cloudinary con una firma del servidor y persiste la URL y el `public_id` en MongoDB.

## Arquitectura

```
React (Profile.jsx · Avatar.jsx · useAuth.updateAvatar)
  │ PATCH /api/v1/users/me/avatar · multipart/form-data · campo "avatar" · Bearer JWT
  ▼
routes/userRoutes.js
  authMiddleware → limitador PATCH (20 / 15 min / IP) → middlewares/avatarUpload.js (busboy)
  ▼
controllers/userController.updateAvatar
  ▼
services/userService.updateAvatar
  ├─ services/avatarImageService.normalizeAvatar   (firma binaria + decodificación completa + recodificación WebP 512×512 con sharp)
  ├─ services/cloudinaryService.uploadImage        (API REST firmada; reutiliza config/cloudinary.js de RACE-63)
  ├─ User.findOneAndUpdate(..., returnDocument:'before')  (reemplazo atómico)
  └─ cloudinaryService.destroyImage(anterior)      (solo la imagen que esta solicitud reemplazó)
utils/publicUser.js → { id, name, email, avatar: { url } | null }
```

## Archivos

**Creados**
- `src/services/avatarImageService.js`: política de imágenes, validación real y recodificación.
- `src/services/cloudinaryService.js`: carga y eliminación firmadas, `public_id` del servidor y validación de la respuesta.
- `src/middlewares/avatarUpload.js`: multipart con límites (1 archivo, 0 campos, 5 MB, en memoria).
- `src/utils/publicUser.js`: representación pública única del usuario.
- `frontend/src/components/Avatar.jsx`: fotografía o iniciales accesibles.
- `frontend/src/pages/ProfileAvatar.test.jsx`: 11 pruebas Vitest.
- `test/avatar-image.test.js`, `test/cloudinary-service.test.js`, `test/user-avatar-security.test.js`, `test/user-avatar-persistence.test.js`, `test/helpers/avatar.js`.
- `scripts/demo-avatar-local.js`: demo local con **Cloudinary SIMULADO**; se niega a ejecutarse con `NODE_ENV=production`.
- `evidence/sprint4/RACE-65.md` y `evidence/sprint4/RACE-65/`.

**Modificados**
- `src/models/userModel.js`: subdocumento opcional `avatar { url, publicId }` (los usuarios anteriores no lo tienen; no se migran datos).
- `src/services/authService.js`, `src/services/userService.js`: respuestas con `publicUser`; `updateAvatar`.
- `src/controllers/userController.js`, `src/routes/userRoutes.js`: endpoint nuevo.
- `src/middlewares/security.js`: `createAuthLimiter` acepta `methods` (por defecto `['POST']`, compatible con lo anterior).
- `src/middlewares/errorHandler.js`: conserva el mensaje controlado de un 413 propio.
- `frontend/src/pages/Profile.jsx`, `frontend/src/store/useAuth.jsx`, `frontend/src/components/Navbar.jsx`, `frontend/src/index.css`.
- `frontend/src/store/useAuth.test.jsx`: 4 pruebas nuevas.
- `test/authentication.test.js` (RACE-41, Kevin): solo se ajusta la forma esperada de `authenticate()` (`avatar: null`), por el cambio de contrato.
- `test/user-profile.test.js`, `test/user-profile-persistence.test.js`, `scripts/verify-profile-local.js` (RACE-64): contrato con `avatar`.
- `package.json`, `package-lock.json`: `busboy ^1.6.0` y `sharp ^0.35.6`.

## Contrato del endpoint

`PATCH /api/v1/users/me/avatar`: `Authorization: Bearer <JWT>`, `multipart/form-data` con un único archivo en el campo `avatar`.

| Código | Caso |
|---|---|
| 200 | `{ status, message, data: { user: { id, name, email, avatar: { url } } } }` |
| 400 | Sin archivo, archivo vacío, corrupto o truncado, menor de 32×32, varios archivos, campo distinto de `avatar` o campos extra |
| 401 | Sin JWT, JWT inválido, expirado o falsificado, o usuario inactivo |
| 413 | Más de 5 MB (por `Content-Length` o en streaming), más de 6000×6000 px o 36 Mpx (incluye bombas de descompresión) |
| 415 | Cuerpo no multipart; firma binaria distinta de JPEG, PNG o WebP (SVG, HTML, GIF, ejecutables), aunque la extensión o el MIME digan otra cosa |
| 429 | Más de 20 cargas cada 15 minutos por IP |
| 500 | Fallo de MongoDB (la imagen nueva se elimina como compensación) |
| 502 | Error, timeout o respuesta inválida de Cloudinary (mensaje genérico, sin reflejar la respuesta del proveedor) |
| 503 | Cloudinary no configurado en el servidor |

`GET /me`, `PATCH /me` y `POST /login` devuelven ahora también `avatar` (`null` si no hay fotografía). `PATCH /me` sigue rechazando `avatar` (400) por la lista blanca de RACE-64.

## Configuración (sin valores)

Variables del backend ya definidas por RACE-63 en `render.yaml` (`sync: false`): `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. No hay variables `VITE_*` nuevas. La carpeta en Cloudinary es `racetrack/avatars/<userId>/<aleatorio>`. Firma SHA-1, que es el algoritmo por defecto de Cloudinary.

## Seguridad

- **Autenticación y propiedad:** el usuario sale solo de `req.user.id`. El `public_id` lo genera el servidor (`racetrack/avatars/<userId>/<24 hex>`) y el cliente no puede enviarlo (400). Solo se eliminan recursos que cumplen `ownsAvatar(userId, publicId)`.
- **Imagen real:**
  - Se comprueba la firma binaria y se decodifica la imagen completa con sharp (`failOn: 'warning'`, `limitInputPixels`).
  - Se recodifica a WebP 512×512, lo que elimina EXIF/ICC (comprobado en pruebas) y neutraliza archivos políglotas.
  - No se confía en la extensión, el nombre ni el `Content-Type`.
- **Recursos:** máximo 5 MB en memoria; lo que excede se descarta en streaming; `sharp.cache(false)`, `concurrency(1)`; timeout de 20 s hacia Cloudinary; limitador por IP.
- **Secretos:** el secreto solo se usa para firmar y nunca se envía ni se registra. Las pruebas verifican que no aparece en la petición ni en los errores. No se reenvía el cuerpo de error del proveedor.
- **Respuestas:** nunca incluyen `publicId`, `passwordHash`, `signature` ni `api_key` (verificado en pruebas).
- **Concurrencia:** el reemplazo es atómico (`returnDocument: 'before'`) y cada solicitud elimina solo lo que reemplazó. Con 3 cargas simultáneas queda exactamente la imagen vigente.
- **Compensación:** si MongoDB falla o el usuario deja de estar activo, se borra la imagen nueva. Si un borrado falla, se registra `[RACE-65] Avatar pendiente de limpieza` con el `publicId` y el código, sin correo, nombre ni credenciales.
- **CSP:** no se modificó. La vista previa usa `<canvas>` + `createImageBitmap`, sin URLs `blob:` ni `data:`.

## Criterios de aceptación (Jira)

| # | Criterio | Estado | Evidencia |
|---|---|---|---|
| 1 | Carga autenticada por el backend y persistencia de URL/public_id | Cumplido en local (Cloudinary simulado) | `user-avatar-persistence.test.js`, capturas 04–07 |
| 2 | Validar tipo real, tamaño y propiedad; rechazar formatos y cargas sin sesión | Cumplido | `avatar-image.test.js`, `user-avatar-security.test.js`, captura 02 |
| 3 | Firma y secreto solo en el servidor; sin endpoint abierto | Cumplido | `cloudinary-service.test.js`; sin `VITE_*` |
| 4 | Avatar visible al guardar; conservado tras recargar y tras un nuevo inicio de sesión | Cumplido en local | Capturas 04, 05 y 06; pruebas Vitest y de persistencia |
| 5 | Probar éxito y rechazo sin datos sensibles en logs o respuestas | Cumplido | Aserciones `assertClean` y del log de limpieza |

**Pendiente de validación externa:** carga real en Cloudinary (ver «Limitaciones»).

## Cobertura funcional de las pruebas

| Escenario requerido | Prueba |
|---|---|
| Carga válida autenticada | persistence §1 |
| Sin JWT; JWT inválido, falsificado o expirado; usuario inactivo | security |
| Archivo inexistente o vacío; demasiado grande (streaming y `Content-Length`) | security, avatar-image |
| Extensión falsa; MIME falso; corrupto o truncado; SVG/HTML/GIF; ejecutable | security, avatar-image |
| Varios archivos; campo distinto; campo extra `public_id` | security |
| Avatar de otro usuario / referencia ajena heredada | persistence §5 |
| Error de Cloudinary y respuesta inválida (limpieza) | persistence §6, cloudinary-service |
| Error de MongoDB (compensación) y usuario desactivado durante la carga | persistence §7 |
| Persistencia de URL/public_id; sustitución; concurrencia | persistence §1, §3, §4 |
| Sin datos sensibles en respuestas y logs | persistence (todas las respuestas), §8 |
| Avatar conservado al editar el nombre y al iniciar sesión de nuevo | persistence §2, §9 |
| Bomba de descompresión y archivo políglota | avatar-image |
| Frontend: iniciales, imagen existente, archivo válido o inválido, vista previa, FormData, carga, éxito, error, 401, duplicados, estado global, sesión, respuestas tardías | `ProfileAvatar.test.jsx`, `useAuth.test.jsx` (16–19) |

## Resultados (2026-12-02, Windows 11, Node 24.22.1)

Resultados de la ejecución final previa al commit; véase también la sección GitHub del PR.

| Comando | Resultado |
|---|---|
| `npm test` | 170/170 (línea base 157 + 13 de RACE-65) |
| `npm run test:jest` | 20/20 |
| `npm --prefix frontend test` | 7 archivos, 53/53 (línea base 38 + 15) |
| `npm --prefix frontend run lint` | 0 errores, 0 advertencias |
| `npm --prefix frontend run build` | Correcto |
| `npm audit --omit=dev` | 0 vulnerabilidades (con busboy y sharp) |
| `npm --prefix frontend audit --omit=dev` | 0 vulnerabilidades |
| `npm run demo:local` + `demo:verify-local` | passed |
| `node scripts/verify-profile-local.js` (RACE-64) | passed |
| Demo de avatar + Selenium (Cloudinary SIMULADO) | passed: `RACE-65/ui-capturas.json` |

## Reproducir

```powershell
npx cross-env NODE_ENV=test node --test test/avatar-image.test.js test/cloudinary-service.test.js test/user-avatar-security.test.js test/user-avatar-persistence.test.js
npm test; npm run test:jest
npm --prefix frontend test; npm --prefix frontend run lint; npm --prefix frontend run build
npm audit --omit=dev; npm --prefix frontend audit --omit=dev
# Demo visual local (Cloudinary SIMULADO, puerto 3100)
npm --prefix frontend run build
node scripts/demo-avatar-local.js   # abrir http://localhost:3100/app/
```

## Capturas (`evidence/sprint4/RACE-65/`, Chrome headless, local, Cloudinary SIMULADO)

1. `01-perfil-sin-foto-selector.png`: perfil sin fotografía (iniciales) y selector.
2. `02-rechazo-archivo-invalido.png`: SVG rechazado.
3. `03-vista-previa.png`: vista previa recortada antes de guardar.
4. `04-carga-exitosa-simulada.png`: carga correcta; avatar actualizado también en el menú.
5. `05-persistencia-recarga.png`: el avatar persiste tras recargar.
6. `06-nuevo-inicio-sesion.png`: el avatar se conserva tras cerrar sesión e iniciar de nuevo.
7. `07-sustitucion.png`: sustitución; el proveedor simulado solo conserva la imagen vigente.
8. `08-perfil-movil.png`: vista móvil a 390 px.

Todas las cuentas e imágenes son ficticias (`@racetrack.demo.invalid`, imágenes generadas).

## Dependencias nuevas

| Paquete | Motivo | Auditoría |
|---|---|---|
| `busboy ^1.6.0` (+ `streamsearch`) | Multipart en streaming con límites; es la base de multer, pero sin sus dependencias adicionales | 0 vulnerabilidades |
| `sharp ^0.35.6` (+ binarios `@img/*` opcionales por plataforma) | Decodificación real, límite de píxeles y recodificación sin metadatos. Binarios precompilados para linux-x64 (Render) | 0 vulnerabilidades |
| `semver` 7.8.5 → 7.8.6 | Requerido por sharp; pasa de desarrollo a producción | — |

El lockfile del repositorio está versionado con CRLF; `git diff --check` marca sus líneas añadidas como «espacio final» por ese motivo (característica preexistente). El resto de archivos pasa `git diff --check`.

## Limitaciones y pendientes

- **Cloudinary real no verificado.** No hay credenciales autorizadas en local y no se leyeron archivos privados. Pasos para Kevin, en un entorno de QA autorizado:
  1. `npm run verify:cloudinary -- RUTA_PRIVADA` (ping con las credenciales).
  2. Iniciar el backend con esas variables y una BD `racetrack_demo_*`.
  3. Iniciar sesión con una cuenta de QA y subir una imagen ficticia desde `/mi-perfil`.
  4. Confirmar en la consola de Cloudinary el recurso `racetrack/avatars/<userId>/…`.
  5. Subir otra imagen y comprobar que la anterior desaparece.
  6. Eliminar el recurso de prueba.
- **Firma SHA-1:** si la cuenta de Cloudinary exige SHA-256, la carga devolverá 502 y habrá que ajustar `sign()`.
- **Integración:** RACE-65 queda pendiente de la revisión de Kevin y de la integración en `develop`.
- **Jira:** no hay integración disponible en esta sesión; el estado y el comentario de RACE-65 deben actualizarse manualmente.
- **Roles:** el modelo sigue sin `role`. La carga funciona para cualquier usuario autenticado y activo; el menú por roles corresponde a RACE-66.
