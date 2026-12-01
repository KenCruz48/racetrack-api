
# RACE-59 - Context API y gestión de sesión

## 1. Información general

- **Proyecto:** RaceTrack API
- **Sprint:** 3 - Frontend y Automatización QA
- **Historia de usuario:** HU-003
- **Ticket Jira:** RACE-59
- **Responsable:** Alexis Erazo Paredes
- **Scrum Master:** Kevin Cruz
- **Fecha:** 30/11/2026
- **Rama:** feature/RACE-59-context-api-sesion
- **Rama destino:** develop

## 2. Objetivo

Fortalecer la gestión global de autenticación mediante React Context API,
garantizando la restauración de la sesión, la validación del usuario
contra el backend, el almacenamiento del JWT y la protección de rutas privadas.

## 3. Archivos intervenidos

### 3.1. frontend/src/store/useAuth.jsx

Archivo modificado para mejorar el comportamiento del proveedor global
de autenticación.

Cambios implementados:

- Control de peticiones pendientes mediante AbortController.
- Uso de useRef para identificar operaciones de autenticación vigentes.
- Cancelación de validaciones anteriores.
- Prevención de respuestas tardías después del logout.
- Prevención de restauraciones de sesiones anteriores.
- Limpieza del estado global al cerrar sesión.
- Eliminación del JWT rechazado por el backend.
- Recuperación ante fallos temporales de conexión.
- Reintento seguro cuando no existe un JWT.
- Corrección de actualizaciones innecesarias dentro de useEffect.
- Protección de una nueva sesión con JWT diferente ante respuestas
  HTTP 401 correspondientes a sesiones anteriores.

### 3.2. frontend/src/store/useAuth.test.jsx

Archivo nuevo que contiene 12 pruebas automatizadas desarrolladas
mediante Vitest y React Testing Library.

Estas pruebas verifican el funcionamiento de Context API, la gestión
del estado global de autenticación, la restauración de sesiones
y los interceptores de respuestas HTTP.

## 4. Pruebas automatizadas de RACE-59

| ID | Caso de prueba | Resultado |
| --- | --- | --- |
| CP-01 | Inicio sin JWT | Aprobado |
| CP-02 | Login y almacenamiento del JWT | Aprobado |
| CP-03 | Restauración de una sesión existente | Aprobado |
| CP-04 | Eliminación del JWT rechazado con HTTP 401 | Aprobado |
| CP-05 | Cierre de sesión y limpieza del estado | Aprobado |
| CP-06 | Reintento ante fallos de conexión | Aprobado |
| CP-07 | Reintento sin JWT almacenado | Aprobado |
| CP-08 | Restauración tardía después del logout | Aprobado |
| CP-09 | Login pendiente después del logout | Aprobado |
| CP-10 | Interceptor HTTP 401 de sesión actual | Aprobado |
| CP-11 | Conservación de sesión ante HTTP 403 | Aprobado |
| CP-12 | HTTP 401 de una sesión anterior con JWT diferente | Aprobado |

**Resultado: 12 pruebas aprobadas, 0 fallidas.**

Las pruebas de Context API utilizan respuestas simuladas de Axios.
Las pruebas del interceptor ejecutan los interceptores reales de Axios
mediante adaptadores simulados, sin modificar la base de datos.

## 5. Pruebas de regresión

| Herramienta | Ejecutadas | Aprobadas | Fallidas |
| --- | ---: | ---: | ---: |
| Node.js Test Runner | 139 | 139 | 0 |
| Vitest | 23 | 23 | 0 |
| Jest | 20 | 20 | 0 |
| **Total** | **182** | **182** | **0** |

Las 12 pruebas nuevas de RACE-59 están incluidas dentro de las
23 pruebas ejecutadas con Vitest.

La regresión permitió comprobar que los cambios implementados
no produjeron fallos en las suites de pruebas existentes.

## 6. Validación de calidad

| Verificación | Resultado |
| --- | --- |
| Oxlint | 0 errores y 0 advertencias |
| Git diff --check | Sin errores reportados |
| Compilación Vite | Exitosa |
| Módulos transformados | 89 |
| Endpoint GET /health | status: ok |
| Reporte de regresión | ready-for-team-review |

## 7. Validaciones funcionales en navegador

**Entorno local:** http://localhost:3000/app

| Validación | Resultado |
| --- | --- |
| Restricción del acceso privado sin autenticación | Aprobado |
| Inicio de sesión con usuario corredor de prueba | Aprobado |
| Almacenamiento del JWT en Session storage | Aprobado |
| Restauración de sesión mediante prueba automatizada | Aprobado |
| Identificación del usuario autenticado | Aprobado |
| Rechazo de JWT manipulado mediante HTTP 401 | Aprobado |
| Eliminación del JWT rechazado | Aprobado |
| Redirección al formulario de inicio de sesión | Aprobado |
| Cierre de sesión con la compilación actualizada | Aprobado |
| Eliminación del JWT después del cierre de sesión | Aprobado |

