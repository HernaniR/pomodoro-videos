# Arquitectura propuesta

## Alcance del MVP

Generar un MP4 local con bloques de trabajo y descanso, contador regresivo,
fondos visuales predefinidos y fondos de imagen que el usuario puede subir y
guardar localmente. El fondo sólido configurable original se mantiene
como predeterminado. La composición `focus-ring` añade un temporizador circular
con progreso decreciente sobre el fondo predefinido o los colores de fase
seleccionados en Apariencia. Se puede incluir una pista ambiental local
opcional como AAC; sin selección, el vídeo sigue siendo silencioso. El
temporizador forma parte del vídeo y se calcula a partir del
tiempo de cada segmento de FFmpeg, no del reloj del navegador. Se ofrecen
cinco composiciones predefinidas y opciones limitadas para el contador y
las etiquetas. No se admiten pistas comerciales ni múltiples pistas.
Antes del render se puede generar un clip de vista previa corto y de menor
resolución con muestras de ambas fases y los sonidos configurados.
Los avisos de fase sintéticos son opcionales y están desactivados por defecto.
Una sesión puede contener de 1 a 12 ciclos idénticos; cada uno incluye WORK y
BREAK, también el último. Las peticiones anteriores que omiten el número de
ciclos siguen generando una sola pareja de fases.

## Auditoría del entorno

Entorno comprobado el 30 de noviembre de 2026:

| Componente | Resultado |
| --- | --- |
| Sistema | Ubuntu 24.04.5 LTS, Linux x64 |
| Node.js | v26.13.1 LTS (`Lithium`) |
| npm | v11.20.0, sin dependencias del proyecto |
| FFmpeg | v6.1.1-3ubuntu5; ejecutable `/usr/bin/ffmpeg` |
| Acceso desde Node.js | Correcto con `node:child_process.spawn` |
| Filtros | `color`, `scale`, `crop`, `drawtext`, `concat`, `fade`, `geq`, `overlay`, `atrim`, `volume`, `afade`, `amix`, `aevalsrc` y `fps` disponibles |
| Codificación | `libx264` y `aac` disponibles |
| Prueba de filtros | Correcta: fondos de color, texto y concatenación de dos segmentos |
| Temporizador | Correcta: expresiones `eif` en `drawtext` con minutos y segundos |
| Prueba del MVP | Correcta: MP4 corto inspeccionado con `ffprobe` y muestras de imagen |
| Generación completa | Correcta: MP4 1920x1080, 30 FPS, 30 minutos y 54.000 fotogramas |

La generación completa de validación se realizó con FFmpeg 6.1.1 en 2 min 2 s
de tiempo de pared y produjo un MP4 de 11.653.145 bytes. Se comprobaron los
metadatos y seis fotogramas representativos, incluida la transición exacta
trabajo/descanso. La instalación de FFmpeg se realizó con autorización del
usuario.

El entorno utiliza Node.js 26.13.1 LTS (`Lithium`), obtenido del paquete oficial
de Node.js para Linux x64 y verificado mediante SHA-256 antes de instalarlo en
`/opt/node-v26.13.1-linux-x64`. Los ejecutables están enlazados en
`/usr/local/bin`. La distribución incluye npm 11.20.0, pero el proyecto no debe
instalar ni importar paquetes externos.

El primer `apt update` falló porque un repositorio externo de Warp no tenía
disponible su clave de firma (`NO_PUBKEY`). FFmpeg se instaló desde el índice
oficial de Ubuntu ya disponible, sin desactivar ni omitir la verificación de
firmas. El directorio de trabajo original tampoco era escribible por el
usuario; el repositorio se creó en la ruta elegida
`/home/hernani/dev/repos-hernani/pomodoro-videos`.

## Componentes

- **Interfaz:** `public/` contiene la interfaz HTML, CSS, JavaScript y las
  vistas previas originales en `backgrounds/`, sin dependencias; muestra tiempos
  en minutos y los convierte a segundos para la API local.
  `scripts/render.js` sigue disponible como cliente CLI en segundos.
- **Servidor local:** `src/server.js`, usando `node:http`. Gestiona las rutas de
  la API y enlaza exclusivamente `127.0.0.1`; no requiere Express ni middleware
  externo.
