package com.stepquest.app

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.IBinder
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import java.io.File
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.max
import kotlin.math.min

class StepTrackingService : Service(), SensorEventListener {
  private lateinit var sensorManager: SensorManager

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (ActivityCompat.checkSelfPermission(this, Manifest.permission.ACTIVITY_RECOGNITION) != PackageManager.PERMISSION_GRANTED) {
      stopSelf()
      return START_NOT_STICKY
    }

    val preferences = getSharedPreferences(preferencesName, Context.MODE_PRIVATE)
    ensureTodayState(preferences)
    createNotificationChannel()
    startForeground(notificationId, createNotification(getTodaySteps(preferences)))

    sensorManager = getSystemService(SENSOR_SERVICE) as SensorManager
    val stepCounter = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
    if (stepCounter == null) {
      stopSelf()
      return START_NOT_STICKY
    }
    sensorManager.registerListener(this, stepCounter, SensorManager.SENSOR_DELAY_NORMAL)
    return START_STICKY
  }

  override fun onSensorChanged(event: SensorEvent) {
    val rawSteps = event.values[0].toLong()
    val preferences = getSharedPreferences(preferencesName, Context.MODE_PRIVATE)
    if (!preferences.getBoolean(trackingEnabledKey, true)) return
    val today = getTodayKey()
    ensureTodayState(preferences, today)

    var lastRawSteps = preferences.getLong(lastRawStepsKey, -1)
    var totalSteps = preferences.getInt(stepsKey, 0)
    var activeSeconds = preferences.getFloat(activeSecondsKey, 0f).toDouble()
    var lifetimeXp = preferences.getInt(lifetimeXpKey, 0)
    var dailyBonusXp = preferences.getInt(dailyBonusXpKey, 0)
    var challengeBonusXp = preferences.getInt(challengeBonusXpKey, 0)
    var questMask = preferences.getInt(questMaskKey, 0)
    var challengeMask = preferences.getInt(challengeMaskKey, 0)
    var rebootPending = preferences.getBoolean(rebootPendingKey, false)
    var pendingResumeBaseline = preferences.getBoolean(pendingResumeBaselineKey, false)
    val currentBootId = getBootId()
    val storedBootId = preferences.getString(bootIdKey, null)

    if (currentBootId != null && storedBootId != null && currentBootId != storedBootId) rebootPending = true

    var newSteps = 0
    if (pendingResumeBaseline) {
      lastRawSteps = rawSteps
      pendingResumeBaseline = false
    } else if (rebootPending) {
      newSteps = rawSteps.coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
      lastRawSteps = rawSteps
      rebootPending = false
    } else if (lastRawSteps < 0 || rawSteps < lastRawSteps) {
      // First sensor event or a sensor reset: preserve today's total and establish a fresh baseline.
      lastRawSteps = rawSteps
    } else {
      newSteps = (rawSteps - lastRawSteps).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
      lastRawSteps = rawSteps
    }

    if (newSteps > 0) {
      val lastTimestamp = preferences.getLong(lastStepTimestampKey, 0)
      val elapsedSeconds = if (lastTimestamp > 0) max(0.0, (event.timestamp - lastTimestamp).toDouble() / 1_000_000_000) else newSteps * secondsPerStep
      activeSeconds += min(elapsedSeconds, newSteps * maxSecondsPerStep)
      totalSteps += newSteps
      lifetimeXp += newSteps * xpPerStep

      getQuestRewards(getDailyGoal(preferences)).forEachIndexed { index, reward ->
        if (totalSteps >= reward.steps && (questMask and (1 shl index)) == 0) {
          questMask = questMask or (1 shl index)
          dailyBonusXp += reward.xp
          lifetimeXp += reward.xp
        }
      }
      getChallengeRewards().forEachIndexed { index, reward ->
        if (reward.isUnlocked(totalSteps, activeSeconds) && (challengeMask and (1 shl index)) == 0) {
          challengeMask = challengeMask or (1 shl index)
          challengeBonusXp += reward.xp
          lifetimeXp += reward.xp
        }
      }
    }

    // One durable transaction: totals, baseline, XP, rewards and history cannot partially diverge.
    preferences.edit()
      .putString(dateKey, today)
      .putLong(lastRawStepsKey, lastRawSteps)
      .putLong(lastStepTimestampKey, event.timestamp)
      .putInt(stepsKey, totalSteps)
      .putInt(historyPrefix + today, totalSteps)
      .putFloat(activeSecondsKey, activeSeconds.toFloat())
      .putInt(lifetimeXpKey, lifetimeXp)
      .putInt(dailyBonusXpKey, dailyBonusXp)
      .putInt(challengeBonusXpKey, challengeBonusXp)
      .putInt(questMaskKey, questMask)
      .putInt(challengeMaskKey, challengeMask)
      .putBoolean(pendingResumeBaselineKey, pendingResumeBaseline)
      .putBoolean(rebootPendingKey, rebootPending)
      .putString(bootIdKey, currentBootId ?: storedBootId)
      .putLong(lastSyncedAtKey, System.currentTimeMillis())
      .commit()

    (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).notify(notificationId, createNotification(totalSteps, activeSeconds))
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    if (::sensorManager.isInitialized) sensorManager.unregisterListener(this)
    super.onDestroy()
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(channelId, "PAILA active tracking", NotificationManager.IMPORTANCE_DEFAULT)
      channel.description = "Keeps your daily step total accurate while your phone is locked."
      (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
    }
  }

  private fun createNotification(steps: Int, activeSeconds: Double = getActiveSeconds()): Notification =
    NotificationCompat.Builder(this, channelId)
      .setContentTitle("PAILA • ${getProfileName()} is on the trail")
      .setContentText("$steps steps today • ${formatActiveTime(activeSeconds)} active")
      .setSmallIcon(R.drawable.ic_stat_stepquest)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .build()

  private fun getTodaySteps(preferences: SharedPreferences): Int {
    ensureTodayState(preferences)
    return preferences.getInt(stepsKey, 0)
  }

  private fun getActiveSeconds(): Double {
    val preferences = getSharedPreferences(preferencesName, Context.MODE_PRIVATE)
    ensureTodayState(preferences)
    return preferences.getFloat(activeSecondsKey, 0f).toDouble()
  }

  private fun getProfileName(): String = getSharedPreferences(preferencesName, Context.MODE_PRIVATE)
    .getString(profileNameKey, "Explorer")?.takeIf { it.isNotBlank() } ?: "Explorer"

  private fun formatActiveTime(activeSeconds: Double): String {
    val minutes = (activeSeconds / 60).toInt()
    return if (minutes < 60) "$minutes min" else "${minutes / 60}h ${minutes % 60}m"
  }

  companion object {
    const val preferencesName = "stepquest.backgroundTracking"
    const val dateKey = "date"
    const val lastRawStepsKey = "lastRawSteps"
    const val lastStepTimestampKey = "lastStepTimestamp"
    const val stepsKey = "steps"
    const val activeSecondsKey = "activeSeconds"
    const val lastSyncedAtKey = "lastSyncedAt"
    const val lifetimeXpKey = "lifetimeXp"
    const val dailyBonusXpKey = "dailyBonusXp"
    const val challengeBonusXpKey = "challengeBonusXp"
    const val questMaskKey = "questMask"
    const val challengeMaskKey = "challengeMask"
    const val celebrationMaskKey = "celebrationMask"
    const val challengeCelebrationMaskKey = "challengeCelebrationMask"
    const val hasSeenWelcomeKey = "hasSeenWelcome"
    const val streakKey = "streak"
    const val historyPrefix = "history."
    const val dailyGoalKey = "profile.dailyGoal"
    const val profileNameKey = "profile.name"
    const val avatarKey = "profile.avatar"
    const val profileConfiguredKey = "profile.configured"
    const val trackingEnabledKey = "trackingEnabled"
    const val pendingResumeBaselineKey = "pendingResumeBaseline"
    const val rebootPendingKey = "rebootPending"
    const val bootIdKey = "bootId"
    const val defaultDailyGoal = 8000
    const val xpPerStep = 2
    const val actionStart = "com.stepquest.app.action.START"
    const val actionReboot = "com.stepquest.app.action.REBOOT"
    private const val secondsPerStep = 60.0 / 110.0
    private const val maxSecondsPerStep = 1.2
    private const val channelId = "stepquest_active_tracking"
    private const val notificationId = 1001

    fun ensureTodayState(preferences: SharedPreferences, today: String = getTodayKey()) {
      val storedDate = preferences.getString(dateKey, null)
      if (storedDate == today) return
      val previousSteps = preferences.getInt(stepsKey, 0)
      var streak = preferences.getInt(streakKey, 0)
      val editor = preferences.edit()
      if (storedDate != null) {
        editor.putInt(historyPrefix + storedDate, previousSteps)
        streak = if (isYesterday(storedDate, today) && previousSteps >= getDailyGoal(preferences)) streak + 1 else 0
      }
      editor
        .putString(dateKey, today)
        .putInt(stepsKey, 0)
        .putFloat(activeSecondsKey, 0f)
        .putLong(lastStepTimestampKey, 0)
        .putInt(dailyBonusXpKey, 0)
        .putInt(challengeBonusXpKey, 0)
        .putInt(questMaskKey, 0)
        .putInt(challengeMaskKey, 0)
        .putInt(celebrationMaskKey, 0)
        .putInt(challengeCelebrationMaskKey, 0)
        .putInt(streakKey, streak)
        .putInt(historyPrefix + today, 0)
        .commit()
    }

    fun getDailyGoal(preferences: SharedPreferences): Int = preferences.getInt(dailyGoalKey, defaultDailyGoal).coerceIn(3000, 20000)
    fun getTodayKey(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    fun getBootId(): String? = runCatching { File("/proc/sys/kernel/random/boot_id").readText().trim().takeIf { it.isNotEmpty() } }.getOrNull()

    private fun getQuestRewards(goal: Int) = listOf(QuestReward(1000, 250), QuestReward(3000, 500), QuestReward(goal, 1000))
    private fun getChallengeRewards() = when (Calendar.getInstance().get(Calendar.DAY_OF_YEAR) % 3) {
      0 -> listOf(ChallengeReward(180) { steps, _ -> steps >= 2000 }, ChallengeReward(320) { steps, _ -> steps >= 5000 }, ChallengeReward(240) { _, seconds -> seconds >= 900 })
      1 -> listOf(ChallengeReward(230) { steps, _ -> steps >= 4000 }, ChallengeReward(400) { steps, _ -> steps >= 6500 }, ChallengeReward(300) { _, seconds -> seconds >= 1200 })
      else -> listOf(ChallengeReward(120) { steps, _ -> steps >= 1000 }, ChallengeReward(220) { steps, _ -> steps >= 3000 }, ChallengeReward(170) { _, seconds -> seconds >= 600 })
    }

    private fun isYesterday(previous: String, today: String): Boolean {
      val formatter = SimpleDateFormat("yyyy-MM-dd", Locale.US)
      val previousDate = formatter.parse(previous) ?: return false
      val todayDate = formatter.parse(today) ?: return false
      val calendar = Calendar.getInstance().apply { time = todayDate; add(Calendar.DAY_OF_YEAR, -1) }
      return formatter.format(calendar.time) == formatter.format(previousDate)
    }
  }
}

private data class QuestReward(val steps: Int, val xp: Int)
private data class ChallengeReward(val xp: Int, val isUnlocked: (Int, Double) -> Boolean)
