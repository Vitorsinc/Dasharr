//! Actualización desde las Releases de GitHub: compara la última versión publicada con la instalada,
//! descarga el instalador `-setup.exe`, comprueba su SHA-256 y lo ejecuta en modo pasivo.
//! En Android el paquete es `_android.apk`: se descarga dentro de la app, se comprueba y se abre el instalador
//! del sistema, que solo pide confirmar (una app no puede instalarse a sí misma sin ese paso).

use std::cmp::Ordering;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Runtime};

/// Repositorio donde se publican las versiones (debe ser público para descargar sin sesión).
pub const RELEASES_REPO: &str = "Vitorsinc/Dasharr";

/// Etiqueta de la versión de prueba: CI la vuelve a publicar con cada cambio que entra en la rama dev.
/// No puede llamarse «dev»: una etiqueta con el nombre de la rama confunde a `git fetch origin dev`.
pub const DEV_TAG: &str = "dev-latest";

/// Final del nombre del archivo que instala Dasharr en este sistema.
#[cfg(not(target_os = "android"))]
pub const INSTALLER_SUFFIX: &str = "-setup.exe";
#[cfg(target_os = "android")]
pub const INSTALLER_SUFFIX: &str = "_android.apk";

#[derive(Deserialize)]
struct GhRelease {
    tag_name: String,
    /// Título de la Release. En la de prueba lleva su número al final: «Dasharr Dev 233».
    #[serde(default)]
    name: Option<String>,
    body: Option<String>,
    assets: Vec<GhAsset>,
}

#[derive(Deserialize)]
struct GhAsset {
    name: String,
    browser_download_url: String,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    pub notes: String,
    pub installer_url: String,
    pub checksum_url: Option<String>,
}

fn parse_version(v: &str) -> Option<(u64, u64, u64)> {
    let mut it = v.trim().trim_start_matches('v').split(['.', '-', '+']).map(|p| p.parse::<u64>().ok());
    Some((it.next()??, it.next()??, it.next()??))
}

/// `Greater` si `latest` es más nueva que `current`.
pub fn compare_versions(latest: &str, current: &str) -> Option<Ordering> {
    Some(parse_version(latest)?.cmp(&parse_version(current)?))
}

fn pick_update(release: GhRelease, current: &str) -> Option<UpdateInfo> {
    if compare_versions(&release.tag_name, current)? != Ordering::Greater {
        return None;
    }
    let installer = release.assets.iter().find(|a| a.name.ends_with(INSTALLER_SUFFIX))?;
    let checksum = release.assets.iter().find(|a| a.name == format!("{}.sha256", installer.name));
    Some(UpdateInfo {
        version: release.tag_name.trim_start_matches('v').to_string(),
        notes: release.body.unwrap_or_default(),
        installer_url: installer.browser_download_url.clone(),
        checksum_url: checksum.map(|a| a.browser_download_url.clone()),
    })
}

/// Número de la versión de prueba: el último número del título («Dasharr Dev 233» -> 233).
fn dev_number(release: &GhRelease) -> Option<u64> {
    release.name.as_deref()?.split_whitespace().last()?.parse().ok()
}

/// Versión de prueba: hay actualización si su número (cuántos cambios lleva la rama dev) es mayor que el de la
/// instalada. Una instalación de antes, que en vez de número tenía un commit, se actualiza siempre.
/// Exige la suma SHA-256 (si aún no está subida, la publicación está a medias y se mira en la próxima comprobación).
fn pick_dev_update(release: GhRelease, current_build: &str, current_version: &str) -> Option<UpdateInfo> {
    let number = dev_number(&release)?;
    if current_build.trim().parse::<u64>().is_ok_and(|current| number <= current) {
        return None;
    }
    let installer = release.assets.iter().find(|a| a.name.ends_with(INSTALLER_SUFFIX))?;
    let checksum = release.assets.iter().find(|a| a.name == format!("{}.sha256", installer.name))?;
    // "Dasharr_0.5.0_x64-setup.exe" / "Dasharr_0.5.0_android.apk" -> "0.5.0"
    let version = installer.name.split('_').nth(1).unwrap_or("?");
    // La versión de prueba puede llevar tiempo sin publicarse: nunca se ofrece una versión más vieja que la instalada.
    if compare_versions(version, current_version) == Some(Ordering::Less) {
        return None;
    }
    Some(UpdateInfo {
        version: format!("{version} · dev {number}"),
        notes: release.body.unwrap_or_default(),
        installer_url: installer.browser_download_url.clone(),
        checksum_url: Some(checksum.browser_download_url.clone()),
    })
}

