# Ruleta navideña · Lale's Girls

Ruleta de sorteos para el **Calendario de Adviento Bloomshell**. Es una página estática (HTML, CSS y JavaScript) sin servidor ni cuentas: se abre en el navegador del celular o del computador.

## Qué hace

- Registra participantes por **espacios**: cada boleta y cada espacio adicional es un registro independiente, con un número al azar.
- En la ruleta, los espacios de una misma persona quedan repartidos, no seguidos.
- Gira durante 8 a 12 segundos y anuncia al ganador con confeti y sonido.
- Elige al ganador con `crypto.getRandomValues()`: todos los espacios tienen la misma probabilidad.
- Guarda el historial de sorteos.
- Exporta e importa listas (CSV y JSON) y descarga copias de seguridad completas.
- Tiene un modo demostración con participantes ficticios, para ensayar sin tocar los datos reales.

## Cómo usarla

### Registrar participantes

1. Entra a **Participantes**.
2. Escribe el nombre completo, las boletas compradas y los espacios adicionales ganados.
3. Pulsa **Registrar**.

Ejemplo: 3 boletas y 2 adicionales crean 5 espacios. El mismo nombre se puede registrar las veces que haga falta.

### Números y orden en la ruleta

- Cada espacio recibe un número al azar entre 001 y 999 (4 cifras si hay más de 499 espacios), sin repetirse y sin que una persona quede con números seguidos.
- La ruleta reparte los espacios de cada persona por toda la rueda. Solo quedan seguidos si alguien tiene más de la mitad de los espacios.
- **Revolver números** (al final de la lista en Participantes) da números nuevos a todos. Si ya los compartiste, avisa los nuevos.

### Agregar espacios adicionales después

Cuando alguien gane una actividad en redes, entra a **Participantes → Por persona** y pulsa **+ Adicional** en su fila. Cada boleta da 4 oportunidades; si se pasa de ese número, la ruleta avisa antes de guardar. Los espacios adicionales nunca se suman solos.

### Corregir errores

- **Por espacio:** editar o eliminar un espacio sin tocar los demás.
- **Por persona:** cambiar el nombre en todos sus espacios o eliminarlos todos.
- Justo después de registrar aparece el botón **Deshacer**.

### Hacer el sorteo

1. En **Sorteo**, pulsa **GIRAR** (en el centro) o **Girar la ruleta**.
2. Confirma. La ruleta gira y aparece **¡TENEMOS GANADOR!** con el nombre, el número de espacio y el tipo.
3. El resultado queda en **Historial**.

Para mostrarlo en vivo usa el botón de pantalla completa (arriba a la derecha). Por defecto, quien ya ganó sigue participando en los siguientes sorteos; en **Ajustes** se puede excluir.

## Los datos y las copias de seguridad

Todo se guarda **solo en el navegador donde se registró** (`localStorage`). No se sincroniza con otros equipos.

- Quien abra el enlace verá su propia ruleta vacía, no tus participantes.
- Registra y sortea en el mismo equipo y navegador. Abre la página en Chrome o Safari, no dentro de Instagram o WhatsApp.
- Si se borran los datos del navegador, se pierde la lista. Safari (iPhone y Mac) puede borrarlos solo si pasas varios días usando el navegador sin entrar a la ruleta.
- **Descarga una copia después de cada jornada de registro:** Ajustes → **Descargar copia completa**.

### Pasar la información a otro computador o celular

1. En el equipo original: **Ajustes → Descargar copia completa**.
2. Envíate el archivo (correo, WhatsApp o Drive).
3. En el otro equipo abre la ruleta: **Ajustes → Restaurar una copia**.

Restaurar reemplaza lo que hubiera en ese equipo.

### Importar una lista

Sirve un CSV (separado por `;` o `,`) o un JSON. Ejemplo:

```csv
nombre;boletas;adicionales
Laura Gómez;3;2
Ana Ruiz;1;0
```

También se aceptan las columnas `nombre;tipo;cantidad`, con tipo `boleta` o `adicional`. Si el archivo trae números de espacio se respetan; si no, se asignan al azar. Antes de guardar se muestra un resumen. Importar de nuevo tu propia lista exportada no duplica nada, y los nombres repetidos nunca se eliminan.

## Antes del sorteo real

- [ ] Ensaya en modo demostración (añade `?demo=1` al final de la dirección, o usa **Ajustes → Abrir modo demostración**).
- [ ] Revisa la lista y descarga una copia de seguridad.
- [ ] Exporta el CSV de participantes y, si quieres dar más transparencia, compártelo antes de girar.
- [ ] Prueba el sonido en **Ajustes → Probar sonido**.

## ¿Cómo sabemos que es justo?

- El espacio ganador sale de `crypto.getRandomValues()` con muestreo por rechazo, así no hay sesgo ([`js/lottery.js`](js/lottery.js) y [`js/random.js`](js/random.js)).
- El orden en la ruleta y el número de cada espacio no cambian la probabilidad: todos pesan lo mismo.
- Se sortea entre espacios, no entre personas: quien tiene 5 espacios tiene 5 veces la probabilidad de quien tiene 1.
- El ganador se decide y se guarda **antes** de la animación. La ruleta solo lo muestra, y recargar la página a mitad de giro muestra ese mismo resultado.
- El momento del clic no permite escoger al ganador.

Como los datos viven en tu navegador, quien tenga acceso a tu equipo podría modificarlos. Compartir la lista antes y grabar el giro da confianza a quienes participan.

## Publicar en GitHub Pages

En el repositorio: **Settings → Pages → Build and deployment → Deploy from a branch**, rama `main`, carpeta `/ (root)`. Cada cambio que llegue a `main` se publica solo.

## Para desarrollar

```bash
npm start
```

```bash
npm test
```

El primer comando sirve la página en `http://localhost:8080`; el segundo ejecuta las pruebas (Node 20 o superior). No hay dependencias que instalar.

```
index.html            estructura de la página
css/styles.css        estilos y adaptación a celular
js/app.js             arranque y navegación
js/view-*.js          pantallas: sorteo, participantes, historial, ajustes
js/wheel.js           dibujo y animación de la ruleta
js/wheel-math.js      geometría y curva del giro
js/lottery.js         elección aleatoria del ganador
js/random.js          azar seguro
js/participants.js    espacios, números y reparto en la ruleta
js/storage.js         guardado en el navegador
js/importexport.js    CSV, JSON y copias de seguridad
tests/                pruebas automáticas
```

## Créditos

- Tipografías ADLaM Display y Nunito, licencia SIL OFL 1.1 ([`assets/fonts/OFL.txt`](assets/fonts/OFL.txt)).
- Íconos [Lucide](https://lucide.dev), licencia ISC.
- Nombre y logo: Lale's Girls.
