package com.stepquest.app

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.util.Calendar

class StepReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val preferences = context.getSharedPreferences(StepTrackingService.preferencesName, Context.MODE_PRIVATE)
    if (!preferences.getBoolean(StepTrackingService.trackingEnabledKey, true)) return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) return

    StepTrackingService.ensureTodayState(preferences)
    val steps = preferences.getInt(StepTrackingService.stepsKey, 0)
    val goal = StepTrackingService.getDailyGoal(preferences)
    val remaining = (goal - steps).coerceAtLeast(0)
    val name = preferences.getString(StepTrackingService.profileNameKey, "Explorer")?.takeIf { it.isNotBlank() } ?: "Explorer"
    createChannel(context)

    val body = when {
      remaining == 0 -> "$name, the summit is lit. Rest, explore, or begin a bonus trail."
      steps == 0 -> "$name, your trail is quiet. A short walk can change the whole map."
      remaining <= 500 -> "$name, $remaining steps to the summit. Your next landmark is close."
      else -> "$name, $remaining steps remain today. A small walk still counts."
    }
    val title = when (intent.getIntExtra(extraSlot, 0)) {
      0 -> "PAILA • Morning trail"
      1 -> "PAILA • Midday nudge"
      else -> "PAILA • Evening expedition"
    }
    val notification = NotificationCompat.Builder(context, reminderChannelId)
      .setSmallIcon(R.drawable.ic_stat_stepquest)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setAutoCancel(true)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .build()
    (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(reminderNotificationBase + intent.getIntExtra(extraSlot, 0), notification)
    schedule(context)
  }

  companion object {
    private const val reminderChannelId = "paila_trail_reminders"
    private const val reminderNotificationBase = 2100
    private const val extraSlot = "slot"
    private val reminderTimes = arrayOf(10 to 30, 15 to 30, 19 to 30)

    fun schedule(context: Context) {
      val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      reminderTimes.forEachIndexed { slot, (hour, minute) ->
        val calendar = Calendar.getInstance().apply {
          set(Calendar.HOUR_OF_DAY, hour)
          set(Calendar.MINUTE, minute)
          set(Calendar.SECOND, 0)
          set(Calendar.MILLISECOND, 0)
          if (timeInMillis <= System.currentTimeMillis()) add(Calendar.DAY_OF_YEAR, 1)
        }
        val pendingIntent = pendingIntent(context, slot)
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, calendar.timeInMillis, pendingIntent)
      }
    }

    fun cancel(context: Context) {
      val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      reminderTimes.indices.forEach { alarms.cancel(pendingIntent(context, it)) }
    }

    private fun pendingIntent(context: Context, slot: Int): PendingIntent = PendingIntent.getBroadcast(
      context,
      reminderNotificationBase + slot,
      Intent(context, StepReminderReceiver::class.java).putExtra(extraSlot, slot),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun createChannel(context: Context) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val channel = NotificationChannel(reminderChannelId, "PAILA trail reminders", NotificationManager.IMPORTANCE_DEFAULT)
        channel.description = "Optional daily updates about your step goal and expedition."
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
      }
    }
  }
}
