//! aMule a través de Mularr: la API de qBittorrent va bajo `/api/as-qbittorrent`, la propia de Mularr sin prefijo.
use dasharr_core::{ApiBody, ApiError, ApiRequest, ServiceClient, ServiceConfig, ServiceKind, ServiceSecrets};
use serde_json::json;
use wiremock::matchers::{body_string, header, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

const PREFIX: &str = "/api/as-qbittorrent";

fn cfg(url: &str) -> ServiceConfig {
    ServiceConfig { local_url: Some(url.into()), external_url: None, enabled: true }
}

async fn version_ok(s: &MockServer) {
    Mock::given(path(format!("{PREFIX}/api/v2/app/version")))
        .respond_with(ResponseTemplate::new(200).set_body_string("v4.3.3"))
        .mount(s)
        .await;
}

#[tokio::test]
async fn probe_uses_prefixed_version() {
    let s = MockServer::start().await;
    version_ok(&s).await;
    let c = ServiceClient::new(ServiceKind::Amule, cfg(&s.uri()), ServiceSecrets::default());
    assert_eq!(c.probe().await, dasharr_core::Route::Local);
}

#[tokio::test]
async fn open_mode_prefixes_qbit_paths_without_login() {
    let s = MockServer::start().await;
    version_ok(&s).await;
    Mock::given(path(format!("{PREFIX}/api/v2/auth/login"))).respond_with(ResponseTemplate::new(500)).expect(0).mount(&s).await;
    Mock::given(path(format!("{PREFIX}/api/v2/torrents/info")))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!([{"hash": "h1", "name": "a.mkv"}])))
        .mount(&s)
        .await;
    Mock::given(method("POST"))
        .and(path(format!("{PREFIX}/api/v2/torrents/add")))
        .and(body_string("urls=magnet%3A%3Fdn%3Dx"))
        .respond_with(ResponseTemplate::new(200).set_body_string("Ok."))
        .mount(&s)
        .await;
    Mock::given(path("/api/amule/info")).respond_with(ResponseTemplate::new(200).set_body_json(json!({"version": "3.1.0"}))).mount(&s).await;
    let c = ServiceClient::new(ServiceKind::Amule, cfg(&s.uri()), ServiceSecrets::default());
    let r = c.request(ApiRequest::get("/api/v2/torrents/info")).await.unwrap();
    assert_eq!(r.body[0]["hash"], "h1");
    let add = ApiRequest {
        method: "POST".into(),
        path: "/api/v2/torrents/add".into(),
        query: vec![],
        body: Some(ApiBody::Form(vec![("urls".into(), "magnet:?dn=x".into())])),
    };
    assert_eq!(c.request(add).await.unwrap().body, json!("Ok."));
    // La API propia de Mularr no lleva el prefijo; la prueba devuelve la versión de aMule.
    assert_eq!(c.test().await.unwrap(), "3.1.0");
}

#[tokio::test]
async fn logs_in_like_qbittorrent_and_sends_cookie_everywhere() {
    let s = MockServer::start().await;
    version_ok(&s).await;
    Mock::given(method("POST"))
        .and(path(format!("{PREFIX}/api/v2/auth/login")))
        .and(body_string("username=admin&password=secret"))
        .respond_with(ResponseTemplate::new(200).set_body_string("Ok.").insert_header("Set-Cookie", "SID=jwt1; HttpOnly; Path=/"))
        .expect(1)
        .mount(&s)
        .await;
    Mock::given(path(format!("{PREFIX}/api/v2/torrents/categories")))
        .and(header("Cookie", "SID=jwt1"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"radarr": {"name": "radarr"}})))
        .mount(&s)
        .await;
    Mock::given(path("/api/amule/status"))
        .and(header("Cookie", "SID=jwt1"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"downloadSpeed": 5})))
        .mount(&s)
        .await;
    let secrets = ServiceSecrets { username: Some("admin".into()), password: Some("secret".into()), ..Default::default() };
    let c = ServiceClient::new(ServiceKind::Amule, cfg(&s.uri()), secrets);
    assert_eq!(c.request(ApiRequest::get("/api/v2/torrents/categories")).await.unwrap().status, 200);
    assert_eq!(c.request(ApiRequest::get("/api/amule/status")).await.unwrap().body["downloadSpeed"], 5);
}

#[tokio::test]
async fn api_key_goes_in_header_without_login() {
    let s = MockServer::start().await;
    version_ok(&s).await;
    Mock::given(path(format!("{PREFIX}/api/v2/auth/login"))).respond_with(ResponseTemplate::new(500)).expect(0).mount(&s).await;
    Mock::given(path("/api/amule/info"))
        .and(header("X-API-Key", "mk"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"version": "3.1.0"})))
        .mount(&s)
        .await;
    let secrets = ServiceSecrets { api_key: Some("mk".into()), ..Default::default() };
    let c = ServiceClient::new(ServiceKind::Amule, cfg(&s.uri()), secrets);
    assert_eq!(c.test().await.unwrap(), "3.1.0");
}

#[tokio::test]
async fn own_api_401_relogs_once_then_is_unauthorized() {
    let s = MockServer::start().await;
    version_ok(&s).await;
    Mock::given(path(format!("{PREFIX}/api/v2/auth/login")))
        .respond_with(ResponseTemplate::new(200).set_body_string("Ok.").insert_header("Set-Cookie", "SID=jwt1; Path=/"))
        .expect(2)
        .mount(&s)
        .await;
    Mock::given(path("/api/amule/info")).respond_with(ResponseTemplate::new(401).set_body_json(json!({"error": "Unauthorized"}))).expect(2).mount(&s).await;
    let secrets = ServiceSecrets { username: Some("admin".into()), password: Some("secret".into()), ..Default::default() };
    let c = ServiceClient::new(ServiceKind::Amule, cfg(&s.uri()), secrets);
    assert_eq!(c.test().await.unwrap_err(), ApiError::Unauthorized);
}
