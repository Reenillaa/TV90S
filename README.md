# Tele90

**En línea:** https://reenillaa.github.io/TV90S/ (GitHub Pages, se publica con cada push a la rama por defecto).

PWA para encontrar un partido de **NFL** o **fútbol** y elegir cómo verlo. Cada partido tiene una sola ficha que reúne todas sus fuentes. Nombre provisional.

- La portada es NFL y Fútbol tiene su propia pestaña.
- Arriba está el marcador destacado, con un balón 3D (Three.js con carga diferida e imagen estática de respaldo).
- Debajo, una fila de televisores para elegir partido con flechas, teclado, clic o deslizando, y la agenda «En directo / Hoy / Próximos».
- La ficha tiene reproductor (vídeo nativo, HLS, embed oficial o página externa), el selector «Fuentes» y «Probar otra fuente».
- El catálogo personal, los favoritos y las correcciones se guardan en IndexedDB y se exportan e importan en JSON.
- Cada partido se viste con los colores de sus dos equipos: degradados en el marcador (con transición animada al cambiar de partido), pantallas de las teles, franja de la ficha y franja de la agenda. Hay escudos oficiales, barra de progreso por cuartos o partes, cuenta atrás y un panel de datos (inicio, estado, sede y ciudad, fuentes por tipo e idiomas).

| Inicio | Ficha |
| --- | --- |
| ![Inicio escritorio](docs/screenshots/inicio-escritorio.jpg) | ![Ficha escritorio](docs/screenshots/ficha-escritorio.jpg) |
| ![Inicio móvil](docs/screenshots/inicio-movil.jpg) | ![Ficha móvil](docs/screenshots/ficha-movil.jpg) |
| ![Fútbol escritorio](docs/screenshots/futbol-escritorio.jpg) | ![Galería móvil](docs/screenshots/galeria-movil.jpg) |
| ![Mapa NFL](docs/screenshots/mapa-nfl-escritorio.jpg) | ![Clasificación LaLiga](docs/screenshots/clasificacion-laliga-escritorio.jpg) |

## Comandos

```bash
npm install
npm run dev              # http://localhost:5173
npm run build            # build para la raíz (/) en dist/
npm run build:pages      # build para GitHub Pages bajo /<repo>/ (REPO_NAME, por defecto TV90S)
npm run build:hostinger  # build para un subdominio + .htaccess + version.json
npm run zip:hostinger    # lo anterior empaquetado en releases/tele90-hostinger-AAAAMMDD-HHMM.zip
npm test                 # Playwright (escritorio y móvil, compila los dos destinos)
npm run screens          # capturas en docs/screenshots (con `vite preview --port 4182` activo)
npm run assets           # regenera balones SVG e iconos PWA
npm run servir-red       # sirve la app por http en tu red local (canales http dentro)
```

Requisitos: Node 22. La navegación usa hash (`#/partido/<id>`), así que refrescar una ficha funciona en cualquier hosting estático.

## Formato de importación (`tele90.catalog`, versión 1)

```json
{
  "schema": "tele90.catalog",
  "version": 1,
  "entries": [
    {
      "sport": "nfl",
      "competition": "NFL Semana 15",
      "home": "New England Patriots",
      "away": { "name": "New York Jets", "short": "NYJ" },
      "start": "2026-12-14T18:00:00Z",
      "status": "scheduled",
      "score": { "home": 0, "away": 0 },
      "originId": "proveedor:12345",
      "sources": [
        { "kind": "video", "provider": "Mi señal", "url": "https://cdn.ejemplo.org/directo.m3u8", "lang": "es", "format": "hls" },
        { "kind": "embed", "provider": "YouTube", "url": "https://www.youtube.com/watch?v=…" },
        { "kind": "external", "provider": "NFL+", "url": "https://www.nfl.com/plus/", "lang": "en" }
      ]
    }
  ],
  "favorites": [],
  "corrections": []
}
```

