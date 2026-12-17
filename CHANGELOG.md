# Cambios

Dasharr sigue el [versionado semántico](https://semver.org/lang/es/): `MAYOR.MENOR.PARCHE`.
Mientras la versión empiece por `0.`, cada versión **menor** (0.**2**.0) trae funciones nuevas
y cada **parche** (0.2.**1**) solo corrige errores.

Cómo publicar una versión: `npm run version:set -- X.Y.Z`, commit, y etiqueta `vX.Y.Z`.
GitHub Actions comprueba que la etiqueta coincide con la versión, compila el instalador y
crea la Release con las notas de esta página.
También se puede lanzar a mano en Actions → Release → «Run workflow» indicando la versión
(sin la `v`): crea la etiqueta sobre master y publica igual.

## [Sin publicar]

## [0.10.2] - 2026-12-17

### Corregido
- Móvil: el diálogo de añadir película o serie ya no se corta.

## [0.10.1] - 2026-12-17

### Cambiado
- Android: Dasharr se actualiza desde dentro de la app. Descarga la versión nueva (con porcentaje), comprueba que
  está entera y firmada por Dasharr y abre el instalador de Android, que solo pide confirmar. La primera vez
  Android pide permitir que Dasharr instale apps.

### Corregido
- La versión de prueba ya no ofrece actualizar a una versión más vieja que la instalada.
- Móvil: las filas de temporada y episodio ya no cortan los botones de búsqueda.

## [0.10.0] - 2026-12-14

### Añadido
- Móvil: la biblioteca de Películas, Series y Anime se puede ver en lista (una fila por título con el fanart de
  fondo y el estado en etiquetas de color) o en cuadrícula de pósters. Se recuerda en cada dispositivo.

### Cambiado
- Móvil: ficha rediseñada, con el fanart arriba, el póster y el estado encima, y tarjetas para monitorizar, perfil,
  notas, archivo (calidad, idiomas, códecs, HDR y formatos personalizados) y sinopsis.
- Móvil: en la búsqueda manual cada release es una tarjeta con el título entero y un botón grande para descargar,
  y el orden se elige en un desplegable.

## [0.9.0] - 2026-12-03

### Añadido
- Radarr y Sonarr: nueva pestaña Cola en Actividad, con filtros (avisos, por importar, retrasados) y para quitar o
  bloquear varios elementos a la vez. En Gestionar, tareas programadas que puedes lanzar a mano y perfiles de
  release de Sonarr.
- qBittorrent: mover a otra carpeta, renombrar, poner y quitar etiquetas y fijar límites de velocidad, uno a uno o
  en bloque.
- Bazarr: sincronizar, borrar y subir subtítulos desde la página de Subtítulos.
- Seerr: editar una solicitud (perfil, carpeta, temporadas, servidor, idioma y etiquetas) y reportar una incidencia
  desde la ficha de una película o serie.
- Nueva página Servidor (Beszel) con el historial de CPU, memoria, disco y red, y los contenedores Docker.
- aMule (a través de Mularr) como servicio nuevo, con su propia página de Descargas.
- Menú contextual: clic derecho (o pulsación larga en el móvil) en listas y tarjetas con las acciones habituales.
- Ajustes: valores por defecto al añadir (carpeta, perfil, búsqueda, disponibilidad mínima y seguimiento), con
  series y anime por separado.

### Cambiado
- Al añadir una película o serie siempre se muestra el diálogo con las opciones, ya rellenas con tus valores por
  defecto.

### Corregido
- Gestionar → Etiquetas: borrar una etiqueta en uso la quita antes de las películas y series que la llevan, y si
  la usa un perfil o un indexador explica dónde quitarla.

## [0.8.0] - 2026-11-28

### Añadido
- Freeleech: al añadir una película o serie a Radarr/Sonarr ahora eliges la carpeta y el perfil de calidad.
- Cinta de monitorización sobre el póster, en la ficha y en los catálogos de Películas, Series y Anime: púlsala
  para monitorizar o dejar de monitorizar. Su color indica el estado: verde descargada, azul descargando, ámbar
  incompleta, rojo falta y gris sin archivos. Sin monitorizar se ve recogida hacia arriba.

### Cambiado
- La marca de «visto» en los pósters pasa de círculo a una esquina doblada, más discreta.
- Sincronización con Google más sencilla: al abrir Dasharr por primera vez te pregunta si quieres usar tu
  cuenta de Google y, si ya tenías la configuración guardada, la carga. En Android el inicio de sesión se hace
  dentro de la app, sin pasar por el navegador. Ya no hay que elegir ninguna contraseña.
- Un dispositivo sin nada configurado ya no sube su configuración vacía a la cuenta de Google: espera a la que
  guarde otro. Y el PC que venía de la copia con contraseña sube lo suyo en vez de traer una copia vacía.

### Corregido
- Ficha: pulsar Monitorizar ya no cierra la ventana.

## [0.7.1] - 2026-11-22

### Corregido
- Android: el inicio de sesión con Google (Ajustes → Sistema → Sincronización con Google) se quedaba esperando
  para siempre porque Android congela Dasharr mientras estás en el navegador. Ahora termina solo al volver a
  la app y, si aun así no lo detecta, puedes pegar la dirección `127.0.0.1` que muestra el navegador.

## [0.7.0] - 2026-11-21

### Añadido
- Bazarr → Proveedores: activa o desactiva los proveedores de subtítulos, edita sus usuarios, contraseñas y
  opciones, mira cuáles están bloqueados (y por qué y hasta cuándo) y desbloquéalos todos con un botón.
- Series: papelera en cada temporada de la ficha para borrar del disco todos sus capítulos, con opción de dejar de monitorizarla y de quitar de qBittorrent los torrents de esa temporada.
- Nuevo icono de Dasharr: en el instalador y la app de Windows, Dasharr Dev, el lanzador de Android y el
  logo junto al nombre en el menú.
- Campanita de errores junto al nombre de Dasharr (también en el menú del móvil): guarda los errores de la sesión (servicios que no responden y
  acciones que fallan, y también los avisos de salud de Radarr, Sonarr, Prowlarr y Bazarr, que antes salían
  en Inicio) y cada uno se puede marcar como leído para que no vuelva a salir hasta cerrar la
  app.
- Primera versión para Android: una APK que se instala en el móvil (Dasharr Dev sale con cada cambio en la
  versión de prueba). En Android las claves se guardan en la carpeta privada de la app y, al actualizar, la
  APK nueva se descarga en el navegador.
- Dasharr se adapta a pantallas de móvil: barra inferior con Inicio, Películas, Series y Descargas y el resto
  del menú en un panel lateral; Descargas en tarjetas, fichas y búsquedas a pantalla completa, Calendario en
  agenda (también el mes), pósters más pequeños y listas de Actividad y Solicitudes en dos líneas.
- Copia de la configuración en tu cuenta de Google (Ajustes → Sistema → Sincronización con Google): inicias sesión con Google,
  eliges una contraseña y los servicios, claves y preferencias quedan iguales en el PC y en el móvil. Se
  sincroniza sola mientras Dasharr está abierto, y las claves viajan cifradas.

### Cambiado
- Al borrar una película o serie, «Borrar también los archivos» sale marcado por defecto.
- Dasharr Dev muestra un número de versión sencillo (por ejemplo «dev 233») en vez del commit.
- README nuevo, en inglés y en español, con capturas, funciones y enlace de descarga.

## [0.6.0] - 2026-11-21

### Cambiado
- Las versiones publicadas se preparan para ir firmadas con el certificado gratuito de SignPath Foundation,
  para que Windows deje de avisar de «Editor desconocido». Dasharr pasa a tener licencia MIT.
- Inicio: las tarjetas de los servicios son más compactas (una fila con logo, nombre, estado y versión).
- Inicio: la sección Servidor (Beszel) es más compacta, y en Ajustes → Servicios → Beszel se elige qué datos de cada servidor se ven.

### Añadido
- Descargas: pulsa la cabecera de una columna para ordenar (otra vez para invertir) y elige qué columnas ver con el botón «Columnas» (ratio, subido, semillas/pares, categoría, tracker, añadido, completado…). Se recuerdan las dos cosas.
- Dasharr Dev: cada cambio de la rama dev se publica solo como versión de prueba, que se instala
  aparte de Dasharr (copia su configuración la primera vez) y se actualiza sola en unos minutos.
- Beszel: nuevo servicio en Ajustes (correo y contraseña de Beszel, o una API key en Beszel 0.21+). Inicio muestra cada servidor con CPU, memoria, disco, temperatura, tiempo encendido, carga, red, swap, discos extra y sensores.

### Corregido
- Abrir una versión anterior después de haber usado una más nueva (por ejemplo, con Beszel
  configurado) ya no hace desaparecer todos los servicios de Ajustes, y guardar en esa versión
  tampoco borra los servicios que no conoce.

## [0.5.0] - 2026-11-18

### Cambiado
- Seed mínimo por tracker: ahora se pone en horas al editar cada indexador (Indexadores → editar), y se guarda en Prowlarr, que lo pasa a Radarr y Sonarr. Duplicados lo usa para avisar del H&R; desaparece la sección de Ajustes.

### Añadido
- Las valoraciones llevan el icono de cada web (FilmAffinity, Letterboxd, IMDb, TMDb, Rotten Tomatoes, Metacritic, Trakt, TVDB) en los pósters, en las fichas y en Ajustes → Notas, en vez de las abreviaturas.
- Nota de Letterboxd (sobre 5) en las películas: en las portadas («LB»), en la ficha con enlace a Letterboxd y como orden «Nota Letterboxd». Se puede ocultar en Ajustes → Valoraciones.
- Trackers: al mandar un freeleech a qBittorrent, la película o serie se añade también a Radarr o Sonarr (con la carpeta y el perfil de Ajustes, sin buscar) y el torrent va con su categoría para que lo importen al terminar.
- Las fichas de película y serie llevan de fondo la imagen (fanart) de esa película o serie, difuminada para que se lea bien en tema claro y oscuro. La sinopsis va en el color de texto principal (blanco en oscuro) para leerse sobre cualquier fondo.

## [0.4.0] - 2026-11-14

### Añadido
- Al borrar una película o serie (desde su ficha o en lote) puedes quitar también sus torrents de qBittorrent con lo descargado. El diálogo enseña cada torrent con su tracker, tiempo sembrado, ratio (R), semillas (S), leechers (L) y tamaño, y puedes elegirlos uno a uno o marcar «quitar todos»; Dasharr los encuentra en el historial de Radarr/Sonarr y recuerda si dejaste la casilla marcada.
- Trackers: nueva lista «Freeleech y doble subida» con los torrents de tus trackers UNIT3D que ahora no cuentan como bajada o suben el doble. Va por tracker: pulsas la tarjeta de un tracker y debajo sale su lista (la tarjeta dice cuántos hay). Se filtra por tipo, se ordena por fecha, semillas o tamaño, y cada torrent se manda a qBittorrent con un botón.
- Nueva página «Duplicados» (en qBittorrent): encuentra las películas y series con varios torrents porque Radarr o Sonarr bajaron después una versión mejor (idioma, calidad o puntuación), marca cuál está en uso y cuáles sobran, y deja borrar los sobrantes con sus archivos. Enseña tracker, tamaño, ratio, tiempo sembrado, semillas/pares y avisa si alguno aún no ha cumplido el seed.
- Duplicados no rompe el cross-seed: si otro torrent siembra los mismos archivos, se quita solo el torrent y los datos se quedan.
- Duplicados enseña también los torrents «sin dueño»: completos en qBittorrent pero sin rastro en el historial de Radarr ni Sonarr.
- Ajustes → Contenido: días mínimos de siembra por tracker, para que el aviso de H&R no dependa de los límites de qBittorrent.
- Inicio avisa cuando hay torrents sobrantes y cuánto espacio liberarías.

## [0.3.1] - 2026-11-07

### Añadido
- Ajustes → Contenido → «Lo que has visto»: eliges cuál de los usuarios de Plex eres tú.
- Películas, Series y Anime marcan lo que ya has visto (✓ en el póster) y lo que has empezado (barra de progreso), con un filtro «Ya vistas / Empezadas / Sin ver».
- En la ficha de una película o serie, cuántas veces la has visto y cuándo fue la última; en las temporadas, qué episodios has visto. Los datos salen de Tracearr (2.6 o superior).

### Cambiado
- Ficha de película y serie reorganizada: las valoraciones (FilmAffinity, IMDb, TMDb, Rotten Tomatoes…) y los géneros pasan a la columna del póster, y los datos (estado, calidad, tamaño, duración, estrenos) quedan en una sola franja; la ficha cabe sin scroll en más pantallas. La serie muestra también si sigue en emisión y la duración de los episodios.

## [0.3.0] - 2026-11-07

### Añadido
- Seerr (sucesor de Overseerr/Jellyseerr) como servicio nuevo, con dirección local/externa y API key en Ajustes.
- Seerr → Solicitudes: pendientes, aprobadas, en proceso, disponibles y fallidas, con aprobar, rechazar, reintentar y borrar; filtro por tipo y por usuario.
- Seerr → Descubrir: buscar y explorar tendencias, populares y estrenos, y pedir películas o temporadas sueltas, en 4K, con perfil, carpeta y en nombre de otro usuario.
- Incidencias de Seerr (resolver, reabrir, comentar, borrar) y usuarios con sus cupos.
- Inicio enseña las solicitudes pendientes de Seerr para aprobarlas o rechazarlas de un vistazo.
- La ficha de cada película, serie o anime dice quién la pidió en Seerr, cuándo y qué temporadas.
- Radarr → Colecciones: todas las sagas con su póster y cuántas películas tienes de cada una; filtro por incompletas, completas o monitorizadas.
- En cada colección: qué películas tienes (descargadas o no), cuáles faltan y cuáles están excluidas; añadir una o todas las que faltan, monitorizar la colección para que Radarr las añada solo, y elegir perfil, carpeta, disponibilidad mínima y si busca al añadir.
- La ficha de una película enlaza con su colección.

### Cambiado
- Actividad (Historial y Bloqueadas): cada entrada ocupa una sola línea, más compacta.

## [0.2.1] - 2026-10-31

### Cambiado
- La gestión de Radarr y Sonarr (perfiles, formatos, etiquetas, carpetas, retrasos, listas y exclusiones) pasa a Ajustes → Servicios, dentro de cada servicio junto a su conexión. Los enlaces antiguos de «Gestión» redirigen a la nueva ubicación.
- Ajustes → Servicios tiene ahora una subpestaña por servicio, con su logo.

### Corregido
- La búsqueda manual de releases y de subtítulos vuelve a consultar siempre a los indexadores/proveedores, en lugar de enseñar resultados en caché.
- Al cerrar la búsqueda interactiva se descartan el filtro y las opciones, para que la siguiente empiece limpia.
- Se pueden descargar varias releases a la vez desde la búsqueda interactiva; antes, al lanzar una segunda se perdía el indicador de la primera.

## [0.2.0] - 2026-10-31

### Añadido
- Actualizaciones automáticas: Dasharr mira si hay versión nueva al abrirse y cada 6 horas, avisa y la instala sola tras 30 segundos (con «Instalar ahora» o «Más tarde»). Se puede desactivar en Ajustes → Sistema, donde también se ven las novedades de la versión nueva y se instala con un clic. El menú lateral muestra «Actualizar a vX» mientras haya una pendiente.
- Las portadas de Películas, Series y Anime muestran las notas activadas en Ajustes → Notas (FilmAffinity, IMDb, TMDb, Rotten Tomatoes, Metacritic, Trakt, TVDB) en un panel lateral, una por fila y alineadas.
- Ordenar la biblioteca por cualquiera de esas notas, de mayor a menor; lo que aún no tiene nota va al final.
- El orden elegido se recuerda entre sesiones y al cambiar de pestaña: biblioteca de Películas, de Series y de Anime (cada una el suyo), resultados de la búsqueda de Prowlarr y la búsqueda interactiva de releases (una por Radarr y Sonarr). Si el guardado deja de ser válido (por ejemplo, una nota que ocultaste), se usa el orden por defecto.
- Radarr y Sonarr: nueva sección «Actividad» en el menú de cada uno con la lista de releases bloqueadas (blocklist): quitar una, varias seleccionadas o vaciarla entera, siempre con confirmación. En el historial de descargas de cada ficha, «Marcar como fallida» en las descargas enviadas para que la bloquee y busque otra.
- Radarr y Sonarr: nueva sección «Gestión» con los ajustes de biblioteca. Perfiles de calidad: crear (desde la plantilla del *arr), editar nombre, calidades permitidas y su orden de preferencia, si se mejora y hasta qué calidad, puntuación mínima y de corte, y la puntuación de cada formato personalizado; borrar. Formatos personalizados: lista con en cuántos perfiles puntúan, importar o editar como JSON (el de las guías TRaSH o el exportado de la web) y borrar. Etiquetas: crear, renombrar, borrar y ver dónde se usan. Carpetas raíz: añadir y quitar, con espacio libre y carpetas sin importar. Perfiles de retraso: crear, editar (protocolos, retrasos, preferido, etiquetas) y borrar.
- Etiquetas en las fichas de películas y series (se activan y desactivan con un clic) y filtro por etiqueta en la biblioteca.
- Edición masiva en Películas, Series y Anime: botón «Seleccionar» para elegir varias portadas (o todas las visibles con el filtro actual) y, a la vez, monitorizarlas o no, cambiar el perfil de calidad, añadir, quitar o sustituir etiquetas, cambiarlas de carpeta raíz moviendo los archivos (avisando antes) o borrarlas con o sin archivos.
- Gestión → Listas: las listas de importación de Radarr/Sonarr (Trakt, TMDb, watchlist de Plex…) para activarlas, desactivarlas, borrarlas o sincronizarlas ya. Gestión → Exclusiones: lo que las listas no deben volver a añadir, con filtro y botón para quitar cada una.
- Al borrar una película o serie (en su ficha o varias a la vez) se puede marcar «Añadir a las exclusiones» para que las listas no la vuelvan a añadir.
- Fichas de película: botones para actualizar la información, reescanear la carpeta y renombrar el archivo (con vista previa), y borrar solo el archivo (con confirmación), como ya tenían las series.
- Indexadores (Prowlarr) en pestañas. Indexadores: añadir uno nuevo eligiéndolo de la lista de Prowlarr y rellenando su formulario (los campos que pide cada indexador, con opciones avanzadas aparte), probarlo antes de guardar, editarlo y borrarlo; si Prowlarr lo rechaza se ve el motivo. Estadísticas: búsquedas, RSS, descargas, fallos y tiempo de respuesta de cada indexador, con totales. Historial: búsquedas, descargas, RSS e inicios de sesión, filtrable y por páginas. Aplicaciones: a qué Radarr/Sonarr manda los indexadores y botón para sincronizarlos ya.
- Radarr y Sonarr → Actividad → Historial: el historial de descargas de todo el servicio (enviadas, importadas, fallidas, borradas, renombradas), por páginas y filtrable por tipo, con «Marcar como fallida» en las enviadas. Es distinto del Historial de Plex/Tracearr, que sigue mostrando lo que se ha visto.

### Corregido
- Las versiones publicadas a mano desde Actions ya no se muestran como compilación de prueba («· dev abc1234»).

## [0.1.0] - 2026-10-31

### Añadido
- Ajustes → Notas: elige qué notas se muestran (FilmAffinity, IMDb, TMDb, Rotten Tomatoes, Metacritic, Trakt, TVDB). Si se quita FilmAffinity, deja de consultarse.
- Las fichas muestran también las notas que traen Radarr (IMDb, TMDb, Rotten Tomatoes, Metacritic, Trakt) y Sonarr (TVDB), junto a la de FilmAffinity.
- Inicio con el estado de cada servicio, descargas activas y próximos estrenos.
- Películas (Radarr) y Series (Sonarr): biblioteca, fichas, añadir, buscar, monitorizar, borrar y cola.
- Anime separado de Series: sección propia en el menú según el tipo de serie de Sonarr. Al buscar, lo que parece anime se marca y se añade ya como anime con su carpeta y perfil (elegibles en Ajustes). El tipo se puede cambiar desde la ficha.
- Búsqueda manual de releases en películas, temporadas y episodios, eligiendo cuál descargar. Cada temporada y episodio muestra las dos búsquedas con los iconos de Radarr/Sonarr (lupa = automática, persona = manual), y al añadir se puede elegir no buscar, búsqueda automática o manual.
- Resultados de la búsqueda manual: se ordenan pulsando cualquier columna (título, indexador, calidad, tamaño, semillas, antigüedad, puntuación) y se filtran por palabras (`-palabra` excluye).
- Los episodios de cada temporada se listan del más reciente al más antiguo, como en Sonarr.
- Lista de episodios más limpia: el número del episodio coloreado (verde descargado, borde rojo falta, gris sin emitir) y el marcador de Sonarr/Radarr para monitorizado (relleno) o no (vacío).
- Subtítulos en la búsqueda manual: cada release muestra los idiomas de subtítulos que indica su título (Multi-Subs, [ESP], [ENG][SPA-LA]…) y, en las de Nyaa, los que dice la página del torrent (descripción, MediaInfo o archivos de subtítulos). El español se resalta en verde. Entiende los formatos de los grupos más populares (SubsPlease, Erai-raws, ToonsHub, VARYG, Judas, Yameii, EMBER, ASW, DKB, AnoZu, Rapta, Tsundere-Raws…) y marca VOSTFR como francés.
- Importación manual desde la cola de Sonarr/Radarr, asociando cada archivo a su serie/episodio o película, con hardlink.
- Películas y Series: pestaña «Buscadas» con lo que falta y lo que puede mejorar de calidad, con búsqueda de todo de una vez (en Series y Anime, solo los de su sección).
- Fichas de película y serie: historial de descargas de Radarr/Sonarr (enviada, importada, fallida, borrada…) y botón «Editar» para cambiar el perfil de calidad y la carpeta (moviendo los archivos). En películas, también la disponibilidad mínima; en series, qué episodios se monitorizan.
- Series: monitorizar o dejar de monitorizar una temporada entera de un clic, ver la calidad y el tamaño del archivo de cada episodio y borrarlo, y botones para actualizar, reescanear la carpeta y renombrar (con vista previa).
- Descargas (qBittorrent): control de torrents, añadir por enlace o archivo y aviso de Windows al terminar.
- Buscar en los indexadores de Prowlarr y enviar a qBittorrent.
- Descargas: ficha de cada torrent (pulsa su nombre) con datos generales, archivos para elegir cuáles bajar y con qué prioridad, trackers y pares. Cambiar la categoría y limitar la velocidad de uno o de varios seleccionados a la vez.
- Indexadores (Prowlarr): nueva sección con el estado de cada indexador (funciona, falla, en pausa por fallos), activar o desactivar y probar uno o todos, con el motivo si falla.
- Subtítulos (Bazarr): búsqueda manual que lista los subtítulos de cada proveedor con su puntuación para elegir cuál bajar, e historial de lo descargado.
- Inicio: avisos de salud de Radarr, Sonarr, Prowlarr y Bazarr (lo que cada uno enseña en System → Status), también en Indexadores para Prowlarr.
- Subtítulos que faltan (Bazarr) y búsqueda por idioma.
- Trackers: ratio, subido, bajado, buffer, seed, bonus y H&R de los trackers UNIT3D que tienes en Prowlarr, sin meter claves nuevas.
- Calendario semanal y mensual de estrenos y emisiones.
- Plex: inicio de sesión con tu cuenta (sin copiar tokens), «Reproduciendo ahora» y «Añadido recientemente» en Inicio, página Plex con estado del servidor, escaneo de bibliotecas, papelera y mantenimiento, detener reproducciones (Plex Pass), y en cada ficha si ya está en Plex, si está vista, «Abrir en Plex» y actualizar metadatos. Aviso de Windows cuando alguien empieza a ver algo.
- Ajustes con dirección local y externa por servicio y cambio automático entre ellas; importación de configuración desde archivo.
- Registro de errores y eventos con visor en la app (sin API keys ni contraseñas).
- Versión visible en la barra lateral.
- Actualización automática: aviso al abrir la app y botón en Ajustes; el instalador se verifica con SHA-256.
- Nota de FilmAffinity en las fichas (al momento, con enlace) y sobre los pósters de Películas y Series (se va rellenando poco a poco y se guarda una semana).
- Script `scripts/dasharr-dev.bat` para probar cambios en modo desarrollo sin reinstalar.
- Cola de Sonarr/Radarr: quitar una descarga (y opcionalmente bloquear la release) y "Descargar ya" para las retrasadas.
- La importación manual avisa de si termina bien o falla, en vez de solo "iniciada".
- Descargas: se muestra el motivo de un torrent en error (qBittorrent 5.3+).
- Espacio en disco del servidor siempre visible arriba a la derecha (según Radarr, Sonarr y qBittorrent); al pulsarlo se ven todos los discos, en amarillo o rojo cuando se llenan.
- Tracearr como servicio nuevo: en la ficha de una película se ve quién la ha visto, cuándo y hasta dónde; en la de una serie, quién la sigue y, en cada episodio, quién lo ha visto y cuándo.
- Menú Historial: lo que se está viendo ahora y el historial de reproducciones de Tracearr, con filtro por usuario, por películas o episodios y por vistas completas.
- Calendario con la imagen de cada película o serie de fondo en su barra (el fanart, o el póster si no hay), para reconocerlas de un vistazo.
- Calendario: la semana se puede ver como Agenda, Pósters o Por día.
- Películas: próximos estrenos en cines y en digital según el país elegido.
- Inicio: botón en cada tarjeta para abrir la web del servicio en el navegador.
- Trackers: icono en la esquina de cada tarjeta para abrir la web del tracker.
- Avatares de Plex de cada usuario en el historial y en las fichas.

### Cambiado
- Ajustes se divide en pestañas: Servicios, Contenido, Aspecto, Notificaciones, Sistema y Registro. El Registro deja de tener entrada propia en el menú lateral y pasa a ser una pestaña de Ajustes.
- El menú lateral se agrupa por servicio (Radarr, Sonarr, qBittorrent, Prowlarr, Bazarr, Plex), con su logo.
  Cada grupo se puede plegar y Dasharr recuerda cuáles has plegado.
- Rediseño: cada sección toma el color de su servicio, con tipografía propia. Anime usa un icono de puerta torii.
- Descargas: se quita la tarjeta de espacio libre, que ya se ve en la parte de arriba.

### Corregido
- Notas de FilmAffinity: se adapta la lectura a la nueva página de búsqueda de FilmAffinity, se detecta su aviso de "demasiadas consultas" y se descarta la caché anterior, que había guardado todo como "sin nota".
- qBittorrent 5.x: se acepta la cookie de sesión `QBT_SID_<puerto>` y el acceso sin sesión.
- Las API keys se guardan sin espacios ni saltos de línea al pegarlas.
- Los pósters de las fichas mantienen su proporción en vez de estirarse y recortarse.
- Un 401 del proxy inverso se distingue de una API key incorrecta, y el error dice dónde copiar la clave correcta (en Bazarr, la de Settings → General → Security).
- Si el servicio responde una página web en vez de la API, se avisa de que falta la base URL.
- El usuario y la contraseña del proxy solo se envían a la dirección externa.
- qBittorrent 5.2+: API key opcional en lugar de usuario y contraseña.
- Al descargar una release caducada se pide repetir la búsqueda.
- Buscar (Prowlarr): sin enlace magnet, Dasharr descarga el .torrent y se lo entrega a qBittorrent, en vez de pasarle un enlace de Prowlarr que no podía abrir desde fuera de casa.
- Añadir un torrent que qBittorrent rechaza ya no aparece como "enviado".
- Mensajes claros cuando el indexador no entrega una release y cuando Bazarr no encuentra el elemento o no puede guardar el subtítulo.
