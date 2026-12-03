# Referencia de APIs de los servicios *arr

Guía para quien programe Dasharr. Sale de leer el código fuente oficial de cada servicio
(clonado el 2026-10-29), no de la documentación web, así que cada punto indica dónde mirar.

| Servicio | Repositorio | Commit estudiado | Versión estable que usan los usuarios |
|---|---|---|---|
| Radarr | `Radarr/Radarr` (rama `develop`) | `c0a0be6` | 6.x, API v3 |
| Sonarr | `Sonarr/Sonarr` (rama `develop`, ya es v5) | `58fe696` | 4.x, API v3 |
| Prowlarr | `Prowlarr/Prowlarr` (rama `develop`) | `23b38d7` | 2.x, API v1 |
| Bazarr | `morpheus65535/bazarr` (rama `master`) | `bfe4593` | 1.5.x |
| qBittorrent | `qbittorrent/qBittorrent` (rama `master`) | `f6cf56c` | 5.1 / 5.2 (5.3 en desarrollo), WebAPI 2.11–2.17 |
| Tracearr | `connorgallopo/Tracearr` (rama `main`) | `1a5fde8` | 3.1.x, API pública v2 (desde 2.0.0) |
| UNIT3D (trackers) | `HDInnovations/UNIT3D` (rama `master`) | `8b88f4c` | Cada tracker usa su versión (o un fork) |
| Definiciones de Prowlarr | `Prowlarr/Indexers` (`definitions/v11`) | `HEAD` del 2026-10-29 | — |

Para repetir el estudio: `git clone --depth 1 https://github.com/<repo>.git`.

---

## 1. Autenticación

### Radarr, Sonarr y Prowlarr

`src/*.Http/Authentication/ApiKeyAuthenticationHandler.cs` y `AuthenticationBuilderExtensions.cs`.
La API key se acepta en este orden:

1. Parámetro de consulta `?apikey=...`
2. Cabecera `X-Api-Key` (las cabeceras HTTP no distinguen mayúsculas)
3. `Authorization: Bearer <apikey>`

La autenticación de la interfaz web (Forms, Basic, External, y ahora también OIDC en Radarr) no
afecta a la API: la API key siempre funciona. Dasharr usa la cabecera `X-Api-Key`, que es lo
correcto, y así la clave no queda en los registros de acceso del proxy.

`GET /ping` responde sin autenticación (Dasharr lo usa para detectar si la dirección responde).
`GET /api` devuelve `{ "current": "v3", "deprecated": [] }` y sirve para saber qué versión de API
habla el servidor.

### Bazarr

`bazarr/api/utils.py`, función `authenticate`. Compara **literalmente** la clave de
`settings.auth.apikey` con, por este orden: `?apikey=`, campo de formulario `apikey` y cabecera
`X-API-KEY`. Si ninguna coincide responde `401` sin cabecera `WWW-Authenticate`.

- La autenticación de la interfaz (`basic` o `form`, en `app/ui.py`, `check_login`) **no** se aplica
  a `/api/...`. Solo cuenta la API key.
- Por tanto, un 401 de Bazarr solo puede significar dos cosas: la clave guardada no es la de Bazarr,
  o hay un proxy inverso delante que contesta 401 (Authelia, Authentik…) sin `WWW-Authenticate: Basic`.
- **Trampa habitual:** en Bazarr, *Settings → Sonarr* y *Settings → Radarr* también muestran campos
  "API Key", pero son las claves de Sonarr/Radarr. La de Bazarr está en *Settings → General →
  Security → API Key*.
- **Base URL:** Bazarr monta la API en `<base_url>/api` (`app/server.py`). Si Bazarr tiene base URL
  (p. ej. `/bazarr`) y en Dasharr falta, cualquier ruta inexistente hace `302` a la base URL
  (`app/app.py`, `page_not_found`) y llega el HTML de la interfaz con código 200, no un 401. Si se
  recibe HTML en lugar de JSON, hay que avisar de que falta la base URL.

### qBittorrent

`src/webui/webapplication.cpp`, `processRequest`, `cookieSessionInitialize` y `apiKeySessionInitialize`.

**Sesión con cookie (todas las versiones):**

- `POST /api/v2/auth/login` con formulario `username`, `password`. Devuelve `Ok.` y una cookie.
- La cookie se llama `SID` hasta 4.x y `QBT_SID_<puerto>` desde 5.x (`SESSION_COOKIE_NAME_PREFIX`).
- Con la protección CSRF activa (por defecto), las peticiones deben llevar `Referer` u `Origin` del
  mismo origen que el host al que se llama; si no, `401`. Dasharr manda `Referer: <base>`.
- Desde WebAPI 2.14 (qBittorrent 5.2) un login incorrecto da `401` en vez de `Fails.`.
- Sin sesión válida la API responde `403` (Dasharr re-hace login al ver 403, correcto).
- Si la IP está en la lista blanca de subredes o es localhost con "omitir autenticación local", no
  hace falta login (`isAuthNeeded`).

**API key (qBittorrent 5.2 o superior, WebAPI ≥ 2.14.1):**

- Cabecera `X-API-Key: <clave>` o `Authorization: Bearer <clave>`.
- Con API key **no hay login, ni cookie, ni comprobación CSRF**, y las rutas `auth/*` dan `403`.
- La clave se genera en la interfaz web (*Opciones → WebUI*) o con `POST /api/v2/app/rotateAPIKey`.
- Es la opción más robusta para Dasharr; conviene soportarla además de usuario/contraseña.

**Conflicto con la autenticación Basic del proxy (qBittorrent ≥ 5.2, WebAPI 2.15):**

qBittorrent ahora acepta usuario/contraseña de la WebUI por `Authorization: Basic`. Si no hay cookie
válida y llega una cabecera Basic, la valida como credenciales **de qBittorrent** y responde `401` si
no coinciden. Si Dasharr manda la Basic del proxy inverso y el proxy la reenvía (nginx lo hace por
defecto), `auth/login` falla con 401 aunque usuario y contraseña sean correctos. Soluciones: usar la
API key de qBittorrent (va en `X-API-Key`, no choca con la Basic del proxy), o que el proxy quite la
cabecera `Authorization` antes de reenviar.

---

## 2. Búsqueda manual y descarga de una release (Radarr / Sonarr)

`Radarr.Api.V3/Indexers/ReleaseController.cs`, `Sonarr.Api.V3/Indexers/ReleaseController.cs`.

- Buscar: `GET /api/v3/release?movieId=<id>` (Radarr) o
  `GET /api/v3/release?episodeId=<id>` / `?seriesId=<id>&seasonNumber=<n>` (Sonarr).
  Es una búsqueda real en los indexadores: puede tardar 10–60 s, conviene un timeout largo.
- Cada resultado trae `rejected`, `rejections[]`, `downloadAllowed`, `quality`, `customFormatScore`,
  `seeders`, `size`, `indexer`, `guid`, `indexerId`.
- Descargar: `POST /api/v3/release` con JSON `{ "guid": "...", "indexerId": N }`.
  - El servidor guarda los resultados en caché **30 minutos** con clave `indexerId_guid`. Pasado ese
    tiempo responde `404 "Couldn't find requested release in cache, try searching again"`: hay que
    volver a buscar.
  - `409` = el indexador no devolvió el archivo ("Getting release from indexer failed").
  - Opcional `downloadClientId` para forzar un cliente de descarga concreto.
  - Para descargar algo rechazado por perfil no hace falta nada más; `shouldOverride: true` solo sirve
    para cambiar película/calidad/idiomas detectados (Radarr exige `movieId`, `quality`, `languages`).

## 3. Cola y reintentos

`*/Queue/QueueController.cs`, `QueueActionController.cs`.