- `home` y `away` pueden ser texto o un objeto `{ "name", "short", "colors": ["#RRGGBB", "#RRGGBB"], "logo": "https://…" }`. Los colores y el escudo son opcionales: para los equipos conocidos ya vienen de serie, y para el resto se calculan unos colores estables a partir del nombre.
- `sport`: `nfl` o `futbol`. `start`: ISO 8601 con zona. La app muestra la hora de Europe/Madrid.
- `kind`: `video` (MP4, WebM o HLS autorizado), `embed` (URL de incrustación oficial; los enlaces de YouTube y Vimeo se convierten solos) o `external` (se abre en el proveedor tras un clic).
- Una entrada puede llevar `source` (una emisión) o `sources` (varias). Hay ejemplos en [`public/demo/ejemplo-catalogo.json`](public/demo/ejemplo-catalogo.json) y [`tests/fixtures/patriots-5-emisiones.json`](tests/fixtures/patriots-5-emisiones.json).
- Seguridad: solo se admiten URLs `https`. Se rechazan `javascript:`, `data:`, `blob:`, `file:` y similares. Todo se trata como texto y nunca se inserta HTML de terceros. Las rutas relativas solo valen para vídeos de la propia app.

**Agrupación.** Las emisiones se unen en una ficha por ID de origen (`originId`). Si no lo hay, se unen por deporte, los dos equipos normalizados (alias como «NE Patriots», «Patriots» o «New England») y una hora de inicio con menos de 3 h de diferencia. Los casos dudosos (mismos equipos con horas lejanas, o nombres parecidos a la misma hora) aparecen en *Catálogo → Duplicados* para unirlos o mantenerlos separados. La decisión se guarda: al unir, la app aprende el alias para próximas importaciones. Las fuentes se deduplican por URL normalizada (sin `utm_*`), así que reimportar el mismo archivo no cambia nada.

**Feeds.** *Catálogo → Feeds* lee feeds JSON con este mismo esquema cuando el servidor permite la lectura desde el navegador (CORS). Las fuentes que apuntan a otro dominio distinto del feed van a «Fuentes pendientes», con su dominio y procedencia, hasta que se aprueban. Si el feed no se puede leer, el alta manual sigue disponible.

**`https://ntv.st/matches/raptor`.** Es una página de terceros. No publica una API ni un feed documentados: su web usa un endpoint interno sin documentar, y por eso no hay adaptador. Se añade a mano como «Página externa» en *Añadir partido* o desde la ficha con «Añadir fuente». No se asume que su reproductor admita incrustación.

## Datos en tiempo real

- **Fuente:** API pública de ESPN (`site.api.espn.com`), leída desde el navegador. No está documentada oficialmente: si falla o cambia, la app enseña la última copia guardada (hasta 12 h) o la demo, y lo indica arriba a la derecha.
- **Cobertura:**
  - NFL: semana actual, siguiente y anterior, y clasificación por divisiones.
  - Ligas: LaLiga, Premier League, Serie A, Bundesliga y Ligue 1.
  - UEFA: Champions, Europa League y Conference.
  - Copas: Copa del Rey y Supercopa de España.
- **Refresco:** cada minuto lo que esté en juego, cada 10 minutos todo, y al volver a la pestaña. Se desactiva en *Catálogo → Ajustes*.
- **Portada:** primero los partidos de los equipos que sigues (estrella en la clasificación o en la ficha); después, lo que está en directo o lo último que ha terminado. Encima de las teles se elige entre *Destacados*, *Próximamente* y *Resultados*.
- **Clasificación NFL:** cuadro de playoffs (cabezas de serie 1–7, ronda libre, en la pelea), divisiones y probabilidades de playoffs, de ganar la división y de ronda libre. Se calculan con 10.000 simulaciones del calendario restante: fuerza según la diferencia de puntos con incertidumbre, formato de 4 campeones de división y 3 comodines, y desempates simplificados.
- **Clasificación de fútbol:** zonas según la propia clasificación y probabilidades de campeón, Champions y descenso (en las competiciones UEFA, top 8 y top 24). Se simulan los puntos que quedan según el rendimiento actual. Las copas se muestran por rondas.
- **Fuentes de cada partido:**
  - Proveedores oficiales sugeridos en España (los derechos cambian por temporada; si no hay ninguno claro, no se inventa).
  - Si el partido ya se ha jugado: el **resumen en el canal oficial de YouTube** de la competición (@NFL, @LaLiga, @premierleague, @seriea, @Bundesliga, @Ligue1, @UEFA, @RFEF) y la ficha con jugadas y estadísticas de ESPN.
