# Liberación y rollback — Kevin / RACE-61, RACE-69, RACE-70

## Publicar

1. Integrar los cambios de tickets en develop con PR y evidencia de revisión.
2. Esperar CI de backend, frontend, aceptación y ensayo de recuperación.
3. Abrir PR **develop → prod**, revisar el diff y registrar el commit candidato.
4. Integrar con CI aprobado. GitHub Actions despliega automáticamente el SHA
   aprobado de prod mediante Deploy production y una clave Deploys: Run.
   El autodeploy nativo de Render permanece Off para evitar ejecuciones duplicadas.
5. Registrar commit y deploy ID. Ejecutar smoke y después los casos autenticados/UAT.

Los comandos de ambos servicios están en `render.yaml`. La API existente mantiene
sus secretos y su plan Free; el frontend es Static Site. No se crean bases de
Render ni instancias pagadas. El plan Free puede suspender la API sin tráfico;
registrar la espera inicial sin presentarla como disponibilidad continua medida.

## Smoke de producción

Definir SMOKE_API_URL=https://racetrack-api-e832.onrender.com y
SMOKE_FRONTEND_URL=https://racetrack-web.onrender.com en el entorno de la terminal.

```shell
npm run smoke
```

Se comprueban /health, /ready, catálogo, categorías, rechazo 401 sin token, HTML del
frontend/login y preflight CORS entre ambos servicios. El script no crea datos.
No sustituye login autenticado, flujos por rol, Selenium ni aceptación del usuario.
El sanity de la corrección CORS está en `test/deployment.test.js`: origen permitido,
origen ajeno, cabeceras y origen mal configurado.

## Cuándo revertir

Rechazar una candidata que no compila o no supera /ready. Si una versión ya publicada
produce errores críticos o falla el smoke, registrar hora, ambiente y evidencia,
detener la promoción y volver al último deploy verificado de cada servicio afectado.
La política de Render no cambia el tráfico a una candidata que no supera health.
Eso no garantiza que todo flujo de negocio esté correcto: ejecutar también UAT.

## Reversión operativa en Render

1. Abrir Deploys del servicio y elegir el último deploy exitoso verificado.
2. Pulsar Rollback y confirmar ese deploy. Comprobar también frontend si cambió su
   contrato de API. Si el artefacto ya no está retenido, redeploy del commit estable.
3. Revisar variables del deploy seleccionado: el rollback puede reutilizar las del
   despliegue anterior. Comprobar Cloudinary, Atlas, JWT y orígenes sin divulgarlos.
4. Ejecutar smoke. Registrar detección, reversión, hora de recuperación y resultado.
5. Corregir mediante PR a develop y promover nuevamente a prod con pruebas.
6. Controlar la automatización antes de volver a promover: el rollback desde
   Dashboard deshabilita el autodeploy nativo, pero no el workflow de GitHub. Evitar
   merges a prod durante el incidente. Un nuevo merge probado vuelve a publicar.

El rollback de código no revierte datos de Atlas ni elimina imágenes de Cloudinary.
Si hubiera una modificación destructiva de datos, detener escrituras y evaluar el
respaldo por separado; no sobrescribir producción como parte del smoke.

## Ensayo reproducible y alcance

```shell
npm run release:rehearse
```

Utiliza MongoDB temporal, dos procesos reales de la API y un proxy local. Comprueba
rechazo de una candidata sin base disponible, promoción con readiness 200 y retorno
a estable después de un fallo simulado, con smoke posterior. Guarda tiempos en
`evidence/generated/sprint4/release-rehearsal.json`.

Es un simulacro local. Su tiempo de recuperación no es MTTR de producción ni prueba
que se haya provocado una caída en Render. No se induce una caída del servicio
publicado para producir una cifra. Si no existen incidentes reales con tiempos,
el MTTR de producción se informa como **no medido**. Vanessa consolida las métricas.

Fuentes: [Deploys](https://render.com/docs/deploys),
[Health checks](https://render.com/docs/health-checks),
[Rollbacks](https://render.com/docs/rollbacks).