Se obtuvo evidencia visual del usuario Participante Demo 1
autenticado en la ruta /app/mi-cuenta con la compilación actualizada.

La restauración de sesión también está respaldada por una prueba
automatizada aprobada.

### Evidencias visuales de referencia

- 01_RACE-59_Acceso_Privado_Sin_Sesion.png
- 02_RACE-59_Inicio_Sesion_Exitoso.png
- 03_RACE-59_Almacenamiento_JWT.png
- 04_RACE-59_Persistencia_Sesion.png
- 05_RACE-59_Cierre_Sesion.png
- 06_RACE-59_Token_Invalido_HTTP401.png
- 07_RACE-59_Pruebas_Automatizadas_23_OK.png
- 08_RACE-59_Persistencia_Sesion_Final.png
- 09_RACE-59_Cierre_Sesion_Final.png

Los nombres anteriores corresponden a las evidencias visuales
previstas para la documentación local de la tarea.

## 8. Criterios de aceptación

- [x] Gestionar el usuario mediante React Context API.
- [x] Almacenar el JWT después del inicio de sesión.
- [x] Validar la sesión contra el backend.
- [x] Restaurar la sesión mediante validación del JWT.
- [x] Restringir el acceso a rutas privadas sin autenticación.
- [x] Eliminar el JWT al cerrar sesión.
- [x] Gestionar respuestas HTTP 401.
- [x] Gestionar fallos temporales de conexión.
- [x] Controlar respuestas asíncronas posteriores al logout.
- [x] Implementar pruebas automatizadas de Context API.
- [x] Ejecutar pruebas de regresión local.
- [x] Verificar la compilación de producción.
- [ ] Publicar los cambios mediante Pull Request.
- [ ] Obtener la aprobación del Scrum Master.
- [ ] Integrar los cambios en develop.

## 9. Comandos de verificación

### Pruebas específicas de RACE-59

```powershell
npm --prefix frontend test -- src/store/useAuth.test.jsx
```

### Pruebas completas del frontend

```powershell
npm --prefix frontend test
```

### Validación de calidad del frontend

```powershell
npm --prefix frontend run lint
```

### Pruebas del backend

```powershell
npm test
```

### Pruebas unitarias y de integración con Jest

```powershell
npm run test:jest
```

### Compilación de producción

```powershell
npm --prefix frontend run build
```

### Reporte de regresión

```powershell
npm run regression
```

### Verificación de cambios

```powershell
git diff --check
```

### Disponibilidad del servidor

```powershell
Invoke-RestMethod http://localhost:3000/health
```

## 10. Observaciones técnicas

Durante la regresión del backend se registró una advertencia DEP0176
relacionada con fs.F_OK. Esta advertencia no produjo pruebas fallidas.

El reporte de regresión fue generado con cambios locales pendientes
de commit.

El estado ready-for-team-review indica disponibilidad para revisión
técnica del equipo y no constituye una certificación de Postman,
Selenium o JMeter.

Las validaciones documentadas corresponden al entorno local.
La ejecución de GitHub Actions y la validación remota quedan pendientes
hasta la publicación del Pull Request.

No se incluirán credenciales, tokens JWT ni archivos personales
en los cambios de RACE-59.

## 11. Resumen de la contribución

| Archivo | Tipo de cambio |
| --- | --- |
| frontend/src/store/useAuth.jsx | Modificado |
| frontend/src/store/useAuth.test.jsx | Nuevo |
| evidence/team/RACE-59.md | Nuevo |

## 12. Conclusión

Se fortaleció la gestión global de autenticación mediante React
Context API, mejorando la consistencia del estado de sesión,
la protección frente a respuestas tardías y el control de
operaciones asíncronas.

Se desarrollaron 12 pruebas automatizadas específicas de RACE-59,
todas aprobadas.

La regresión general obtuvo 182 ejecuciones de pruebas aprobadas,
sin fallos. Adicionalmente, la compilación de producción fue exitosa
y Oxlint no reportó errores ni advertencias.

La implementación queda preparada para su revisión mediante
Pull Request por parte del Scrum Master.

## 13. Referencias

- Jira: https://kevidavidcruzlamprea.atlassian.net/browse/RACE-59
- Repositorio: https://github.com/KenCruz48/racetrack-api

**Desarrollado por:** Alexis Erazo Paredes