- **Resúmenes dentro de la app:** con una clave gratuita de la API de datos de YouTube (*Catálogo → Ajustes*, se guarda solo en el navegador), cada partido jugado busca en el canal oficial de su competición los vídeos que permiten incrustarse y que nombran a alguno de los dos equipos. Se ven bajo el reproductor y se reproducen con el reproductor oficial de YouTube. Cada búsqueda gasta 100 unidades de cuota (el límite gratuito diario es 10.000) y se guarda: 7 días si hay vídeos y 2 horas si aún no se ha publicado nada. Sin clave, sigue el enlace a la búsqueda en el canal.
- **Mapa:** pestaña *Mapa* en NFL y en cada competición de fútbol. Las siluetas de Natural Earth (`us-atlas`, `world-atlas`) se dibujan como puntos LED; cada escudo está sobre su ciudad (tabla propia en `src/data/geo.ts`, precisión de ciudad). Los equipos de la misma ciudad se separan y una línea los une a su punto. Al tocar un escudo se abre su ficha (posición, probabilidades, seguir). Se puede filtrar por división o por zona. El mapa y sus geometrías se cargan solo al abrirlo.
- **Clasificación de fútbol, más visual:**
  - Tarjetas de *Carrera por el título* y *Lucha por la permanencia* (en UEFA, *Directos a octavos* y *En el alambre*).
  - Separadores de zona dentro de la tabla.
  - Línea de puntos respecto al líder bajo cada fila.
  - Podio con medallas.
