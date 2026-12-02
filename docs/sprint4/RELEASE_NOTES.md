# Preparación de Release v1.0.0 — RaceTrack

Fecha del incremento de infraestructura: 02/12/2026. Responsable: Kevin Cruz.
Estado: candidato del Sprint 4; la aceptación funcional final depende de los
trabajos de Alexis y Vanessa listados abajo. Este archivo no declara terminado
todo el producto ni acredita una firma UAT.

## Incluido en este incremento

- Flujo develop → prod mediante PR, política de origen y CI para ambas ramas.
- Configuración de frontend Static Site separado de la API Web Service en Render.
- Despliegue automático del SHA aprobado desde GitHub con credencial Deploys: Run,
  espera de ambos servicios live y smoke posterior.
- Base de Vite configurable y CORS limitado al origen autorizado del frontend.
- Configuración privada y comprobación autenticada de Cloudinary.
- Script de smoke remoto y ensayo aislado de promoción y rollback.
- Respaldo lógico BSON y restauración de prueba sin sobrescribir datos existentes.
- Manual técnico, matriz de ambientes y procedimiento de liberación/recuperación.

## Correcciones

- `npm start` respeta NODE_ENV en lugar de forzar development.
- La compilación puede publicarse en `/` como Static Site, conservando `/app/` para
  el servicio combinado histórico.
- El frontend separado puede completar preflight con Authorization y Content-Type.
- Las respuestas CSP contemplan imágenes HTTPS de Cloudinary sin exponer secretos.

## Alcance funcional conservado

Catálogo deportivo, autenticación JWT, inscripciones, cupos, duplicados,
cancelaciones, resultados y clasificación de los incrementos anteriores.

## Trabajo de cierre del equipo

- Alexis: RACE-64–RACE-68 y RACE-71, perfil/avatar, navegación y administración.
- Vanessa: RACE-72–RACE-77, Jest/RTL y cobertura final, Selenium ampliado, UAT,
  métricas y manual visual de usuario.
- Kevin integra las evidencias finales de ambos en la presentación RACE-78.

## Compatibilidad y despliegue

Node.js 22+; Render utiliza Node 24.22.1. Configurar ALLOWED_ORIGINS y las tres
variables Cloudinary en la API, y VITE_API_URL/VITE_BASE_PATH en el build del
frontend. Mantener las credenciales actuales de Atlas y JWT. No hay migraciones
destructivas de datos en este incremento.
