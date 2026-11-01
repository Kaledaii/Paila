import { SpaceGrotesk_400Regular, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold, useFonts } from '@expo-google-fonts/space-grotesk';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, NativeModules, PermissionsAndroid, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';

const dailyGoal = 8000;

const rankTitles = [
  'First Step',
  'Wayfinder',
  'Trail Scout',
  'Pacekeeper',
  'Pathfinder',
  'Ridge Runner',
  'Wildwalker',
  'Routebreaker',
  'Trailblazer',
  'Peak Chaser',
  'Horizon Walker',
  'Questmaster',
  'Flamekeeper',
  'Summit Guard',
  'Step Legend',
];

type BackgroundStepSnapshot = {
  activeSeconds: number;
  dailyBonusXp?: number;
  celebrationMask?: number;
  hasSeenWelcome?: boolean;
  lastSyncedAt: number;
  lifetimeXp?: number;
  questMask?: number;
  steps: number;
  streak?: number;
};

type DailyHistory = {
  date: string;
  steps: number;
};

const stepTracking = NativeModules.StepTracking as {
  getDailySteps: () => Promise<BackgroundStepSnapshot>;
  getWeeklyHistory?: () => Promise<DailyHistory[]>;
  markCelebrationSeen: (questIndex: number) => Promise<void>;
  markWelcomeSeen: () => Promise<void>;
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
  const [dailyBonusXp, setDailyBonusXp] = useState(0);
  const [lifetimeXp, setLifetimeXp] = useState(0);
  const [streak, setStreak] = useState(0);
  const [weeklyHistory, setWeeklyHistory] = useState<DailyHistory[]>([]);
  const [previewSteps, setPreviewSteps] = useState<number | null>(null);
  const [previewWeek, setPreviewWeek] = useState(false);
  const [guideVisible, setGuideVisible] = useState(false);
  const [celebrationIndex, setCelebrationIndex] = useState<number | null>(null);
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const modalScale = useRef(new Animated.Value(0.86)).current;
  const celebrationBurst = useRef(new Animated.Value(0)).current;
  const guideHandled = useRef(false);
  const celebrationPending = useRef(false);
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
        setDailyBonusXp(snapshot.dailyBonusXp ?? 0);
        setLifetimeXp(snapshot.lifetimeXp ?? snapshot.steps * 2);
        setStreak(snapshot.streak ?? 0);
        setLastSyncedAt(snapshot.lastSyncedAt || null);

        if (stepTracking.getWeeklyHistory) {
          const history = await stepTracking.getWeeklyHistory();
          setWeeklyHistory(history.reverse());
        }

        if (!snapshot.hasSeenWelcome && !guideHandled.current) {
          guideHandled.current = true;
          setGuideVisible(true);
        }

        const unlockedMask = snapshot.questMask ?? 0;
        const celebratedMask = snapshot.celebrationMask ?? unlockedMask;
        const uncelebratedQuest = [0, 1, 2].find(
          (index) => (unlockedMask & (1 << index)) !== 0 && (celebratedMask & (1 << index)) === 0,
        );
        if (uncelebratedQuest !== undefined && !celebrationPending.current) {
          celebrationPending.current = true;
          setCelebrationIndex(uncelebratedQuest);
        }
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

  useEffect(() => {
    if (!guideVisible && celebrationIndex === null) {
      return;
    }

    overlayOpacity.setValue(0);
    modalScale.setValue(0.86);
    celebrationBurst.setValue(0);
    Animated.parallel([
      Animated.timing(overlayOpacity, { duration: 220, easing: Easing.out(Easing.quad), toValue: 1, useNativeDriver: true }),
      Animated.spring(modalScale, { damping: 14, stiffness: 190, toValue: 1, useNativeDriver: true }),
    ]).start();
    if (celebrationIndex !== null) {
      Animated.timing(celebrationBurst, { duration: 1550, easing: Easing.out(Easing.cubic), toValue: 1, useNativeDriver: true }).start();
    }
  }, [celebrationBurst, celebrationIndex, guideVisible, modalScale, overlayOpacity]);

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

  const dismissGuide = async () => {
    setGuideVisible(false);
    try {
      await stepTracking?.markWelcomeSeen();
    } catch {
      // The guide is still only shown once during this app session if saving is unavailable.
    }
  };

  const dismissCelebration = async () => {
    const completedQuest = celebrationIndex;
    setCelebrationIndex(null);
    celebrationPending.current = false;
    if (completedQuest !== null) {
      try {
        await stepTracking?.markCelebrationSeen(completedQuest);
      } catch {
        // A future refresh can show the reward again if the native save was unavailable.
      }
    }
  };

  const shownSteps = previewSteps ?? dailySteps;
  const previewBonusXp = previewSteps === null ? dailyBonusXp : [1000, 3000, dailyGoal]
    .filter((target) => previewSteps >= target)
    .reduce((total, target) => total + ({ 1000: 250, 3000: 500, [dailyGoal]: 1000 }[target] ?? 0), 0);
  const progress = Math.min(Math.round((shownSteps / dailyGoal) * 100), 100);
  const distance = (shownSteps * 0.00075).toFixed(2);
  const activeTime = formatActiveTime(activeSeconds);
  const xp = shownSteps * 2 + previewBonusXp;
  const xpPerLevel = 2000;
  const totalXp = Math.max(lifetimeXp, xp);
  const level = Math.floor(totalXp / xpPerLevel) + 1;
  const rankTitle = rankTitles[Math.min(level - 1, rankTitles.length - 1)];
  const levelProgress = Math.round(((totalXp % xpPerLevel) / xpPerLevel) * 100);
  const completedQuestCount = [1000, 3000, dailyGoal].filter((target) => shownSteps >= target).length;
  const activeQuest = shownSteps < 1000
    ? { description: 'A small walk is the best way to begin.', number: '01', reward: 250, start: 0, target: 1000, title: 'Take your first 1,000 steps' }
    : shownSteps < 3000
      ? { description: 'Keep the momentum going.', number: '02', reward: 500, start: 1000, target: 3000, title: 'Reach 3,000 steps' }
      : shownSteps < dailyGoal
        ? { description: 'The final stretch is yours.', number: '03', reward: 1000, start: 3000, target: dailyGoal, title: 'Complete your daily goal' }
        : { description: 'All daily quests complete. Come back tomorrow.', number: '★', reward: 0, start: dailyGoal, target: dailyGoal, title: 'Today’s quest path is complete!' };
  const questProgress = activeQuest.target === activeQuest.start
    ? 100
    : Math.min(Math.round(((shownSteps - activeQuest.start) / (activeQuest.target - activeQuest.start)) * 100), 100);
  const isQuestComplete = completedQuestCount === 3;
  const hasStartedQuest = shownSteps > 0;
  const celebration = celebrationIndex === null ? null : [
    { accent: '#C8FF50', badge: 'FIRST TRAIL', reward: 250, title: 'Quest unlocked!' },
    { accent: '#A994FF', badge: 'MOMENTUM', reward: 500, title: 'You found your rhythm!' },
    { accent: '#FFBE69', badge: 'DAILY LEGEND', reward: 1000, title: 'Daily quest complete!' },
  ][celebrationIndex];
  const week = previewWeek
    ? buildPreviewWeek()
    : weeklyHistory.length === 7
    ? weeklyHistory.map((day, index) => ({ ...day, label: formatWeekday(day.date), today: index === 6 }))
    : buildEmptyWeek(shownSteps);
  const weekTotal = week.reduce((total, day) => total + day.steps, 0);
  const completedDays = week.filter((day) => day.steps >= dailyGoal).length;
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
            <Text style={styles.eyebrow}>THE QUEST CONTINUES</Text>
            <Text style={styles.brand}>StepQuest</Text>
          </View>
          <View style={styles.levelBadge}>
            <Text style={styles.levelBadgeOverline}>LEVEL</Text>
            <Text style={styles.levelBadgeNumber}>{level}</Text>
          </View>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroGlow} />
          <View style={styles.heroOrb} />
          <View style={styles.heroSparkOne} />
          <View style={styles.heroSparkTwo} />
          <Text style={styles.heroLabel}>TODAY'S STEP COUNT</Text>
          <View style={styles.stepsLine}>
            <Text style={styles.stepNumber}>{shownSteps.toLocaleString()}</Text>
            <Text style={styles.stepUnit}>steps</Text>
          </View>
          <Text style={styles.goalCopy}>Today’s target: {dailyGoal.toLocaleString()} steps</Text>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progress}%` }]} />
          </View>
          <View style={styles.progressDetails}>
            <Text style={styles.progressPercent}>{progress}% COMPLETE</Text>
            <Text style={styles.remainingSteps}>{Math.max(dailyGoal - shownSteps, 0).toLocaleString()} LEFT</Text>
          </View>

          <View style={styles.heroFooter}>
            <View>
              <Text style={styles.heroFooterLabel}>TODAY'S ENERGY</Text>
              <Text style={styles.heroFooterValue}>{xp.toLocaleString()} XP</Text>
            </View>
            <View style={styles.heroFooterBadge}>
              <Text style={styles.heroFooterBadgeText}>{isQuestComplete ? 'QUEST CLEARED' : 'ON THE MOVE'}</Text>
            </View>
          </View>
        </View>

        <View style={styles.statusRow}>
          <View style={[styles.statusDot, isTracking && styles.statusDotActive]} />
          <Text style={styles.statusText}>
            {isTracking ? 'HARDWARE STEP TRACKING ACTIVE' : isPedometerAvailable ? 'HARDWARE STEP SENSOR READY' : 'CHECKING STEP SENSOR'}
          </Text>
          <Text style={styles.syncText}>LAST SYNC {lastSyncedLabel.toUpperCase()}</Text>
        </View>

        <View style={styles.levelCard}>
          <View style={styles.levelCardTop}>
            <View style={styles.levelEmblem}><Text style={styles.levelEmblemText}>✦</Text></View>
            <View style={styles.levelCopy}>
              <Text style={styles.levelOverline}>EXPLORER RANK</Text>
              <Text style={styles.levelTitle}>Level {level} <Text style={styles.levelTitleMuted}>• {rankTitle}</Text></Text>
            </View>
            <Text style={styles.levelXp}>{totalXp % xpPerLevel}/{xpPerLevel}</Text>
          </View>
          <View style={styles.levelTrack}><View style={[styles.levelFill, { width: `${levelProgress}%` }]} /></View>
          <View style={styles.levelHintRow}>
            <Text style={styles.levelHint}>{xpPerLevel - (totalXp % xpPerLevel)} XP to your next level</Text>
            <Text style={styles.streakText}>♨ {streak} day streak</Text>
          </View>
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
            <Text style={styles.metricValue}>{xp}</Text>
            <Text style={styles.metricLabel}>Quest XP</Text>
          </View>
        </View>

        <View style={[styles.questCard, isQuestComplete && styles.questCardComplete]}>
          <View style={styles.questIcon}>
            <Text style={styles.questIconText}>{isQuestComplete ? '✓' : activeQuest.number}</Text>
          </View>
          <View style={styles.questCopy}>
            <Text style={styles.questOverline}>TODAY'S QUEST</Text>
            <Text style={styles.questTitle}>{activeQuest.title}</Text>
            <Text style={styles.questDescription}>{isQuestComplete ? '+1,750 bonus XP earned today' : `${activeQuest.description} +${activeQuest.reward} bonus XP`}</Text>
            <View style={styles.questTrack}><View style={[styles.questFill, { width: `${questProgress}%` }]} /></View>
          </View>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>YOUR QUEST PATH</Text>
          <Text style={styles.sectionCount}>{completedQuestCount} / 3 TODAY</Text>
        </View>
        <View style={styles.questPath}>
          <View style={[styles.pathNode, hasStartedQuest && styles.pathNodeComplete]}><Text style={[styles.pathNodeText, hasStartedQuest && styles.pathNodeTextComplete]}>{hasStartedQuest ? '✓' : '1'}</Text></View>
          <View style={[styles.pathLine, shownSteps >= 1000 && styles.pathLineComplete]} />
          <View style={[styles.pathNode, shownSteps >= 3000 && styles.pathNodeComplete]}><Text style={[styles.pathNodeText, shownSteps >= 3000 && styles.pathNodeTextComplete]}>{shownSteps >= 3000 ? '✓' : '2'}</Text></View>
          <View style={[styles.pathLine, shownSteps >= 3000 && styles.pathLineComplete]} />
          <View style={[styles.pathNode, shownSteps >= dailyGoal && styles.pathNodeComplete]}><Text style={[styles.pathNodeText, shownSteps >= dailyGoal && styles.pathNodeTextComplete]}>{shownSteps >= dailyGoal ? '✓' : '3'}</Text></View>
        </View>
        <View style={styles.pathLabels}>
          <Text style={styles.pathLabel}>First steps</Text>
          <Text style={styles.pathLabel}>3,000 steps</Text>
          <Text style={styles.pathLabel}>Goal quest</Text>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>TRAIL CABINET</Text>
          <Text style={styles.sectionCount}>COLLECTIBLE BADGES</Text>
        </View>
        <View style={styles.badgeCabinet}>
          <QuestBadge accent="#C8FF50" icon="✦" title="First trail" unlocked={shownSteps >= 1000} />
          <QuestBadge accent="#A994FF" icon="↯" title="Momentum" unlocked={shownSteps >= 3000} />
          <QuestBadge accent="#FFBE69" icon="♛" title="Daily legend" unlocked={shownSteps >= dailyGoal} />
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>STREAK JOURNEY</Text>
          <Text style={styles.sectionCount}>{completedDays} GOALS THIS WEEK</Text>
        </View>
        <View style={styles.journeyCard}>
          <View style={styles.journeyTopline}>
            <View>
              <Text style={styles.journeyOverline}>THIS WEEK</Text>
              <Text style={styles.journeyTotal}>{weekTotal.toLocaleString()} <Text style={styles.journeyUnit}>steps</Text></Text>
            </View>
            <View style={styles.journeyStreakChip}><Text style={styles.journeyStreakText}>♨ {streak} DAY STREAK</Text></View>
          </View>
          <View style={styles.weekTrail}>
            {week.map((day) => {
              const reachedGoal = day.steps >= dailyGoal;
              const intensity = Math.max(0.12, Math.min(day.steps / dailyGoal, 1));
              const tone = getTrailTone(day.steps);
              return (
                <View key={day.date} style={styles.dayColumn}>
                  <View style={styles.dayPillarTrack}>
                    <View style={[styles.dayPillar, { backgroundColor: tone.color, height: `${Math.max(12, intensity * 100)}%` }]} />
                  </View>
                  <View style={[styles.dayMarker, { backgroundColor: tone.background, borderColor: tone.color }, day.today && styles.dayMarkerToday]}>
                    <Text style={[styles.dayMarkerText, { color: tone.text }, reachedGoal && styles.dayMarkerTextComplete]}>{reachedGoal ? '✓' : day.label.slice(0, 1)}</Text>
                  </View>
                  <Text style={[styles.dayLabel, day.today && styles.dayLabelToday]}>{day.label}</Text>
                </View>
              );
            })}
          </View>
          <Text style={styles.journeyHint}>Complete your daily quest to light the next trail marker.</Text>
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

        {__DEV__ && (
          <View style={styles.previewPanel}>
            <Text style={styles.previewTitle}>DESIGN PREVIEW · NOT IN RELEASE</Text>
            <Text style={styles.previewCopy}>Preview the quest moments without changing your real steps or XP.</Text>
            <View style={styles.previewActions}>
              <Pressable onPress={() => setGuideVisible(true)} style={styles.previewButton}><Text style={styles.previewButtonText}>Intro</Text></Pressable>
              {[0, 1, 2].map((index) => (
                <Pressable key={index} onPress={() => { setPreviewSteps([1000, 3000, dailyGoal][index]); celebrationPending.current = true; setCelebrationIndex(index); }} style={styles.previewButton}>
                  <Text style={styles.previewButtonText}>+{[250, 500, 1000][index]}</Text>
                </Pressable>
              ))}
            <Pressable onPress={() => setPreviewWeek((current) => !current)} style={styles.previewButton}>
              <Text style={styles.previewButtonText}>{previewWeek ? 'Real' : 'Week'}</Text>
            </Pressable>
            </View>
          </View>
        )}
      </ScrollView>

      <Modal transparent visible={guideVisible} animationType="none" onRequestClose={dismissGuide}>
        <Animated.View style={[styles.modalBackdrop, { opacity: overlayOpacity }]}>
          <Animated.View style={[styles.modalCard, { transform: [{ scale: modalScale }] }]}>
            <View style={styles.guideAuraLarge} />
            <View style={styles.guideAuraSmall} />
            <Text style={styles.modalOverline}>WELCOME, EXPLORER</Text>
            <Text style={styles.modalTitle}>Every walk becomes a quest.</Text>
            <Text style={styles.modalDescription}>StepQuest turns your real-world movement into a small daily adventure.</Text>
            <View style={styles.guideRuleRow}>
              <View style={[styles.guideRuleIcon, { backgroundColor: '#314B2B' }]}><Text style={styles.guideRuleEmoji}>⚡</Text></View>
              <View style={styles.guideRuleCopy}><Text style={styles.guideRuleTitle}>Earn XP</Text><Text style={styles.guideRuleDescription}>Every step builds your level.</Text></View>
            </View>
            <View style={styles.guideRuleRow}>
              <View style={[styles.guideRuleIcon, { backgroundColor: '#352F62' }]}><Text style={styles.guideRuleEmoji}>✦</Text></View>
              <View style={styles.guideRuleCopy}><Text style={styles.guideRuleTitle}>Clear quests</Text><Text style={styles.guideRuleDescription}>Hit milestones for bonus rewards.</Text></View>
            </View>
            <View style={styles.guideRuleRow}>
              <View style={[styles.guideRuleIcon, { backgroundColor: '#5A372D' }]}><Text style={styles.guideRuleEmoji}>♨</Text></View>
              <View style={styles.guideRuleCopy}><Text style={styles.guideRuleTitle}>Protect your streak</Text><Text style={styles.guideRuleDescription}>Complete the goal to keep it alive.</Text></View>
            </View>
            <Pressable onPress={dismissGuide} style={({ pressed }) => [styles.modalButton, pressed && styles.modalButtonPressed]}>
              <Text style={styles.modalButtonText}>Begin my adventure</Text><Text style={styles.modalButtonArrow}>→</Text>
            </Pressable>
          </Animated.View>
        </Animated.View>
      </Modal>

      <Modal transparent visible={!guideVisible && celebration !== null} animationType="none" onRequestClose={dismissCelebration}>
        <Animated.View style={[styles.modalBackdrop, { opacity: overlayOpacity }]}>
          <Animated.View style={[styles.modalCard, styles.celebrationCard, { transform: [{ scale: modalScale }] }]}>
            <ConfettiBurst progress={celebrationBurst} accent={celebration?.accent ?? '#D8FF5E'} />
            <View style={[styles.celebrationHalo, { borderColor: celebration?.accent }]} />
            <View style={[styles.celebrationOrb, { backgroundColor: celebration?.accent }]}><View style={styles.celebrationOrbInner}><Text style={styles.celebrationOrbText}>✦</Text></View></View>
            <Text style={[styles.modalOverline, { color: celebration?.accent }]}>{celebration?.badge}</Text>
            <Text style={styles.modalTitle}>{celebration?.title}</Text>
            <Text style={styles.modalDescription}>Your movement did that. Keep stacking small wins and your world grows with you.</Text>
            <View style={styles.rewardChip}><Text style={styles.rewardChipText}>+{celebration?.reward} BONUS XP</Text></View>
            <View style={styles.sparkleRow}><Text>✦</Text><Text>·</Text><Text>✧</Text><Text>·</Text><Text>✦</Text></View>
            <Pressable onPress={dismissCelebration} style={({ pressed }) => [styles.modalButton, pressed && styles.modalButtonPressed]}>
              <Text style={styles.modalButtonText}>Claim reward</Text><Text style={styles.modalButtonArrow}>→</Text>
            </Pressable>
          </Animated.View>
        </Animated.View>
      </Modal>
    </SafeAreaView>
  );
}

function QuestBadge({ accent, icon, title, unlocked }: { accent: string; icon: string; title: string; unlocked: boolean }) {
  return (
    <View style={styles.badgeSlot}>
      <View style={[styles.badgeMedallion, { borderColor: unlocked ? accent : '#40516C' }]}>
        <View style={[styles.badgeMedallionInner, { backgroundColor: unlocked ? accent : '#202D40' }]}>
          <View style={[styles.badgeCrest, { borderColor: unlocked ? 'rgba(18,30,45,0.32)' : '#53647D' }]}>
            <Text style={[styles.badgeIcon, !unlocked && styles.badgeIconLocked]}>{unlocked ? icon : '◇'}</Text>
          </View>
        </View>
        <View style={[styles.badgeRibbon, { backgroundColor: unlocked ? accent : '#34445D' }]} />
      </View>
      <Text style={[styles.badgeStatus, unlocked && { color: accent }]}>{unlocked ? 'EARNED' : 'SEALED'}</Text>
      <Text numberOfLines={2} style={[styles.badgeName, !unlocked && styles.badgeNameLocked]}>{title}</Text>
    </View>
  );
}

function ConfettiBurst({ accent, progress }: { accent: string; progress: Animated.Value }) {
  const pieces = [
    { color: '#C8FF50', rotate: '210deg', x: -112, y: 155 },
    { color: '#A994FF', rotate: '118deg', x: -72, y: 100 },
    { color: '#FFBE69', rotate: '310deg', x: 112, y: 145 },
    { color: '#64DDF2', rotate: '74deg', x: 76, y: 102 },
    { color: '#F5F7FF', rotate: '275deg', x: 7, y: 170 },
    { color: accent, rotate: '145deg', x: -30, y: 117 },
    { color: '#FA8FBB', rotate: '35deg', x: 43, y: 142 },
  ];
  return (
    <View pointerEvents="none" style={styles.confettiLayer}>
      {pieces.map((piece, index) => (
        <Animated.View
          key={index}
          style={[
            styles.confettiPiece,
            {
              backgroundColor: piece.color,
              opacity: progress.interpolate({ inputRange: [0, 0.1, 0.72, 1], outputRange: [0, 1, 1, 0] }),
              transform: [
                { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, piece.x] }) },
                { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, piece.y] }) },
                { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', piece.rotate] }) },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

function formatWeekday(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString([], { weekday: 'short' });
}

function buildEmptyWeek(todaySteps: number) {
  const today = new Date();
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    return {
      date: date.toISOString().slice(0, 10),
      label: date.toLocaleDateString([], { weekday: 'short' }),
      steps: index === 6 ? todaySteps : 0,
      today: index === 6,
    };
  });
}

function buildPreviewWeek() {
  const sampleSteps = [0, 760, 2200, 4300, 6800, 8200, 3500];
  const today = new Date();
  return sampleSteps.map((steps, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    return {
      date: `preview-${index}`,
      label: date.toLocaleDateString([], { weekday: 'short' }),
      steps,
      today: index === 6,
    };
  });
}

function getTrailTone(steps: number) {
  if (steps === 0) return { background: '#26354B', color: '#4A5870', text: '#AAB5C5' };
  if (steps < 1000) return { background: '#4A2831', color: '#EF6B75', text: '#FFD5D9' };
  if (steps < 3000) return { background: '#4B4023', color: '#F5C451', text: '#FFF0B8' };
  if (steps < 5000) return { background: '#3C315B', color: '#B38CFF', text: '#E6DBFF' };
  return { background: '#294430', color: '#B4E846', text: '#172130' };
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#0A0E17' },
  loadingScreen: { flex: 1, backgroundColor: '#0A0E17' },
  content: { padding: 20, paddingBottom: 38 },
  topBar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 28, marginTop: 10 },
  eyebrow: { color: '#8290A8', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10, letterSpacing: 1.5 },
  brand: { color: '#F7F9FF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 31, letterSpacing: -1.4, marginTop: 3 },
  levelBadge: { alignItems: 'center', backgroundColor: '#1A2638', borderColor: '#354862', borderRadius: 15, borderWidth: 1, height: 48, justifyContent: 'center', width: 52 },
  levelBadgeOverline: { color: '#8C9BB0', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, letterSpacing: 1 },
  levelBadgeNumber: { color: '#D8FF5E', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 19, lineHeight: 21 },
  heroCard: { backgroundColor: '#172130', borderColor: '#263752', borderRadius: 30, borderWidth: 1, overflow: 'hidden', padding: 24 },
  heroGlow: { backgroundColor: '#D8FF5E', borderRadius: 90, height: 180, opacity: 0.08, position: 'absolute', right: -68, top: -84, width: 180 },
  heroOrb: { backgroundColor: '#6986FF', borderRadius: 36, height: 72, opacity: 0.13, position: 'absolute', right: 39, top: 43, width: 72 },
  heroSparkOne: { backgroundColor: '#D8FF5E', borderRadius: 5, height: 10, opacity: 0.8, position: 'absolute', right: 34, top: 31, width: 10 },
  heroSparkTwo: { backgroundColor: '#C9A7FF', borderRadius: 3, height: 6, opacity: 0.8, position: 'absolute', right: 107, top: 74, width: 6 },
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
  heroFooter: { alignItems: 'center', borderTopColor: '#2A3A53', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 20, paddingTop: 16 },
  heroFooterLabel: { color: '#8391A5', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 9, letterSpacing: 1.1 },
  heroFooterValue: { color: '#F7F9FF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, marginTop: 3 },
  heroFooterBadge: { backgroundColor: '#273B3C', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 7 },
  heroFooterBadgeText: { color: '#BFF558', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 9, letterSpacing: 0.8 },
  statusRow: { alignItems: 'center', flexDirection: 'row', marginBottom: 22, marginTop: 18 },
  statusDot: { backgroundColor: '#F4BC5D', borderRadius: 4, height: 8, marginRight: 8, width: 8 },
  statusDotActive: { backgroundColor: '#68E38C' },
  statusText: { color: '#8492A7', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10, letterSpacing: 1.1 },
  syncText: { color: '#66758C', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 9, letterSpacing: 0.6, marginLeft: 'auto' },
  levelCard: { backgroundColor: '#111B29', borderColor: '#253650', borderRadius: 22, borderWidth: 1, marginBottom: 14, padding: 16 },
  levelCardTop: { alignItems: 'center', flexDirection: 'row' },
  levelEmblem: { alignItems: 'center', backgroundColor: '#5B55D9', borderRadius: 12, height: 39, justifyContent: 'center', width: 39 },
  levelEmblemText: { color: '#E2D6FF', fontSize: 18 },
  levelCopy: { flex: 1, marginLeft: 11 },
  levelOverline: { color: '#8694AA', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 9, letterSpacing: 1 },
  levelTitle: { color: '#F5F7FF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, marginTop: 3 },
  levelTitleMuted: { color: '#98A7BB', fontFamily: 'SpaceGrotesk_400Regular' },
  levelXp: { color: '#BFC9D8', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 10 },
  levelTrack: { backgroundColor: '#2A3850', borderRadius: 99, height: 7, marginTop: 14, overflow: 'hidden' },
  levelFill: { backgroundColor: '#8B7CFF', borderRadius: 99, height: '100%' },
  levelHint: { color: '#8290A8', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 10, marginTop: 7 },
  levelHintRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  streakText: { color: '#FFB45E', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10, marginTop: 7 },
  metricRow: { alignItems: 'center', backgroundColor: '#101824', borderRadius: 22, flexDirection: 'row', paddingHorizontal: 4, paddingVertical: 19 },
  metricCard: { alignItems: 'center', flex: 1 },
  metricSymbol: { color: '#D8FF5E', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, marginBottom: 7 },
  metricValue: { color: '#F7F9FF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14 },
  metricLabel: { color: '#7E8CA2', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 10, marginTop: 4 },
  metricDivider: { backgroundColor: '#26344A', height: 35, width: 1 },
  questCard: { alignItems: 'center', backgroundColor: '#F0EFF6', borderRadius: 24, flexDirection: 'row', marginTop: 16, padding: 17 },
  questCardComplete: { backgroundColor: '#E5F5CF' },
  questIcon: { alignItems: 'center', backgroundColor: '#1A2638', borderRadius: 15, height: 48, justifyContent: 'center', width: 48 },
  questIconText: { color: '#D8FF5E', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15 },
  questCopy: { flex: 1, marginLeft: 14 },
  questOverline: { color: '#7A8495', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 9, letterSpacing: 1.2 },
  questTitle: { color: '#1A2638', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, marginTop: 3 },
  questDescription: { color: '#727C8C', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 11, marginTop: 3 },
  questTrack: { backgroundColor: '#D4D7E0', borderRadius: 99, height: 5, marginTop: 10, overflow: 'hidden' },
  questFill: { backgroundColor: '#8FC338', borderRadius: 99, height: '100%' },
  sectionHeading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 27 },
  sectionTitle: { color: '#C4CFDF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 11, letterSpacing: 1.3 },
  sectionCount: { color: '#718199', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10, letterSpacing: 0.7 },
  questPath: { alignItems: 'center', flexDirection: 'row', marginTop: 18, paddingHorizontal: 17 },
  pathNode: { alignItems: 'center', backgroundColor: '#202C3E', borderColor: '#40506B', borderRadius: 18, borderWidth: 1, height: 36, justifyContent: 'center', width: 36 },
  pathNodeComplete: { backgroundColor: '#B4E846', borderColor: '#D8FF5E' },
  pathNodeText: { color: '#D4DDEB', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 12 },
  pathNodeTextComplete: { color: '#172130', fontSize: 16 },
  pathLine: { backgroundColor: '#33435D', flex: 1, height: 2 },
  pathLineComplete: { backgroundColor: '#A7DA3D' },
  pathLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 7, paddingHorizontal: 3 },
  pathLabel: { color: '#738197', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 9, width: 82, textAlign: 'center' },
  badgeCabinet: { backgroundColor: '#121D2C', borderColor: '#293A55', borderRadius: 22, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, paddingHorizontal: 18, paddingVertical: 16 },
  badgeSlot: { alignItems: 'center', width: 78 },
  badgeMedallion: { alignItems: 'center', backgroundColor: '#111B29', borderRadius: 28, borderWidth: 1, height: 56, justifyContent: 'center', position: 'relative', width: 56 },
  badgeMedallionInner: { alignItems: 'center', borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  badgeCrest: { alignItems: 'center', borderRadius: 13, borderWidth: 1, height: 27, justifyContent: 'center', transform: [{ rotate: '45deg' }], width: 27 },
  badgeIcon: { color: '#152033', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, transform: [{ rotate: '-45deg' }] },
  badgeIconLocked: { color: '#7B8BA3', fontSize: 17 },
  badgeRibbon: { bottom: -7, height: 14, position: 'absolute', transform: [{ rotate: '45deg' }], width: 14, zIndex: -1 },
  badgeStatus: { color: '#72829A', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 7, letterSpacing: 0.9, marginTop: 12 },
  badgeName: { color: '#D8E2F0', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 9, lineHeight: 12, marginTop: 3, textAlign: 'center' },
  badgeNameLocked: { color: '#66748A' },
  journeyCard: { backgroundColor: '#121D2C', borderColor: '#293A55', borderRadius: 22, borderWidth: 1, marginTop: 14, padding: 17 },
  journeyTopline: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  journeyOverline: { color: '#8795AA', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 9, letterSpacing: 1.1 },
  journeyTotal: { color: '#F4F7FD', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 23, letterSpacing: -0.8, marginTop: 3 },
  journeyUnit: { color: '#93A1B5', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 12, letterSpacing: 0 },
  journeyStreakChip: { backgroundColor: '#2C2520', borderColor: '#61452F', borderRadius: 99, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 7 },
  journeyStreakText: { color: '#FFBC6B', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 9, letterSpacing: 0.8 },
  weekTrail: { alignItems: 'flex-end', flexDirection: 'row', height: 116, justifyContent: 'space-between', marginTop: 21 },
  dayColumn: { alignItems: 'center', flex: 1, height: '100%', justifyContent: 'flex-end' },
  dayPillarTrack: { backgroundColor: '#202D41', borderRadius: 99, height: 57, justifyContent: 'flex-end', overflow: 'hidden', width: 8 },
  dayPillar: { backgroundColor: '#53647E', borderRadius: 99, width: '100%' },
  dayMarker: { alignItems: 'center', backgroundColor: '#26354B', borderColor: '#40526D', borderRadius: 14, borderWidth: 1, height: 28, justifyContent: 'center', marginTop: 9, width: 28 },
  dayMarkerToday: { borderColor: '#A994FF' },
  dayMarkerText: { color: '#B3C0D2', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 9 },
  dayMarkerTextComplete: { color: '#172130', fontSize: 13 },
  dayLabel: { color: '#748298', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 8, marginTop: 6 },
  dayLabelToday: { color: '#D5C9FF' },
  journeyHint: { color: '#7D8CA2', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 10, lineHeight: 15, marginTop: 14, textAlign: 'center' },
  trackButton: { alignItems: 'center', backgroundColor: '#D8FF5E', borderRadius: 19, flexDirection: 'row', justifyContent: 'space-between', marginTop: 24, padding: 8 },
  trackButtonPressed: { opacity: 0.78, transform: [{ scale: 0.99 }] },
  buttonIconWrap: { alignItems: 'center', backgroundColor: '#B8DD3C', borderRadius: 13, height: 42, justifyContent: 'center', width: 42 },
  buttonIcon: { color: '#172130', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14 },
  trackButtonText: { color: '#172130', flex: 1, fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15, marginLeft: 12 },
  buttonArrow: { color: '#172130', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 23, marginRight: 10 },
  helperText: { color: '#8593A7', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 12, lineHeight: 18, marginHorizontal: 6, marginTop: 15, textAlign: 'center' },
  previewPanel: { backgroundColor: '#141D2B', borderColor: '#33445E', borderRadius: 18, borderStyle: 'dashed', borderWidth: 1, marginTop: 25, padding: 14 },
  previewTitle: { color: '#AF9CFF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 9, letterSpacing: 1.1 },
  previewCopy: { color: '#93A1B6', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 11, lineHeight: 16, marginTop: 5 },
  previewActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 12 },
  previewButton: { alignItems: 'center', backgroundColor: '#26354C', borderRadius: 10, minWidth: '18%', paddingHorizontal: 8, paddingVertical: 9 },
  previewButtonText: { color: '#E6EAF4', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10 },
  modalBackdrop: { alignItems: 'center', backgroundColor: 'rgba(3, 7, 14, 0.82)', flex: 1, justifyContent: 'center', padding: 23 },
  modalCard: { backgroundColor: '#172334', borderColor: '#344B6B', borderRadius: 30, borderWidth: 1, maxWidth: 430, overflow: 'hidden', padding: 25, width: '100%' },
  celebrationCard: { alignItems: 'center', paddingBottom: 24, paddingTop: 34 },
  confettiLayer: { height: 180, left: '50%', marginLeft: -4, overflow: 'visible', position: 'absolute', top: 94, width: 8 },
  confettiPiece: { borderRadius: 3, height: 9, position: 'absolute', width: 6 },
  guideAuraLarge: { backgroundColor: '#B5F13D', borderRadius: 100, height: 200, opacity: 0.08, position: 'absolute', right: -82, top: -72, width: 200 },
  guideAuraSmall: { backgroundColor: '#8D7AFF', borderRadius: 62, height: 124, left: -51, opacity: 0.12, position: 'absolute', top: 97, width: 124 },
  modalOverline: { color: '#D8FF5E', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10, letterSpacing: 1.7 },
  modalTitle: { color: '#F8FAFF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 28, letterSpacing: -1.1, lineHeight: 33, marginTop: 9 },
  modalDescription: { color: '#AAB6C8', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 13, lineHeight: 20, marginTop: 10 },
  guideRuleRow: { alignItems: 'center', borderTopColor: '#2B3C55', borderTopWidth: 1, flexDirection: 'row', marginTop: 18, paddingTop: 16 },
  guideRuleIcon: { alignItems: 'center', borderRadius: 14, height: 42, justifyContent: 'center', width: 42 },
  guideRuleEmoji: { fontSize: 18 },
  guideRuleCopy: { marginLeft: 12 },
  guideRuleTitle: { color: '#F2F6FE', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 13 },
  guideRuleDescription: { color: '#8D9DB3', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 11, marginTop: 2 },
  modalButton: { alignItems: 'center', backgroundColor: '#D8FF5E', borderRadius: 17, flexDirection: 'row', justifyContent: 'space-between', marginTop: 24, paddingHorizontal: 17, paddingVertical: 15, width: '100%' },
  modalButtonPressed: { opacity: 0.78, transform: [{ scale: 0.98 }] },
  modalButtonText: { color: '#172130', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15 },
  modalButtonArrow: { color: '#172130', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 22 },
  celebrationHalo: { borderRadius: 80, borderWidth: 1, height: 144, opacity: 0.4, position: 'absolute', top: 19, width: 144 },
  celebrationOrb: { alignItems: 'center', borderRadius: 37, height: 74, justifyContent: 'center', marginBottom: 19, opacity: 0.96, padding: 5, width: 74 },
  celebrationOrbInner: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.18)', borderColor: 'rgba(255,255,255,0.4)', borderRadius: 28, borderWidth: 1, height: 56, justifyContent: 'center', width: 56 },
  celebrationOrbText: { color: '#172130', fontSize: 34 },
  rewardChip: { backgroundColor: '#253B2F', borderColor: '#52733E', borderRadius: 99, borderWidth: 1, marginTop: 20, paddingHorizontal: 14, paddingVertical: 9 },
  rewardChipText: { color: '#D8FF5E', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 12, letterSpacing: 1 },
  sparkleRow: { color: '#AFA3FF', flexDirection: 'row', fontSize: 18, gap: 13, marginTop: 20 },
});

function formatActiveTime(activeSeconds: number) {
  const totalMinutes = Math.floor(activeSeconds / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }

  return `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`;
}
