package expo.modules.sidelinenotifications

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat

/**
 * Captures GameChanger team-chat notifications on this phone. Runs only after the user turns on
 * Notification access for Sideline in Android settings, and ignores every app except GameChanger
 * and TeamSnap. From TeamSnap it keeps chat notifications (team, chat, sender, text) so Sideline can
 * show TeamSnap chats, plus each one's tap action to open that chat in TeamSnap.
 *
 * GameChanger's chat notifications come from its "New chat messages" channel (Stream chat SDK),
 * which uses Android's MessagingStyle and usually includes a Reply action we can answer through.
 */
class GcNotificationListener : NotificationListenerService() {
  companion object {
    /** Apps whose chat messages are captured. */
    val WATCHED_PACKAGES = setOf("com.gc.teammanager")
    /** Apps whose chat notifications are matched to teams by name (open-intent keys are "pkg|name"). */
    val OPEN_ONLY_PACKAGES = setOf("com.teamsnap.teamsnap")
    /** Every app whose chat messages are saved. */
    val CAPTURE_PACKAGES = WATCHED_PACKAGES + OPEN_ONLY_PACKAGES
    /** Separates team and chat name in a TeamSnap conversation key. */
    const val TS_SEP = "\u001F"
    @Volatile var connected = false
  }

  override fun onListenerConnected() {
    connected = true
    try { activeNotifications?.forEach { handle(it) } } catch (_: Exception) {}
  }

  override fun onListenerDisconnected() { connected = false }

  override fun onNotificationPosted(sbn: StatusBarNotification) {
    try { handle(sbn) } catch (_: Exception) { /* never crash the listener on an odd notification */ }
  }

