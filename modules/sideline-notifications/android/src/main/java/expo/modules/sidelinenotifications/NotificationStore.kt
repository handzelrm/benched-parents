package expo.modules.sidelinenotifications

import android.app.Notification
import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

/** One chat line captured from a notification (or sent by us through its Reply action). */
data class CapturedMessage(
  val id: String,
  val pkg: String,
  val conversation: String,
  val sender: String,
  val text: String,
  val postedAt: Long,
  val mine: Boolean,
  /** Absolute path of a photo saved from the notification (see [ChatImages]). */
  val image: String? = null,
) {
  fun toJson(): JSONObject = JSONObject()
    .put("id", id).put("pkg", pkg).put("conversation", conversation).put("sender", sender)
    .put("text", text).put("postedAt", postedAt).put("mine", mine).apply { image?.let { put("image", it) } }

  fun toMap(canReply: Boolean): Map<String, Any> = mapOf(
    "id" to id, "pkg" to pkg, "conversation" to conversation, "sender" to sender,
    "text" to text, "postedAt" to postedAt.toDouble(), "mine" to mine, "canReply" to canReply,
  ) + (image?.let { mapOf("image" to "file://$it") } ?: emptyMap())

  companion object {
    fun fromJson(o: JSONObject) = CapturedMessage(
      o.getString("id"), o.optString("pkg"), o.getString("conversation"), o.getString("sender"),
      o.getString("text"), o.getLong("postedAt"), o.optBoolean("mine"),
      o.optString("image").takeIf { it.isNotEmpty() },
    )
  }
}

/**
 * Captured messages persist in SharedPreferences so they survive Sideline being closed.
 * Reply actions can't be persisted (PendingIntents live only in memory), so they're kept per
 * conversation for as long as the process lives; the latest notification refreshes them.
 */
object NotificationStore {
  private const val PREFS = "sideline_notifications"
  private const val KEY = "messages"
  private const val MAX = 1000

  private val lock = Any()
  private var cache: MutableList<CapturedMessage>? = null
  val replyActions = ConcurrentHashMap<String, Notification.Action>()
  /**
   * The notification's own tap action per chat: opens that exact chat in the source app.
   * Keyed by conversation for GameChanger, "pkg|name" for open-only apps (see [openKey]).
   */
  val openIntents = ConcurrentHashMap<String, android.app.PendingIntent>()

  fun openKey(pkg: String, name: String) =
    if (pkg in GcNotificationListener.WATCHED_PACKAGES) name else "$pkg|$name"

  /** Chat names that [openIntents] can open for an app. */
  fun openTargets(pkg: String): List<String> =
    if (pkg in GcNotificationListener.WATCHED_PACKAGES) openIntents.keys.filter { k -> GcNotificationListener.OPEN_ONLY_PACKAGES.none { k.startsWith("$it|") } }
    else openIntents.keys.filter { it.startsWith("$pkg|") }.map { it.removePrefix("$pkg|") }
  val observers = mutableSetOf<(CapturedMessage) -> Unit>()

  /** Field names / action titles of the last notification seen — no content — for troubleshooting. */
  @Volatile var lastShape: String = ""
  /** Same, for the last chat-candidate notification from an open-only app (TeamSnap). */
  @Volatile var openOnlyShape: String = ""

  private fun load(ctx: Context): MutableList<CapturedMessage> {
    cache?.let { return it }
    val raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]") ?: "[]"
    val arr = try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
    val all = MutableList(arr.length()) { CapturedMessage.fromJson(arr.getJSONObject(it)) }
    // Drop anything not from a watched app (e.g. test notifications from earlier builds).
    val list = all.filter { it.pkg in GcNotificationListener.CAPTURE_PACKAGES }.toMutableList()
    if (list.size != all.size) save(ctx, list)
    cache = list
    return list
  }

  private fun save(ctx: Context, list: List<CapturedMessage>) {
    val arr = JSONArray()
    list.takeLast(MAX).forEach { arr.put(it.toJson()) }
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, arr.toString()).apply()
  }

  /** Adds messages not seen before; returns the new ones. */
  fun addAll(ctx: Context, incoming: List<CapturedMessage>): List<CapturedMessage> {
    val added = mutableListOf<CapturedMessage>()
    synchronized(lock) {
      val list = load(ctx)
      val ids = list.mapTo(HashSet()) { it.id }
      for (m in incoming) if (ids.add(m.id)) { list.add(m); added.add(m) }
      if (added.isNotEmpty()) {
        list.sortBy { it.postedAt }
        while (list.size > MAX) ChatImages.delete(list.removeAt(0).image)
        save(ctx, list)
      }
    }
    added.forEach { m -> observers.toList().forEach { it(m) } }
    return added
  }

  /** Already saved (so a repeated notification doesn't copy its photo again). */
  fun has(ctx: Context, id: String): Boolean = synchronized(lock) { load(ctx).any { it.id == id } }

  fun all(ctx: Context): List<CapturedMessage> = synchronized(lock) { load(ctx).toList() }

  fun clear(ctx: Context) = synchronized(lock) {
    cache = mutableListOf()
    replyActions.clear()
    openIntents.clear()
    ChatImages.clear(ctx)
    save(ctx, emptyList())
  }
}