- **Mis fuentes** (*Catálogo*, primera pestaña): pegas todos tus enlaces de golpe, sueltos o con texto («Patriots vs Bills https://…»), y Tele90 los reparte. Reconoce los equipos en el texto o en la dirección (alias incluidos) y la fecha si aparece. Propone el partido de cada enlace con su nivel de seguridad (*Reconocido* o *Revisar*), deduce el tipo y el nombre, y deja corregirlo todo antes de guardar. Lo que corriges para cada web (nombre, tipo, idioma) se recuerda en *Webs recordadas*. No visita ninguna web: solo analiza lo que pegas.
- **Tus enlaces:** en cada ficha, una sección propia. Pegas un enlace, la app deduce el tipo (vídeo directo, embed o página externa) y el nombre, y lo guarda solo en este navegador. Cada enlace tiene su botón para quitarlo.
- **Lo que no se incluye:** listas de webs de retransmisión o de partidos completos sin derechos (por ejemplo, la sección de deportes en directo de FMHY, nfl-video.com o los foros de Rojadirecta).
- **Pruebas:** usan respuestas reales de ESPN grabadas el 30-11-2026 (`tests/fixtures/espn`).

## Tele90 TV (listas de canales)

- Botón **TV** en la cabecera. Admite listas M3U (el formato de VLC o Kodi) por dirección o desde un archivo. Se guardan en IndexedDB. También lee listas sin `#EXTINF` (una dirección por línea) y quita las cabeceras de Kodi (`url|User-Agent=…`); las emisiones rtmp, acestream y similares se cuentan aparte porque el navegador no las reproduce.
- **Mando:** la tele tiene controles propios: reproducir/pausa, silencio, **recargar** el canal, **pantalla completa** de la tele entera (imagen, canal y mando; en iPhone, la del vídeo) y ▲ ▼. Al tocar un canal arranca solo (si el navegador no deja con sonido, empieza en silencio y aparece «Toca para activar el sonido»). Se cambia de canal deslizando arriba o abajo sobre la imagen, con las flechas o tecleando el número; <kbd>F</kbd>, <kbd>M</kbd>, <kbd>R</kbd> y doble toque también funcionan. En el móvil la tele se queda fija arriba mientras recorres los canales.
- **Canal de inicio por apartado:** en *Listas y perfil → Canal de inicio por apartado* (o con los botones bajo la tele, «Que X salga de inicio en…») eliges un canal de tus listas para la NFL, para todo el fútbol o para una competición (LaLiga, Premier, Champions…). Al abrir cualquier partido de ese apartado, la ficha arranca sola con ese canal, y las teles de la portada lo anuncian («▶ La 1»). El de una competición manda sobre el de «Fútbol (todo)». Se guarda por perfil y va en la copia de seguridad. Si el canal va por http y la web por https, la ficha ofrece abrirlo en VLC.
- **Tu nube (no se pierde nada):** en Hostinger, `api/sync.php` guarda la sección TV entera (todos los perfiles: listas, favoritos, guías, canal por apartado y repuestos) en `../tele90-data`, **fuera** de la carpeta pública, así que publicar una versión nueva no la borra. Se crea sola con la primera lista y se sube a cada cambio. El código (`t90-xxxx-xxxx-xxxx-xxxx`) se guarda también en una cookie del servidor de 10 años: si el navegador borra los datos de la web (en http no se puede pedir almacenamiento permanente, y Safari borra lo que no se usa), al volver se restaura todo solo. En otro móvil u ordenador, el enlace `#/tv/nube/<código>` o pegar el código en *Listas y perfil* trae lo mismo. El servidor guarda la versión anterior (`.bak`) y no deja pisar una nube con listas con una vacía. En GitHub Pages (sin PHP) la nube no aparece.
- **Canales de repuesto:** debajo de la tele, cada canal puede tener repuestos (del mismo nombre en otras listas con un toque, buscando en tus listas o pegando una dirección). Si el canal se cae, salta solo al siguiente repuesto y lo avisa arriba («probando el repuesto 1…»), con *Volver al principal*. El canal elegido para un apartado usa también sus repuestos en la ficha del partido.
- **Perfiles:** cada perfil tiene sus listas, favoritos, guías y último canal. Se pide al navegador almacenamiento persistente para que no borre nada por falta de espacio, y cada perfil se puede **descargar como copia de seguridad** y restaurar en otro navegador o dispositivo. Ojo: http y https cuentan como webs distintas, cada una con sus datos.
- **Emisiones MPEG-TS:** las listas IPTV con `output=mpegts` dan flujos TS sin extensión. Se reproducen con mpegts.js (cargado solo cuando hace falta); si una dirección sin extensión no resulta ser HLS, se reintenta como TS. Si falla el audio (AC-3 y similares), se reintenta solo con imagen y se avisa de que va sin sonido. Los vídeos HEVC/H.265 no se decodifican en muchos navegadores: la app lo avisa y cada canal tiene a mano *Abrir en VLC* o *Descargar para VLC*.
- **Guía de programación (EPG):** en el mismo formulario se puede añadir una guía XMLTV (`.xml` o `.xml.gz`, por dirección o archivo). Se lee a trozos, así que sirven guías de decenas de MB (la de dobleM, de 34 MB, tarda unos 2 s), y solo se guarda desde hace 2 horas hasta dentro de 36. Cada canal se empareja por `tvg-id` o, si no, por nombre normalizado («Antena 3 | HD» ↔ «Antena 3»). La guía muestra *Ahora* con barra de progreso y descripción, los siguientes programas y una línea «Ahora» en cada canal de la lista. Las guías añadidas por dirección se renuevan solas si tienen más de 12 horas; si una lista anuncia su guía (`url-tvg`), aparece el botón *Cargar su guía*. Entiende las versiones para Kodi (quita las etiquetas `[COLOR]`, `[B]`…) y muestra el subtítulo y el póster de cada programa.
- **Programación:** con una guía cargada aparece la pestaña *Programación*, con **todos** los canales de la guía (no solo los de tus listas): lo que echan ahora con su progreso, lo siguiente, ficha con póster al desplegar y buscador por canal o programa. Los que están en tus listas llevan el botón *Ver*; el resto se marcan *Solo guía*, porque una guía XMLTV trae horarios pero no emisiones. Hay atajos para cargar las guías públicas de dobleM.
- Televisor con LED de canal y zapping (CH ▲ y CH ▼ o las flechas), guía con buscador, categorías traducidas y favoritos. La app recuerda el último canal.
- **Canales http:** el navegador no reproduce vídeo http dentro de una página https (contenido mixto), y GitHub Pages sirve siempre por https. En la web publicada, esos canales se marcan en la guía y ofrecen *Abrir en VLC* (Android e iPhone), *Descargar para VLC* (ordenador), *Abrir en otra pestaña* y *Copiar enlace*. Las listas http por dirección tampoco se pueden leer desde https: se guardan como archivo y se suben con *Desde archivo*.
- **Ver los canales http dentro de la app:** hay que abrir Tele90 por http. En tu ordenador, `npm run servir-red` compila y sirve la app en `http://localhost:4173` y en tu red local (`http://<ip-del-ordenador>:4173`, para el móvil). Por http la PWA no se instala ni funciona sin conexión (los navegadores lo exigen en https, salvo en localhost), y el navegador la marca como «No segura».
- Algunos canales no se dejan ver desde una web por permisos del servidor (CORS), región o formato; en ese caso, *Siguiente canal*.
- No hay acceso con usuario y contraseña de proveedores ni cruce automático con partidos.

## Calendario, Mis equipos y menú

- **Menú** (botón ☰ de la cabecera): accesos a TV, Calendario, Mis equipos y Catálogo, cada deporte con sus secciones y todas las competiciones con su escudo.
- **Calendario** (`#/calendario[/nfl|futbol][/AAAA-MM]`): el mes entero, con los partidos de cada competición que da ESPN (una consulta `scoreboard?dates=AAAAMM` por competición, guardada 3 horas). Cada partido lleva el color de su competición, los días con equipos que sigues llevan estrella y los que tienen algo en directo, un piloto rojo. Se filtra por deporte, competición o «Mis equipos». Al tocar un día salen sus partidos, y cada uno abre su ficha.
- **Mis equipos** (`#/equipos`): los escudos de cada liga (de ESPN, guardados una semana) para seguir equipos con un toque. Arriba salen los que sigues, con su próximo partido.
- **Competición de cada partido:** las teles, la agenda, el destacado y la ficha llevan la etiqueta de su competición con su escudo y su color. Las copas (Copa del Rey y Supercopa) llevan además marco dorado, la banda «COPA» y un trofeo. Los escudos de todas las competiciones están fijados, así que salen aunque esa competición no tenga datos ese día.
- **¿Qué necesita cada uno?** (en la clasificación): para cada equipo, una tarjeta con lo que tiene que pasar. En la NFL, cuántas victorias de las que le quedan necesita para entrar en playoffs casi seguro (9 de cada 10 simulaciones) o la mitad de las veces, si depende de sí mismo o necesita ayuda y a qué rivales le conviene que pierdan. En las ligas, la meta que tiene a tiro (título, Champions, Europa o permanencia), los puntos que suelen bastar y los rivales directos. «Clasificado» y «Eliminado» son cuentas seguras con victorias o puntos (los desempates pueden adelantarlo, nunca retrasarlo).
- **Programación en parrilla:** canales en filas, horas en columnas, línea roja en «ahora», colores por tipo de programa y ficha al tocar uno. Sigue la vista de lista.

## Animaciones

Todas salen de la metáfora del televisor y se apagan con «reducir movimiento»:

- **Sintonizar (al cargar):** barrido de cambio de canal sobre el destacado. Después, las filas del marcador entran con el color de su equipo y un destello, los tantos ruedan hasta su valor como un odómetro y la barra de progreso se llena.
- **Cambiar de canal (la tele activa):** la pantalla se enciende como un CRT (línea que se abre), hay un golpe de estática, la antena se menea, el LED de canal («CH 02») se enciende en ámbar y el piloto parpadea.
- **Cambiar de deporte:** nuevo barrido de canal, el balón 3D cambia y los colores del fondo se funden de un equipo a otro.
- **Ficha:** los colores de los dos equipos se abren desde el centro como un «VS», los equipos entran por los lados, los escudos aparecen con rebote y el marcador rueda.
- **Reproductor:** cada fuente «enciende» la pantalla; al confirmarse la reproducción, el check se dibuja; la fuente elegida emite una onda.
- **En directo:** onda de emisión alrededor del punto y brillo que recorre la barra de progreso.
- **Detalles:** remaches en el marcador y un foco de luz que sigue al ratón. Además, la tele activa se eleva al pasar el ratón, los escudos de la agenda se separan al pasar el ratón y la franja de color se dibuja al entrar en pantalla (en navegadores con `animation-timeline`). La cabecera se compacta al hacer scroll.

- **Balón:** cae desde arriba girando, bota dos veces aplastándose un poco y suelta una onda de luz en el suelo; al cambiar de deporte el balón se va disparado y el otro entra rodando. Sin WebGL, lo mismo con el balón dibujado. El cambio de canal de la portada es ahora una línea de luz que se abre (sin fogonazo de estática).
- **Entre pantallas:** la vieja se va hacia atrás desenfocándose y la nueva llega suave; la cabecera no se mueve y se puede tocar la página durante la transición. Botones y fichas responden al pulsarlos.
- **Parallax e interacción:** el fondo, los rayos y el balón se mueven a distinta velocidad con el scroll y el ratón; un foco de luz sigue al ratón. Las tarjetas (equipos, escenarios, calendario, menú, cuadro de playoffs) y la tele activa se inclinan en 3D hacia el puntero con un reflejo de luz; los botones principales son «magnéticos»; las secciones entran deslizando al aparecer. Todo vive en `src/lib/motion.ts`.

- **Rendimiento:** nada de variables CSS en `<html>` por fotograma (el foco de luz y el fondo son capas fijas que se mueven con `transform`), el ratón se procesa una vez por fotograma, el fondo no se repinta al hacer scroll, sin cristal esmerilado en la cabecera en pantallas táctiles y sin desenfoques en las transiciones de página. La guía de canales se pinta por tandas de 120 (con 5.000 canales: 1.500 nodos en vez de 55.000) con filas memorizadas, y la búsqueda no bloquea lo que escribes. Las filas largas usan `content-visibility: auto`.

Solo se anima `transform`, `translate`, `opacity`, `filter` y `clip-path`.

## Colores y escudos de los equipos

- La interfaz (botones, foco, estados) mantiene los tres colores base: carbón, blanco y ámbar. Los colores de cada equipo solo aparecen en las zonas de identidad del partido, siempre con un velo oscuro para que el texto blanco se lea.
- Los escudos de los 24 equipos de la demo se cargan **en tiempo de ejecución** desde `upload.wikimedia.org` (las rutas están en [`src/data/teams.ts`](src/data/teams.ts)). Si falta alguno (ahora mismo el del Betis), el navegador lo localiza con una única consulta a la API pública de Wikipedia y lo recuerda 30 días en IndexedDB.
- Los escudos **no se incluyen en el build ni en el repositorio**. Son marcas de sus clubes y ligas: antes de publicar la app en abierto, conviene revisar si su uso encaja en tu caso.
- Si un escudo no carga (sin conexión, error o límite del CDN), se reintenta una vez y, si vuelve a fallar, se muestra un monograma con los colores del equipo. Con colores claros, el texto pasa a carbón para mantener el contraste.
- Se pueden desactivar en *Catálogo → Ajustes → Escudos oficiales*.

## Despliegue

### GitHub Pages (sitio de proyecto)

1. En el repositorio, ve a *Settings → Pages → Source* y elige **GitHub Actions**.
2. El workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) compila con `npm run build:pages` (base `/<nombre del repo>/`) y publica `dist/` en cada push a `main`, o a mano desde *Actions → Publicar en GitHub Pages → Run workflow*.
3. La app queda en `https://<usuario>.github.io/<repo>/`. El manifest, los iconos, el service worker y las fuentes usan rutas relativas a esa carpeta.