fn http() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(concat!("Dasharr/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| e.to_string())
}

/// Devuelve la versión nueva si la hay; `None` si ya está al día. Con `dev = true` mira la versión de prueba
/// (rama dev) y la compara con el commit instalado (`build`); si no, la última versión publicada.
#[tauri::command]
pub async fn check_update<R: Runtime>(app: AppHandle<R>, dev: Option<bool>, build: Option<String>) -> Result<Option<UpdateInfo>, String> {
    let current = app.package_info().version.to_string();
    let dev = dev.unwrap_or(false);
    let url = if dev {
        format!("https://api.github.com/repos/{RELEASES_REPO}/releases/tags/{DEV_TAG}")
    } else {
        format!("https://api.github.com/repos/{RELEASES_REPO}/releases/latest")
    };
    let res = http()?.get(url).header("Accept", "application/vnd.github+json").send().await.map_err(|e| e.to_string())?;
    if res.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None); // aún no hay versiones publicadas (o el repositorio no es público)
    }
    let release: GhRelease = res.error_for_status().map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
    Ok(if dev { pick_dev_update(release, build.as_deref().unwrap_or_default(), &current) } else { pick_update(release, &current) })
}

fn allowed(url: &str) -> bool {
    url.starts_with(&format!("https://github.com/{RELEASES_REPO}/releases/download/"))
}

/// Descarga el instalador avisando del progreso (evento `update-progress`, de 0 a 100) y, si hay suma
/// SHA-256 publicada, comprueba que coincide. Con `require_checksum` la suma es obligatoria.
async fn download_verified<R: Runtime>(
    app: &AppHandle<R>,
    installer_url: &str,
    checksum_url: Option<&str>,
    require_checksum: bool,
) -> Result<Vec<u8>, String> {
    use tauri::Emitter;
    if !allowed(installer_url) || checksum_url.is_some_and(|u| !allowed(u)) {
        return Err("dirección de descarga no permitida".into());
    }
    if require_checksum && checksum_url.is_none() {
        return Err("la versión publicada no trae suma de comprobación".into());
    }
    let client = http()?;
    let mut res = client.get(installer_url).send().await.and_then(|r| r.error_for_status()).map_err(|e| e.to_string())?;
    let total = res.content_length().unwrap_or(0);
    let mut bytes = Vec::with_capacity(total as usize);
    let mut last_pct = u64::MAX;
    while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
        bytes.extend_from_slice(&chunk);
        if total > 0 {
            let pct = (bytes.len() as u64 * 100 / total).min(100);
            if pct != last_pct {
                last_pct = pct;
                let _ = app.emit("update-progress", pct);
            }
        }
    }
    if let Some(url) = checksum_url {
        let expected = client.get(url).send().await.and_then(|r| r.error_for_status()).map_err(|e| e.to_string())?;
        let expected = expected.text().await.map_err(|e| e.to_string())?;
        let expected = expected.split_whitespace().next().unwrap_or_default().to_ascii_lowercase();
        let actual = format!("{:x}", Sha256::digest(&bytes));
        if expected != actual {
            log::error!("Actualización descartada: el SHA-256 no coincide");
            return Err("el instalador descargado no coincide con su suma de comprobación".into());
        }
    }
    Ok(bytes)
}

/// Android: la app descarga la APK, comprueba su SHA-256 y abre el instalador del sistema
/// (`ApkInstallerPlugin`, en gen/android), que solo pide confirmar. Android no deja que una app se
/// instale a sí misma sin ese paso.
#[cfg(target_os = "android")]
pub mod android {
    use std::sync::OnceLock;

    use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
    use tauri::Wry;

    static HANDLE: OnceLock<PluginHandle<Wry>> = OnceLock::new();

    pub fn plugin() -> TauriPlugin<Wry> {
        Builder::new("apk-installer")
            .setup(|_app, api| {
                let handle = api.register_android_plugin("com.vitorsinc.dasharr", "ApkInstallerPlugin")?;
                let _ = HANDLE.set(handle);
                Ok(())
            })
            .build()
    }

    pub async fn install(path: &std::path::Path) -> Result<(), String> {
        let handle = HANDLE.get().ok_or("El instalador de actualizaciones no está listo.")?;
        handle
            .run_mobile_plugin_async::<serde_json::Value>("install", serde_json::json!({ "path": path.to_string_lossy() }))
            .await
            .map(|_| ())
            .map_err(|e| match e {
                tauri::plugin::mobile::PluginInvokeError::InvokeRejected(r) => r.message.unwrap_or_else(|| "Android no ha abierto el instalador.".into()),
                other => other.to_string(),
            })
    }
}

