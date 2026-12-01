package com.stepquest.app

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat

class StepBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    val preferences = context.getSharedPreferences(StepTrackingService.preferencesName, Context.MODE_PRIVATE)
    if (!preferences.getBoolean(StepTrackingService.trackingEnabledKey, true)) return
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) != PackageManager.PERMISSION_GRANTED) return

    if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
      preferences.edit()
        .putBoolean(StepTrackingService.rebootPendingKey, true)
        .putString(StepTrackingService.bootIdKey, StepTrackingService.getBootId())
        .commit()
    }

    StepReminderReceiver.schedule(context)
    runCatching {
      val serviceIntent = Intent(context, StepTrackingService::class.java).setAction(StepTrackingService.actionReboot)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(serviceIntent) else context.startService(serviceIntent)
    }
  }
}