- `GET /api/v3/queue?page=1&pageSize=50&includeMovie=true` (Radarr) o
  `&includeSeries=true&includeEpisode=true` (Sonarr). Respuesta paginada: `{ records, totalRecords }`.
- `trackedDownloadState`: `downloading`, `importBlocked`, `importPending`, `importing`, `imported`,
  `failedPending`, `failed`, `ignored`. `trackedDownloadStatus`: `ok`, `warning`, `error`.
  Los motivos están en `statusMessages[].messages[]`.
- Quitar: `DELETE /api/v3/queue/{id}?removeFromClient=true&blocklist=false&skipRedownload=false`.
  Varios: `DELETE /api/v3/queue/bulk` con `{ "ids": [...] }`.
- Descargar ya un elemento retrasado: `POST /api/v3/queue/grab/{id}`.

## 4. Importación manual y hardlinks

`*/ManualImport/ManualImportController.cs`, `NzbDrone.Core/MediaFiles/*Import/Manual/ManualImportService.cs`,
`ImportApproved*.cs`, `MovieFileMovingService.cs` / `EpisodeFileMovingService.cs`.

1. Listar archivos: `GET /api/v3/manualimport?downloadId=<hash>&filterExistingFiles=true`
   (Sonarr acepta además `seriesId`, `seasonNumber`; también vale `folder=<ruta>`).
2. Importar: `POST /api/v3/command` con
   ```json
   { "name": "ManualImport", "importMode": "auto|move|copy",
     "files": [{ "path": "...", "downloadId": "...", "movieId": 1,
                 "quality": {...}, "languages": [...], "releaseGroup": "...", "indexerFlags": 0 }] }
   ```
   En Sonarr cada archivo lleva `seriesId`, `episodeIds[]`, `releaseType` en lugar de `movieId`.
   El comando es asíncrono: seguirlo con `GET /api/v3/command/{id}`.

Qué hace cada `importMode` (`ImportApprovedMovie.Import`):

| Modo | Resultado |
|---|---|
| `copy` | Copia. Si *Settings → Media Management → Use Hardlinks instead of Copy* está activo (por defecto sí, `CopyUsingHardlinks`), crea un **hardlink** y si no puede (distinto disco/volumen) copia. El torrent sigue sembrando. |
| `move` | Mueve el archivo. El torrent deja de poder sembrar. |
| `auto` | Si el archivo pertenece a una descarga conocida, copia mientras el cliente no permita mover (en qBittorrent, mientras no haya terminado de sembrar) y mueve después. **Si falta `downloadId`, `auto` mueve.** |

Conclusión para Dasharr: mandar siempre `downloadId` en cada archivo y usar `copy` por defecto para
torrents. El hardlink solo es posible si la carpeta de descargas y la biblioteca están en el mismo
volumen (en Windows, la misma letra de unidad NTFS; en Docker, el mismo montaje).

## 5. Prowlarr

`Prowlarr.Api.V1/Search/SearchController.cs`, `NzbDrone.Core/Download/DownloadMappingService.cs`.

- Buscar: `GET /api/v1/search?query=...&type=search&indexerIds=1&indexerIds=2&categories=2000&limit=100`.
  `type` puede ser `search`, `tvsearch`, `movie`, `music`, `book`.
- Enviar al cliente configurado **en Prowlarr**: `POST /api/v1/search` con `{ "guid", "indexerId" }`
  (caché de 30 min, mismos 404/409 que Radarr). Varios: `POST /api/v1/search/bulk`.
- `downloadUrl` de cada resultado es un enlace al propio Prowlarr
  (`<url desde la que se llamó>/<id>/download?apikey=...&link=...`). Se construye con la URL que usó
  Dasharr, así que si Dasharr va por la dirección externa, qBittorrent tendrá que descargar desde el
  dominio externo (y fallará si hay Basic auth en el proxy). Para mandar a qBittorrent desde Dasharr:
  - `magnetUrl` si existe: pasarlo tal cual a `torrents/add` (`urls=`).
  - Si no: que Dasharr descargue el `.torrent` con su propio cliente autenticado y lo suba a
    `torrents/add` como archivo (multipart `torrents`), o usar el `POST /api/v1/search` de arriba.
- El `downloadUrl` lleva la API key de Prowlarr: no registrarlo en logs.

## 6. Bazarr

`bazarr/api/**`. Todas las rutas cuelgan de `<base_url>/api/`.

| Para qué | Petición |
|---|---|
| Estado / probar conexión | `GET /api/system/status` |
| Subtítulos que faltan | `GET /api/movies/wanted?start=0&length=-1`, `GET /api/episodes/wanted?start=0&length=-1` → `{ data, total }` |
| Buscar y descargar un idioma | `PATCH /api/movies/subtitles?radarrid=&language=&forced=&hi=` · `PATCH /api/episodes/subtitles?seriesid=&episodeid=&language=&forced=&hi=` (`forced`/`hi` como texto `"true"`/`"false"`). `204` = descargado; `404` si no existe; `409` permisos o mapeo de rutas. |
| Lanzar búsqueda de todo lo que falta | `POST /api/system/tasks?taskid=wanted_search_missing_subtitles_movies` y `..._series` |
| Subtítulos de cada película / episodio | `GET /api/movies?start=0&length=-1` (cada película trae `subtitles`), `GET /api/series?start=0&length=-1` y `GET /api/episodes?seriesid[]=<id>`. Cada subtítulo: `{ name, code2, code3, path, forced, hi, file_size, embedded_track_id, id }`; `path` es `null` si va incrustado en el vídeo. `path` ya viene con el mapeo de rutas aplicado. |
| Idiomas conocidos | `GET /api/system/languages` → lista `[{ name, code2, code3, enabled }]` (sin envoltorio); `enabled` = activado en los ajustes de Bazarr |
| Sincronizar un subtítulo con el vídeo | `PATCH /api/subtitles?action=sync&language=<code2>&path=<ruta del .srt>&type=movie\|episode&id=<radarrId\|sonarrEpisodeId>&forced=&hi=` con `"True"`/`"False"` (la comparación es exacta, con mayúscula inicial). Opcionales: `reference`, `max_offset_seconds`, `no_fix_framerate`, `gss`, `quality_*`. `204` ok; `404` no conoce el elemento; `409` no puede editar el archivo; `500` el archivo no existe (mapeo de rutas); `501` falta `path`. Tarda lo que ffsubsync (minutos). Mismo endpoint, otras `action`: `translate`, `extract` y los arreglos (mods) del subtítulo, que solo valen para `.srt`. |
| Borrar un subtítulo (del disco) | `DELETE /api/movies/subtitles?radarrid=&language=&forced=&hi=&path=` · `DELETE /api/episodes/subtitles?seriesid=&episodeid=&language=&forced=&hi=&path=`. Solo borra si `path` está en la base de datos de Bazarr para ese elemento. `204` ok; `404` elemento desconocido; `500` no encontrado o sin permiso. |
| Subir un subtítulo | `POST /api/movies/subtitles` multipart con `radarrid`, `language` (code2), `forced`, `hi`, `file` · `POST /api/episodes/subtitles` con `seriesid`, `episodeid`, `language`, `forced`, `hi`, `file`. **`forced` y `hi` deben ser exactamente `"true"` en minúscula** para activarse (cualquier otro texto, incluido `"True"`, se toma como falso). Extensiones válidas: `.srt .sub .smi .txt .ssa .ass .mpl .vtt` (otra → `500`). `204` ok; `404` elemento desconocido; `500` el vídeo no existe (mapeo de rutas); `409` no puede guardar. |
| Historial | `GET /api/movies/history`, `GET /api/episodes/history` |

Los parámetros se leen de JSON o de la consulta/formulario indistintamente (flask-restx,
`location=('json','values')`). La documentación Swagger del propio servidor está en `<base_url>/api/`.