### Hostinger (subdominio, p. ej. `partidos.tudominio.es`)

Es un destino preparado, pero todavía no se ha desplegado nada.

1. En hPanel, ve a *Dominios → Subdominios* y crea `partidos`. Hostinger le asigna su propia carpeta, normalmente `domains/tudominio.es/public_html/partidos` o `domains/partidos.tudominio.es/public_html`. Anota esa ruta y comprueba que **no** es la carpeta raíz del sitio principal (`domains/tudominio.es/public_html`).
2. Activa SSL para el subdominio (*Seguridad → SSL*). El `.htaccess` incluido fuerza HTTPS.
3. Ejecuta `npm run zip:hostinger`.
4. Antes de subir nada, en el *Administrador de archivos*, comprime el contenido actual de la carpeta del subdominio en `tele90-anterior.zip` (si ya había una versión) y descárgalo.
5. Sube el zip de `releases/` a la carpeta del subdominio y extráelo ahí: el **contenido** de `dist/` (incluido `.htaccess`) debe quedar directamente en esa carpeta.
6. Verifica:
   - `https://partidos.tudominio.es/version.json` muestra el commit y la hora del build.
   - La portada carga y `https://partidos.tudominio.es/manifest.webmanifest` responde.
   - `https://tudominio.es` y `www` siguen funcionando igual que antes.
