# Presentación de Kevin — Sprint 4 (RACE-78)

Parte de Kevin Cruz: infraestructura y liberación. Duración: unos 7 minutos.
Diapositivas en Canva (solo lectura): <https://www.canva.com/d/aSOZ0klMnJOFknK>.
Detalle operativo en la [guía operativa](GUIA_OPERATIVA_KEVIN.md).

*Mostrar* indica lo que se enseña en pantalla; lo demás se dice en voz alta.

| Parte | Tiempo | Qué se muestra |
| --- | --- | --- |
| 1. Apertura | 30 s | Diagrama de arquitectura del manual técnico |
| 2. Flujo `develop → prod` | 1 min 30 s | Ramas y un PR de promoción en GitHub |
| 3. Render | 1 min | Panel con la API y el frontend en Live |
| 4. Atlas y seguridad | 1 min | Lista de acceso de red y nombres de variables (nunca sus valores) |
| 5. Cloudinary | 1 min | Resultado de `npm run verify:cloudinary` |
| 6. Rollback | 1 min 30 s | JSON del ensayo y botón Rollback en Deploys |
| 7. Cierre | 30 s | Ninguno |

## 1. Apertura
> "Mi parte del Sprint 4 fue la infraestructura y la liberación: cómo un cambio llega de `develop`
> a producción, dónde corre la aplicación, cómo se conecta a la base de datos y a Cloudinary, y
> cómo se vuelve atrás si algo falla."

## 2. Flujo `develop → prod`
> "Cada tarea entra a `develop` con su PR y su clave de Jira. Para publicar, abrimos un PR de
> `develop` hacia `prod`, que ahora es la rama estable. Una política rechaza los PR a `prod` cuyo
> origen no sea `develop`. Antes de integrar corren las pruebas de backend y frontend con Node 22
> y 24, la aceptación y el ensayo de rollback. Después, GitHub despliega en Render el commit exacto
> aprobado, espera a que los dos servicios queden activos y ejecuta una verificación."

## 3. Render
> "Separé dos servicios. La API es un servicio web con Express y el frontend es un sitio estático.
> El despliegue automático nativo de Render está apagado para que no haya despliegues duplicados;
> lo controla el flujo de GitHub. Ambos servicios usan el mismo commit de `prod`. Todo corre en el
> plan gratuito, que se suspende sin tráfico, así que la primera carga puede tardar."

## 4. Atlas y seguridad
> "La base está en MongoDB Atlas. La API usa un usuario limitado, no el administrador. La lista de
> red incluye los rangos de salida de Render y direcciones de desarrollo, y no se abrió a todo
> internet. Los secretos existen solo en el backend; el frontend solo recibe una URL pública.
> Además, la API acepta peticiones únicamente del origen del frontend autorizado."

Aclaración: hoy la API de producción responde `"demonstration": true`, es decir, usa la base de demostración.

## 5. Cloudinary
> "Configuré Cloudinary para las imágenes. Las claves están en la API y nunca en el navegador. Para
> comprobarlo hice una verificación autenticada contra el proveedor y pasó el 2 de diciembre de
> 2026; el reporte no contiene credenciales. La carga real del avatar la implementó Alexis
> (RACE-65); está integrada en `develop` y su verificación en producción queda pendiente."

## 6. Rollback
> "Si una versión nueva falla, el criterio es: rechazar la candidata que no compila o no responde
> en `/ready`; si ya está publicada y falla, detener la promoción y volver al último despliegue
> verificado. En Render se elige ese despliegue, se pulsa Rollback, se revisan las variables y se
> ejecuta la verificación. Después se corrige con un PR a `develop` y se vuelve a promover."

> "Hice un ensayo local y aislado: rechazó una candidata sin base de datos, promovió solo con
> `/ready` en 200 y volvió a la versión estable tras un fallo simulado. Es un ensayo local, no un
> incidente de Render: el tiempo de recuperación de producción no está medido. Tampoco se revierten
> los datos de Atlas ni las imágenes de Cloudinary."

## 7. Cierre
> "Con esto, el equipo tiene un camino controlado desde el código hasta producción y un
> procedimiento para recuperarse. Lo que falta para el cierre global son los trabajos de Alexis y
> de Vanessa."

## Preguntas probables

| Pregunta | Respuesta corta |
| --- | --- |
| ¿Por qué dos servicios? | Separa el frontend estático de la API y permite publicarlos o revertirlos por separado. |
| ¿Qué pasa si el despliegue falla? | Render no cambia el tráfico a una versión que no supera la verificación de salud; sigue la anterior. Eso no garantiza que todo flujo de negocio funcione, por eso hay pruebas de aceptación. |
| ¿Por qué no abrir Atlas a todo internet? | Un acceso abierto aumenta el riesgo; se usan solo los rangos necesarios. |
| ¿El rollback devuelve los datos? | No. Revierte el código; los datos de Atlas se evalúan aparte. |
| ¿Cuánto tarda la recuperación real? | No se midió. Solo hay un ensayo local. |
| ¿Qué base usa producción? | Hoy la de demostración. |

## Antes de presentar

- Abrir [racetrack-web](https://racetrack-web.onrender.com) y la [API](https://racetrack-api-e832.onrender.com/ready) unos minutos antes (plan gratuito).
- No mostrar `.env.*`, `.demo-credentials.json` ni los valores de las variables de Render.
- No afirmar que el producto está terminado, que hubo un rollback real ni un tiempo de recuperación de producción.