## 7. qBittorrent: cambios de API que afectan a Dasharr

`WebAPI_Changelog.md` del repositorio.

- 5.0 (WebAPI 2.11): `torrents/pause|resume` pasan a `torrents/stop|start`; estados `pausedDL/UP`
  pasan a `stoppedDL/UP`. Dasharr ya prueba los dos nombres.
- 2.14 (5.2): `torrents/add` responde JSON con `success_count`, `failure_count`, `added_torrent_ids`;
  `202` si queda pendiente, `409` si todo falla. Antes respondía `Ok.`/`Fails.`.
- 2.14.1 / 2.15 (5.2): API key y credenciales por Basic (ver sección 1).
- 2.16 (5.3, aún sin publicar): `torrents/add` ya no acepta `skip_checking`; ahora es `seedMode`.
- 2.17 (5.3): `torrents/info` y `sync/maindata` incluyen `error` con el motivo de un torrent en error.
- Versión de la API: `GET /api/v2/app/webapiVersion`.

## 8. Lo que viene: Sonarr v5

La rama principal de Sonarr ya es v5 (`Sonarr.Api.V5`), y su `GET /api` devuelve
`{ "current": "v5", "deprecated": ["v3"] }`. La API v3 sigue existiendo en v5, así que Dasharr
seguirá funcionando, pero conviene leer `GET /api` al conectar y avisar en el registro si `v3` aparece
como obsoleta.

## 9. Tracearr: quién ha visto qué

Tracearr vigila Plex, Jellyfin y Emby y guarda cada reproducción. Dasharr lo usa para enseñar en
las fichas quién ha visto una película o cada episodio, y para el menú Historial.
Código: `apps/server/src/routes/publicV2/` (rutas) y `services/library/mediaDetailService.ts`
(consultas). La especificación OpenAPI está en `GET /api/v2/public/docs` (con la API key).

### Autenticación

- Solo existe una forma: `Authorization: Bearer trr_pub_<...>` (`plugins/auth.ts`,
  `authenticatePublicApi`). Sin el prefijo `trr_pub_` responde 401 `Invalid API key format`.
- La clave se genera en Tracearr → Settings → Data & API → API. Regenerarla invalida la anterior.
- Al ocupar la cabecera `Authorization`, **no puede convivir con Basic auth de un proxy inverso**.
  Dasharr no envía usuario/contraseña de proxy a Tracearr; el proxy debe dejar pasar `/api/v2/public`.
- Límite de peticiones por clave y minuto, configurable en la misma pantalla (429 al pasarlo).
- `GET /health` no pide clave: Dasharr lo usa para decidir entre dirección local y externa.
- Puerto por defecto: 3000.

### Rutas que usa Dasharr (prefijo `/api/v2/public`)

| Ruta | Para qué |
|---|---|
| `GET /servers` | Probar la conexión: `tracearr_version` es la versión. |
| `GET /media/{ref}/history?pageSize=100&cursor=` | Reproducciones de una película, o de **toda** una serie (temporadas y episodios). |
| `GET /history?user_id=&media_type=movie\|episode&watched=true&cursor=` | Historial general del menú Historial. |
| `GET /streams` | Lo que se está viendo ahora (`state`: `playing`/`paused`, `progress_ms`). |
| `GET /users` | Personas, para el filtro por usuario y para elegir quién eres tú (`identity_name` o `username`). |
| `GET /watched-media` | Lo que ha visto una persona, para marcar el catálogo (ver abajo). |

`{ref}` puede ser un uuid de Tracearr o una referencia por proveedor `tipo:proveedor:id`
(`services/library/mediaRef.ts`), con tipo `movie`, `show` o `episode` y proveedor `tmdb`, `tvdb`
o `imdb`. Ejemplos: `movie:tmdb:603`, `show:tvdb:81189`, `movie:imdb:tt0133093`. Si Tracearr no
tiene ese ID responde 404, así que Dasharr prueba en orden: películas TMDB → IMDb; series TVDB →
TMDB → IMDb. Los IDs salen de lo que el servidor multimedia sabe del título, así que una serie sin
TVDB en Plex solo se encuentra por los otros.

### Formato

- Listas con cursor: `{ data: [...], meta: { nextCursor, pageSize } }`. `pageSize` máximo 100
  (`/watched-media` hasta 1000). Se pide la siguiente página con `cursor=<nextCursor>` hasta que sea `null`.
- Cada elemento de historial es una **reproducción** (una "cadena": pausar y reanudar en un día cuenta
  como una sola), con: `started_at`, `stopped_at`, `duration_ms` (tiempo visto), `percent_complete`,
  `watched` (Tracearr la da por vista según el umbral de Settings → API), `media_type`, `media_title`,
  `show_title`, `season_number`, `episode_number`, `device`, `player`, `product`, `platform`,
  `is_transcode`, `server_name`, `tmdb_id`/`tvdb_id`/`imdb_id`, y `user` (`id` = persona,
  `server_user_id` = cuenta en un servidor, `username`, `avatar_url`).
- En una serie, `media_title` es el título del episodio y `show_title` el de la serie.
- `poster_url` y `user.avatar_url` apuntan a `/api/v1/images/proxy?server=…&url=…`, que **no pide
  clave**. Dasharr los carga con `dasharr-img://tracearr/...`; por eso `ServiceClient::bytes` separa
  la consulta (`?…`) de la ruta.
- `/media/{ref}/watchers` da un resumen por cuenta (reproducciones, tiempo, última vez). Dasharr no lo usa.

### Lo que has visto tú (`/watched-media`, Tracearr 2.6+)

`GET /watched-media?media_type=movie|show|episode&user_id=<persona>&min_state=partial&pageSize=1000`
da el conjunto de títulos que esa persona ha visto (`watched_state: "watched"`) o empezado (`"partial"`).
Lo que no ha visto nunca **no aparece**. Dasharr lo cruza por TMDB/TVDB/IMDb con Radarr y Sonarr para
marcar los pósters (`src/hooks/useMyWatched.ts`). La persona se elige en Ajustes → Contenido entre las de
`/users` (pref `watchUserId`).

- Películas: `tmdb_id`/`imdb_id`. Vista = alguna reproducción pasó el umbral de Tracearr (85 % por defecto).
- Series (`show`): `episodes_watched` / `episode_count` (episodios que hay en el servidor, no en Sonarr).
  Vista = todos los episodios del servidor vistos.
- Episodios: la serie va en `show_tvdb_id`/`show_tmdb_id`/`show_imdb_id` (`tvdb_id` es el del episodio) y el
  número en `season_number`/`episode_number`. Solo se piden al abrir una ficha.
- Hasta 1000 filas por página; hay que seguir `meta.nextCursor` hasta `null` (una página puede venir corta).
  Tracearr guarda el resultado 60 s por combinación de filtros.
- Tracearr anterior a 2.6 responde 404: Ajustes avisa de que hay que actualizarlo.
- La API v1 (`/api/v1/public`, paginación por páginas) sigue existiendo, pero v2 la sustituye.
## 10. Plex

Documentación oficial desde 2025 en `developer.plex.tv` (Plex Media Server) y el foro de desarrolladores
(`forums.plex.tv/c/113`). Dasharr habla con el servidor (puerto 32400) y, solo para iniciar sesión, con plex.tv.

**Cabeceras.** `X-Plex-Token` (el token), `X-Plex-Client-Identifier` (fijo por instalación: el token
queda ligado a él; Dasharr lo genera la primera vez y lo guarda con los secretos, campo `clientId`),
`X-Plex-Product: Dasharr` y `Accept: application/json` (sin ella Plex responde en XML). Todo va en
`crates/dasharr-core/src/plex.rs::identify`. `/identity` responde sin token (sirve para el probe);
`/` lo exige y da `MediaContainer.version` (sirve para "Probar conexión").

