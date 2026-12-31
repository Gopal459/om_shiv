package com.propira.app

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.media.RingtoneManager
import androidx.core.app.NotificationCompat
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class NotificationHelperModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "NotificationHelperModule"

    @ReactMethod
    fun showLocalNotification(title: String, body: String, channelId: String) {
        try {
            val resolvedChannel = when {
                channelId.contains("daily") -> "propira_daily_v2"
                else -> "propira_exams_v2"
            }

            val intent = Intent(reactContext, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val pendingIntent = PendingIntent.getActivity(reactContext, 0, intent, flags)

            val largeIconBitmap = try {
                BitmapFactory.decodeResource(reactContext.resources, R.mipmap.ic_launcher)
            } catch (_: Exception) {
                null
            }

            val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            val builder = NotificationCompat.Builder(reactContext, resolvedChannel)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(0xFF1865F2.toInt())
                .setContentTitle(title.ifBlank { "propira Update" })
                .setContentText(body.ifBlank { "New study update available." })
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setSound(soundUri)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setVibrate(longArrayOf(0L, 250L, 150L, 250L))
                .setAutoCancel(true)
                .setContentIntent(pendingIntent)

            if (largeIconBitmap != null) {
                builder.setLargeIcon(largeIconBitmap)
            }

            val manager =
                reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                    ?: return
            val notifId = (System.currentTimeMillis() % Int.MAX_VALUE).toInt()
            manager.notify(notifId, builder.build())
        } catch (_: SecurityException) {
            // POST_NOTIFICATIONS permission not granted
        } catch (_: Exception) {
            // Non-fatal fallback
        }
    }
}

