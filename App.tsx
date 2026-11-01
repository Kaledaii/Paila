import { SpaceGrotesk_400Regular, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold, useFonts } from '@expo-google-fonts/space-grotesk';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { NativeModules, PermissionsAndroid, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';

const dailyGoal = 8000;

type BackgroundStepSnapshot = {
  activeSeconds: number;
  lastSyncedAt: number;
  steps: number;
};

const stepTracking = NativeModules.StepTracking as {
  getDailySteps: () => Promise<BackgroundStepSnapshot>;
  start: () => Promise<void>;
  stop: () => Promise<void>;
} | null;

export default function App() {
  const [fontsLoaded] = useFonts({
    SpaceGrotesk_400Regular,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });
  const [isPedometerAvailable, setIsPedometerAvailable] = useState<boolean | null>(null);
  const [isTracking, setIsTracking] = useState(false);
  const [dailySteps, setDailySteps] = useState(0);
  const [activeSeconds, setActiveSeconds] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [trackingMessage, setTrackingMessage] = useState('Ready when you are.');

  useEffect(() => {
    const refreshSteps = async () => {
      if (!stepTracking) {
        setTrackingMessage('Install the latest StepQuest build to enable continuous tracking.');
        return;
      }

      try {
        const snapshot = await stepTracking.getDailySteps();
        setDailySteps(snapshot.steps);
        setActiveSeconds(snapshot.activeSeconds);
        setLastSyncedAt(snapshot.lastSyncedAt || null);
      } catch {
        setTrackingMessage('StepQuest could not read the background tracker.');
      }
    };

    const prepareTracking = async () => {
      if (!stepTracking) {
        setTrackingMessage('Install the latest StepQuest build to enable continuous tracking.');
        return;
      }

      try {
        const hasPermission = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION,
        );
        setIsPedometerAvailable(hasPermission);
        if (hasPermission) {
          await stepTracking.start();
          setIsTracking(true);
          setTrackingMessage('Background tracking is on. StepQuest keeps counting when locked.');
        }
      } catch {
        setIsPedometerAvailable(false);
      } finally {
        await refreshSteps();
      }
    };

    prepareTracking();
    const refreshInterval = setInterval(refreshSteps, 5000);

    return () => clearInterval(refreshInterval);
  }, []);

  const toggleTracking = async () => {
    if (!stepTracking) {
      setTrackingMessage('Install the latest StepQuest build to enable continuous tracking.');
      return;
    }

    if (isTracking) {
      await stepTracking.stop();
      setIsTracking(false);
      setTrackingMessage('Tracking paused. Today’s steps are saved on this phone.');
      return;
    }

    const permission = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION,
    );
    if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
      setTrackingMessage(
        Platform.OS === 'android'
          ? 'Allow physical activity access to count your steps.'
          : 'Allow motion access to count your steps.',
      );
      return;
    }

    await stepTracking.start();
    setIsPedometerAvailable(true);
    setIsTracking(true);
    setTrackingMessage('Background tracking is on. Updates can arrive in small batches.');
  };

  const progress = Math.min(Math.round((dailySteps / dailyGoal) * 100), 100);
  const distance = (dailySteps * 0.00075).toFixed(2);
  const activeTime = formatActiveTime(activeSeconds);
  const lastSyncedLabel = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Not synced yet';

  if (!fontsLoaded) {
    return <SafeAreaView style={styles.loadingScreen} />;
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <View>
            <Text style={styles.eyebrow}>YOUR DAILY ADVENTURE</Text>
            <Text style={styles.brand}>StepQuest</Text>
          </View>
          <View style={styles.profileButton}>
            <Text style={styles.profileLetter}>S</Text>
          </View>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroGlow} />
          <Text style={styles.heroLabel}>TODAY'S STEP COUNT</Text>
          <View style={styles.stepsLine}>
            <Text style={styles.stepNumber}>{dailySteps.toLocaleString()}</Text>
            <Text style={styles.stepUnit}>steps</Text>
          </View>
          <Text style={styles.goalCopy}>Today’s target: {dailyGoal.toLocaleString()} steps</Text>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progress}%` }]} />
          </View>
          <View style={styles.progressDetails}>
            <Text style={styles.progressPercent}>{progress}% COMPLETE</Text>
            <Text style={styles.remainingSteps}>{Math.max(dailyGoal - dailySteps, 0).toLocaleString()} LEFT</Text>
          </View>
        </View>

        <View style={styles.statusRow}>
          <View style={[styles.statusDot, isTracking && styles.statusDotActive]} />
          <Text style={styles.statusText}>
            {isTracking ? 'HARDWARE STEP TRACKING ACTIVE' : isPedometerAvailable ? 'HARDWARE STEP SENSOR READY' : 'CHECKING STEP SENSOR'}
          </Text>
          <Text style={styles.syncText}>LAST SYNC {lastSyncedLabel.toUpperCase()}</Text>
        </View>

        <View style={styles.metricRow}>
          <View style={styles.metricCard}>
            <Text style={styles.metricSymbol}>↗</Text>
            <Text style={styles.metricValue}>{distance} km</Text>
            <Text style={styles.metricLabel}>Distance</Text>
          </View>
          <View style={styles.metricDivider} />
          <View style={styles.metricCard}>
            <Text style={styles.metricSymbol}>⚡</Text>
            <Text style={styles.metricValue}>{activeTime}</Text>
            <Text style={styles.metricLabel}>Est. active time</Text>
          </View>
          <View style={styles.metricDivider} />
          <View style={styles.metricCard}>
            <Text style={styles.metricSymbol}>✦</Text>
            <Text style={styles.metricValue}>{dailySteps * 2}</Text>
            <Text style={styles.metricLabel}>Quest XP</Text>
          </View>
        </View>

        <View style={styles.questCard}>
          <View style={styles.questIcon}>
            <Text style={styles.questIconText}>01</Text>
          </View>
          <View style={styles.questCopy}>
            <Text style={styles.questOverline}>TODAY'S QUEST</Text>
            <Text style={styles.questTitle}>Take your first 1,000 steps</Text>
            <Text style={styles.questDescription}>A small walk is the best way to begin.</Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={toggleTracking}
          style={({ pressed }) => [styles.trackButton, pressed && styles.trackButtonPressed]}
        >
          <View style={styles.buttonIconWrap}>
            <Text style={styles.buttonIcon}>{isTracking ? 'Ⅱ' : '▶'}</Text>
          </View>
          <Text style={styles.trackButtonText}>{isTracking ? 'Pause background tracking' : 'Enable background tracking'}</Text>
          <Text style={styles.buttonArrow}>→</Text>
        </Pressable>

        <Text style={styles.helperText}>{trackingMessage}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#0A0E17' },
  loadingScreen: { flex: 1, backgroundColor: '#0A0E17' },
  content: { padding: 20, paddingBottom: 38 },
  topBar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 28, marginTop: 10 },
  eyebrow: { color: '#8290A8', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10, letterSpacing: 1.5 },
  brand: { color: '#F7F9FF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 31, letterSpacing: -1.4, marginTop: 3 },
  profileButton: { alignItems: 'center', backgroundColor: '#D8FF5E', borderRadius: 18, height: 42, justifyContent: 'center', width: 42 },
  profileLetter: { color: '#111A24', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16 },
  heroCard: { backgroundColor: '#172130', borderColor: '#263752', borderRadius: 30, borderWidth: 1, overflow: 'hidden', padding: 24 },
  heroGlow: { backgroundColor: '#D8FF5E', borderRadius: 90, height: 180, opacity: 0.08, position: 'absolute', right: -68, top: -84, width: 180 },
  heroLabel: { color: '#D8FF5E', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 11, letterSpacing: 1.6 },
  stepsLine: { alignItems: 'baseline', flexDirection: 'row', marginTop: 17 },
  stepNumber: { color: '#F7F9FF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 58, letterSpacing: -4 },
  stepUnit: { color: '#A9B4C7', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 16, marginLeft: 10 },
  goalCopy: { color: '#98A7BB', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 14, marginTop: 4 },
  progressTrack: { backgroundColor: '#2C3C54', borderRadius: 99, height: 10, marginTop: 27, overflow: 'hidden' },
  progressFill: { backgroundColor: '#D8FF5E', borderRadius: 99, height: '100%' },
  progressDetails: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  progressPercent: { color: '#F7F9FF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 11, letterSpacing: 0.7 },
  remainingSteps: { color: '#98A7BB', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 11, letterSpacing: 0.5 },
  statusRow: { alignItems: 'center', flexDirection: 'row', marginBottom: 22, marginTop: 18 },
  statusDot: { backgroundColor: '#F4BC5D', borderRadius: 4, height: 8, marginRight: 8, width: 8 },
  statusDotActive: { backgroundColor: '#68E38C' },
  statusText: { color: '#8492A7', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10, letterSpacing: 1.1 },
  syncText: { color: '#66758C', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 9, letterSpacing: 0.6, marginLeft: 'auto' },
  metricRow: { alignItems: 'center', backgroundColor: '#101824', borderRadius: 22, flexDirection: 'row', paddingHorizontal: 4, paddingVertical: 19 },
  metricCard: { alignItems: 'center', flex: 1 },
  metricSymbol: { color: '#D8FF5E', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, marginBottom: 7 },
  metricValue: { color: '#F7F9FF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14 },
  metricLabel: { color: '#7E8CA2', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 10, marginTop: 4 },
  metricDivider: { backgroundColor: '#26344A', height: 35, width: 1 },
  questCard: { alignItems: 'center', backgroundColor: '#F0EFF6', borderRadius: 24, flexDirection: 'row', marginTop: 16, padding: 17 },
  questIcon: { alignItems: 'center', backgroundColor: '#1A2638', borderRadius: 15, height: 48, justifyContent: 'center', width: 48 },
  questIconText: { color: '#D8FF5E', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15 },
  questCopy: { flex: 1, marginLeft: 14 },
  questOverline: { color: '#7A8495', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 9, letterSpacing: 1.2 },
  questTitle: { color: '#1A2638', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, marginTop: 3 },
  questDescription: { color: '#727C8C', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 11, marginTop: 3 },
  trackButton: { alignItems: 'center', backgroundColor: '#D8FF5E', borderRadius: 19, flexDirection: 'row', justifyContent: 'space-between', marginTop: 24, padding: 8 },
  trackButtonPressed: { opacity: 0.78, transform: [{ scale: 0.99 }] },
  buttonIconWrap: { alignItems: 'center', backgroundColor: '#B8DD3C', borderRadius: 13, height: 42, justifyContent: 'center', width: 42 },
  buttonIcon: { color: '#172130', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14 },
  trackButtonText: { color: '#172130', flex: 1, fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, marginLeft: 12 },
  buttonArrow: { color: '#172130', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 23, marginRight: 10 },
  helperText: { color: '#8593A7', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 12, lineHeight: 18, marginHorizontal: 6, marginTop: 15, textAlign: 'center' },
});

function formatActiveTime(activeSeconds: number) {
  const totalMinutes = Math.floor(activeSeconds / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }

  return `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`;
}