**Inicio de sesión con PIN.** `POST https://plex.tv/api/v2/pins?strong=true` → `{id, code}`; abrir
`https://app.plex.tv/auth#?clientID=…&code=…&context[device][product]=Dasharr`; consultar
`GET https://plex.tv/api/v2/pins/{id}` hasta que traiga `authToken`. Con ese token,
`GET https://clients.plex.tv/api/v2/resources?includeHttps=1&includeRelay=0` lista los servidores con su
`accessToken` (el que se guarda) y sus conexiones (`local`, `relay`, `address`, `port`, `uri`). Para la
dirección local se usa `http://IP:32400` en vez de `*.plex.direct`, porque algunos routers bloquean esos
nombres (protección DNS rebinding). El token nunca llega a la interfaz.

**JWT.** Plex está pasando a tokens de 7 días firmados por el propio dispositivo (registrar una clave JWK
en `POST clients.plex.tv/api/v2/auth/jwk`, renovar con `POST …/auth/token`). El token clásico sigue
funcionando; cuando un dispositivo registra su JWK, Plex le retira el clásico. Dasharr aún no lo usa.

**Rutas que usa Dasharr** (todas devuelven `{ MediaContainer: { … } }`):

| Qué | Ruta |
|---|---|
| Reproduciendo ahora | `GET /status/sessions` → `Metadata[]` con `User`, `Player`, `Session` (`id`, `bandwidth` en kbps, `location` lan/wan), `TranscodeSession` |
| Detener | `GET /status/sessions/terminate?sessionId=<Session.id>&reason=…` (requiere Plex Pass; sin él, 401/403) |
| Añadido reciente | `GET /library/recentlyAdded` con `X-Plex-Container-Size` (las series llegan como temporadas) |
| Bibliotecas | `GET /library/sections` → `Directory[]` (`key`, `type`, `refreshing`) |
| Escanear | `GET /library/sections/{key}/refresh`, todas: `/library/sections/all/refresh` |
| Contenido con IDs externos | `GET /library/sections/{key}/all?includeGuids=1` → `Guid[]` (`tmdb://`, `tvdb://`, `imdb://`); agentes antiguos solo traen `guid` (`com.plexapp.agents.imdb://…`) |
| Metadatos de un título | `PUT /library/metadata/{ratingKey}/refresh` |
| Visto / no visto | `GET /:/scrobble` o `/:/unscrobble` con `identifier=com.plexapp.plugins.library&key={ratingKey}` (cuenta del token) |
| Papelera, limpieza, BD | `PUT /library/sections/{key}/emptyTrash`, `PUT /library/clean/bundles`, `PUT /library/optimize?async=1` |
| Tareas en curso | `GET /activities` → `Activity[]` (`title`, `progress`) |
| Actualización | `GET /updater/status` → `Release[]` si hay versión nueva |
| CPU y memoria | `GET /statistics/resources?timespan=6` → `StatisticsResources[]` (la última es la actual) |
| Carátulas | `GET /photo/:/transcode?url=<thumb>&width=…&height=…` |
| Abrir en Plex Web | `https://app.plex.tv/desktop/#!/server/{machineIdentifier}/details?key=%2Flibrary%2Fmetadata%2F{ratingKey}` |

Ojo: los IDs de TMDB de películas y series son espacios distintos (la película 603 y la serie 603 no
tienen nada que ver), así que el índice se busca siempre por tipo.

**Avisos.** Plex manda webhooks solo con Plex Pass y a una URL que una app de escritorio no tiene. Dasharr
consulta `/status/sessions` cada 10 s y avisa de las sesiones nuevas que no son del dueño (usuario `1`).
Existe también `/:/eventsource/notifications` (eventos `playing`, `activity`…) si algún día hace falta tiempo real de verdad.

**Reparto con Tracearr.** Tracearr guarda el historial por usuario ("quién lo ha visto"); Plex directo se
encarga de la biblioteca, el servidor y lo que se reproduce en este momento. Si están los dos, «Viendo ahora»
sale una sola vez y con datos de Plex (`src/components/NowWatching.tsx`); sin Plex, con los de Tracearr.
## 11. Trackers UNIT3D: estadísticas del usuario

UNIT3D es el software de muchos trackers privados (Aither, Blutopia, LST, OnlyEncodes, Reelflix,
HHD...). Cada tracker corre su propia instalación, a veces antigua o modificada, así que lo de abajo
es lo que trae el código oficial, no una garantía por tracker.

### Qué hay en la API

`routes/api.php`. Todas las rutas van con prefijo `/api`, guard `auth:api` y middleware `banned`:

| Ruta | Qué devuelve |
|---|---|
| `GET /api/user` | **Las estadísticas del dueño del token** (la única ruta de usuario) |
| `GET /api/torrents`, `/api/torrents/filter`, `/api/torrents/{id}` | Torrents (lo que usa Prowlarr para buscar) |
| `POST /api/torrents/upload` | Subir un torrent |
| `GET /api/requests/filter`, `/api/requests/{id}` | Peticiones |

No hay rutas para historial, bonus detallado, avisos, invitaciones, H&R uno a uno ni para consultar
a otros usuarios: eso solo está en la web (sesión con cookie), y Dasharr no debe raspar HTML.

`GET /api/user` (`API/UserController.php` → `Resources/UserResource.php`) responde sin envoltorio:

```json
{
  "username": "vitor", "group": "User",
  "uploaded": "1.25 TiB", "downloaded": "512.3 GiB", "ratio": "2.5", "buffer": "730.1 GiB",
  "seeding": 312, "leeching": 0, "seedbonus": "15234.50", "hit_and_runs": 0
}
```

- `uploaded`, `downloaded` y `buffer` vienen **ya formateados** (texto con unidad binaria, el espacio
  no separable ya se cambia por espacio normal). Hay que parsearlos para mostrarlos con el formato de
  Dasharr; si un tracker modificado devuelve números, aceptarlos también.
- `ratio` es texto: un número redondeado a 2 decimales o `"∞"` si no se ha bajado nada.
- `buffer` = cuánto se puede bajar sin caer del ratio mínimo del sitio.
- `seedbonus` es un decimal en texto. `seeding`/`leeching` = torrents activos ahora mismo.

### Autenticación

- Token personal de 100 caracteres que el usuario genera en el tracker (*Ajustes → API Key* / *My
  Security*). Guard `token` de Laravel sin hash: vale `Authorization: Bearer <token>` (lo que usa
  Prowlarr) o `?api_token=<token>`. Usar siempre la cabecera para que el token no salga en URLs ni logs.
- Mandar `Accept: application/json`; sin él, un fallo de auth puede acabar en redirección a la web.
- Límite: **30 peticiones por minuto por usuario** (`RouteServiceProvider`, `GlobalRateLimit::API`),
  compartido con las búsquedas de Prowlarr. Refrescar las estadísticas como mucho cada 15–30 min y
  bajo demanda, nunca en bucle.
- Las peticiones salen desde el PC de Dasharr (Rust/reqwest, no hay CORS). Un tracker modificado
  podría limitar la API por IP o por grupo; eso no está en el código oficial, se ve con la prueba de abajo.

### Cómo detectar si un tracker lo permite

Probar `GET {baseUrl}api/user` con el token y clasificar:

| Respuesta | Significado para Dasharr |
|---|---|
| 200 + JSON con `uploaded` | Disponible: mostrar estadísticas |
| 401 | Token incorrecto o revocado |
| 403 | Usuario baneado o API cerrada por el tracker |
| 404 | El tracker no tiene esta ruta (versión vieja o fork): "no disponible" |
| 429 | Límite superado: esperar (`Retry-After`) |
| 200/3xx con HTML, o 5xx | Cloudflare, mantenimiento o API desactivada: "no disponible ahora" |