- **Configuración:** `config/default.json`, cargada y validada al arrancar.
  Los valores se mantienen en el servidor; la API ofrece al navegador solo una
  proyección pública y no las rutas del sistema.
- **Trabajos:** `src/render/jobs.js`, mantiene en memoria el estado del trabajo
  actual. Solo permite un render a la vez; las solicitudes concurrentes reciben
  `409 Conflict`. Los trabajos no sobreviven al reinicio del proceso.
- **Renderizador:** `src/render/ffmpeg.js`, crea argumentos y filtros a partir
  de opciones validadas, ejecuta FFmpeg y traduce sus eventos y errores.
  `src/render/preview.js` deriva una configuración temporal acotada para las
  vistas previas sin cambiar las opciones de la generación final.
  `src/render/backgrounds.js` mantiene el catálogo de fondos predefinidos y
  resuelve tanto estos como los personalizados mediante IDs validados. Cada
  apariencia puede usar archivos distintos en trabajo y descanso; `alpine-mist`
  conserva sus SVG fuente y usa PNG para el render y la previsualización.
  `src/render/background-catalog.js` valida, guarda y carga las imágenes
  personales y su catálogo local. `src/render/audio.js` mantiene el catálogo
  cerrado de audio y resuelve la pista ambiental local. `src/render/visuals.js`
  mantiene catálogos cerrados de estilos, tipografías y posiciones.
- **Extensión visual:** una apariencia nueva se añade con sus archivos y una
  entrada en `src/render/backgrounds.js`; puede compartir imagen entre fases o
  definir una distinta para trabajo y descanso. Una composición nueva se
  declara en `src/render/visuals.js` y reutiliza un layout existente; si necesita
  geometría propia, se registra un renderer en `PHASE_LAYOUT_RENDERERS` dentro
  de `src/render/ffmpeg.js`. El catálogo alimenta la interfaz y su tarjeta de
  preview se añade en `public/app.js` y `public/styles.css`. Así, las imágenes
  no quedan ligadas a una composición concreta.
- **Pista de audio:** `assets/audio/soft-ambience.wav` es una fuente procedural
  original de 60 segundos que FFmpeg repite cuando el render requiere más
  duración.
- **Salida y registros:** `output/` contiene los MP4 generados y `logs/`
  contiene los registros locales. Son datos de ejecución, no archivos públicos
  del servidor web; ambos están excluidos de Git. `data/backgrounds/` contiene
  las imágenes subidas y un manifiesto con sus IDs y nombres; también se excluye
  de Git.

### Estructura inicial propuesta

```text
pomodoro-videos/
├── config/
│   └── default.json
├── assets/
│   ├── audio/
│   │   └── soft-ambience.wav
│   └── backgrounds/
│       ├── alpine-mist-work.svg
│       └── alpine-mist-break.svg
├── logs/                 # runtime, ignored by Git
├── output/               # runtime, ignored by Git
├── scripts/
│   └── render.js         # CLI client
├── public/
│   └── backgrounds/      # pre-defined preview/render images
├── src/
│   ├── render/
│   │   ├── audio.js
│   │   ├── animations.js
│   │   ├── background-catalog.js
│   │   ├── backgrounds.js
│   │   ├── ffmpeg.js
│   │   ├── jobs.js
│   │   └── visuals.js
│   ├── config.js
│   ├── logger.js
│   ├── server.js
│   └── validation.js
└── test/
    └── render.test.js
```

## Comunicación HTTP

El navegador y el servidor comparten origen, por lo que `fetch` no requiere
configurar CORS. El servidor solo acepta `Host: 127.0.0.1:<puerto de escucha>`;
para `POST /api/renders` y `POST /api/backgrounds`, rechaza un `Origin` no local
si se envía. El `Origin` se puede omitir para mantener la compatibilidad con
clientes CLI.

1. `GET /api/config` devuelve opciones públicas y los catálogos de fondos
   (incluidos los guardados por el usuario), audio, estilos, fuentes y
   posiciones, además del valor inicial web de 4
   ciclos y el máximo permitido de 12, sin rutas internas.