#[cfg(mobile)]
#[tauri::command]
pub async fn install_update<R: Runtime>(app: AppHandle<R>, installer_url: String, checksum_url: Option<String>) -> Result<(), String> {
    use tauri::Manager;
    let bytes = download_verified(&app, &installer_url, checksum_url.as_deref(), true).await?;
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("updates");
    // Solo se guarda la última: las APK de antes sobran.
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("dasharr-update.apk");
    std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    log::info!("Actualización descargada y comprobada ({} bytes); abriendo el instalador de Android", bytes.len());
    #[cfg(target_os = "android")]
    return android::install(&path).await;
    #[cfg(not(target_os = "android"))]
    Err("actualizar desde la app solo funciona en Android".into())
}

#[cfg(desktop)]
#[tauri::command]
pub async fn install_update<R: Runtime>(app: AppHandle<R>, installer_url: String, checksum_url: Option<String>) -> Result<(), String> {
    let bytes = download_verified(&app, &installer_url, checksum_url.as_deref(), false).await?;
    let path = std::env::temp_dir().join(installer_url.rsplit('/').next().unwrap_or("dasharr-setup.exe"));
    std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    log::info!("Instalando actualización desde {}", installer_url);
    // /P = instalación pasiva de NSIS (solo barra de progreso); /R vuelve a abrir Dasharr al terminar.
    std::process::Command::new(&path).args(["/P", "/R"]).spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn release(tag: &str) -> GhRelease {
        GhRelease {
            tag_name: tag.into(),
            name: Some(format!("Dasharr {tag}")),
            body: Some("notas".into()),
            assets: vec![
                GhAsset { name: "Dasharr_0.2.0_x64-setup.exe".into(), browser_download_url: "https://github.com/x/setup.exe".into() },
                GhAsset { name: "Dasharr_0.2.0_x64-setup.exe.sha256".into(), browser_download_url: "https://github.com/x/sha".into() },
                GhAsset { name: "Dasharr_0.2.0_x64_en-US.msi".into(), browser_download_url: "https://github.com/x/msi".into() },
            ],
        }
    }

    #[test]
    fn compares_semver() {
        assert_eq!(compare_versions("v0.10.0", "0.9.3"), Some(Ordering::Greater));
        assert_eq!(compare_versions("v0.2.0", "0.2.0"), Some(Ordering::Equal));
        assert_eq!(compare_versions("v1.0.0", "1.0.1"), Some(Ordering::Less));
        assert_eq!(compare_versions("nightly", "1.0.0"), None);
    }

    #[test]
    fn picks_setup_exe_only_when_newer() {
        let u = pick_update(release("v0.2.0"), "0.1.0").unwrap();
        assert_eq!(u.version, "0.2.0");
        assert_eq!(u.installer_url, "https://github.com/x/setup.exe");
        assert_eq!(u.checksum_url.as_deref(), Some("https://github.com/x/sha"));
        assert!(pick_update(release("v0.2.0"), "0.2.0").is_none());
    }

    fn dev_release(name: &str) -> GhRelease {
        GhRelease { name: Some(name.into()), ..release("dev-latest") }
    }

    #[test]
    fn dev_update_when_number_is_higher() {
        let u = pick_dev_update(dev_release("Dasharr Dev 233"), "230", "0.1.0").unwrap();
        assert_eq!(u.version, "0.2.0 · dev 233");
        assert_eq!(u.checksum_url.as_deref(), Some("https://github.com/x/sha"));
        assert!(pick_dev_update(dev_release("Dasharr Dev 233"), "233", "0.1.0").is_none());
        assert!(pick_dev_update(dev_release("Dasharr Dev 233"), "240", "0.1.0").is_none());
        // Las instalaciones de antes tenían un commit en vez de número: se actualizan a la numerada.
        assert!(pick_dev_update(dev_release("Dasharr Dev 233"), "0ff1ce0", "0.1.0").is_some());
    }

    #[test]
    fn dev_update_needs_checksum_and_number() {
        let mut r = dev_release("Dasharr Dev 233");
        r.assets.retain(|a| !a.name.ends_with(".sha256"));
        assert!(pick_dev_update(r, "1", "0.1.0").is_none());
        // Título antiguo, con commit en vez de número: no se puede saber si es más nueva.
        assert!(pick_dev_update(dev_release("Dasharr Dev (abc1234)"), "1", "0.1.0").is_none());
    }

    #[test]
    fn dev_update_never_goes_back_a_version() {
        // dev-latest con 0.2.0 no se ofrece a quien ya tiene la 0.10.0, aunque su número sea mayor.
        assert!(pick_dev_update(dev_release("Dasharr Dev 233"), "1", "0.10.0").is_none());
        assert!(pick_dev_update(dev_release("Dasharr Dev 233"), "1", "0.2.0").is_some());
    }

    #[test]
    fn only_downloads_from_own_releases() {
        assert!(allowed(&format!("https://github.com/{RELEASES_REPO}/releases/download/v0.2.0/a.exe")));
        assert!(!allowed("https://evil.example/releases/download/a.exe"));
    }
}
