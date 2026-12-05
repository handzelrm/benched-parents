package expo.modules.sidelinenotifications

import android.app.Notification
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import java.io.File

/**
 * Photos from chat notifications, copied into Sideline's private storage (the notification's own
 * image link only stays readable briefly). Scaled down to at most [MAX_SIDE] px, saved as JPEG.
 */
object ChatImages {
  private const val DIR = "chat-images"
  private const val MAX_SIDE = 1600

  private fun dir(ctx: Context) = File(ctx.filesDir, DIR).apply { mkdirs() }

  private fun fileFor(ctx: Context, id: String) = File(dir(ctx), id.replace(Regex("[^A-Za-z0-9._-]"), "_") + ".jpg")

  /** A MessagingStyle message's attached image (a data URI whose type is an image). */
  fun fromUri(ctx: Context, id: String, mime: String?, uri: Uri?): String? {
    if (uri == null || mime?.startsWith("image/") != true) return null
    return try {
      val bmp = ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) } ?: return null
      save(ctx, id, bmp)
    } catch (_: Exception) { null }
  }

  /** A BigPictureStyle notification's picture. */
  fun fromNotification(ctx: Context, id: String, n: Notification): String? = try {
    val extras = n.extras
    @Suppress("DEPRECATION")
    val bmp = (extras.getParcelable(Notification.EXTRA_PICTURE) as? Bitmap)
      ?: if (Build.VERSION.SDK_INT >= 31) {
        (extras.getParcelable(Notification.EXTRA_PICTURE_ICON) as? Icon)?.loadDrawable(ctx)?.let { (it as? BitmapDrawable)?.bitmap }
      } else null
    bmp?.let { save(ctx, id, it) }
  } catch (_: Exception) { null }

  private fun save(ctx: Context, id: String, src: Bitmap): String {
    val scale = MAX_SIDE.toFloat() / maxOf(src.width, src.height)
    val bmp = if (scale < 1f) Bitmap.createScaledBitmap(src, (src.width * scale).toInt(), (src.height * scale).toInt(), true) else src
    val f = fileFor(ctx, id)
    f.outputStream().use { bmp.compress(Bitmap.CompressFormat.JPEG, 85, it) }
    return f.absolutePath
  }

  fun delete(path: String?) { path?.let { runCatching { File(it).delete() } } }

  fun clear(ctx: Context) { runCatching { dir(ctx).deleteRecursively() } }
}
