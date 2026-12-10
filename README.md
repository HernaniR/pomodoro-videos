# Pomodoro Video Generator

Generador local de vídeos Pomodoro para YouTube. El motor produce un MP4 H.264
con bloques de trabajo y descanso, contador regresivo y fondos visuales
predefinidos, además del fondo sólido configurable original. Se puede añadir
una pista ambiental AAC opcional; por defecto, el vídeo sigue siendo silencioso.
También se pueden subir fondos JPEG, PNG o WebP desde la interfaz; se guardan
localmente para volver a usarlos y no se incluyen en Git.
Antes del render completo se puede generar y reproducir un clip visual breve
para comprobar el fondo, la composición y las animaciones.
Los avisos sintéticos diferenciados entre fases son opcionales, con volumen
independiente de la pista ambiental, y vienen desactivados.
La apariencia del fondo y la composición del contador se eligen por separado. La interfaz incluye cinco presets visuales completos, además del modo Personalizado. Los presets tipográficos son independientes: combinan una fuente principal para el temporizador y las cifras con otra secundaria para etiquetas y textos auxiliares.
Hay cinco composiciones: Clásico, Tarjeta suave, Editorial, Anillo de enfoque
y Horizonte. El contador, la tipografía, las etiquetas de fase y el nivel de
animación se pueden personalizar.

## Requisitos

- Node.js 26.13.1 LTS o posterior.
- FFmpeg 6.1.1 disponible en `PATH`, con los filtros `color`, `scale`, `crop`,
  `drawtext`, `concat`, `fade`, `geq`, `overlay`, `atrim`, `volume`, `afade`,
  `amix` y la fuente `aevalsrc`, y los encoders `libx264` y AAC.
- `ffprobe` para inspeccionar metadatos de los vídeos.
- Fuentes DejaVu Sans, DejaVu Serif y DejaVu Sans Mono disponibles para
  `drawtext`; las familias adicionales incluidas se cargan desde archivos TTF locales.

No se necesitan paquetes npm ni dependencias externas de Node.js. El servidor
utiliza módulos nativos y escucha solo en `127.0.0.1`.

### Instalación de FFmpeg

En Ubuntu:

```sh
sudo apt update
sudo apt install ffmpeg
ffmpeg -version
ffprobe -version
```

En el entorno auditado, `apt update` notificó que falta la clave de firma del
repositorio de Warp. FFmpeg pudo instalarse desde los índices oficiales de
Ubuntu ya disponibles. Si ese error aparece en otra instalación, corrige o
desactiva ese repositorio antes de actualizar los índices; no se debe omitir la
verificación de firmas.

## Iniciar el servidor

Desde el directorio del repositorio:

```sh
node src/server.js
```

El servidor escucha en `http://127.0.0.1:4173`. No requiere instalación ni
restauración de paquetes.
Abre `http://127.0.0.1:4173/` en un navegador de este equipo para usar la
interfaz web. Allí los tiempos se introducen en minutos y se convierten a
segundos al llamar a la API; el cliente CLI sigue usando segundos.

## Generar el vídeo predeterminado

En otra terminal, desde el directorio del repositorio:

```sh
node scripts/render.js
```

El cliente CLI inicia la generación, consulta el progreso y muestra la fase
actual. Al terminar, el MP4 queda en `output/pomodoro-<id>.mp4`. En los renders
desde la interfaz, el servidor genera también una miniatura JPEG de 1280×720
a partir de un fotograma real del vídeo, guardada como
`output/pomodoro-<id>-thumbnail.jpg`. La interfaz ofrece enlaces separados
para descargar el MP4 y la miniatura lista para subir a YouTube. Si FFmpeg no
puede crear la miniatura, el vídeo terminado se conserva y sigue disponible. El render
predeterminado es 1920x1080, 30 FPS, H.264, trabajo 25:00 y descanso 05:00.
Detén el servidor con `Ctrl+C`.

El render utiliza un hilo para el filtro y otro para la codificación, y se
ejecuta con prioridad inferior a las aplicaciones interactivas para que el
equipo siga respondiendo. Esto puede alargar la generación. Con cuatro ciclos
predeterminados, el vídeo dura dos horas (4 × 25 min de trabajo y 5 min de
descanso).