2. `POST /api/renders` valida el JSON, inicia el trabajo y responde `202
   Accepted` con un identificador opaco. Si ya hay un render activo, responde
   `409 Conflict`; el MVP no mantiene una cola. `cycleCount` acepta enteros de
   1 a 12, y su omisión equivale a un ciclo. `backgroundId`, `audioTrackId`
   y las opciones visuales y de aviso son opcionales: se mantienen el fondo `solid`, el
   vídeo sin audio y el estilo `classic` al omitirlos, preservando la
   compatibilidad con clientes CLI previos. El volumen es una fracción entre 0
   y 1. `phaseChimesEnabled` habilita el aviso de transición y
   `phaseChimeVolume` establece su volumen independientemente de `audioVolume`.
3. `POST /api/previews` valida las opciones con el mismo catálogo de render,
   inicia una tarea en el mismo slot exclusivo y responde `202`. `GET
   /api/previews/:id` consulta su estado y `GET /api/previews/:id/file` entrega
   el MP4 para reproducirlo, con soporte de peticiones HTTP por rango.
4. `POST /api/backgrounds?label=<nombre>` acepta una imagen como cuerpo
   binario, comprueba el `Origin` local cuando está presente, y crea un ID
   opaco generado en el servidor. Solo se permiten JPEG, PNG y WebP de hasta
   10 MB, con dimensiones de al menos 64×64, un máximo de 7680×4320 y 16
   megapíxeles. El catálogo admite hasta 20 fondos y nombres de 1 a 40
   caracteres alfanuméricos, espacios, paréntesis o guiones.
5. `GET /api/backgrounds/:id/preview` sirve la vista previa de un fondo
   personal solo cuando el ID pertenece al catálogo. Los archivos nunca se
   publican desde una ruta estática general.
6. `GET /api/renders/:id` devuelve estado (`running`, `completed` o `failed`) y
   progreso, incluida la fase, el ciclo actual y la etapa (`cycle`, `assembly`
   o `render`).
7. `GET /api/renders/:id/file` entrega el MP4 únicamente para un trabajo
   completado conocido por el servidor.

El cliente consulta el estado periódicamente mientras el trabajo siga activo.
Las respuestas de error usan estados HTTP adecuados y mensajes seguros, sin
devolver comandos, rutas internas ni trazas.

## Renderizado y progreso

Para `solid`, el renderizador conserva las dos fuentes de color `lavfi`
originales; para un fondo visual, usa dos entradas de imagen en bucle con rutas
resueltas desde el catálogo local validado. Cada ciclo base se escala con
`force_original_aspect_ratio=increase` y se recorta al tamaño configurado, sin
deformar la imagen. El contador de trabajo parte del tiempo configurado y el de
descanso del suyo; `floor(t)` descuenta segundos completos y reinicia al inicio
de cada segmento. `concat` une una pareja WORK/BREAK y se codifica como H.264 (`libx264`), `yuv420p`, preset
`ultrafast`.

El preview reutiliza el mismo grafo visual y validación que el render final,
pero sustituye la duración de fase por cuatro segundos de trabajo y cuatro de
descanso, con el contador comprimido para que la muestra refleje el vaciado del
anillo y el cambio de fase. La composición `focus-ring` conserva además las
duraciones elegidas en sus etiquetas informativas. La pista ambiental
seleccionada se mezcla y recorta a ocho segundos, con fundido de un segundo; si
se activan avisos, se conserva el tono WORK → BREAK sincronizado al segundo
cuatro. Sus volúmenes son los mismos configurados para el render final. Si no
se seleccionan sonidos, el preview permanece silencioso. La salida se limita a
640×360, 15 FPS, H.264 `ultrafast` y CRF 28 para reducir consumo. El preview y
el render final
comparten el slot de trabajo, por lo que no se ejecutan dos procesos FFmpeg a
la vez. Los archivos de preview caducan y se eliminan a los 10 minutos.

Para más de un ciclo, FFmpeg codifica primero una sola pareja de fases sin
audio. Una segunda ejecución repite ese MP4 con `-stream_loop` y copia el flujo
H.264 (`-c:v copy`) hasta completar la duración solicitada, sin volver a
decodificar ni codificar fotogramas. El audio ambiental se recorta a la sesión
completa y se mezcla con los tonos en esta segunda etapa; el fundido ambiental
solo ocurre al final del último ciclo. El archivo temporal del ciclo base se
elimina al completar o fallar el trabajo. Así se evita mantener en paralelo
una rama de filtros y sus colas de fotogramas por cada ciclo.

