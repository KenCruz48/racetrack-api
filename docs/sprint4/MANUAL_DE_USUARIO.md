# Manual de usuario — RaceTrack

RaceTrack es una aplicación web para consultar carreras deportivas, inscribirse, ver la
clasificación y administrar el perfil. Este manual explica cómo usarla paso a paso.

- Aplicación: <https://racetrack-web.onrender.com>
- Funciona en un navegador actual, en computador o celular. En pantallas pequeñas el menú se
  abre con el botón **Menú**.
- La primera vez que entres puede tardar uno o dos minutos en cargar, porque el servicio gratuito
  se "duerme" cuando nadie lo usa. Espera y recarga la página si hace falta.

> **Versión descrita.** Este manual describe la versión de la rama `develop` (02/12/2026). La versión
> publicada en `prod` incluye hoy las carreras, la clasificación, el inicio de sesión y **Mi cuenta**
> (inscripción y cancelación). **Registrarse, Mi perfil, la fotografía, los roles y el Panel de
> organización** están en `develop` y aparecerán en la aplicación publicada cuando se promuevan a `prod`.
> Los nombres de botones y mensajes de este manual son los de la aplicación.

## 1. Quién puede hacer qué

| Quién | Puede |
| --- | --- |
| Visitante, sin cuenta | Ver las carreras y la clasificación de cada una |
| Corredor, con sesión | Todo lo anterior, inscribirse y cancelar su inscripción, y editar su perfil |
| Organizador, con sesión | Ver las carreras que organiza y su clasificación, y editar su perfil |

El menú muestra tu rol: **Corredor** u **Organizador**. Si abres una sección que tu rol no permite,
aparece **Acceso no autorizado** con el botón **Ir a mi inicio**; tu sesión no se cierra.

## 2. Ver las carreras

1. Abre la aplicación. La página principal se llama **Carreras**.
2. Cada tarjeta muestra la distancia en kilómetros, la fecha, el nombre, el lugar y cuántos
   **cupos disponibles** quedan.
3. Se muestran 10 carreras por página. Usa **Anterior** y **Siguiente** para cambiar de página.
4. Si ves **No hay carreras en esta página**, no hay más resultados. Si aparece un error, pulsa **Reintentar**.

Cada tarjeta tiene el enlace **Ver clasificación**. El botón **Inscribirme** aparece solo si la carrera
aún no ha empezado y todavía tiene cupos.

## 3. Ver la clasificación

1. En una carrera, pulsa **Ver clasificación**.
2. La tabla muestra **Puesto**, **Participante** y **Tiempo (s)**, de menor a mayor tiempo.
3. Si dos participantes hacen el mismo tiempo, comparten puesto y el siguiente salta. Por ejemplo,
   dos primeros lugares y un tercero.
4. Si aún no hay resultados, verás **Todavía no hay resultados**.
5. Pulsa **Volver a carreras** para regresar.

La clasificación es pública: no necesitas cuenta.

## 4. Crear una cuenta

1. En el menú, pulsa **Registrarse**.
2. Completa el formulario **Crear cuenta**:
   - **Nombre completo**: entre 2 y 100 caracteres.
   - **Correo electrónico**.
   - **Contraseña**: al menos 8 caracteres y no más de 72 bytes.
   - **Confirmar contraseña**: debe ser igual a la anterior.
3. Pulsa **Crear cuenta**.
4. Si todo está bien, pasas a **Iniciar sesión** con el mensaje *Cuenta creada correctamente. Ya puedes
   iniciar sesión.*

Mensajes de error posibles: *El nombre debe tener entre 2 y 100 caracteres*, *La contraseña debe tener al
menos 8 caracteres*, *La contraseña supera la longitud permitida*, *Las contraseñas no coinciden*. Si el
correo ya está registrado, la aplicación lo indica.

**Consejo:** usa una contraseña que no uses en otros sitios y no la compartas con nadie.

## 5. Iniciar y cerrar sesión

1. En el menú, pulsa **Iniciar sesión**.
2. Escribe tu **Correo electrónico** y tu **Contraseña** y pulsa **Ingresar**.
3. Llegas a tu página de inicio: **Mis inscripciones** si eres corredor, o **Panel de organización** si
   eres organizador. Si venías de otra página, vuelves a ella.
4. Para salir, pulsa **Cerrar sesión** en el menú.

Si las credenciales no son correctas, verás un mensaje de error en rojo y puedes volver a intentarlo.
Si tu sesión expira, aparece *Tu sesión expiró o ya no es válida. Inicia sesión nuevamente.* La sesión
se conserva si recargas la misma pestaña y se elimina al cerrarla o al cerrar sesión.

## 6. Inscribirte en una carrera (corredor)

1. Inicia sesión y entra a **Mis inscripciones**. También puedes pulsar **Inscribirme** en la tarjeta
   de una carrera: llegas con la carrera ya elegida.
