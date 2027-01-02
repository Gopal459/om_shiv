package com.propira.app

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.media.RingtoneManager
import android.net.Uri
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
        showLocalNotificationWithLink(title, body, channelId, null)
    }

    @ReactMethod
    fun showLocalNotificationWithLink(
        title: String,
        body: String,
        channelId: String,
        deepLinkUri: String?
    ) {
        try {
            val resolvedChannel = when {
                channelId.contains("alert", ignoreCase = true) -> "propira_alerts"
                channelId.contains("message", ignoreCase = true) ||
                    channelId.contains("whatsapp", ignoreCase = true) -> "propira_messages"
                else -> "propira_assignments"
            }

            val intent = if (!deepLinkUri.isNullOrBlank()) {
                Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse(deepLinkUri),
                    reactContext,
                    MainActivity::class.java
                )
            } else {
                Intent(reactContext, MainActivity::class.java)
            }.apply {
                addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }

            val notifId = (System.currentTimeMillis() % Int.MAX_VALUE).toInt()
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val pendingIntent = PendingIntent.getActivity(reactContext, notifId, intent, flags)

            val largeIconBitmap = try {
                BitmapFactory.decodeResource(reactContext.resources, R.mipmap.ic_launcher)
            } catch (_: Exception) {
                null
            }

            val resolvedTitle = title.ifBlank { "Propira CRM" }
            val resolvedBody = body.ifBlank { "Tap to view update in Propira CRM." }
            val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            val builder = NotificationCompat.Builder(reactContext, resolvedChannel)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(0xFFD7191F.toInt())
                .setContentTitle(resolvedTitle)
                .setContentText(resolvedBody)
                .setStyle(NotificationCompat.BigTextStyle().bigText(resolvedBody))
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
            manager.notify(notifId, builder.build())
        } catch (_: SecurityException) {
            // POST_NOTIFICATIONS permission not granted
        } catch (_: Exception) {
            // Non-fatal fallback
        }
    }
}