Se pueden ajustar las duraciones o los colores con un archivo JSON local. El
fondo visual y la pista ambiental se seleccionan con IDs permitidos. Si se
omite `backgroundId`, se mantiene el fondo sólido original; si se omite
`audioTrackId`, el vídeo no tendrá audio:

```json
{
  "workSeconds": 10,
  "breakSeconds": 5,
  "cycleCount": 4,
  "workColor": "#263238",
  "breakColor": "#37474F",
  "backgroundId": "forest",
  "animationLevelId": "subtle",
  "visualStyleId": "soft-card",
  "timerSize": 115,
  "timerPosition": "bottom",
  "primaryFontId": "lora",
  "secondaryFontId": "manrope",
  "typographyPresetId": "cozy",
  "primaryFontWeightId": "medium",
  "secondaryFontWeightId": "regular",
  "showPhaseLabels": true,
  "workLabel": "ENFOQUE",
  "breakLabel": "PAUSA",
  "audioTrackId": "soft-ambience",
  "audioVolume": 0.6,
  "phaseChimesEnabled": true,
  "phaseChimeVolume": 0.35
}
```

Guarda, por ejemplo, esa configuración como `render.json` y ejecuta:

```sh
node scripts/render.js render.json
```

Las duraciones solo aceptan enteros positivos hasta los valores del MVP
(1500 y 300 segundos). Resolución, FPS, encoder, filtros, rutas y argumentos
FFmpeg no se reciben del cliente. Los IDs de apariencia predefinidos son
`solid`, `forest`, `sunset`, `night` y `alpine-mist`; también se pueden usar
fondos subidos desde la interfaz. La pista de audio disponible es `soft-ambience` (o `none`).
Los niveles de animación son `none`, `subtle` y `dynamic`; `none` es el
predeterminado para conservar el comportamiento actual. Las composiciones son
`classic`, `soft-card`, `editorial`, `focus-ring` y `horizon`; las fuentes son
`sans`, `serif`, `mono`, `manrope`, `montserrat`, `lora` y `roboto-mono`;
las posiciones son `center`, `top` y `bottom`. Los presets visuales son `custom`, `zen-minimal`, `cozy-studio`, `dark-premium`, `japanese-zen` y `deep-focus`; `visualPresetId` es opcional y conserva el modo personalizado cuando se omite.
`timerSize` es un porcentaje entre 70 y 150. Las etiquetas admiten de 1 a 16 letras,
números, espacios, guiones o guiones bajos. El volumen de audio es un número
entre `0` y `1`. No se aceptan rutas de imagen o audio ni filtros FFmpeg.
Los fondos personales reciben un ID opaco generado por el servidor, igual que
los fondos predefinidos; pueden volver a usarse en la interfaz, la API y el CLI.
Se admiten JPEG, PNG y WebP de hasta 10 MB, con dimensiones de al menos 64×64,
hasta 7680×4320 y un máximo de 16 megapíxeles. Se pueden guardar hasta 20
imágenes, con nombres de 1 a 40 letras, números, espacios, paréntesis o
guiones. El servidor comprueba la firma y los metadatos de cada imagen con
`ffprobe`; no acepta rutas ni contenido FFmpeg del cliente.
`phaseChimesEnabled` activa avisos breves al cambiar de fase y está
desactivado por defecto; `phaseChimeVolume` ajusta su volumen de `0` a `1`,
independientemente de `audioVolume`. Los tonos se generan con FFmpeg, se mezclan
con la pista ambiental si está seleccionada y funcionan también sin audio
ambiental. No hay avisos al inicio ni al final del vídeo.

`cycleCount` es un entero de 1 a 12. Cada ciclo contiene un bloque de trabajo
seguido por uno de descanso, con las mismas duraciones en cada ciclo; también
se incluye el descanso del último ciclo. La interfaz web propone 4 ciclos. La
API y el CLI conservan la compatibilidad anterior: si se omite `cycleCount`,
generan un ciclo.

El estilo `focus-ring` (Anillo de enfoque) mantiene la composición de anillo y
textos, y aplica el fondo elegido en Apariencia. Con «Colores originales», los
colores de trabajo y descanso configuran el fondo de cada fase; también se
puede elegir cualquiera de los fondos predefinidos o guardados. Se pueden ajustar
el tamaño y la tipografía del contador, así como la visibilidad y el texto de
las etiquetas; la posición del contador no aplica a esta composición.
Al seleccionar Anillo de enfoque se pueden personalizar los colores del
temporizador y sus duraciones, el progreso del aro, la pista vacía, la etiqueta
de fase y los textos informativos. El color del progreso también se aplica al
acento «POMODORO». La paleta es compartida por trabajo y descanso; el disco
interior conserva su color para mantener el contraste.