2. En **Mi cuenta → Inscripción**, elige la **Carrera** de la lista.
3. Elige la **Categoría**.
4. Pulsa **Inscribirme**.
5. Verás el mensaje **Inscripción confirmada.** y el cupo de la carrera disminuye en uno.

La lista solo incluye carreras activas, que no han empezado y que tienen cupos. Si intentas inscribirte
dos veces en la misma carrera, la aplicación lo rechaza con un mensaje que indica que ya tienes una
inscripción activa. Si el botón **Inscribirme** aparece deshabilitado, elige antes una carrera y una
categoría, o espera a que termine de cargar.

## 7. Cancelar una inscripción

1. En **Mis inscripciones**, elige la carrera en la que te inscribiste.
2. Pulsa **Cancelar inscripción**.
3. Verás **Inscripción cancelada.** y el cupo vuelve a quedar disponible.

**Importante:** el botón **Cancelar inscripción** aparece solo para las inscripciones que hiciste en la
pestaña actual del navegador. Si cierras la pestaña o cambias de navegador, el botón ya no se muestra
aunque la inscripción siga activa. Si necesitas cancelar una inscripción así, contacta al organizador de
la carrera o al equipo de RaceTrack.

## 8. Tu perfil

1. En el menú, pulsa **Mi perfil**.
2. En **Datos personales** puedes cambiar tu **Nombre completo** (2 a 100 caracteres) y pulsar
   **Guardar cambios**. Verás *Perfil actualizado correctamente.* Si no cambiaste nada, el aviso es
   *No hay cambios para guardar.*
3. El **Correo electrónico** se muestra pero no se puede editar.

### Fotografía de perfil

1. En **Fotografía de perfil**, pulsa **Seleccionar imagen** y elige un archivo.
2. Formatos permitidos: **JPEG, PNG o WebP**, de **hasta 5 MB**. La imagen se recorta a formato
   cuadrado, tomando el centro.
3. Verás la **Vista previa** junto a la fotografía **Actual**.
4. Pulsa **Guardar fotografía**. Cuando termine verás *Fotografía actualizada correctamente.*

Mensajes de error posibles: *Formato no permitido. Usa una imagen JPEG, PNG o WebP.*, *El archivo
seleccionado está vacío.*, *La imagen supera el tamaño máximo de 5 MB.*, *No pudimos leer la imagen
seleccionada. Elige otro archivo.* y *Selecciona una imagen para tu avatar.*

## 9. Panel de organización

Disponible para cuentas con rol de organizador.

1. Inicia sesión y entra a **Panel de organización**.
2. En **Mis carreras** verás una tabla con **Carrera**, **Fecha**, **Estado** (Activa o Cancelada) e
   **Inscritos** (por ejemplo, 3 / 100).
3. El enlace **Clasificación** de cada fila abre los resultados de esa carrera.
4. Si todavía no tienes carreras verás *Todavía no tienes carreras registradas.*

En esta versión el panel **solo consulta**. Crear, editar y cancelar carreras, gestionar categorías y
registrar resultados desde el panel se habilitarán en la siguiente entrega (RACE-67).

## 10. Problemas frecuentes

| Qué ves | Qué hacer |
| --- | --- |
| La página tarda en cargar | Espera uno o dos minutos y recarga. El servicio gratuito se activa al recibir la primera visita |
| Aparece **Reintentar** o un mensaje de error rojo | Revisa tu conexión y pulsa **Reintentar** |
| **No hay carreras en esta página** | Estás en una página sin resultados. Pulsa **Anterior** |
| No aparece **Inscribirme** en una carrera | La carrera ya empezó o no tiene cupos |
| El botón **Inscribirme** está deshabilitado | Elige una carrera y una categoría y espera a que termine de cargar |
| **Acceso no autorizado** | Tu rol no permite esa sección. Pulsa **Ir a mi inicio** |
| *Tu sesión expiró o ya no es válida* | Inicia sesión nuevamente |
| *Las contraseñas no coinciden* | Escribe la misma contraseña en los dos campos |
| La fotografía no se acepta | Usa JPEG, PNG o WebP de máximo 5 MB |
| No veo el botón **Cancelar inscripción** | Solo aparece en la pestaña donde te inscribiste. Contacta al organizador |

## 11. Privacidad y seguridad

- Tu contraseña no se guarda en texto legible. No la compartas.
- La clasificación muestra tu nombre y tu tiempo, no tu correo.
- Cierra sesión cuando uses un equipo compartido.

## Alcance de este manual

Es un manual de texto para usuarios finales, escrito a partir de las pantallas y los mensajes de la
aplicación. No incluye capturas de pantalla: el manual visual de usuario, las pruebas de aceptación y
las métricas corresponden a RACE-72 a RACE-77 (Vanessa). Las funciones de organizador descritas
dependen de RACE-67.
