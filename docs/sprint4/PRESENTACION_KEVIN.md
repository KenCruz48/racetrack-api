# Sustentación del Sprint 4 — integración de Kevin / RACE-78

La entrega al docente son diapositivas con evidencias incorporadas. Este guion acompaña la presentación adjunta a RACE-78; no exige ejecutar código durante la clase.

## Orden de los seis bloques

| Bloque | Expone | Evidencia que se incorpora |
|---|---|---|
| 1. Despliegue | Kevin | Diagrama navegador → Static Site → API → Atlas/Cloudinary, URLs, PR develop → prod, SHA y CI/deploys |
| 2. Flujos del producto | Alexis | Capturas de producción de corredor, perfil y panel, identificando cualquier simulación |
| 3. UAT | Vanessa | Matriz con resultado, fecha, responsable, ambiente y aceptación real |
| 4. Pruebas y cobertura | Vanessa | Node, Jest backend, Vitest, Jest/RTL frontend y Selenium/POM; denominadores y cuatro medidas de cobertura |
| 5. Métricas | Vanessa | Incidencias del corte publicado; separar corrección en develop, publicación y recuperación real |
| 6. Manuales y release | Kevin | Manual técnico, manual visual, notas de versión, limitaciones y rollback |

Los tres integrantes explican sus tickets. La documentación original conserva autoría y fechas; una captura local no se rotula como producción.

## Guion de Kevin

**Despliegue.** React/Vite se publica como Static Site y Express como Web Service Free. La API usa Atlas con una cuenta técnica limitada y administra Cloudinary sin entregar sus secretos al navegador. Los cambios entran a develop; una liberación se promueve mediante PR develop → prod. CI comprueba backend, frontend, política de origen y aceptación antes de publicar el SHA exacto.

**Recuperación.** Se rechaza una candidata sin readiness válido. Si una versión publicada falla, se detiene la promoción y se vuelve al último deploy verificado, comprobando variables y smoke posterior. El ensayo con dos procesos y un proxy es aislado: su tiempo no es MTTR de producción. El rollback de código no revierte documentos de Atlas ni imágenes de Cloudinary. El plan Free puede suspender la API; el muestreo de un despliegue no demuestra disponibilidad continua.

**Documentación.** El manual técnico contiene arquitectura, variables sin secretos, instalación, datos de demostración, API, pruebas y despliegue. El manual de Vanessa incluye pantallas de uso. Las notas de versión describen las funciones integradas y distinguen los pendientes de aceptación.

## Límites que se deben expresar

- El informe UAT del 02/12 registra 49 casos: 9 aprobados sin cuenta, 40 bloqueados y ninguna aceptación firmada. Una publicación posterior puede retirar bloqueos, pero no convierte automáticamente los casos en aprobados ni firma el acta.
- La cobertura de Jest y Node se informa por herramienta. No se suman porcentajes ni se duplican casos ejecutados con Node 22 y Node 24.
- MTTR de producción: no medido si no existe un incidente real con inicio y fin.
- Las credenciales de QA se conservan en el archivo privado del responsable, nunca en las diapositivas.

## Fuentes

- [Manual técnico](MANUAL_TECNICO.md).
- [Guía operativa](GUIA_OPERATIVA_KEVIN.md).
- [Release y rollback](RELEASE_Y_ROLLBACK.md).
- [Release notes](RELEASE_NOTES.md).
- [UAT](../../evidence/sprint4/RACE-75/RACE-75.md).
- [Métricas](../../evidence/sprint4/RACE-76/RACE-76.md).
- [Manual visual de usuario](../../evidence/sprint4/RACE-77/RACE-77.md).