Cuando se elige `soft-ambience`, FFmpeg añade la pista del catálogo como entrada
en bucle, aplica el volumen validado, recorta el audio a la duración total y
reinicia sus timestamps. En un ciclo, esa mezcla acompaña al render directo; en
varios ciclos, se añade durante el ensamblado. Un `afade` lineal atenúa los
últimos cinco segundos (o la duración completa para clips más cortos). El
resultado se mapea como AAC estéreo a 44,1 kHz; sin pista ni avisos, se conserva
`-an` y no se añade audio.

Si `phaseChimesEnabled` está activo, la fuente `aevalsrc` de FFmpeg genera
tonos breves sin archivos de terceros en cada límite interno: 660 Hz para
WORK → BREAK y 880 Hz para BREAK → WORK. Una envolvente suaviza cada tono y
`phaseChimeVolume` controla su volumen. Con audio ambiental, `amix` combina las
señales sin modificar el volumen configurado para la pista; sin pista
ambiental, los avisos se codifican igualmente como AAC. No se genera un aviso
al inicio del vídeo ni al terminar el descanso del último ciclo.

El estilo `classic` conserva la composición centrada original. `soft-card`
añade placas oscuras translúcidas detrás de los textos y `editorial` usa una
etiqueta cálida discreta y contorno oscuro. `focus-ring` compone el fondo
seleccionado en Apariencia con un aro, disco y pista estáticos; `geq` calcula
el arco naranja desde el timestamp `T` del segmento. El porcentaje vuelve a
100% al comenzar el descanso, cuyo contador también reinicia. Una fuente RGBA
de baja frecuencia se superpone al vídeo con `overlay` y se repite hasta
terminar cada fase. El fondo
sólido usa los colores configurados para trabajo y descanso; los fondos de
imagen se escalan y recortan sin deformación. La posición del temporizador no
aplica. El tamaño, la fuente y las etiquetas personalizadas siguen siendo
configurables. El estilo conserva la resolución,
los FPS, la duración y la sincronización de los demás layouts.
El aro se calcula con sobremuestreo 2×, limitado a 1024 píxeles por lado, y
se reduce a su tamaño final con Lanczos antes de componerlo. Esto suaviza sus
bordes curvos sin aumentar la resolución del vídeo completo.

Las opciones de `drawtext` se construyen desde los catálogos del servidor: para
los estilos compatibles, el tamaño escala entre 70 y 150% del tamaño base, la
posición solo puede ser centro/superior/inferior y las fuentes permitidas son
DejaVu Sans, DejaVu Serif y DejaVu Sans Mono. Se pueden ocultar las etiquetas
WORK/BREAK o cambiarlas por textos limitados a 16 letras, números, espacios,
guiones o guiones bajos. Con las opciones omitidas se conserva exactamente el
estilo y tamaño anteriores.

El catálogo cerrado `animationLevelId` ofrece `none`, `subtle` y `dynamic`;
`none` es el predeterminado para conservar el render histórico. Los otros dos
niveles aplican `scale` y un `crop` con desplazamiento sinusoidal basado en el
tiempo del fotograma, solo a fondos de imagen. Usan un overscan del 6% o 12% y
movimientos lentos (frecuencias de 0.045 y 0.085 radianes por segundo); los
fondos sólidos no reciben movimiento artificial.
Además, se aplica `fade` al final del segmento de trabajo y al inicio del
descanso antes de `concat` (0.35 y 0.55 segundos). El temporizador se dibuja
antes del fundido, de modo que sus timestamps y la duración total no cambian.
Los perfiles y valores del filtro se definen en el servidor; el cliente solo
envía el identificador.

La ejecución usa `spawn` con una lista de argumentos, `shell: false` y stdin
desconectado (`-nostdin`). FFmpeg limita a un hilo el grafo de filtros y el
encoder, y el proceso se ejecuta con prioridad mínima para reducir la
competencia por CPU con la interfaz y otras aplicaciones. Esto
prioriza la capacidad de respuesta del equipo sobre la velocidad del render.
Las opciones FFmpeg se construyen en el servidor a partir de valores validados;
no se aceptan comandos, filtros, argumentos, nombres de salida ni rutas de
archivo arbitrarias desde el navegador.