7. **Volver atrás:** borra el contenido de la carpeta del subdominio, sube `tele90-anterior.zip` (o el zip de `releases/` anterior) y extráelo. Comprueba `version.json`.

No hace falta tocar el dominio raíz, `www`, los nameservers, el correo ni los archivos del sitio principal.

## Qué se probó y qué depende de cada proveedor

Pruebas Playwright en Chromium, en escritorio (1440×900) y en móvil (Pixel 7). Pasan 89 de 89 (5 más se omiten a propósito porque solo aplican a escritorio o solo a móvil). La suite anterior también pasó 3 veces seguidas sin fallos:

- En móvil, el primer partido se ve y se abre desde la primera pantalla.
- En móvil, el arrastre táctil cambia de partido sin mover la página, el arrastre vertical sobre la galería desplaza la página y tocar la pantalla central abre la ficha.
- En escritorio, Tab lleva a la galería, ← y → cambian de partido, Enter abre la ficha y «Volver» devuelve el foco y la selección.
- Sin WebGL y con movimiento reducido: el balón es estático y la agenda y el reproductor funcionan.
- La fuente rota da «HTTP 404» y «Probar otra fuente» pasa a la siguiente. Con WebM y HLS, la reproducción se confirma con el evento `playing` más el avance de `currentTime`.
- Las 5 emisiones del fixture forman 1 ficha con 5 fuentes. Al reimportar sale «Sin cambios», y persisten tras recargar.
- Feed de ejemplo: 4 fuentes pendientes. Se puede aprobar una y unir la duda Patriots–Dolphins, y al reimportar no hay cambios.
- Se rechaza `javascript:` y el texto con HTML se muestra como texto.
- Sin conexión se ve la agenda guardada con su fecha, y el reproductor indica que necesita conexión.
- Manifest, iconos, fuentes y service worker responden sin errores en `/` y en `/TV90S/`, y refrescar una ficha funciona en ambos.
- Identidad de equipos (con Wikimedia simulado en las pruebas): colores del destacado, URL del escudo, progreso del 3.º cuarto, datos de la ficha y cuenta atrás. También: monogramas al desactivar escudos o si fallan, y colores y escudo propios importados, rechazando un escudo `javascript:`.

