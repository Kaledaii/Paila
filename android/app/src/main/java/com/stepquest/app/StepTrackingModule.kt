package com.stepquest.app

import android.content.Context
import android.content.Intent
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class StepTrackingModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName() = "StepTracking"

  @ReactMethod
  fun start(promise: Promise) {
    try {
      val preferences = reactContext.getSharedPreferences(StepTrackingService.preferencesName, Context.MODE_PRIVATE)
      val wasEnabled = preferences.getBoolean(StepTrackingService.trackingEnabledKey, false)
      preferences.edit()
        .putBoolean(StepTrackingService.trackingEnabledKey, true)
        .putBoolean(StepTrackingService.pendingResumeBaselineKey, !wasEnabled)
        .commit()
      val intent = Intent(reactContext, StepTrackingService::class.java).setAction(StepTrackingService.actionStart)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) reactContext.startForegroundService(intent) else reactContext.startService(intent)
      StepReminderReceiver.schedule(reactContext)
      promise.resolve(null)
    } catch (exception: Exception) {
      promise.reject("STEP_TRACKING_START_FAILED", exception)
    }
  }

  @ReactMethod
  fun stop(promise: Promise) {
    reactContext.getSharedPreferences(StepTrackingService.preferencesName, Context.MODE_PRIVATE)
      .edit()
      .putBoolean(StepTrackingService.trackingEnabledKey, false)
      .putBoolean(StepTrackingService.pendingResumeBaselineKey, false)
      .commit()
    reactContext.stopService(Intent(reactContext, StepTrackingService::class.java))
    StepReminderReceiver.cancel(reactContext)
    promise.resolve(null)
  }

  @ReactMethod
  fun getDailySteps(promise: Promise) {
    val preferences = reactContext.getSharedPreferences(StepTrackingService.preferencesName, Context.MODE_PRIVATE)
    StepTrackingService.ensureTodayState(preferences)
    val result = Arguments.createMap().apply {
      putInt("steps", preferences.getInt(StepTrackingService.stepsKey, 0))
      putDouble("activeSeconds", preferences.getFloat(StepTrackingService.activeSecondsKey, 0f).toDouble())
      putDouble("lastSyncedAt", preferences.getLong(StepTrackingService.lastSyncedAtKey, 0).toDouble())
      putInt("dailyBonusXp", preferences.getInt(StepTrackingService.dailyBonusXpKey, 0))
      putInt("challengeBonusXp", preferences.getInt(StepTrackingService.challengeBonusXpKey, 0))
      putInt("challengeMask", preferences.getInt(StepTrackingService.challengeMaskKey, 0))
      putInt("challengeCelebrationMask", preferences.getInt(StepTrackingService.challengeCelebrationMaskKey, 0))
      putInt("lifetimeXp", preferences.getInt(StepTrackingService.lifetimeXpKey, 0))
      putInt("streak", preferences.getInt(StepTrackingService.streakKey, 0))
      putInt("questMask", preferences.getInt(StepTrackingService.questMaskKey, 0))
      putInt("celebrationMask", preferences.getInt(StepTrackingService.celebrationMaskKey, 0))
      putBoolean("trackingEnabled", preferences.getBoolean(StepTrackingService.trackingEnabledKey, true))
      putBoolean("hasSeenWelcome", preferences.getBoolean(StepTrackingService.hasSeenWelcomeKey, false))
      putInt("dailyGoal", StepTrackingService.getDailyGoal(preferences))
      putString("profileName", preferences.getString(StepTrackingService.profileNameKey, "Explorer"))
      putString("avatar", preferences.getString(StepTrackingService.avatarKey, "nova"))
      putBoolean("hasProfile", preferences.getBoolean(StepTrackingService.profileConfiguredKey, false))
    }
    promise.resolve(result)
  }

  @ReactMethod
  fun getWeeklyHistory(promise: Promise) {
    val preferences = reactContext.getSharedPreferences(StepTrackingService.preferencesName, Context.MODE_PRIVATE)
    StepTrackingService.ensureTodayState(preferences)
    val formatter = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US)
    val calendar = java.util.Calendar.getInstance()
    val history: WritableArray = Arguments.createArray()

    repeat(7) { index ->
      val date = formatter.format(calendar.time)
      history.pushMap(Arguments.createMap().apply {
        putString("date", date)
        putInt("steps", preferences.getInt(StepTrackingService.historyPrefix + date, 0))
      })
      if (index < 6) calendar.add(java.util.Calendar.DAY_OF_YEAR, -1)
    }
    promise.resolve(history)
  }

  @ReactMethod
  fun markCelebrationSeen(questIndex: Int, promise: Promise) {
    val preferences = reactContext.getSharedPreferences(StepTrackingService.preferencesName, Context.MODE_PRIVATE)
    val currentMask = preferences.getInt(StepTrackingService.celebrationMaskKey, 0)
    preferences.edit().putInt(StepTrackingService.celebrationMaskKey, currentMask or (1 shl questIndex)).commit()
    promise.resolve(null)
  }

  @ReactMethod
  fun markWelcomeSeen(promise: Promise) {
    reactContext.getSharedPreferences(StepTrackingService.preferencesName, Context.MODE_PRIVATE)
      .edit()
      .putBoolean(StepTrackingService.hasSeenWelcomeKey, true)
      .commit()
    promise.resolve(null)
  }

  @ReactMethod
  fun markChallengeCelebrationSeen(challengeIndex: Int, promise: Promise) {
    val preferences = reactContext.getSharedPreferences(StepTrackingService.preferencesName, Context.MODE_PRIVATE)
    val currentMask = preferences.getInt(StepTrackingService.challengeCelebrationMaskKey, 0)
    preferences.edit().putInt(StepTrackingService.challengeCelebrationMaskKey, currentMask or (1 shl challengeIndex)).commit()
    promise.resolve(null)
  }

  @ReactMethod
  fun saveProfile(name: String, dailyGoal: Int, avatar: String, promise: Promise) {
    reactContext.getSharedPreferences(StepTrackingService.preferencesName, Context.MODE_PRIVATE)
      .edit()
      .putString(StepTrackingService.profileNameKey, name.trim().take(18).ifBlank { "Explorer" })
      .putInt(StepTrackingService.dailyGoalKey, dailyGoal.coerceIn(3000, 20000))
      .putString(StepTrackingService.avatarKey, if (avatar == "kai") "kai" else "nova")
      .putBoolean(StepTrackingService.profileConfiguredKey, true)
      .commit()
    promise.resolve(null)
  }
}
