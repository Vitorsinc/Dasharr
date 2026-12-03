use std::time::{Duration, Instant};

use base64::Engine;
use reqwest::{header, Method, StatusCode};
use serde_json::Value;
use tokio::sync::Mutex;

use crate::error::ApiError;
use crate::model::{ApiBody, ApiRequest, ApiResponse, FetchedTorrent, Route, ServiceConfig, ServiceKind, ServiceSecrets};
use crate::url::join_url;

const LOCAL_PROBE_TIMEOUT: Duration = Duration::from_millis(1500);
const REMOTE_PROBE_TIMEOUT: Duration = Duration::from_secs(8);
// La búsqueda manual de releases en Radarr/Sonarr puede tardar más de un minuto.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(120);
/// El token de sesión de Beszel dura días; se pide otro cada hora para no usar nunca uno caducado.
const BESZEL_SESSION_TTL: Duration = Duration::from_secs(3600);
/// Mularr sirve la API de qBittorrent (`/api/v2/…`) bajo este prefijo; el resto de su API (`/api/amule/…`) va sin él.
const MULARR_QBIT_PREFIX: &str = "/api/as-qbittorrent";

#[derive(Debug, Clone)]
struct Resolved {
    route: Route,
    base: Option<String>,
}

/// Cookie de sesión de qBittorrent como par `nombre=valor`. Hasta la 4.x se llama `SID`;
/// desde la 5.x incluye el puerto (`QBT_SID_8080`).
fn session_cookie(pair: &str) -> Option<String> {
    let (name, value) = pair.split_once('=')?;
    let is_session = name == "SID" || name.starts_with("QBT_SID");
    (is_session && !value.is_empty()).then(|| pair.to_string())
}

/// Cliente de un servicio concreto: elige dirección local o externa, autentica y hace peticiones.
pub struct ServiceClient {
    kind: ServiceKind,
    config: ServiceConfig,
    secrets: ServiceSecrets,
    http: reqwest::Client,
    resolved: Mutex<Option<Resolved>>,
    /// Sesión: cookie de qBittorrent o token de Beszel, con la hora en que se obtuvo.
    sid: Mutex<Option<(String, Instant)>>,
}

impl ServiceClient {
    pub fn new(kind: ServiceKind, config: ServiceConfig, secrets: ServiceSecrets) -> Self {
        let http = reqwest::Client::builder()
            .timeout(REQUEST_TIMEOUT)
            .user_agent(concat!("Dasharr/", env!("CARGO_PKG_VERSION")))
            // Prowlarr redirige a un `magnet:` cuando el indexador no tiene .torrent: no se sigue, se lee la cabecera Location.
            .redirect(reqwest::redirect::Policy::custom(|a| {
                if matches!(a.url().scheme(), "http" | "https") && a.previous().len() < 10 {
                    a.follow()
                } else {
                    a.stop()
                }
            }))
            .build()
            .expect("cliente HTTP");
        ServiceClient { kind, config, secrets, http, resolved: Mutex::new(None), sid: Mutex::new(None) }
    }

    pub fn kind(&self) -> ServiceKind {
        self.kind
    }

    pub fn config(&self) -> &ServiceConfig {
        &self.config
    }

    /// Última ruta conocida, sin hacer peticiones.
    pub async fn route(&self) -> Option<Route> {
        self.resolved.lock().await.as_ref().map(|r| r.route)
    }

    /// Comprueba qué dirección responde. Cualquier respuesta HTTP (incluso 401/403) cuenta como alcanzable.
    pub async fn probe(&self) -> Route {
        let resolved = if let Some(base) = self.reachable(self.config.local(), LOCAL_PROBE_TIMEOUT).await {
            Resolved { route: Route::Local, base: Some(base) }
        } else if let Some(base) = self.reachable(self.config.external(), REMOTE_PROBE_TIMEOUT).await {
            Resolved { route: Route::Remote, base: Some(base) }
        } else {
            Resolved { route: Route::Offline, base: None }
        };
        let route = resolved.route;
        let previous = self.resolved.lock().await.replace(resolved).map(|r| r.route);
        if previous != Some(route) {
            match route {
                Route::Offline => log::warn!("{}: sin conexión (no responde ni la dirección local ni la externa)", self.kind.as_str()),
                _ => log::info!("{}: conectado por la dirección {}", self.kind.as_str(), if route == Route::Local { "local" } else { "externa" }),
            }
        }
        route
    }