Guardar el resultado por tracker y volver a probar solo al pulsar "Actualizar" o cada pocas horas.

### Reutilizar los trackers ya configurados en Prowlarr

- Prowlarr ya no usa una clase propia para UNIT3D (`Unit3dBase` existe pero ningún indexador la
  hereda): los 79 trackers UNIT3D de `Prowlarr/Indexers` son definiciones Cardigann `*-api.yml`
  (o sin sufijo, p. ej. `lst`) que llaman a `api/torrents/filter` con
  `Authorization: Bearer {{ .Config.apikey }}`. Todas guardan el token en el campo **`apikey`**.
- `GET /api/v1/indexer` (con la API key de Prowlarr) devuelve por indexador `implementation`
  (`Cardigann`), `definitionName` (p. ej. `aither-api`), `fields` con `baseUrl` y los campos extra
  de la definición. En `IndexerResource.cs` los campos extra de Cardigann se copian **sin
  enmascarar**, así que `apikey` llega en claro. (Los campos `Privacy = ApiKey` de los indexadores
  nativos sí llegan como `********`.) Es comportamiento actual, no un contrato: si un día llega
  `********` o vacío, pedir el token a mano.
- Detección: indexador habilitado, `implementation == "Cardigann"`, con campo `apikey` no vacío;
  después confirmar con `GET api/user`. No hace falta una lista fija de trackers.
- El token leído de Prowlarr no se guarda en Dasharr: se vuelve a leer cuando hace falta. Nunca en logs.

### Freeleech y doble subida

`GET /api/torrents/filter` (mismo token y límite) acepta `free[]=25|50|75|100` (porcentajes de freeleech, se
combinan con OR) y `doubleup=1`, además de `perPage` (máx. 100), `sortField`
(`name,size,seeders,leechers,times_completed,created_at,bumped_at`) y `sortDirection`. Responde
`{ data: [{ type, id, attributes }], links, meta }`; en `attributes`: `name`, `category`, `type`, `resolution`,
`size` (bytes), `freeleech` (texto `"100%"`), `double_upload`, `seeders`, `leechers`, `times_completed`,
`tmdb_id`, `created_at`, `meta.poster` (TMDB pequeño), `details_link` y `download_link`/`magnet_link`.
**`download_link` lleva la clave RSS y `magnet_link` la passkey**: no se mandan a la interfaz. Los filtros
se combinan con AND, así que Dasharr hace dos peticiones por tracker (freeleech y doble subida) y junta sin
repetidos; además descarta lo que no esté en ninguna de las dos por si un fork ignora el filtro. El tracker
guarda cada búsqueda 5 minutos.

Para mandar uno a qBittorrent, Dasharr pide `GET /api/torrents/{id}` (sin envoltorio: `{ type, id, attributes }`),
comprueba que `download_link` es del mismo host que el tracker, baja el .torrent sin la cabecera del token y lo
sube a qBittorrent como archivo.

Comandos: `unit3d_deals` y `unit3d_fetch_torrent` (`fetch_deals` y `fetch_torrent_file` en `unit3d.rs`). La
página Trackers los refresca a la vez que las estadísticas (cada 30 min o con el botón).

Lo demás de la API (`/api/requests/*`, subida) no se usa. Marcadores, «me gusta» y búsqueda rápida
(`/api/bookmarks`, `/api/posts`, `/api/quicksearch`) van con la sesión de la web, no con el token.

En Dasharr: comando Tauri `unit3d_stats` (`src-tauri/src/commands.rs`) con la lógica en
`crates/dasharr-core/src/unit3d.rs`. El token no llega a la interfaz; la página Trackers refresca cada
30 min o con el botón. Solo trackers de Prowlarr (decisión de Vitor, 2026-10-29), sin alta manual.

## 12. Funciones añadidas el 29/10/2026 (endpoints)

Comprobado en el código de Radarr, Sonarr, Prowlarr, Bazarr y qBittorrent (develop/master de ese día).

| Función | Llamada |
|---|---|
| Buscadas | `GET /api/v3/wanted/missing` y `/wanted/cutoff` (`page`, `pageSize`, `monitored=true`; Sonarr `includeSeries`, `includeEpisodeFile`) → `{ records }` |
| Buscar todas | Radarr `MissingMoviesSearch` / `CutoffUnmetMoviesSearch`; en Sonarr Dasharr manda `EpisodeSearch` con los ids de la sección (Series o Anime) |
| Historial | Radarr `GET /api/v3/history/movie?movieId=`; Sonarr `GET /api/v3/history/series?seriesId=&includeEpisode=true`. `eventType` en camelCase (`grabbed`, `downloadFolderImported`, `downloadFailed`, `*FileDeleted`…) |
| Editar | `PUT /api/v3/movie|series/{id}?moveFiles=true` con el recurso completo y `path` nuevo (raíz nueva + misma subcarpeta) |
| Monitorización de episodios | `POST /api/v3/seasonpass` `{ series: [{ id, monitored }], monitoringOptions: { monitor } }` |
| Temporada entera | `PUT /api/v3/series/{id}` cambiando `seasons[].monitored`: Sonarr marca sus episodios |
| Archivos de episodio | `GET /api/v3/episodefile?seriesId=`, `DELETE /api/v3/episodefile/{id}` |
| Renombrar | vista previa `GET /api/v3/rename?seriesId=`, luego comando `RenameFiles { seriesId, files }` |
| Actualizar / reescanear | comandos `RefreshSeries { seriesId }` y `RescanSeries { seriesId }` |
| Salud | `GET /api/v3/health` (Radarr/Sonarr), `/api/v1/health` (Prowlarr): `{ source, type, message, wikiUrl }`; Bazarr `GET /api/system/health` → `{ data: [{ object, issue }] }` |
| Indexadores | `GET /api/v1/indexerstatus` (`disabledTill`, `mostRecentFailure`), `PUT /api/v1/indexer/{id}` con el recurso completo, `POST /api/v1/indexer/test?forceTest=true` (400 con `[{ errorMessage }]` si falla) |
| qBittorrent ficha | `torrents/properties`, `torrents/files`, `torrents/filePrio` (`hash`, `id`=índices con `|`, `priority` 0/1/6/7), `torrents/trackers`, `sync/torrentPeers?hash&rid=0` |
| qBittorrent lote | `torrents/setCategory` (`hashes`, `category`), `torrents/setDownloadLimit` y `setUploadLimit` (`limit` en bytes/s, 0 = sin límite) |
| Bazarr manual | `GET /api/providers/movies?radarrid=` o `/providers/episodes?episodeid=` (puede tardar minutos) y `POST` al mismo con `hi`, `forced`, `original_format` ("True"/"False"), `provider`, `subtitle` (+ `radarrid` o `seriesid`+`episodeid`) |
| Bazarr historial | `GET /api/movies/history` y `/api/episodes/history` (`start`, `length`); `action` 0 borrado, 1 descargado, 2 manual, 3 mejorado, 4 subido, 5 sincronizado, 6 traducido |

## 13. Funciones añadidas el 31/10/2026 (endpoints)