Fuentes de demostración: el clip de prueba propio (`public/demo`, generado con ffmpeg) en WebM, MP4 y HLS, más una URL rota a propósito. Además, *Big Buck Bunny* (Blender Foundation, CC BY) como embed de YouTube y páginas oficiales (NFL+, DAZN, Movistar Plus+) como enlaces externos. Los resultados y estados de la demo son simulados y llevan la marca «Demo».

Lo que depende de cada proveedor:

- **Embeds:** que permitan incrustarse, y sus anuncios, registro o región. YouTube publica el estado por `postMessage` y ahí se confirma la reproducción. Con otros proveedores se muestra «Reproducción sin verificar».
- **Vídeo directo:** que el servidor permita CORS para HLS en navegadores sin HLS nativo (ahí se carga `hls.js` bajo demanda) y que el códec sea compatible con el navegador. En el Chromium de las pruebas se confirmaron WebM, MP4 (H.264) y HLS de demo. En otros navegadores depende de sus códecs.
- **Restricciones de región o acceso:** se informan como tales (HTTP 401, 403 o 451) y se ofrece otra fuente o el proveedor oficial. Una web estática no hace de VPN y no se usan proxies de terceros.

## Skills de Claude Code en este proyecto

- `frontend-design` (plugin oficial, `anthropic-plugin-directory`, versión 1.1.1): instalado con `claude plugin install frontend-design --scope local`. Queda activo en `.claude/settings.local.json` (local, no versionado). Se carga como skill al iniciar una nueva sesión o tras `/reload-plugins`.
- `webapp-testing`: copiada de `anthropics/skills` en `.claude/skills/webapp-testing`. La revisión está anotada en [`SOURCE.md`](.claude/skills/webapp-testing/SOURCE.md).

## Estructura

```
src/lib        catálogo, agrupación, URLs, horas, IndexedDB, router
src/components cabecera, destacado, galería de TVs, agenda, reproductor, balón 3D
src/pages      Home, MatchPage, CatalogPage
sw/            plantilla del service worker (la precache se genera en el build)
deploy/        .htaccess para Hostinger
tests/         Playwright y fixtures
```
