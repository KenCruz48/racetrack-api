# RACE-77 — Manual de usuario y evidencias

| Campo | Valor |
|---|---|
| Responsable | Vanessa Ruiz, con asistencia de Claude Code |
| Fecha | 2026-12-02 (hora de Colombia) |
| Versión documentada | `develop` @ `e2aed23` |
| Versión publicada | `prod` @ `5afe8ad` |

- [Manual de usuario en PDF](Manual_Usuario_RaceTrack_RACE-77.pdf)
- [Manual de usuario en Word](Manual_Usuario_RaceTrack_RACE-77.docx)
- [Capturas originales](capturas/)

Las 13 capturas se tomaron en Chrome durante RACE-71, en un entorno **local** con cuentas ficticias. El servicio de imágenes estaba simulado. El código probado coincide con `e2aed23`.

Este manual es visual e incluye el panel del organizador. Complementa el manual de texto que Kevin entregó en RACE-78 y que está en `prod`.

## Instrucciones para el docente

1. Abra https://racetrack-web.onrender.com. La primera carga puede tardar cerca de un minuto.
2. Consulte el catálogo y la clasificación de «Encuentro universitario 5K · Resultados». No necesita cuenta.
3. Si desea probar el registro, use datos ficticios y una contraseña que no emplee en otros sitios.
4. Siga las secciones 1 a 3 del manual para el perfil y la inscripción.
5. La sección 4, del organizador, **todavía no está disponible en la aplicación publicada**. Después de publicarla necesitará una cuenta de organizador, que el equipo entregará por un canal privado.

## Qué se ha comprobado y dónde

| Función | Local | Aplicación publicada |
|---|---|---|
| Catálogo y clasificación | Sí | Sí |
| Avisos de registro e inicio de sesión | Sí | Sí |
| Protección de las páginas privadas | Sí | Sí |
| Registro completo e inicio de sesión | Sí | No se comprobó en RACE-75 |
| Perfil | Sí | No se comprobó en RACE-75 |
| Fotografía | Sí, con servicio simulado | No se comprobó en RACE-75 |
| Inscripción y cancelación | Sí | No se comprobó en RACE-75 |
| Roles, panel, usuarios y resultados | Sí | No está publicado |

## Índice de evidencias

Los informes de RACE-72 a RACE-76 están en sus ramas hasta que se integren en `develop`.

| Ticket | Evidencia | Rama |
|---|---|---|
| RACE-72 | `evidence/sprint4/RACE-72.md` | `feature/RACE-72-cobertura-final` |
| RACE-73 | `evidence/sprint4/RACE-73.md` | `feature/RACE-73-jest-rtl` |
| RACE-74 | `evidence/sprint4/RACE-74.md` | `feature/RACE-74-selenium-pom` |
| RACE-75 | `evidence/sprint4/RACE-75/` | `feature/RACE-75-uat` |
| RACE-76 | `evidence/sprint4/RACE-76/` | `feature/RACE-76-incidentes-metricas` |
| RACE-77 | `evidence/sprint4/RACE-77/` | `feature/RACE-77-manual-usuario` |

## Pendiente

- No hay videos de demostración. Conviene grabarlos cuando se publique el panel.
- La recuperación de contraseña no existe en la aplicación, por lo que el manual no la describe como función.
- Repetir las capturas si cambia la interfaz antes de la entrega.
