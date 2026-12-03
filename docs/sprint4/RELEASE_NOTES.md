# Preparación de Release v1.0.0 — RaceTrack

Actualización del candidato: 03/12/2026. Kevin integra la liberación y conserva
la autoría de las implementaciones de Alexis y las pruebas de Vanessa. Las
funciones y suites están integradas en develop para promoción por PR a prod.
La ejecución automatizada no acredita una firma UAT: la aceptación humana final
se conserva separada de los resultados técnicos.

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
- Registro y edición del perfil; carga y sustitución segura del avatar (Alexis).
- Navegación por corredor/organizador, panel deportivo, usuarios y roles (Alexis).
- Integración accesible y contratos de frontend/API (Alexis).
- Jest/RTL de Login, ProtectedRoute, AdminDashboard y flujos adicionales (Vanessa).
- Cobertura del backend y frontend, Selenium/POM y documentos UAT/métricas (Vanessa).
- Informes de cobertura archivados por CI y credenciales de QA organizador cifradas.

## Correcciones

- `npm start` respeta NODE_ENV en lugar de forzar development.
- La compilación puede publicarse en `/` como Static Site, conservando `/app/` para
  el servicio combinado histórico.
- El frontend separado puede completar preflight con Authorization y Content-Type.
- Las respuestas CSP contemplan imágenes HTTPS de Cloudinary sin exponer secretos.

## Alcance funcional conservado

Catálogo deportivo, autenticación JWT, inscripciones, cupos, duplicados,
cancelaciones, resultados y clasificación de los incrementos anteriores.

## Evidencia y límites de aceptación

- Kevin verifica el despliegue y smoke por roles después de la promoción.
- El corte UAT documentado por Vanessa al 02/12/2026 contiene 49 casos: 9 aprobados
  sin cuenta y 40 bloqueados. No hay acta firmada; no se sustituye por Selenium.
- Los informes de RACE-72–RACE-77 conservan la fecha, commit y ambiente de sus
  ejecuciones. Las capturas locales no se presentan como capturas de producción.
- La presentación RACE-78 incorpora resultados actuales y distingue sus ambientes.

## Compatibilidad y despliegue

Node.js 22+; Render utiliza Node 24.22.1. Configurar ALLOWED_ORIGINS y las tres
variables Cloudinary en la API, y VITE_API_URL/VITE_BASE_PATH en el build del
frontend. Mantener las credenciales actuales de Atlas y JWT. No hay migraciones
destructivas de datos en este incremento.