| Función | Llamada |
|---|---|
| Blocklist | `GET /api/v3/blocklist?page&pageSize&sortKey=date&sortDirection=descending` → `{ totalRecords, records }` (Radarr trae `movie`, Sonarr `series`); `DELETE /api/v3/blocklist/{id}`; `DELETE /api/v3/blocklist/bulk` con `{ ids }`; vaciar = comando `ClearBlocklist` |
| Marcar como fallida | `POST /api/v3/history/failed/{id}` (id de una línea `grabbed` del historial) |
| Etiquetas | `GET/POST /api/v3/tag`, `PUT/DELETE /api/v3/tag/{id}`, uso en `GET /api/v3/tag/detail` (`movieIds`/`seriesIds`, `delayProfileIds`…). Asignar: `PUT /movie|series/{id}` con `tags` |
| Perfiles de calidad | `GET /api/v3/qualityprofile`, plantilla `GET /qualityprofile/schema`, `POST`, `PUT/DELETE /qualityprofile/{id}`. `items` va de peor a mejor; `cutoff` es el id de la calidad o del grupo (debe estar permitido); `formatItems[{ format, name, score }]`, `minFormatScore`, `cutoffFormatScore` |
| Formatos personalizados | `GET/POST /api/v3/customformat`, `PUT/DELETE /customformat/{id}`. La API quiere `specifications[].fields` como lista `[{ name, value }]`; las guías TRaSH lo dan como objeto y Dasharr lo convierte |
| Carpetas raíz | `POST /api/v3/rootfolder { path }`, `DELETE /rootfolder/{id}` (no borra nada del disco) |
| Perfiles de retraso | `GET/POST /api/v3/delayprofile`, `PUT/DELETE /delayprofile/{id}`; retrasos en minutos; el id 1 es el de por defecto (sin etiquetas, no se borra) |
| Edición masiva | `PUT /api/v3/movie/editor { movieIds, monitored?, qualityProfileId?, rootFolderPath?, moveFiles?, tags?, applyTags: add|remove|replace }`; Sonarr igual en `/series/editor` con `seriesIds`. Borrar: `DELETE /movie/editor { movieIds, deleteFiles, addImportExclusion }` / `DELETE /series/editor { seriesIds, deleteFiles, addImportListExclusion }` (cuerpo JSON en un DELETE) |
| Listas de importación | `GET /api/v3/importlist`, `PUT /importlist/{id}` con el recurso completo (activar: Radarr `enabled`, Sonarr `enableAutomaticAdd`), `DELETE /importlist/{id}`, comando `ImportListSync` |
| Exclusiones | Radarr `GET /api/v3/exclusions` (`tmdbId`, `movieTitle`, `movieYear`) y `DELETE /exclusions/{id}`; Sonarr `GET /api/v3/importlistexclusion` (`tvdbId`, `title`) y `DELETE /importlistexclusion/{id}` |
| Borrar con exclusión | Radarr `DELETE /movie/{id}?deleteFiles&addImportExclusion=true`; Sonarr `DELETE /series/{id}?deleteFiles&addImportListExclusion=true` |
| Película: herramientas | comandos `RefreshMovie { movieIds }`, `RescanMovie { movieId }`; vista previa `GET /api/v3/rename?movieId=` (`movieFileId`, `existingPath`, `newPath`) y comando `RenameMovie { movieIds }`; `DELETE /api/v3/moviefile/{id}` |
| Prowlarr: alta y edición | definiciones en `GET /api/v1/indexer/schema` (grande: cada una con `implementation`, `configContract`, `fields[{ name, label, type, value, advanced, hidden, selectOptions }]`); `POST /api/v1/indexer` con la definición rellena (Prowlarr la prueba y responde 400 con `[{ errorMessage }]`), `PUT/DELETE /api/v1/indexer/{id}`; perfiles en `GET /api/v1/appprofile` |
| Prowlarr: estadísticas e historial | `GET /api/v1/indexerstats` → `{ indexers: [{ indexerId, indexerName, numberOfQueries, numberOfGrabs, numberOfFailed*, averageResponseTime }] }`; `GET /api/v1/history?page&pageSize&sortKey=date&sortDirection=descending&eventType=` (1 grab, 2 búsqueda, 3 RSS, 4 auth, 5 info) |
| Prowlarr: aplicaciones | `GET /api/v1/applications` (`syncLevel`: disabled, addOnly, fullSync); sincronizar con el comando `ApplicationIndexerSync` |
| Historial global | `GET /api/v3/history?page&pageSize&sortKey=date&sortDirection=descending&eventType=` (+ Radarr `includeMovie=true`; Sonarr `includeSeries=true&includeEpisode=true`). `eventType` numérico: Radarr 1 grab, 3 importada, 7 importada de carpeta, 4 fallida, 6 borrada, 8 renombrada; Sonarr 1 grab, 3 importada, 2 importada de carpeta, 4 fallida, 5 borrada, 6 renombrada. Las versiones con `int? eventType` solo usan el primero |

## 14. Seerr: solicitudes

Seerr (seerr-team/seerr, sucesor de Overseerr y Jellyseerr). Puerto por defecto 5055. Todo va bajo `/api/v1`.

- Autenticación: cabecera `X-Api-Key` (Ajustes → General). Con la API key se actúa como el usuario 1 (admin). `GET /status` es público, por eso «Probar conexión» llama antes a `GET /auth/me`.
- Valida cada petición con express-openapi-validator: un parámetro de consulta no documentado da 400, y un «+» en lugar de espacio da «must be url encoded». Dasharr codifica las consultas de Seerr con `%20`.
- Solicitudes: `GET /request?take&skip&filter=(all|pending|approved|processing|available|failed…)&sort=(added|modified)&mediaType&requestedBy`, `GET /request/count`, `POST /request/{id}/approve|decline`, `POST /request/{id}/retry`, `DELETE /request/{id}`, `POST /request` con `{mediaType, mediaId (TMDB), tvdbId, seasons: number[]|"all", is4k, serverId, profileId, rootFolder, userId}`.
- Las solicitudes no traen título ni póster: se piden con `GET /movie/{tmdbId}` o `GET /tv/{tmdbId}` (`language=es`), que además traen `mediaInfo.requests` (quién pidió qué) y `mediaInfo.seasons`.
- Estados: solicitud 1 pendiente, 2 aprobada, 3 rechazada, 4 fallida, 5 completada. Contenido 1 desconocido, 2 pendiente, 3 en proceso, 4 parcial, 5 disponible, 6 bloqueado, 7 borrado.
- Descubrir: `GET /search?query&page`, `/discover/trending`, `/discover/movies`, `/discover/tv`, `/discover/movies/upcoming`, `/discover/tv/upcoming`. Pósters: `https://image.tmdb.org/t/p/w342{posterPath}`.
- Servidores para opciones avanzadas: `GET /service/radarr|sonarr` y `/service/radarr|sonarr/{id}` (perfiles y carpetas).
- Editar una solicitud pendiente (verificado con `server/routes/request.ts` y `seerr-api.yml` de seerr-team/seerr, rama develop, 03/12/2026): `PUT /request/{id}` con `{ mediaType (obligatorio), seasons, is4k, serverId, profileId, rootFolder, languageProfileId, userId, tags }`. Solo vale con la solicitud en pendiente (409 si no) y exige `MANAGE_REQUESTS` (la API key es admin). **Sustituye** serverId/profileId/rootFolder/tags por lo que llegue (en series, también `languageProfileId`), así que hay que mandar siempre los valores completos; `is4k` no se cambia. En series `seasons` es obligatorio y no puede quedar vacío (400); Seerr descarta las que ya pidió otra solicitud o ya están en el servidor. `tags` y `languageProfileId` no están en el YAML pero el código los lee. La solicitud trae `serverId`, `profileId`, `rootFolder`, `languageProfileId` y `tags` (ids). Aprobar después: `POST /request/{id}/approve`.
- Opciones de servidor: `GET /service/radarr|sonarr` → `[{ id, name, is4k, isDefault, activeDirectory, activeProfileId, activeTags }]` (Sonarr añade `activeLanguageProfileId`, `activeAnimeProfileId`…); `GET /service/radarr|sonarr/{id}` → `{ server, profiles: [{id,name}], rootFolders: [{id,path,freeSpace}], tags: [{id,label}] }` y, solo Sonarr v3, `languageProfiles: [{id,name}]` (`null` en Sonarr v4).
- Reportar un problema (mismo origen): `POST /issue` con `{ issueType (1 vídeo, 2 audio, 3 subtítulos, 4 otro), message, mediaId, problemSeason?, problemEpisode?, userId? }` → 201 con la incidencia. `mediaId` es el id **interno** de Seerr (`mediaInfo.id`), no el de TMDB: sale de `GET /movie/{tmdbId}` o `/tv/{tmdbId}` y solo existe si Seerr ya conoce el título (si no, 404 «Media does not exist»). Requiere `CREATE_ISSUES` o `MANAGE_ISSUES`. `problemSeason`/`problemEpisode` no están en el YAML pero el código los lee; sin ellos (o con 0) vale para toda la serie.
- Usuarios y cupos: `GET /user?sort=requests`, `GET /user/{id}/quota`. Incidencias: `GET /issue?filter=open|resolved|all`, `POST /issue/{id}/resolved|open`, `POST /issue/{id}/comment`, `DELETE /issue/{id}`.