La apariencia `alpine-mist` ofrece ilustraciones vectoriales propias y una
imagen de render distinta para trabajo y descanso. La composición `horizon`
presenta el temporizador, la fase, textos descriptivos y una barra de progreso
decreciente; funciona con cualquier apariencia. El contador usa las fuentes
locales disponibles y no carga fuentes de Internet. El número de ciclo no se
muestra porque los ciclos se ensamblan repitiendo el mismo segmento visual.

Los pesos tipográficos `regular`, `medium` y `bold` se configuran de forma independiente mediante `primaryFontWeightId` y `secondaryFontWeightId`. Como FFmpeg `drawtext` no expone el eje de peso de las fuentes variables incluidas, `medium` y `bold` se simulan con un contorno del mismo color del texto; la vista previa web utiliza el peso nativo de cada fuente variable. `fontWeightId` se mantiene por compatibilidad y, si se envía sin los campos nuevos, aplica el mismo peso a ambas fuentes.

Los niveles `subtle` y `dynamic` desplazan lentamente los fondos de imagen y
aplican un fundido suave entre trabajo y descanso. Los fondos de color sólido
permanecen estáticos, pero conservan el fundido. Si no se envía
`animationLevelId`, no se añade movimiento ni transición.

## API local

- `GET /api/config`: opciones públicas predeterminadas y catálogos de fondos,
  audio, niveles de animación, estilos, presets, fuentes y posiciones.
- `POST /api/previews`: genera un clip de 8 segundos a baja resolución con las
  opciones visuales del formulario. Muestra 4 segundos de trabajo y 4 de
  descanso con una cuenta atrás acelerada; usa la pista ambiental y los avisos
  seleccionados en el formulario. Si no se selecciona audio ni avisos, sigue
  siendo silencioso.
- `GET /api/previews/<id>`: consulta el estado y progreso del clip.
- `GET /api/previews/<id>/file`: reproduce el MP4 temporal; admite rangos de
  bytes para permitir el control de reproducción. El archivo se elimina tras
  10 minutos.
- `POST /api/backgrounds?label=<nombre>`: guarda una imagen JPEG, PNG o WebP
  enviada como cuerpo binario y responde con el ID, nombre, dimensiones y URL
  local de vista previa. Respeta las comprobaciones locales de `Host` y
  `Origin`; el nombre se valida y la ruta nunca se recibe del navegador.
- `GET /api/backgrounds/<id>/preview`: sirve la vista previa de un fondo
  personal existente; no expone una ruta de archivos genérica.
- `POST /api/renders`: inicia un trabajo y devuelve `202` con su identificador.
  Acepta un JSON opcional con las duraciones, colores y un `backgroundId`
  del catálogo predefinido o de fondos guardados, además de `animationLevelId`
  y otras opciones visuales,
  `audioTrackId`, `audioVolume`, `phaseChimesEnabled`, `phaseChimeVolume`,
  `visualPresetId`, `typographyPresetId`, `primaryFontId`, `secondaryFontId`,
  `primaryFontWeightId` y `secondaryFontWeightId` (`regular`, `medium` o `bold`) y `cycleCount` (entero de 1 a 12). El preset tipográfico se aplica después del
  visual; los pesos y fuentes explícitos prevalecen sobre ambos. `fontWeightId`
  se conserva como alias heredado para aplicar un peso uniforme.
  Omitir las nuevas opciones mantiene los valores predeterminados y la
  compatibilidad con clientes CLI anteriores; `cycleCount` omitido equivale a
  un ciclo.
- `GET /api/renders/<id>`: consulta estado, progreso y enlace de descarga.
- `GET /api/renders/<id>/file`: descarga el MP4 si el trabajo terminó.
- `GET /api/renders/<id>/thumbnail`: descarga la miniatura JPEG de 1280×720
  cuando el render terminó y la extracción del fotograma se completó. El estado
  del trabajo incluye `thumbnailUrl` y, si falla esa etapa, `thumbnailError`;
  el MP4 no se elimina por un fallo exclusivo de la miniatura.