    async fn reachable(&self, base: Option<&str>, timeout: Duration) -> Option<String> {
        let base = base?;
        let url = join_url(base, self.kind.probe_path()).ok()?;
        let req = self.with_proxy_auth(self.http.get(url), base).timeout(timeout);
        req.send().await.ok().map(|_| base.to_string())
    }

    async fn base(&self, force_probe: bool) -> Result<String, ApiError> {
        if !self.config.is_configured() {
            return Err(ApiError::NotConfigured);
        }
        let cached = self.resolved.lock().await.clone();
        let resolved = match cached {
            Some(r) if !force_probe && r.base.is_some() => r,
            _ => {
                self.probe().await;
                self.resolved.lock().await.clone().expect("probe guarda el resultado")
            }
        };
        resolved.base.ok_or_else(|| ApiError::network("no responde ni la dirección local ni la externa"))
    }

    /// Usuario y contraseña del proxy inverso, solo hacia la dirección externa: en local no hay proxy, y
    /// qBittorrent 5.2+ interpretaría esa cabecera Basic como sus propias credenciales.
    fn with_proxy_auth(&self, req: reqwest::RequestBuilder, base: &str) -> reqwest::RequestBuilder {
        // Tracearr y Beszel se autentican con `Authorization`, que no puede convivir con el Basic del proxy.
        if self.config.external() != Some(base) || matches!(self.kind, ServiceKind::Tracearr | ServiceKind::Beszel) {
            return req;
        }
        match (&self.secrets.proxy_username, &self.secrets.proxy_password) {
            (Some(u), p) if !u.is_empty() => req.basic_auth(u, p.as_deref()),
            _ => req,
        }
    }

    /// qBittorrent y aMule (Mularr, que imita su API): mismo inicio de sesión por cookie y misma cabecera de API key.
    fn is_qbit_like(&self) -> bool {
        matches!(self.kind, ServiceKind::Qbittorrent | ServiceKind::Amule)
    }