## 15. Radarr: colecciones

Verificado con el código de Radarr (`src/Radarr.Api.V3/Collections`, rama develop, 07/11/2026).

| Qué | Llamada |
|---|---|
| Listar (con sus películas) | `GET /api/v3/collection` (opcional `?tmdbId=`) |
| Guardar ajustes de una | `PUT /api/v3/collection/{id}` con el recurso entero (`monitored`, `qualityProfileId`, `rootFolderPath`, `minimumAvailability`, `searchOnAdd`, `tags`); las `movies` se ignoran |
| Monitorizar las películas de la colección | `PUT /api/v3/collection` con `{ collectionIds, monitorMovies }` |
| Añadir ya las que faltan de una monitorizada | comando `RefreshCollections` con `collectionIds` |
| Añadir una película suelta | `POST /api/v3/movie` con `title`, `tmdbId`, `year`, perfil, carpeta, `minimumAvailability` y `addOptions: { searchForMovie, addMethod: "collection" }` |

- Cada película trae `isExisting` (ya en la biblioteca) e `isExcluded` (en exclusiones). `missingMovies` cuenta solo las que no existen ni están excluidas.
- Las imágenes de la colección y de sus películas solo traen `remoteUrl` de TMDb: no usar `/mediacover/{id}` (ese id es de película, no de colección).
- `GET /movie` trae `collection: { title, tmdbId }` en cada película.

## 16. Beszel: estado del servidor

Hub de Beszel = PocketBase (puerto 8090). Referencia: `internal/hub/api.go` e `internal/entities/system/system.go` en henrygd/beszel.

- Salud: `GET /api/health` (pública, PocketBase).
- Sesión: `POST /api/collections/users/auth-with-password` `{identity, password}` → `{token}`; 400 si las credenciales no valen. El token va tal cual en `Authorization` (sin «Bearer», aunque también lo acepta). Choca con el Basic del proxy inverso, como Tracearr.
- PocketBase **no** rechaza un token caducado al listar: devuelve la lista vacía. Dasharr renueva la sesión cada hora y vuelve a entrar ante un 401.
- API key (Beszel 0.21+): token estático creado desde la cuenta (`POST /api/beszel/api-keys`); se usa igual que el token de sesión.
- Versión (y prueba de credenciales): `GET /api/beszel/info` → `{v}` (requiere sesión).
- Equipos: `GET /api/collections/systems/records?sort=name` → `items[]` con `name`, `status` (up/down/paused/pending) e `info`: `cpu`, `mp` (memoria %), `dp` (disco %), `u` (segundos encendido), `dt` (temperatura del panel), `la` (carga 1/5/15), `bb` (bytes/s de red), `efs` (% de discos extra), `g` (GPU %), `v` (agente). Agentes antiguos: `h` (host), `k` (kernel), `m` (CPU), `c` (núcleos), `os`.
- Medidas del último minuto: `GET /api/collections/system_stats/records?filter=system='ID' && type='1m'&sort=-created&perPage=1` → `stats`: `mem` [total, usada, caché, ARC] en bytes (antes `m`/`mu` en GB), `swap` [total, usada], `d`/`du` (GB), `t` (sensores °C), `efs` {nombre: {d, du}}, `b` [subida, bajada] bytes/s.
- Datos fijos (0.15+): `GET /api/collections/system_details/records/{id del sistema}` → `hostname`, `kernel`, `os_name`, `arch`, `cpu`, `cores`, `threads`, `memory`. 404 en versiones anteriores.

## 17. Radarr/Sonarr: tareas programadas y perfiles de release (Sonarr)

Verificado con el código de Radarr y Sonarr (`develop`, 03/12/2026): `Radarr.Api.V3/System/Tasks/`, `Sonarr.Api.V3/System/Tasks/`, `Sonarr.Api.V3/Profiles/Release/`, `Sonarr.Api.V3/Commands/CommandController.cs` y `NzbDrone.Core/Jobs/TaskManager.cs`.

| Qué | Llamada |
|---|---|
| Tareas programadas | `GET /api/v3/system/task` → `[{ id, name, taskName, interval, lastExecution, lastStartTime, nextExecution, lastDuration }]`, ordenadas por `name`. Igual en Radarr y Sonarr |
| Ejecutar una ya | `POST /api/v3/command { name: taskName }` (el comando se busca por nombre sin «Command», sin distinguir mayúsculas) → `{ id }`; se sigue con `GET /command/{id}` hasta `completed`/`failed`. Con un nombre que no existe, el código hace un `Single()` sin comprobar (error del servidor; no probado) |
| Perfiles de release (solo Sonarr) | `GET/POST /api/v3/releaseprofile`, `PUT/DELETE /api/v3/releaseprofile/{id}` |
| Indexadores del *arr | `GET /api/v3/indexer` → `[{ id, name, … }]` (los de Prowlarr sincronizados, no los de Prowlarr en sí) |

- `name` es el nombre del comando con espacios («Rss Sync»); `taskName` es el comando («RssSync»). `nextExecution` = `lastExecution + interval` (minutos); `lastDuration` es un TimeSpan de .NET en texto (`"00:00:01.2345678"`), calculado como `lastExecution - lastStartTime`. Una tarea que no se ha ejecutado trae las fechas en el año 1 (`0001-01-01`).
- Tareas por defecto: Radarr `MessagingCleanup`, `ClearExpiredCache`, `ApplicationCheckUpdate`, `CheckHealth`, `RefreshMovie`, `Housekeeping`, `CleanUpRecycleBin`, `RefreshCollections`, `Backup`, `RssSync`, `ImportListSync`, `RefreshMonitoredDownloads`. Sonarr: lo mismo salvo `RefreshSeries` en vez de `RefreshMovie`/`RefreshCollections`, `ApplicationUpdateCheck` en vez de `ApplicationCheckUpdate`, y además `UpdateSceneMapping`. Los intervalos de `RssSync`, `Backup` (y `RefreshMonitoredDownloads` en Radarr) salen de los ajustes del servicio.
- Recurso de release profile (Sonarr 4; Radarr, abajo): `{ id, name, enabled, required, ignored, airDateRestriction, airDateGracePeriod, allowSeasonPackWithoutAllEpisodesAired, indexerId, tags, excludedTags }`. `required` e `ignored` son `object` en el código: al leer salen como lista de textos, y al escribir se acepta lista **o** texto con comas (compatibilidad con Sonarr 3). Cada término puede ser texto o regex entre barras (`/\bv2\b/i`).
- `indexerId`: un solo entero; `0` = todos los indexadores (el modelo guarda una lista `IndexerIds`, la API solo expone el primero).
- Validación al guardar (400 con `errorMessage`): hace falta algún término en `required` o `ignored` (salvo que `airDateRestriction` o `allowSeasonPackWithoutAllEpisodesAired` esté activo); ningún término puede ser vacío; con `enabled` y `indexerId != 0` el indexador tiene que existir; una etiqueta no puede estar a la vez en `tags` y `excludedTags`.
- Dasharr guarda el recurso entero tal como llegó (cambiando solo lo editado), así no pierde `excludedTags` ni las reglas de fecha de emisión.
- **Radarr develop también tiene `/api/v3/releaseprofile`** (`Radarr.Api.V3/Profiles/Release`, misma ruta): recurso `{ id, name, enabled, required, ignored, indexerId, tags }` (sin `airDateRestriction`, `excludedTags` ni los otros campos de Sonarr), mismos términos lista-o-texto y misma regla de «algún término obligatorio». Dasharr de momento solo enseña la sección en Sonarr (decisión de Vitor); para abrirla en Radarr basta quitar `only: "sonarr"` en `src/pages/Manage/index.tsx`. No comprobado en una instancia real de Radarr.

