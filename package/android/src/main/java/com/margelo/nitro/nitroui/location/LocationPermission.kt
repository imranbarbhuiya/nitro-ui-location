package com.margelo.nitro.nitroui.location

import android.Manifest
import android.content.Context
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.fragment.app.FragmentActivity
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.resolved
import com.margelo.nitro.renderer.AndroidHost
import java.util.UUID

/**
 * The foreground location permission (`ACCESS_FINE_LOCATION` and
 * `ACCESS_COARSE_LOCATION`), asked through the Activity's result registry.
 * Coarse alone is "granted" with `reduced` accuracy. Android doesn't say
 * whether a denied permission can still prompt, so this tracks it the way
 * react-native-permissions does: a denial while the system wanted a
 * rationale shown, or a second denial, means "don't ask again". That's kept
 * in SharedPreferences. Lives on the main Looper.
 */
internal class LocationPermission(private val context: () -> Context) {
  private var pending: Promise<NativePermissionResponse>? = null
  private var launcher: ActivityResultLauncher<Array<String>>? = null

  private val prefs: SharedPreferences
    get() = context().getSharedPreferences("nitro-ui-location.permissions", Context.MODE_PRIVATE)

  private val activity: FragmentActivity?
    get() = try {
      AndroidHost.activity
    } catch (_: IllegalStateException) {
      null
    }

  private fun isGranted(permission: String) =
    context().checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

  private val fine: Boolean get() = isGranted(Manifest.permission.ACCESS_FINE_LOCATION)
  private val coarse: Boolean get() = isGranted(Manifest.permission.ACCESS_COARSE_LOCATION)

  /** Whether any foreground location is granted. */
  val isAuthorized: Boolean get() = fine || coarse

  private fun rationale(): Boolean {
    val activity = activity ?: return false
    return PERMISSIONS.any(activity::shouldShowRequestPermissionRationale)
  }

  fun current(): NativePermissionResponse {
    if (fine) return NativePermissionResponse(PermissionStatus.GRANTED, true, LocationPermissionAccuracy.FULL)
    if (coarse) return NativePermissionResponse(PermissionStatus.GRANTED, true, LocationPermissionAccuracy.REDUCED)
    val rationale = rationale()
    return when (prefs.getString(KEY, null)) {
      BLOCKED -> NativePermissionResponse(PermissionStatus.DENIED, rationale, null)
      DENIED -> NativePermissionResponse(PermissionStatus.DENIED, true, null)
      else ->
        if (rationale) NativePermissionResponse(PermissionStatus.DENIED, true, null)
        else NativePermissionResponse(PermissionStatus.UNDETERMINED, true, null)
    }
  }

  /**
   * Prompts unless precise location is already granted. With approximate
   * location granted, Android offers the upgrade to precise.
   */
  fun request(): Promise<NativePermissionResponse> {
    if (fine) return Promise.resolved(current())
    val undeclared = PERMISSIONS.filterNot(declared()::contains)
    if (undeclared.size == PERMISSIONS.size) {
      // Android denies an undeclared permission without showing anything.
      return Promise.rejected(
        LocationException(
          LocationException.Code.FAILED,
          "This app's AndroidManifest.xml doesn't declare ACCESS_FINE_LOCATION or ACCESS_COARSE_LOCATION."
        )
      )
    }
    pending?.let { return it }
    val activity = activity
      ?: return Promise.rejected(
        LocationException(LocationException.Code.FAILED, "There's no screen to show the permission dialog over.")
      )
    val asking = PERMISSIONS.filterNot(undeclared::contains)
    val rationaleBefore = asking.any(activity::shouldShowRequestPermissionRationale)
    val promise = Promise<NativePermissionResponse>()
    pending = promise
    try {
      val registered = activity.activityResultRegistry.register(
        "nitro-ui-location.permission.${UUID.randomUUID()}",
        ActivityResultContracts.RequestMultiplePermissions()
      ) { results -> finish(promise, results, rationaleBefore) }
      launcher = registered
      registered.launch(asking.toTypedArray())
    } catch (error: RuntimeException) {
      launcher?.unregister()
      launcher = null
      pending = null
      return Promise.rejected(error)
    }
    return promise
  }

  private fun finish(promise: Promise<NativePermissionResponse>, results: Map<String, Boolean>, rationaleBefore: Boolean) {
    if (pending !== promise) return
    launcher?.unregister()
    launcher = null
    pending = null
    // An empty result means the request was interrupted, not answered.
    if (results.isNotEmpty()) {
      val before = prefs.getString(KEY, null)
      val editor = prefs.edit()
      when {
        isAuthorized -> editor.remove(KEY)
        // Denied once: the system will prompt again, with a rationale first.
        rationale() -> editor.putString(KEY, DENIED)
        // Denied again, or "Don't ask again": the system won't prompt.
        rationaleBefore || before != null -> editor.putString(KEY, BLOCKED)
        // Neither: the dialog was dismissed, which doesn't count as an answer.
        else -> {}
      }
      editor.apply()
    }
    promise.resolve(current())
  }

  private fun declared(): Set<String> {
    val ctx = context()
    val info = if (Build.VERSION.SDK_INT >= 33) {
      ctx.packageManager.getPackageInfo(ctx.packageName, PackageManager.PackageInfoFlags.of(PackageManager.GET_PERMISSIONS.toLong()))
    } else {
      @Suppress("DEPRECATION")
      ctx.packageManager.getPackageInfo(ctx.packageName, PackageManager.GET_PERMISSIONS)
    }
    return info.requestedPermissions?.toSet() ?: emptySet()
  }

  companion object {
    private val PERMISSIONS = listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
    private const val KEY = "location-foreground"
    private const val DENIED = "denied"
    private const val BLOCKED = "blocked"
  }
}