  private fun isChat(n: Notification): Boolean {
    val channel = n.channelId ?: ""
    return channel.startsWith("stream_") && !channel.contains("Other", ignoreCase = true) ||
      NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n) != null
  }

  private fun handle(sbn: StatusBarNotification) {
    val pkg = sbn.packageName
    if (pkg !in WATCHED_PACKAGES && pkg !in OPEN_ONLY_PACKAGES) return
    val n = sbn.notification ?: return
    if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
    val extras = n.extras
    if (pkg in OPEN_ONLY_PACKAGES) { rememberOpenTarget(pkg, n); return }

    NotificationStore.lastShape = buildString {
      append("channel=").append(n.channelId)
      append(" style=").append(extras.getString(Notification.EXTRA_TEMPLATE))
      append(" keys=").append(extras.keySet().sorted().joinToString(","))
      append(" actions=").append(n.actions?.joinToString(",") { "${it.title}${if (it.remoteInputs?.isNotEmpty() == true) "(input)" else ""}" })
    }
    if (!isChat(n)) return

    val style = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n)
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
    val conversation = (style?.conversationTitle ?: extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)
      ?: extras.getCharSequence(Notification.EXTRA_SUB_TEXT) ?: title)?.toString()?.trim().orEmpty()
      .ifEmpty { "GameChanger chat" }

    val captured = mutableListOf<CapturedMessage>()
    if (style != null && style.messages.isNotEmpty()) {
      for (m in style.messages) {
        val text = m.text?.toString()?.trim().orEmpty()
        val hasImage = m.dataMimeType?.startsWith("image/") == true && m.dataUri != null
        if (text.isEmpty() && !hasImage) continue
        val mine = m.person == null || (style.user.key != null && m.person?.key == style.user.key)
        val sender = if (mine) "You" else m.person?.name?.toString() ?: title ?: "Team member"
        val ts = if (m.timestamp > 0) m.timestamp else sbn.postTime
        val mid = id(sbn.packageName, conversation, sender, text + (m.dataUri ?: ""), ts)
        val image = if (hasImage && !NotificationStore.has(applicationContext, mid)) ChatImages.fromUri(applicationContext, mid, m.dataMimeType, m.dataUri) else null
        captured.add(CapturedMessage(mid, sbn.packageName, conversation, sender, text, ts, mine, image))
      }
    } else {
      val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))
        ?.toString()?.trim().orEmpty()
      val sender = title ?: "Team member"
      val mid = id(sbn.packageName, conversation, sender, text, sbn.postTime)
      val image = if (NotificationStore.has(applicationContext, mid)) null else ChatImages.fromNotification(applicationContext, mid, n)
      if (text.isEmpty() && image == null) return
      captured.add(CapturedMessage(mid, sbn.packageName, conversation, sender, text, sbn.postTime, false, image))
    }

    n.actions?.firstOrNull { it.remoteInputs?.isNotEmpty() == true }?.let { NotificationStore.replyActions[conversation] = it }
    n.contentIntent?.let { NotificationStore.openIntents[conversation] = it }
    NotificationStore.addAll(applicationContext, captured)
  }

  /**
   * TeamSnap posts chats, schedule changes and reminders on one channel. Its chat (team chat and
   * direct message) notifications are drawn with a custom layout (DecoratedCustomViewStyle); its
   * other alerts use BigTextStyle. Only the chat ones count. Their tap action opens that exact chat.
   * Keeps the tap action under the notification's title / sub-text (team or chat name), and saves the
   * message (conversation "<team>␟<chat>") when the team name is known.
   */
  private fun rememberOpenTarget(pkg: String, n: Notification) {
    val extras = n.extras
    val template = extras.getString(Notification.EXTRA_TEMPLATE).orEmpty()
    val style = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n)
    val hasReply = n.actions?.any { it.remoteInputs?.isNotEmpty() == true } == true
    NotificationStore.openOnlyShape = buildString {
      append("channel=").append(n.channelId)
      append(" style=").append(template)
      append(" category=").append(n.category)
      append(" reply=").append(hasReply)
      append(" keys=").append(extras.keySet().sorted().joinToString(","))
    }
    val isChat = style != null || hasReply || n.category == Notification.CATEGORY_MESSAGE ||
      template.endsWith("DecoratedCustomViewStyle")
    if (!isChat) return
    val intent = n.contentIntent ?: return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
    val body = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))
      ?.toString()?.trim().orEmpty()
    // TeamSnap's chat title is "<sender> to Team Chat"; the team name is only in its custom layout's
    // subtitle. Render that layout off-screen and take its short lines, minus title and message body.
    val names = (listOfNotNull(
      style?.conversationTitle,
      extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE),
      extras.getCharSequence(Notification.EXTRA_SUB_TEXT),
    ).map { it.toString() } + layoutTexts(n) + title)
      .map { it.trim() }
      .filter { it.isNotEmpty() && it.length <= 80 && it != body && !body.startsWith(it) }
      .distinct()
    names.forEach { NotificationStore.openIntents[NotificationStore.openKey(pkg, it)] = intent }
    NotificationStore.openOnlyShape += " lines=" + names.size

    // Title is "<sender> to <chat>" for team and group chats, just "<sender>" for a direct message.
    val team = names.firstOrNull { it != title } ?: return
    val cut = title.indexOf(" to ")
    val sender = if (cut > 0) title.substring(0, cut).trim() else title
    val chat = if (cut > 0) title.substring(cut + 4).trim() else title
    var text = body
    if (text.startsWith("$sender: ")) text = text.removePrefix("$sender: ")
    if (sender.isEmpty() || chat.isEmpty()) return
    val conversation = team + TS_SEP + chat
    val ts = n.`when`.takeIf { it > 0 } ?: System.currentTimeMillis()
    val mid = id(pkg, conversation, sender, text, ts)
    val known = NotificationStore.has(applicationContext, mid)
    val styleImage = style?.messages?.lastOrNull { it.dataMimeType?.startsWith("image/") == true }
    val image = if (known) null else styleImage?.let { ChatImages.fromUri(applicationContext, mid, it.dataMimeType, it.dataUri) }
      ?: ChatImages.fromNotification(applicationContext, mid, n)
    if (text.isEmpty() && image == null) return
    NotificationStore.openIntents[NotificationStore.openKey(pkg, conversation)] = intent
    NotificationStore.addAll(applicationContext, listOf(
      CapturedMessage(mid, pkg, conversation, sender, text, ts, false, image),
    ))
  }

  /** Visible text lines of a notification's custom layout, if it has one. */
  private fun layoutTexts(n: Notification): List<String> {
    @Suppress("DEPRECATION")
    val rv = n.bigContentView ?: n.contentView ?: return emptyList()
    return try {
      val root = rv.apply(applicationContext, android.widget.FrameLayout(applicationContext))
      val out = mutableListOf<String>()
      fun walk(v: android.view.View) {
        if (v is android.widget.TextView) v.text?.toString()?.let { out.add(it) }
        if (v is android.view.ViewGroup) for (i in 0 until v.childCount) walk(v.getChildAt(i))
      }
      walk(root)
      out
    } catch (_: Exception) { emptyList() }
  }

  private fun id(pkg: String, conv: String, sender: String, text: String, ts: Long): String =
    "${pkg}:${(conv + "\u0000" + sender + "\u0000" + text).hashCode()}:${ts / 1000}"
}
