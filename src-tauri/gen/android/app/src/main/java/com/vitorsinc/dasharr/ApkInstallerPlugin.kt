package com.vitorsinc.dasharr

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.result.ActivityResult
import androidx.core.content.FileProvider
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class InstallArgs {
  /** Ruta de la APK ya descargada y comprobada (en la caché de la app). */
  var path: String = ""
}

/**
 * Actualización dentro de la app: abre el instalador de Android con la APK que Dasharr ya ha descargado.
 * Antes comprueba que la APK es de esta misma app (mismo paquete y misma firma). La primera vez Android pide
 * el permiso «Instalar apps desconocidas» para Dasharr: se abre esa pantalla y, al volver, se sigue.
 */
@TauriPlugin
class ApkInstallerPlugin(private val activity: Activity) : Plugin(activity) {

  @Command
  fun install(invoke: Invoke) {
    val args = invoke.parseArgs(InstallArgs::class.java)
    val file = File(args.path)
    if (!file.isFile) {
      invoke.reject("No se encuentra la actualización descargada.", "missing")
      return
    }
    val problem = checkSameApp(file)
    if (problem != null) {
      invoke.reject(problem, "mismatch")
      return
    }
    if (needsPermission()) {
      val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.packageName))
      startActivityForResult(invoke, intent, "onPermission")
      return
    }
    launchInstaller(invoke, file)
  }

  @ActivityCallback
  fun onPermission(invoke: Invoke, @Suppress("UNUSED_PARAMETER") result: ActivityResult) {
    if (needsPermission()) {
      invoke.reject("Sin el permiso «Instalar apps desconocidas» Dasharr no puede actualizarse sola.", "permission")
      return
    }
    launchInstaller(invoke, File(invoke.parseArgs(InstallArgs::class.java).path))
  }

  private fun needsPermission(): Boolean =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.packageManager.canRequestPackageInstalls()

  private fun launchInstaller(invoke: Invoke, file: File) {
    try {
      val uri = FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", file)
      val intent = Intent(Intent.ACTION_VIEW)
        .setDataAndType(uri, "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      activity.startActivity(intent)
      invoke.resolve()
    } catch (e: Exception) {
      invoke.reject(e.message ?: "No se pudo abrir el instalador de Android.", "failed", e)
    }
  }

  /** null si la APK es una versión de esta misma app; si no, el motivo para no instalarla. */
  private fun checkSameApp(file: File): String? {
    val pm = activity.packageManager
    @Suppress("DEPRECATION")
    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
    val archive: PackageInfo = pm.getPackageArchiveInfo(file.path, flags)
      ?: return "La actualización descargada no es una APK válida."
    if (archive.packageName != activity.packageName) {
      return "La actualización descargada es de otra app (${archive.packageName})."
    }
    val installed = pm.getPackageInfo(activity.packageName, flags)
    val a = signatures(archive)
    val b = signatures(installed)
    // Si Android no deja leer alguna de las firmas, decide el propio instalador (rechaza una firma distinta).
    if (a.isNotEmpty() && b.isNotEmpty() && a != b) {
      return "La actualización está firmada con otra clave y Android no la instalaría encima."
    }
    return null
  }

  @Suppress("DEPRECATION")
  private fun signatures(info: PackageInfo): Set<String> {
    val sigs = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      info.signingInfo?.let { if (it.hasMultipleSigners()) it.apkContentsSigners else it.signingCertificateHistory }
    } else {
      info.signatures
    }
    return sigs?.map { it.toCharsString() }?.toSet() ?: emptySet()
  }
}