El servidor acepta únicamente el host local `127.0.0.1` en su puerto de escucha.
Para `POST /api/renders`, `POST /api/previews` y `POST /api/backgrounds`, también
valida `Origin` cuando está presente; los clientes CLI pueden omitirlo.

Solo se permite un render simultáneo; una petición concurrente devuelve `409`.
Los trabajos y el progreso se guardan en memoria y se pierden al reiniciar el
servidor.

Las vistas previas de fondos predefinidos están en `public/backgrounds/`. Los
fondos personales y su catálogo se guardan en `data/backgrounds/`, fuera de
`public/` y excluidos de Git; solo se sirven mediante
`GET /api/backgrounds/<id>/preview`, con un ID conocido y una ruta comprobada
que permanece bajo el directorio de datos. El servidor solo publica imágenes
JPEG, PNG y WebP del catálogo y resuelve las rutas de FFmpeg por ID validado,
nunca por una ruta recibida del cliente. La pista original generada localmente
se guarda en `assets/audio/` y no se sirve como archivo estático.

Las imágenes subidas las aporta el usuario. Antes de usarlas o distribuir los
vídeos, asegúrate de contar con los derechos y licencias necesarios para las
imágenes y su uso comercial; la aplicación no verifica esos derechos ni añade
material de terceros.

La pista «Brisa ambiental» se sintetizó con fuentes de ruido y tonos de FFmpeg;
no usa grabaciones, composiciones comerciales ni servicios externos. No se
incorporó material de terceros que requiera atribución o licencia. Para
distribución comercial, considera las normas aplicables a contenido generado
proceduralmente en tu jurisdicción y las políticas de la plataforma; esto no es
asesoría legal.

## Pruebas

```sh
node --test
```

Las pruebas generan clips breves para comprobar duración, resolución, FPS,
contador, niveles de animación, movimiento de fondos, fundidos entre fases,
estilos visuales, vaciado y reinicio del aro de progreso, posiciones, fuentes,
etiquetas, salida silenciosa, audio ambiental, sincronización del aviso de fase,
AAC, API y errores de FFmpeg.

Los ciclos repiten el mismo bloque de trabajo y descanso. Si los avisos están
activados, WORK → BREAK y BREAK → WORK usan tonos diferenciados en las
transiciones internas; no hay aviso al inicio ni al terminar el descanso del
último ciclo.

## Archivos de ejecución

- `output/`: vídeos terminados.
- `logs/server.log`: eventos y errores locales.
- `config/default.json`: configuración del servidor y valores predeterminados.

`output/` y `logs/` están excluidos de Git.

Consulta [architecture.md](./architecture.md) para los detalles de componentes,
progreso, validación y seguridad.


## Fuentes locales

El renderizador conserva las fuentes DejaVu como opciones predeterminadas e incorpora cuatro familias variables locales: **Manrope**, **Montserrat**, **Lora** y **Roboto Mono**. Los archivos TTF se almacenan en `assets/fonts/` y FFmpeg los carga mediante `drawtext=fontfile`; el render no necesita conexión a Internet ni que estas familias estén instaladas en el sistema. Cada familia incluye su archivo `OFL.txt` con la licencia SIL Open Font License correspondiente.

Las familias están disponibles en la interfaz y en la API/CLI. `primaryFontId` controla el temporizador y las cifras; `secondaryFontId`, las etiquetas y textos auxiliares. `primaryFontWeightId` y `secondaryFontWeightId` admiten `regular`, `medium` y `bold` de forma independiente. `fontWeightId` se conserva como alias heredado para aplicar un peso uniforme. `fontId` se conserva por compatibilidad y, si se envía sin los campos nuevos, aplica la misma familia a ambos roles. Los presets tipográficos son `custom`, `modern`, `elegant`, `cozy` y `technical`; las cuatro combinaciones son Manrope/Roboto Mono, Lora/Montserrat, Lora/Manrope y Roboto Mono/Manrope. Cada preset incluye pesos iniciales independientes y la interfaz permite elegir `regular`, `medium` o `bold` para cada fuente. El peso se aproxima en FFmpeg mediante un contorno del mismo color del texto, ya que las fuentes locales incluidas son archivos variables únicos y el filtro `drawtext` no expone un selector de eje de peso. La interfaz muestra ambas familias y el peso en una vista previa conjunta. El render FFmpeg y la previsualización web utilizan los mismos archivos locales, sin depender de servicios externos.
