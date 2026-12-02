# Pomodoro Video Generator

Generador local de vídeos Pomodoro para YouTube. El motor produce un MP4 H.264
con bloques de trabajo y descanso, contador regresivo y fondos visuales
predefinidos, además del fondo sólido configurable original.

## Requisitos

- Node.js 26.13.1 LTS o posterior.
- FFmpeg 6.1.1 disponible en `PATH`, con los filtros `color`, `scale`, `crop`,
  `drawtext` y `concat`, y el encoder `libx264`.
- `ffprobe` para inspeccionar metadatos de los vídeos.
- Fuente DejaVu Sans disponible para el filtro `drawtext`.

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
actual. Al terminar, el MP4 queda en `output/pomodoro-<id>.mp4`. El render
predeterminado es 1920x1080, 30 FPS, H.264, trabajo 25:00 y descanso 05:00.
Detén el servidor con `Ctrl+C`.

Se pueden ajustar las duraciones o los colores con un archivo JSON local. El
fondo visual puede seleccionarse con un ID permitido; si se omite, se mantiene
el fondo sólido original:

```json
{
  "workSeconds": 10,
  "breakSeconds": 5,
  "workColor": "#263238",
  "breakColor": "#37474F",
  "backgroundId": "forest"
}
```

Guarda, por ejemplo, esa configuración como `render.json` y ejecuta:

```sh
node scripts/render.js render.json
```

Las duraciones solo aceptan enteros positivos hasta los valores del MVP
(1500 y 300 segundos). Resolución, FPS, encoder, filtros, rutas y argumentos
FFmpeg no se reciben del cliente. Los IDs disponibles son `solid`, `forest`,
`sunset` y `night`; no se aceptan rutas de imagen.

## API local

- `GET /api/config`: opciones públicas predeterminadas y catálogo de fondos.
- `POST /api/renders`: inicia un trabajo y devuelve `202` con su identificador.
  Acepta un JSON opcional con las duraciones, colores y un `backgroundId`
  permitido. Omitir el ID conserva el fondo sólido y la compatibilidad con
  clientes CLI anteriores.
- `GET /api/renders/<id>`: consulta estado, progreso y enlace de descarga.
- `GET /api/renders/<id>/file`: descarga el MP4 si el trabajo terminó.

El servidor acepta únicamente el host local `127.0.0.1` en su puerto de escucha.
Para `POST /api/renders`, también valida `Origin` cuando está presente; los
clientes CLI pueden omitirlo.

Solo se permite un render simultáneo; una petición concurrente devuelve `409`.
Los trabajos y el progreso se guardan en memoria y se pierden al reiniciar el
servidor.

Las vistas previas de los fondos están en `public/backgrounds/`. El servidor
solo publica los tipos estáticos permitidos dentro de `public/`; las rutas de
FFmpeg se resuelven desde el catálogo controlado, no desde datos del cliente.

## Pruebas

```sh
node --test
```

Las pruebas generan clips breves para comprobar duración, resolución, FPS,
contador, transición de fase, API y errores de FFmpeg.

## Archivos de ejecución

- `output/`: vídeos terminados.
- `logs/server.log`: eventos y errores locales.
- `config/default.json`: configuración del servidor y valores predeterminados.

`output/` y `logs/` están excluidos de Git.

Consulta [architecture.md](./architecture.md) para los detalles de componentes,
progreso, validación y seguridad.