    /// Ruta real en el servicio: en Mularr, la API de qBittorrent cuelga de `/api/as-qbittorrent`.
    fn service_path<'a>(&self, path: &'a str) -> std::borrow::Cow<'a, str> {
        if self.kind == ServiceKind::Amule && (path == "/api/v2" || path.starts_with("/api/v2/")) {
            std::borrow::Cow::Owned(format!("{MULARR_QBIT_PREFIX}{path}"))
        } else {
            std::borrow::Cow::Borrowed(path)
        }
    }

    fn qbit_api_key(&self) -> Option<&str> {
        self.secrets.api_key.as_deref().filter(|k| self.is_qbit_like() && !k.is_empty())
    }

    /// API key de Beszel (0.21+, token estático); sin ella se inicia sesión con correo y contraseña.
    fn beszel_api_key(&self) -> Option<&str> {
        self.secrets.api_key.as_deref().filter(|k| self.kind == ServiceKind::Beszel && !k.is_empty())
    }

    /// qBittorrent 5.2+ y Beszel aceptan una API key sin sesión; si no la hay, se inicia sesión con usuario y contraseña.
    fn uses_login(&self) -> bool {
        let no_key = match self.kind {
            ServiceKind::Qbittorrent | ServiceKind::Amule => self.qbit_api_key().is_none(),
            ServiceKind::Beszel => self.beszel_api_key().is_none(),
            _ => return false,
        };
        no_key && self.secrets.username.as_deref().is_some_and(|u| !u.is_empty())
    }

    async fn login(&self, base: &str) -> Result<String, ApiError> {
        let session = match self.kind {
            ServiceKind::Beszel => self.beszel_login(base).await?,
            _ => self.qbit_login(base).await?,
        };
        *self.sid.lock().await = Some((session.clone(), Instant::now()));
        Ok(session)
    }

    /// Inicio de sesión de PocketBase (el hub de Beszel): devuelve el token de la cuenta.
    async fn beszel_login(&self, base: &str) -> Result<String, ApiError> {
        let url = join_url(base, "/api/collections/users/auth-with-password")?;
        let body = serde_json::json!({
            "identity": self.secrets.username.clone().unwrap_or_default(),
            "password": self.secrets.password.clone().unwrap_or_default(),
        });
        let res = self.http.post(url).json(&body).send().await.map_err(ApiError::network)?;
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        // PocketBase responde 400 («Failed to authenticate») si el correo o la contraseña no son correctos.
        if status == StatusCode::BAD_REQUEST || status == StatusCode::UNAUTHORIZED || status == StatusCode::FORBIDDEN {
            return Err(ApiError::Unauthorized);
        }
        if !status.is_success() {
            return Err(ApiError::Http { status: status.as_u16(), message: text.chars().take(500).collect() });
        }
        serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|v| v.get("token").and_then(Value::as_str).map(str::to_string))
            .filter(|t| !t.is_empty())
            .ok_or_else(|| ApiError::Http { status: status.as_u16(), message: "Beszel no ha devuelto un token".into() })
    }

    async fn qbit_login(&self, base: &str) -> Result<String, ApiError> {
        let url = join_url(base, &self.service_path("/api/v2/auth/login"))?;
        let form = [
            ("username", self.secrets.username.clone().unwrap_or_default()),
            ("password", self.secrets.password.clone().unwrap_or_default()),
        ];
        let res = self
            .with_proxy_auth(self.http.post(url), base)
            .header(header::REFERER, base)
            .form(&form)
            .send()
            .await
            .map_err(ApiError::network)?;
        let sid = res
            .headers()
            .get_all(header::SET_COOKIE)
            .iter()
            .filter_map(|v| v.to_str().ok())
            .find_map(|c| session_cookie(c.split(';').next()?.trim()));
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        if status == StatusCode::FORBIDDEN || status == StatusCode::UNAUTHORIZED || text.trim() == "Fails." {
            return Err(ApiError::Unauthorized);
        }
        if !status.is_success() {
            return Err(ApiError::Http { status: status.as_u16(), message: text });
        }
        // Sin cookie pero con "Ok.": qBittorrent no exige sesión (p. ej. red en lista blanca). Se guarda vacía.
        Ok(sid.unwrap_or_default())
    }

    async fn send_once(&self, base: &str, req: &ApiRequest, sid: Option<&str>) -> Result<reqwest::Response, ApiError> {
        let mut url = join_url(base, &self.service_path(&req.path))?;
        let method = Method::from_bytes(req.method.to_uppercase().as_bytes()).unwrap_or(Method::GET);
        // Seerr valida la consulta con express-openapi-validator, que rechaza el «+» de los espacios
        // («must be url encoded»): se codifican como %20.
        if self.kind == ServiceKind::Seerr && !req.query.is_empty() {
            url.set_query(Some(&encode_query_pct20(&req.query)));
        }
        let mut b = self.with_proxy_auth(self.http.request(method, url), base);
        if !req.query.is_empty() && self.kind != ServiceKind::Seerr {
            b = b.query(&req.query);
        }
        b = match self.kind {
            ServiceKind::Radarr | ServiceKind::Sonarr | ServiceKind::Prowlarr => {
                b.header("X-Api-Key", self.secrets.api_key.clone().unwrap_or_default())
            }
            ServiceKind::Bazarr => b.header("X-API-KEY", self.secrets.api_key.clone().unwrap_or_default()),
            ServiceKind::Seerr => b.header("X-Api-Key", self.secrets.api_key.clone().unwrap_or_default()),
            ServiceKind::Tracearr => b.bearer_auth(self.secrets.api_key.as_deref().unwrap_or_default()),
            ServiceKind::Beszel => match self.beszel_api_key().or(sid) {
                Some(token) if !token.is_empty() => b.header(header::AUTHORIZATION, token),
                _ => b,
            },
            ServiceKind::Plex => crate::plex::identify(b, self.secrets.client_id.as_deref())
                .header("X-Plex-Token", self.secrets.api_key.clone().unwrap_or_default()),
            ServiceKind::Qbittorrent | ServiceKind::Amule => {
                let b = b.header(header::REFERER, base);
                match (self.qbit_api_key(), sid) {
                    (Some(key), _) => b.header("X-API-Key", key),
                    (None, Some(cookie)) if !cookie.is_empty() => b.header(header::COOKIE, cookie),
                    _ => b,
                }
            }
        };
        b = match &req.body {
            None => b,
            Some(ApiBody::Json(v)) => b.json(v),
            Some(ApiBody::Form(f)) => b.form(f),
            Some(ApiBody::Multipart { fields, files }) => {
                let mut form = reqwest::multipart::Form::new();
                for (k, v) in fields {
                    form = form.text(k.clone(), v.clone());
                }
                for f in files {
                    let bytes = base64::engine::general_purpose::STANDARD.decode(&f.base64).unwrap_or_default();
                    form = form.part(f.field.clone(), reqwest::multipart::Part::bytes(bytes).file_name(f.filename.clone()));
                }
                b.multipart(form)
            }
        };
        b.send().await.map_err(ApiError::network)
    }

    /// Envía la petición con autenticación, reintentando una vez tras error de red (re-probe) o sesión caducada.
    async fn send(&self, req: &ApiRequest) -> Result<reqwest::Response, ApiError> {
        let mut base = self.base(false).await?;
        let mut sid = None;
        if self.uses_login() {
            let cached = self.sid.lock().await.clone();
            sid = Some(match cached {
                // PocketBase no rechaza un token caducado al listar: devuelve la lista vacía. Se renueva antes.
                Some((s, at)) if self.kind != ServiceKind::Beszel || at.elapsed() < BESZEL_SESSION_TTL => s,
                _ => self.login(&base).await?,
            });
        }
        let res = match self.send_once(&base, req, sid.as_deref()).await {
            Ok(r) => r,
            Err(_) => {
                base = self.base(true).await?;
                self.send_once(&base, req, sid.as_deref()).await?
            }
        };
        let expired = match self.kind {
            ServiceKind::Beszel => res.status() == StatusCode::UNAUTHORIZED,
            // Mularr responde 403 en su API de qBittorrent y 401 en la suya propia (`/api/amule/…`).
            ServiceKind::Amule => matches!(res.status(), StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN),
            _ => res.status() == StatusCode::FORBIDDEN,
        };
        if expired && self.uses_login() {
            let fresh = self.login(&base).await?;
            return self.send_once(&base, req, Some(&fresh)).await;
        }
        Ok(res)
    }

    fn check_status(status: StatusCode, headers: &header::HeaderMap, text: &str) -> Result<(), ApiError> {
        // Un 401 con "WWW-Authenticate: Basic" viene del proxy inverso, no del servicio.
        let basic = headers
            .get(header::WWW_AUTHENTICATE)
            .and_then(|v| v.to_str().ok())
            .is_some_and(|v| v.to_ascii_lowercase().starts_with("basic"));
        if status == StatusCode::UNAUTHORIZED && basic {
            return Err(ApiError::Http {
                status: 401,
                message: "el proxy inverso pide usuario y contraseña (rellena los campos del proxy en Ajustes)".into(),
            });
        }
        if status == StatusCode::UNAUTHORIZED || status == StatusCode::FORBIDDEN {
            return Err(ApiError::Unauthorized);
        }
        if status.is_client_error() || status.is_server_error() {
            let message: String = text.chars().take(500).collect();
            return Err(ApiError::Http { status: status.as_u16(), message });
        }
        Ok(())
    }

    pub async fn request(&self, req: ApiRequest) -> Result<ApiResponse, ApiError> {
        let started = Instant::now();
        let result = self.request_inner(&req).await;
        let ms = started.elapsed().as_millis();
        // Solo método y ruta: la consulta y el cuerpo pueden llevar datos sensibles.
        match &result {
            Ok(r) => log::debug!("{} {} {} -> {} ({ms} ms)", self.kind.as_str(), req.method.to_uppercase(), req.path, r.status),
            Err(e) => log::error!("{} {} {} -> {e} ({ms} ms)", self.kind.as_str(), req.method.to_uppercase(), req.path),
        }
        result
    }

    async fn request_inner(&self, req: &ApiRequest) -> Result<ApiResponse, ApiError> {
        let res = self.send(req).await?;
        let status = res.status();
        let headers = res.headers().clone();
        let text = res.text().await.map_err(ApiError::network)?;
        Self::check_status(status, &headers, &text)?;
        let is_html = headers
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .is_some_and(|v| v.starts_with("text/html"));
        if is_html {
            return Err(ApiError::Http {
                status: status.as_u16(),
                message: "responde una página web en vez de la API: revisa la dirección (¿falta la base URL, p. ej. /bazarr?)".into(),
            });
        }
        let body = if text.trim().is_empty() {
            Value::Null
        } else {
            serde_json::from_str(&text).unwrap_or(Value::String(text))
        };
        Ok(ApiResponse { status: status.as_u16(), body })
    }

    /// Descarga binaria (pósters). Devuelve bytes y tipo de contenido.
    pub async fn bytes(&self, path: &str) -> Result<(Vec<u8>, String), ApiError> {
        // La consulta va aparte: `join_url` solo fija la ruta (p. ej. el proxy de imágenes de Tracearr, `/api/v1/images/proxy?server=…`).
        let (path, query) = path.split_once('?').unwrap_or((path, ""));
        let mut req = ApiRequest::get(path);
        req.query = url::form_urlencoded::parse(query.as_bytes()).into_owned().collect();
        let res = self.send(&req).await?;
        let status = res.status();
        let ctype = res
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("application/octet-stream")
            .to_string();
        if !status.is_success() {
            let headers = res.headers().clone();
            Self::check_status(status, &headers, "")?;
        }
        let bytes = res.bytes().await.map_err(ApiError::network)?;
        Ok((bytes.to_vec(), ctype))
    }

    /// Ruta relativa (sin la base) de un enlace absoluto que apunta a este servicio, como el `downloadUrl` de Prowlarr.
    /// Prowlarr lo construye con la dirección por la que se le llamó, que puede ser la local o la externa.
    fn relative_link(&self, link: &url::Url, base: &str) -> Option<String> {
        let bases = [self.config.local(), self.config.external(), Some(base)];
        bases.into_iter().flatten().find_map(|b| {
            let b = join_url(b, "").ok()?;
            let prefix = b.path().trim_end_matches('/');
            let same_host = b.host_str() == link.host_str() && b.port_or_known_default() == link.port_or_known_default();
            let rest = link.path().strip_prefix(prefix)?;
            (same_host && (rest.is_empty() || rest.starts_with('/'))).then(|| rest.to_string())
        })
    }

    /// Descarga un enlace del propio servicio con el cliente autenticado (proxy incluido), para entregar a qBittorrent
    /// el .torrent en vez de un enlace al que quizá no llega. Si el servicio redirige a un magnet, devuelve el magnet.
    pub async fn fetch_torrent(&self, link: &str) -> Result<FetchedTorrent, ApiError> {
        let parsed = url::Url::parse(link).map_err(|e| ApiError::network(format!("enlace no válido: {e}")))?;
        let base = self.base(false).await?;
        let path = self
            .relative_link(&parsed, &base)
            .ok_or_else(|| ApiError::Http { status: 400, message: "el enlace no apunta a este servicio".into() })?;
        let req = ApiRequest {
            method: "GET".into(),
            path,
            query: parsed.query_pairs().map(|(k, v)| (k.into_owned(), v.into_owned())).collect(),
            body: None,
        };
        let res = self.send(&req).await?;
        let status = res.status();
        if status.is_redirection() {
            let location = res.headers().get(header::LOCATION).and_then(|v| v.to_str().ok()).unwrap_or_default();
            if location.starts_with("magnet:") {
                return Ok(FetchedTorrent::Magnet(location.to_string()));
            }
            return Err(ApiError::Http { status: status.as_u16(), message: "redirección inesperada al descargar el torrent".into() });
        }
        let headers = res.headers().clone();
        let bytes = res.bytes().await.map_err(ApiError::network)?;
        if !status.is_success() {
            Self::check_status(status, &headers, &String::from_utf8_lossy(&bytes))?;
        }
        let text = String::from_utf8_lossy(&bytes[..bytes.len().min(2048)]);
        if text.trim_start().starts_with("magnet:") {
            return Ok(FetchedTorrent::Magnet(text.trim().to_string()));
        }
        // Un .torrent es un diccionario bencode: empieza por "d". Si no, es una página de error del indexador.
        if bytes.first() != Some(&b'd') {
            return Err(ApiError::Http { status: status.as_u16(), message: "el indexador no ha devuelto un archivo .torrent".into() });
        }
        Ok(FetchedTorrent::File(base64::engine::general_purpose::STANDARD.encode(&bytes)))
    }

    /// Comprueba credenciales y devuelve la versión del servicio.
    pub async fn test(&self) -> Result<String, ApiError> {
        let (path, pointer) = match self.kind {
            ServiceKind::Radarr | ServiceKind::Sonarr => ("/api/v3/system/status", "/version"),
            ServiceKind::Prowlarr => ("/api/v1/system/status", "/version"),
            ServiceKind::Bazarr => ("/api/system/status", "/data/bazarr_version"),
            ServiceKind::Qbittorrent => ("/api/v2/app/version", ""),
            ServiceKind::Tracearr => ("/api/v2/public/servers", "/tracearr_version"),
            // `/identity` responde sin token: la raíz sí lo exige.
            ServiceKind::Plex => ("/", "/MediaContainer/version"),
            ServiceKind::Seerr => {
                // `/status` es público: `/auth/me` comprueba antes la API key.
                self.request(ApiRequest::get("/api/v1/auth/me")).await?;
                ("/api/v1/status", "/version")
            }
            // Pide sesión: comprueba las credenciales.
            ServiceKind::Beszel => ("/api/beszel/info", "/v"),
            // Versión de aMule (la de `/api/v2/app/version` es fija, «v4.3.3»). Pide sesión si Mularr tiene AUTH activado.
            ServiceKind::Amule => ("/api/amule/info", "/version"),
        };
        let body = self.request(ApiRequest::get(path)).await?.body;
        let v = if pointer.is_empty() { Some(&body) } else { body.pointer(pointer) };
        Ok(v.and_then(Value::as_str).unwrap_or("?").to_string())
    }
}

/// Consulta `clave=valor&…` con los espacios como %20 en lugar de «+».
fn encode_query_pct20(pairs: &[(String, String)]) -> String {
    let enc = |s: &str| url::form_urlencoded::byte_serialize(s.as_bytes()).collect::<String>().replace('+', "%20");
    pairs.iter().map(|(k, v)| format!("{}={}", enc(k), enc(v))).collect::<Vec<_>>().join("&")
}