FFmpeg se iniciará con `-progress pipe:1` y `-nostats`. El servidor leerá los
pares clave-valor de progreso por `stdout`, calculará el porcentaje a partir de
`out_time_us` (microsegundos) respecto a la duración total de los ciclos y
guardará el último estado, etapa, fase e índice de ciclo para la ruta de consulta.
`progress=end` identifica
el cierre normal del flujo de progreso; el trabajo solo se marca completado
después de confirmar un código de salida cero. Esta estrategia se verificó con
un MP4 corto y con la generación completa codificada con `libx264`. El progreso
se limita a 99.9% hasta que el proceso termina correctamente. Los diagnósticos
de FFmpeg llegan por `stderr`; se conserva una cola de hasta 8 KiB para
diagnosticar fallos sin acumular salida ilimitada en memoria.

## Validación de esta fase

`node --test` ejecuta pruebas automáticas sin instalar dependencias. Se
verifican validación de JSON, expresiones del contador, porcentaje y fase,
render MP4 corto para cada fondo, ciclos repetidos con reinicio del contador y
tonos en ambas transiciones, ciclos con fondo de imagen y audio ambiental,
estilo visual y nivel de animación,
movimiento, fundidos y sincronización de fase, progreso y reinicio del aro por
fase, posiciones, fuentes, tamaño y etiquetas visibles/ocultas, salida
silenciosa por defecto, pista ambiental AAC,
volumen y duración de audio/vídeo, metadatos exactos, flujo de la API, descarga
y errores de inicio/código de salida.

El vídeo completo se validó con `ffprobe`: duración 1800 segundos, 1920x1080,
30 FPS, H.264, formato de píxel `yuv420p` y 54.000 fotogramas. Se compararon
fotogramas en los segundos 0, 1, 1499.966, 1500, 1650 y 1799.966 con referencias
de texto estático; los seis coincidieron, incluyendo `WORK 00:01` en el último
fotograma de trabajo y `BREAK 05:00` en el primer fotograma de descanso.

## Configuración JSON

`config/default.json` es la fuente de valores predeterminados del servidor:

- dirección local y puerto del servidor;
- duración de trabajo y descanso, fondo de color, ancho, alto y FPS;
- opciones controladas de codificación;
- ubicación de FFmpeg, si no se utiliza el `PATH`;
- rutas locales de salida y registros, resueltas desde la raíz del proyecto.

El cuerpo de `POST /api/renders` admite `cycleCount` (entero de 1 a 12,
predeterminado 1 para API/CLI), además de `workSeconds`, `breakSeconds`,
`workColor`, `breakColor` y el ID opcional `backgroundId` (`solid`, `forest`,
`sunset`, `night`, `alpine-mist` o un ID `user-...` generado por el servidor),
`audioTrackId` (`none` o `soft-ambience`) y
`audioVolume` (número finito de 0 a 1), `phaseChimesEnabled` (booleano) y
`phaseChimeVolume` (número finito de 0 a 1, predeterminado `0.35`).
`phaseChimesEnabled` es `false` por defecto. `animationLevelId` acepta `none`,
`subtle` o `dynamic`; su valor predeterminado es `none`. La pista de audio
predeterminada es `none`; el volumen predeterminado es `0.6`. Los campos
visuales opcionales son `visualStyleId` (`classic`, `soft-card`, `editorial`,
`focus-ring`, `horizon`), `timerSize` (entero de 70 a 150),
`timerPosition` (`center`, `top`, `bottom`), `fontId` (`sans`,
`serif`, `mono`), `focusRingColors` (objeto opcional con colores hexadecimales
para `timer`, `progress`, `track`, `phaseLabel` e `infoText`), `showPhaseLabels`
(booleano), `workLabel` y `breakLabel`
(entre 1 y 16 letras, números, espacios, guiones o guiones bajos). Sus valores
predeterminados mantienen el aspecto original. Los tiempos son enteros de 1 a
1500/300 segundos; los colores son valores `#RRGGBB`. Resolución, FPS, encoders,
filtros y rutas permanecen fijados en el servidor.