## 18. aMule a través de Mularr

[Mularr](https://github.com/joecarl/mularr) (imagen `ghcr.io/joecarl/mularr`, puerto 8940) pone una web y una API delante del demonio de aMule. Dasharr lo trata como el servicio `amule`, con el cliente de qBittorrent. Verificado leyendo `backend/src` (rama `main`, 03/12/2026) y con peticiones de solo lectura a una instancia real.

| Prefijo | Qué es | Autenticación |
|---|---|---|
| `/api/as-qbittorrent/api/v2/…` | Imitación de la API de qBittorrent (para Sonarr/Radarr) | `auth/login`, `app/version` y `app/webapiVersion` públicas; el resto, 403 si falta |
| `/api/amule/…`, `/api/media/…`, `/api/stats/…` | API propia de la web de Mularr | 401 si falta |
| `/api/as-torznab-indexer` | Indexador Torznab (búsqueda en eD2k/Kad) | `?apikey=` |
| `/api/auth/status` | `{enabled, hasCredentials, hasApiKey}` | Pública |

- **Autenticación**: sin `AUTH_*` configurado (lo normal), todo es abierto: `auth/login` responde «Ok.» con cualquier cosa y la cookie `SID=mularr_open`. Con `AUTH` activado, `auth/login` acepta usuario y contraseña **o** la API key como contraseña (cookie `SID` = JWT; «Fails.» si no valen). En todas las rutas valen también `X-Api-Key: <key>` y `Authorization: Bearer <jwt|key>`. Dasharr: sin credenciales no inicia sesión; con usuario y contraseña, cookie como qBittorrent (y vuelve a entrar ante un 401 o 403); con solo API key, cabecera `X-API-Key`.
- **Prefijo**: el núcleo de Rust añade `/api/as-qbittorrent` a toda ruta que empiece por `/api/v2/` del servicio `amule`; el resto (`/api/amule/…`) va sin tocar. En Ajustes solo se pone `http://host:8940`.
- **Comprobar la conexión**: no hay endpoint de salud (`/health` devuelve la web, SPA). Se prueba con `GET /api/as-qbittorrent/api/v2/app/version` (público, siempre «v4.3.3»). La versión que enseña Dasharr es la de aMule: `GET /api/amule/info` → `{version}` (p. ej. «3.1.0»; pide sesión si hay `AUTH`).
- **Endpoints de qBittorrent que existen** (`routes/qbittorrentRoutes.ts`): `auth/login`, `app/version`, `app/webapiVersion`, `app/preferences` (`save_path`, `temp_path`, límites de siembra), `torrents/info` (`?category=`), `torrents/files`, `torrents/categories`, `torrents/properties`, `torrents/createCategory`, `torrents/setCategory`, `torrents/setShareLimits`, `torrents/add`, `torrents/delete`. **Todo lo demás es 404 en HTML**: `sync/maindata`, `transfer/*`, `torrents/pause|resume|stop|start|recheck|trackers|tags|setLocation|rename|filePrio`, `sync/torrentPeers`…
- `torrents/info`: `hash` es un btih falso de 40 hex (`sha1` del hash eD2k en minúsculas; Mularr lo traduce de vuelta en el resto de llamadas), `name`, `size`, `progress`, `dlspeed`, `upspeed` (siempre 0), `priority`, `num_seeds` (fuentes), `num_leechers` (sic, 0), `state`, `save_path`, `content_path`, `added_on` (**la hora de la petición**, no la real), `eta`, `category`, `uploaded`, `ratio`, `seeding_time`, `ratio_limit`, `seeding_time_limit`. No trae `amount_left`, `completion_on`, `tags` ni `tracker`. Estados: descargando → `downloading`; en pausa → `pausedDL`; completada → `pausedUP` (o `checkingUP` mientras la valida una extensión); hash/asignando → `checkingDL`; error o sin espacio → `error`; completando → `moving`.
- `torrents/files`: un solo archivo por descarga. `torrents/properties`: `save_path`, `completion_date`, `dl_speed`, `eta`, `seeds`/`seeds_total`/`peers` (fuentes), `share_ratio`, `total_downloaded`, `total_uploaded`, `total_size`; `addition_date` siempre 0.
- `torrents/add`: Express sin multer, así que **multipart da 500** («Cannot destructure property 'urls' of 'req.body'»); hay que mandar formulario normal (`application/x-www-form-urlencoded`). Solo lee `urls`, `category` (la crea si no existe) y `paused`/`stopped`; no hay subida de `.torrent`. Cada línea de `urls` tiene que ser un magnet cuyo `dn` sea un enlace `ed2k://|file|nombre|tamaño|hash32|/`: Mularr hace `decodeURIComponent` de `dn` **después** de que `URLSearchParams` ya lo haya descodificado. Un `ed2k://` suelto o un magnet normal se descarta en silencio y la respuesta sigue siendo «Ok.». Dasharr comprueba las líneas antes y envuelve cada enlace ed2k como `magnet:?xt=urn:btih:<hash>00000000&dn=<enlace codificado dos veces>` (el `xt` no se lee), así el enlace llega a aMule tal cual se pegó.
- `torrents/setCategory`: la categoría es obligatoria (400 sin ella), no se puede quitar. La categoría 0 de aMule sale como `all`.
- `torrents/delete`: ignora `deleteFiles`. Cancela la descarga y, **si ya estaba completa, borra el archivo del disco**.
- Sin `sync/maindata`: las velocidades totales y la red salen de `GET /api/amule/status` → `downloadSpeed`, `uploadSpeed` (bytes/s; la subida es de todo lo compartido), `isHighID`, `connectedServer.name`, `connectionState.{ed2kConnected, kadConnected, kadFirewalled}`, `sharedFileCount`, `ed2kUsers`, `kadUsers`…
- Pausar/reanudar existe solo en la API propia: `POST /api/media/download/command {hash, command: pause|resume|stop|cancel}`, con el hash eD2k real (32 hex), que no sale en `torrents/info` (solo el btih, irreversible). Se podría casar por nombre con `GET /api/media/transfers` (`list[].hash`, `name`); Dasharr de momento no lo hace.
- Torznab (`/api/as-torznab-indexer`; `t=caps` responde 200, la búsqueda no se ha probado): según el código, sus resultados son magnets como los de arriba. Lo natural es añadirlo como indexador en Prowlarr (tipo Torznab, ruta API `/api/as-torznab-indexer`) y que Sonarr/Radarr manden a Mularr como cliente qBittorrent con URL base `/api/as-qbittorrent`; Dasharr no lo consulta directamente.
