package expo.modules.sidelinenotifications

import android.app.ActivityOptions
import android.location.Address
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.UpdateAvailability
import android.location.Geocoder
import expo.modules.kotlin.Promise
import java.util.Locale
import android.app.RemoteInput
import android.os.Build
import android.content.ComponentName
import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.service.notification.NotificationListenerService
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

class SidelineNotificationsModule : Module() {
  private companion object { const val TEAMSNAP = "com.teamsnap.teamsnap" }

  private val context get() = requireNotNull(appContext.reactContext) { "No React context" }
  private var observer: ((CapturedMessage) -> Unit)? = null

  private fun enabled() = NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)

  override fun definition() = ModuleDefinition {
    Name("SidelineNotifications")

    Events("onMessage")

    /** Whether the user has granted Notification access to Sideline. */
    Function("isEnabled") { enabled() }

    Function("isConnected") { GcNotificationListener.connected }

    /**
     * Opens Sideline's own "Allow notification access" switch (Android 11+), falling back to the
     * full Notification access list on older versions.
     */
    Function("openSettings") {
      val detail = Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
        .putExtra(
          Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
          ComponentName(context, GcNotificationListener::class.java).flattenToString(),
        )
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) context.startActivity(detail)
        else throw IllegalStateException()
      } catch (_: Exception) {
        context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }

    /** Ask Android to reconnect the listener (it can be dropped after the app is updated). */
    Function("rebind") {
      if (enabled()) {
        NotificationListenerService.requestRebind(ComponentName(context, GcNotificationListener::class.java))
      }
    }

    Function("getMessages") {
      val replyable = NotificationStore.replyActions.keys
      NotificationStore.all(context).map { it.toMap(it.conversation in replyable) }
    }

    Function("canReply") { conversation: String -> NotificationStore.replyActions.containsKey(conversation) }

    /** Replies through GameChanger's own notification Reply action. */
    AsyncFunction("reply") { conversation: String, text: String ->
      val action = NotificationStore.replyActions[conversation]
        ?: throw IllegalStateException("No reply available — reply works for chats with a recent GameChanger notification.")
      val inputs = action.remoteInputs ?: throw IllegalStateException("This notification can't be replied to.")
      val intent = Intent()
      val results = Bundle()
      inputs.forEach { results.putCharSequence(it.resultKey, text) }
      RemoteInput.addResultsToIntent(inputs, intent, results)
      action.actionIntent.send(context, 0, intent)
      val now = System.currentTimeMillis()
      NotificationStore.addAll(context, listOf(
        CapturedMessage("sideline:${now}", "com.gc.teammanager", conversation, "You", text, now, true),
      ))
      true
    }

    /**
     * Opens a chat in its own app, best first:
     *  1. the chat's latest notification tap action (lands right in that conversation) → "chat";
     *  2. [uri], a link into that app (e.g. the team's page) → "team";
     *  3. the app's main screen → "app".
     * Returns "none" when the app isn't installed (caller falls back to the website).
     */
    Function("openApp") { pkg: String, conversation: String?, uri: String?, teamName: String?, chatName: String? ->
      val key = conversation?.let { NotificationStore.openKey(pkg, it) }
      val pi = key?.let { NotificationStore.openIntents[it] }
      if (pi != null) {
        try {
          val opts = ActivityOptions.makeBasic()
          if (Build.VERSION.SDK_INT >= 34) {
            @Suppress("DEPRECATION")
            opts.setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED)
          }
          pi.send(context, 0, null, null, null, null, opts.toBundle())
          // TeamSnap's tap actions are single-use: forget every name that pointed at this one.
          if (pkg in GcNotificationListener.OPEN_ONLY_PACKAGES) NotificationStore.openIntents.values.removeAll { it == pi }
          return@Function "chat"
        } catch (_: Exception) {
          NotificationStore.openIntents.values.removeAll { it == pi } // used or expired
        }
      }
      if (!uri.isNullOrEmpty()) {
        val view = Intent(Intent.ACTION_VIEW, android.net.Uri.parse(uri)).setPackage(pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { context.startActivity(view); return@Function "team" } catch (_: Exception) {}
      }
      val launch = context.packageManager.getLaunchIntentForPackage(pkg) ?: return@Function "none"
      context.startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      "app"
    }

    /**
     * Opens TeamSnap's main screen the way its own notifications do: on a team's tab
     * ([navItem]: 3 = Messages), optionally going on to [links], TeamSnap's in-app links such as
     * teamsnap://forum_topic_detail?topic_id=…. Returns false if TeamSnap couldn't be started.
     */
    Function("openTeamSnap") { teamId: String?, links: List<String>, navItem: Int ->
      val intent = Intent().setComponent(ComponentName(TEAMSNAP, "$TEAMSNAP.features.user.UserActivity"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        .putExtra("initial_team_nav_item", navItem)
      if (!teamId.isNullOrEmpty()) intent.putExtra("team_id", teamId)
      // TeamSnap reads this as a Serializable list of link strings.
      if (links.isNotEmpty()) intent.putExtra("deep_links", ArrayList(links) as java.io.Serializable)
      try { context.startActivity(intent); true } catch (_: Exception) { false }
    }

    /**
     * Looks an address up with the phone's geocoder. Unlike expo-location this needs no location
     * permission: it never reads where the phone is. Resolves [lat, lng], or null if not found.
     */
    AsyncFunction("geocode") { address: String, promise: Promise ->
      lookup(promise, { g, done -> g.getFromLocationName(address, 1, geocodeListener(done)) }, { g -> @Suppress("DEPRECATION") g.getFromLocationName(address, 1) }) { a ->
        listOf(a.latitude, a.longitude)
      }
    }

    /** Like geocode, plus what was matched: street, city, state, zip. Null if not found. */
    AsyncFunction("findAddress") { address: String, promise: Promise ->
      lookup(promise, { g, done -> g.getFromLocationName(address, 1, geocodeListener(done)) }, { g -> @Suppress("DEPRECATION") g.getFromLocationName(address, 1) }) { a ->
        mapOf(
          "lat" to a.latitude, "lng" to a.longitude,
          "street" to listOfNotNull(a.subThoroughfare, a.thoroughfare).joinToString(" ").ifEmpty { null },
          "city" to (a.locality ?: a.subAdminArea), "state" to a.adminArea, "zip" to a.postalCode,
          "name" to a.featureName,
        )
      }
    }

    /** "Town, State" around a point, or null. Needs no location permission. */
    AsyncFunction("areaAround") { lat: Double, lng: Double, promise: Promise ->
      lookup(promise, { g, done -> g.getFromLocation(lat, lng, 1, geocodeListener(done)) }, { g -> @Suppress("DEPRECATION") g.getFromLocation(lat, lng, 1) }) { a ->
        listOfNotNull(a.locality ?: a.subAdminArea, a.adminArea).joinToString(", ").ifEmpty { null }
      }
    }

    /**
     * Asks Google Play whether a newer version is out. Resolves { available, versionCode } or null
     * when Play can't tell (not installed from Play, offline, no Play Store).
     */
    AsyncFunction("checkForUpdate") { promise: Promise ->
      try {
        AppUpdateManagerFactory.create(context).appUpdateInfo
          .addOnSuccessListener { info ->
            val avail = info.updateAvailability()
            promise.resolve(mapOf(
              "available" to (avail == UpdateAvailability.UPDATE_AVAILABLE || avail == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS),
              "versionCode" to info.availableVersionCode(),
            ))
          }
          .addOnFailureListener { promise.resolve(null) }
      } catch (_: Exception) {
        promise.resolve(null)
      }
    }

    /**
     * Starts Google Play's update screen (download, install, restart). Resolves "started", or
     * "store" after opening the Play listing when the in-app update can't run.
     */
    AsyncFunction("startUpdate") { promise: Promise ->
      val activity = appContext.currentActivity
      val openStore = {
        val store = Intent(Intent.ACTION_VIEW, android.net.Uri.parse("market://details?id=" + context.packageName))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { context.startActivity(store) } catch (_: Exception) {
          context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://play.google.com/store/apps/details?id=" + context.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
        promise.resolve("store")
      }
      if (activity == null) { openStore(); return@AsyncFunction }
      try {
        val manager = AppUpdateManagerFactory.create(context)
        manager.appUpdateInfo
          .addOnSuccessListener { info ->
            val avail = info.updateAvailability()
            val ready = avail == UpdateAvailability.UPDATE_AVAILABLE || avail == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS
            if (ready && info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)) {
              manager.startUpdateFlow(info, activity, AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build())
              promise.resolve("started")
            } else openStore()
          }
          .addOnFailureListener { openStore() }
      } catch (_: Exception) {
        openStore()
      }
    }

    /**
     * This app's signing certificate SHA-1 (hex, no colons), sent with Google API calls whose key
     * only works for this app. Null if it can't be read.
     */
    Function("signingSha1") {
      try {
        val pm = context.packageManager
        val sig = if (Build.VERSION.SDK_INT >= 28) {
          pm.getPackageInfo(context.packageName, android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES)
            .signingInfo?.apkContentsSigners?.firstOrNull()
        } else {
          @Suppress("DEPRECATION")
          pm.getPackageInfo(context.packageName, android.content.pm.PackageManager.GET_SIGNATURES).signatures?.firstOrNull()
        }
        sig?.let { java.security.MessageDigest.getInstance("SHA-1").digest(it.toByteArray()).joinToString("") { b -> "%02X".format(b) } }
      } catch (_: Exception) {
        null
      }
    }

    /** Sideline's App info screen (where "Allow restricted settings" lives for sideloaded apps). */
    Function("openAppInfo") {
      context.startActivity(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + context.packageName))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }

    /** Chats in [pkg] that can be opened directly (they've had a notification since Sideline started). */
    Function("openTargets") { pkg: String -> NotificationStore.openTargets(pkg) }

    Function("clear") { NotificationStore.clear(context) }

    /** Structure (field names, action titles) of the last GameChanger notification — no message content. */
    Function("debugShape") { NotificationStore.lastShape + "\n" + NotificationStore.openOnlyShape }

    OnStartObserving("onMessage") {
      val weak = WeakReference(this@SidelineNotificationsModule)
      val o: (CapturedMessage) -> Unit = { m ->
        weak.get()?.sendEvent("onMessage", Bundle().apply { putString("conversation", m.conversation) })
      }
      observer = o
      NotificationStore.observers.add(o)
    }

    OnStopObserving("onMessage") {
      observer?.let { NotificationStore.observers.remove(it) }
      observer = null
    }
  }

  private fun geocodeListener(done: (List<Address>) -> Unit) = object : Geocoder.GeocodeListener {
    override fun onGeocode(addresses: MutableList<Address>) = done(addresses)
    override fun onError(errorMessage: String?) = done(emptyList())
  }

  private fun <T> lookup(
    promise: Promise,
    modern: (Geocoder, (List<Address>) -> Unit) -> Unit,
    legacy: (Geocoder) -> List<Address>?,
    pick: (Address) -> T,
  ) {
    if (!Geocoder.isPresent()) { promise.resolve(null); return }
    val g = Geocoder(context, Locale.getDefault())
    val finish = { list: List<Address> -> promise.resolve(list.firstOrNull()?.let(pick)) }
    try {
      if (Build.VERSION.SDK_INT >= 33) modern(g) { finish(it) }
      else Thread { try { finish(legacy(g).orEmpty()) } catch (_: Exception) { promise.resolve(null) } }.start()
    } catch (_: Exception) {
      promise.resolve(null)
    }
  }
}