El servidor leerá el archivo desde una ruta basada en la ubicación de la
aplicación, no en el directorio actual del proceso. Validará tipos, límites y
valores permitidos al arrancar y fallará explícitamente si la configuración es
inválida. Los directorios de salida y registros se resolverán internamente; no
serán valores modificables por una solicitud HTTP.

## Seguridad, rutas y errores

- Escuchar solo en `127.0.0.1`, no en todas las interfaces de red.
- Validar el host y puerto HTTP esperados en cada solicitud y restringir el
  origen de las solicitudes que inician renders o suben imágenes, sin exigir
  `Origin` a clientes CLI.
- Servir solo HTML, CSS, JavaScript e imágenes JPEG/PNG predefinidas desde `public/`;
  normalizar las rutas y comprobar sus destinos reales para impedir traversal o
  acceso por symlinks. Las imágenes personales solo se sirven mediante su
  endpoint de vista previa y un ID existente.
- La API no ofrece servicio de archivos genérico y no publica `src/`, `config/`,
  `logs/` ni el directorio completo de salida. La descarga pasa por el
  identificador de un trabajo completado, nunca por una ruta del cliente.
- Validar tipo, tamaño y campos del JSON recibido. Rechazar propiedades no
  admitidas y entradas fuera de rango. Estilos, fuentes y posiciones usan
  catálogos cerrados; el texto de etiquetas no admite sintaxis de filtros.
- Las imágenes subidas se limitan a JPEG, PNG y WebP, 10 MB por archivo,
  dimensiones de al menos 64×64, un máximo de 7680×4320 y 16 megapíxeles. Se
  comprueban la firma, el códec y las dimensiones mediante `ffprobe`; el cuerpo
  binario se limita antes de almacenarlo. Se admiten 20 imágenes y nombres
  cortos con un conjunto limitado de caracteres.
- No aceptar rutas de imágenes o audio desde el navegador. Los fondos, incluidos
  los personales, se eligen por ID de catálogo. Los archivos personales se
  guardan fuera de `public/` con nombres generados por el servidor; su vista
  previa requiere un ID existente y la ruta real debe permanecer bajo
  `data/backgrounds/`. La pista de audio se resuelve desde `assets/audio/`,
  también fuera del directorio estático.
- Detectar errores de inicio de proceso, código de salida distinto de cero,
  salida prematura y fallos de lectura. Marcar el trabajo como fallido y
  registrar el contexto útil; no convertir un fallo en una respuesta exitosa.
- Registrar inicio, fin y errores con fecha e identificador de trabajo. No
  registrar contenido arbitrario del cliente ni exponer `stderr` completo en la
  interfaz.
- Limitar el tamaño del cuerpo HTTP y evitar almacenar en memoria toda la
  salida de FFmpeg. Escribir el MP4 directamente en el directorio de salida
  controlado.
- Acotar los previews a una sola pareja de fases, baja resolución y un proceso
  FFmpeg a la vez; eliminar sus archivos temporales al vencer el plazo.

## Limitaciones conocidas

- FFmpeg y los filtros `crop` con expresiones temporales, `fade`, `geq` y
  `overlay` se verificaron en Ubuntu 24.04 con FFmpeg 6.1.1; otras plataformas
  o builds pueden diferir.
- DejaVu Sans, DejaVu Serif y DejaVu Sans Mono deben estar instaladas para usar
  todas las opciones tipográficas.
- El renderizado de 30 minutos puede consumir CPU, espacio en disco y tiempo;
  no se ha medido su coste.
- Los trabajos se mantienen en memoria y se pierden al reiniciar el servidor.
- La configuración no es editable desde la interfaz en el MVP.
- Solo hay una pista ambiental original; no incluye múltiples pistas, música
  comercial ni generación por lotes. La aplicación no verifica derechos de uso
  sobre las imágenes que suba el usuario.

## Origen y uso comercial del audio

`soft-ambience.wav` se generó localmente con fuentes de ruido y tonos
procedurales de FFmpeg; no contiene grabaciones ni composiciones de terceros y
no depende de servicios externos. No se requiere atribución a una fuente
externa. La protección y distribución comercial de contenido generado
proceduralmente puede variar según la jurisdicción y las políticas de cada
plataforma; este resumen no constituye asesoría legal.
