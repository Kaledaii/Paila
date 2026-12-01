import { SpaceGrotesk_400Regular, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold, useFonts } from '@expo-google-fonts/space-grotesk';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, NativeModules, PermissionsAndroid, Platform, Pressable, SafeAreaView, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';

const defaultDailyGoal = 8000;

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
  challengeBonusXp?: number;
  challengeMask?: number;
  challengeCelebrationMask?: number;
  celebrationMask?: number;
  hasSeenWelcome?: boolean;
  lastSyncedAt: number;
  lifetimeXp?: number;
  questMask?: number;
  steps: number;
  streak?: number;
  dailyGoal?: number;
  profileName?: string;
  avatar?: 'nova' | 'kai';
  hasProfile?: boolean;
  trackingEnabled?: boolean;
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
  markChallengeCelebrationSeen?: (challengeIndex: number) => Promise<void>;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  saveProfile?: (name: string, dailyGoal: number, avatar: string) => Promise<void>;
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
  const [challengeBonusXp, setChallengeBonusXp] = useState(0);
  const [lifetimeXp, setLifetimeXp] = useState(0);
  const [streak, setStreak] = useState(0);
  const [dailyGoal, setDailyGoal] = useState(defaultDailyGoal);
  const [profileName, setProfileName] = useState('Explorer');
  const [avatar, setAvatar] = useState<'nova' | 'kai'>('nova');
  const [profileVisible, setProfileVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [draftName, setDraftName] = useState('Explorer');
  const [draftGoal, setDraftGoal] = useState(defaultDailyGoal);
  const [draftAvatar, setDraftAvatar] = useState<'nova' | 'kai'>('nova');
  const [weeklyHistory, setWeeklyHistory] = useState<DailyHistory[]>([]);
  const [guideVisible, setGuideVisible] = useState(false);
  const [celebrationIndex, setCelebrationIndex] = useState<number | null>(null);
  const [badgeDetailIndex, setBadgeDetailIndex] = useState<number | null>(null);
  const [challengeRewardIndex, setChallengeRewardIndex] = useState<number | null>(null);
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const modalScale = useRef(new Animated.Value(0.86)).current;
  const celebrationBurst = useRef(new Animated.Value(0)).current;
  const guideHandled = useRef(false);
  const profileHandled = useRef(false);
  const celebrationPending = useRef(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [trackingMessage, setTrackingMessage] = useState('Ready when you are.');

  useEffect(() => {
    const refreshSteps = async () => {
      if (!stepTracking) {
        setTrackingMessage('Install the latest PAILA build to enable continuous tracking.');
        return;
      }

      try {
        const snapshot = await stepTracking.getDailySteps();
        setDailySteps(snapshot.steps);
        setActiveSeconds(snapshot.activeSeconds);
        setDailyBonusXp(snapshot.dailyBonusXp ?? 0);
        setChallengeBonusXp(snapshot.challengeBonusXp ?? 0);
        setLifetimeXp(snapshot.lifetimeXp ?? snapshot.steps * 2);
        setStreak(snapshot.streak ?? 0);
        // Older installed builds do not include profile fields. Do not let their
        // missing data overwrite a choice the player has just made in this session.
        if (snapshot.hasProfile !== undefined) {
          setDailyGoal(snapshot.dailyGoal ?? defaultDailyGoal);
          setProfileName(snapshot.profileName ?? 'Explorer');
          setAvatar(snapshot.avatar === 'kai' ? 'kai' : 'nova');
        }
        setLastSyncedAt(snapshot.lastSyncedAt || null);

        if (stepTracking.getWeeklyHistory) {
          const history = await stepTracking.getWeeklyHistory();
          setWeeklyHistory(history.reverse());
        }

        if (!snapshot.hasSeenWelcome && !guideHandled.current) {
          guideHandled.current = true;
          setGuideVisible(true);
        }

        if (snapshot.hasSeenWelcome && snapshot.hasProfile === false && !profileHandled.current) {
          profileHandled.current = true;
          setDraftName(snapshot.profileName ?? 'Explorer');
          setDraftGoal(snapshot.dailyGoal ?? defaultDailyGoal);
          setDraftAvatar(snapshot.avatar === 'kai' ? 'kai' : 'nova');
          setProfileVisible(true);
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

        const unlockedChallenges = snapshot.challengeMask ?? 0;
        const celebratedChallenges = snapshot.challengeCelebrationMask ?? unlockedChallenges;
        const uncelebratedChallenge = [0, 1, 2].find(
          (index) => (unlockedChallenges & (1 << index)) !== 0 && (celebratedChallenges & (1 << index)) === 0,
        );
        if (uncelebratedChallenge !== undefined && !celebrationPending.current) {
          celebrationPending.current = true;
          setChallengeRewardIndex(uncelebratedChallenge);
        }
      } catch {
        setTrackingMessage('PAILA could not read the background tracker.');
      }
    };

    const prepareTracking = async () => {
      if (!stepTracking) {
        setTrackingMessage('Install the latest PAILA build to enable continuous tracking.');
        return;
      }

      try {
        const hasPermission = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION,
        );
        setIsPedometerAvailable(hasPermission);
        const snapshot = await stepTracking.getDailySteps();
        if (hasPermission && snapshot.trackingEnabled !== false) {
          if (Number(Platform.Version) >= 33) {
            await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
          }
          await stepTracking.start();
          setIsTracking(true);
          setTrackingMessage('Background tracking is on. PAILA keeps counting when locked.');
        } else if (!hasPermission) {
          setIsTracking(false);
        } else {
          setIsTracking(false);
          setTrackingMessage('Tracking is paused. Resume whenever you are ready.');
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
    if (!guideVisible && celebrationIndex === null && challengeRewardIndex === null) {
      return;
    }

    overlayOpacity.setValue(0);
    modalScale.setValue(0.86);
    celebrationBurst.setValue(0);
    Animated.parallel([
      Animated.timing(overlayOpacity, { duration: 220, easing: Easing.out(Easing.quad), toValue: 1, useNativeDriver: true }),
      Animated.spring(modalScale, { damping: 14, stiffness: 190, toValue: 1, useNativeDriver: true }),
    ]).start();
    if (celebrationIndex !== null || challengeRewardIndex !== null) {
      Animated.timing(celebrationBurst, { duration: 1550, easing: Easing.out(Easing.cubic), toValue: 1, useNativeDriver: true }).start();
    }
  }, [celebrationBurst, celebrationIndex, challengeRewardIndex, guideVisible, modalScale, overlayOpacity]);

  const toggleTracking = async () => {
    if (!stepTracking) {
      setTrackingMessage('Install the latest PAILA build to enable continuous tracking.');
      return;
    }

    if (isTracking) {
      try {
        await stepTracking.stop();
        setIsTracking(false);
        setTrackingMessage('Tracking paused. Today’s steps are saved on this phone.');
      } catch {
        setTrackingMessage('PAILA could not pause tracking. Try again.');
      }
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

    try {
      if (Number(Platform.Version) >= 33) {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      }
      await stepTracking.start();
      setIsPedometerAvailable(true);
      setIsTracking(true);
      setTrackingMessage('Background tracking is on. Updates can arrive in small batches.');
    } catch {
      setTrackingMessage('PAILA could not start tracking. Check the permission and try again.');
    }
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

  const dismissChallengeReward = async () => {
    const completedChallenge = challengeRewardIndex;
    setChallengeRewardIndex(null);
    celebrationPending.current = false;
    if (completedChallenge !== null) {
      await stepTracking?.markChallengeCelebrationSeen?.(completedChallenge);
    }
  };

  const openProfile = () => {
    setDraftName(profileName);
    setDraftGoal(dailyGoal);
    setDraftAvatar(avatar);
    setProfileVisible(true);
  };

  const saveProfile = async () => {
    const name = draftName.trim() || 'Explorer';
    setProfileName(name);
    setDailyGoal(draftGoal);
    setAvatar(draftAvatar);
    setProfileVisible(false);
    try {
      await stepTracking?.saveProfile?.(name, draftGoal, draftAvatar);
    } catch {
      setTrackingMessage('Your profile could not be saved yet.');
    }
  };

  const shareTrail = async () => {
    const remaining = Math.max(dailyGoal - dailySteps, 0);
    const summitLine = remaining === 0
      ? `cleared their ${dailyGoal.toLocaleString()}-step daily summit`
      : `is ${remaining.toLocaleString()} steps from their ${dailyGoal.toLocaleString()}-step daily summit`;

    try {
      await Share.share({
        title: 'My PAILA trail',
        message: `हरेक पाइला, नयाँ संसार।\n\n${profileName} walked ${dailySteps.toLocaleString()} steps today, earned ${xp.toLocaleString()} XP, and ${summitLine}.\n\nPAILA · every step opens a new world.`,
      });
    } catch {
      setTrackingMessage('PAILA could not open sharing right now. Please try again.');
    }
  };

  const shownSteps = dailySteps;
  const previewBonusXp = dailyBonusXp + challengeBonusXp;
  const progress = Math.min(Math.round((shownSteps / dailyGoal) * 100), 100);
  const distance = (shownSteps * 0.00075).toFixed(2);
  const activeTime = formatActiveTime(activeSeconds);
  const xp = shownSteps * 2 + previewBonusXp;
  const xpPerLevel = 2000;
  const totalXp = Math.max(lifetimeXp, xp);
  const level = Math.floor(totalXp / xpPerLevel) + 1;
  const rankTitle = rankTitles[Math.min(level - 1, rankTitles.length - 1)];
  const levelProgress = Math.round(((totalXp % xpPerLevel) / xpPerLevel) * 100);
  const worldRegions = [
    { accent: '#8EDB58', biome: 'FERNWOOD VALLEY', icon: '⌂', name: 'Kora Valley', requirement: 0, story: 'Quiet cedar paths, moss shelters, and your first summit.', relics: [{ icon: '◒', name: 'Moss Compass', at: 800 }, { icon: '≈', name: 'River Thread', at: 2600 }, { icon: '⌇', name: 'Cedar Mark', at: 5000 }] },
    { accent: '#FFB56C', biome: 'EMBERWOOD', icon: '♨', name: 'Cinder Grove', requirement: 6000, story: 'A warm forest route where lanterns appear after dusk.', relics: [{ icon: '◉', name: 'Amber Seed', at: 7500 }, { icon: '⟡', name: 'Sootflower', at: 10500 }, { icon: '⌁', name: 'Lantern Key', at: 14500 }] },
    { accent: '#8DBBFF', biome: 'HIGH COUNTRY', icon: '☄', name: 'Aster Ridge', requirement: 16000, story: 'Wind-carved trails beneath a sky full of moving light.', relics: [{ icon: '≋', name: 'Cloud Ribbon', at: 18000 }, { icon: '◈', name: 'Glacier Glass', at: 22000 }, { icon: '⌁', name: 'Wind Chime', at: 27500 }] },
    { accent: '#D5A4FF', biome: 'FAR HORIZON', icon: '✷', name: 'Solara Pass', requirement: 30000, story: 'The long route beyond the clouds, reserved for legends.', relics: [{ icon: '◌', name: 'Dawn Dial', at: 33000 }, { icon: '⋈', name: 'Aurora Knot', at: 38000 }, { icon: '⊹', name: 'Summit Script', at: 45000 }] },
  ];
  const unlockedWorldCount = worldRegions.filter((region) => totalXp >= region.requirement).length;
  const currentWorldRegion = [...worldRegions].reverse().find((region) => totalXp >= region.requirement) ?? worldRegions[0];
  const nextWorldRegion = worldRegions.find((region) => totalXp < region.requirement);
  const foundRelics = currentWorldRegion.relics.filter((relic) => totalXp >= relic.at).length;
  const localHour = new Date().getHours();
  const worldMood = localHour < 6
    ? { accent: '#AFA2FF', icon: '☾', label: 'NIGHT WATCH', sky: '#625AAB', note: 'The quiet paths belong to the moonlit walkers.' }
    : localHour < 10
      ? { accent: '#FFCD75', icon: '◒', label: 'FIRST LIGHT', sky: '#E59A61', note: 'The horizon is opening. Small steps carry far in the morning.' }
      : localHour < 17
        ? { accent: '#82D4F3', icon: '☼', label: 'CLEAR SKY', sky: '#52A8D1', note: 'A wide trail and an open sky. Your route is bright today.' }
        : localHour < 20
          ? { accent: '#FF9C76', icon: '≋', label: 'GOLDEN DESCENT', sky: '#B96462', note: 'The light is turning amber. One more path before evening settles.' }
          : { accent: '#8F93E8', icon: '◌', label: 'LANTERN HOUR', sky: '#4C4E88', note: 'The trail is softer now. Your lanterns still remember every step.' };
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
  const badgeDetails = [
    { accent: '#C8FF50', icon: '✦', rarity: 'COMMON RELIC', target: 1000, title: 'First Trail', story: 'The first marker on every long road. Earned by taking your opening 1,000 steps.' },
    { accent: '#A994FF', icon: '↯', rarity: 'RARE RELIC', target: 3000, title: 'Momentum', story: 'A sign that you found your rhythm and kept moving beyond the easy start.' },
    { accent: '#FFBE69', icon: '♛', rarity: 'LEGENDARY RELIC', target: dailyGoal, title: 'Daily Legend', story: 'The summit seal. Earned by clearing every quest on your chosen daily trail.' },
  ];
  const selectedBadge = badgeDetailIndex === null ? null : badgeDetails[badgeDetailIndex];
  const insight = shownSteps === 0
    ? `${profileName}, your trail is waiting. Take the first few steps to wake it up.`
    : shownSteps >= dailyGoal
      ? `${profileName}, you cleared today’s summit. Your trail is glowing.`
      : `${profileName} walked ${shownSteps.toLocaleString()} steps today — ${Math.max(dailyGoal - shownSteps, 0).toLocaleString()} steps to the summit.`;
  const expeditionStops = [
    { name: 'Moss Camp', step: 0, icon: '⌂' },
    { name: 'Moon Bridge', step: Math.round(dailyGoal * 0.3), icon: '☾' },
    { name: 'Ridge Gate', step: Math.round(dailyGoal * 0.65), icon: '◇' },
    { name: 'Kora Summit', step: dailyGoal, icon: '▲' },
  ];
  const reachedStops = expeditionStops.filter((stop) => shownSteps >= stop.step).length;
  const now = new Date();
  const challenges = getDailyChallenges(dailyGoal, shownSteps, activeSeconds, now);
  const tomorrowChallengeSet = getDailyChallenges(dailyGoal, 0, 0, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const challengeReward = challengeRewardIndex === null ? null : challenges[challengeRewardIndex];
  const challengeMoment = challengeReward ? getChallengeMoment(challengeReward.code) : null;
  const week = weeklyHistory.length === 7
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
            <Text style={styles.eyebrow}>हरेक पाइला, नयाँ संसार।</Text>
            <Text style={styles.brand}>PAILA</Text>
          </View>
          <View style={styles.topActions}>
            <Pressable onPress={() => setSettingsVisible(true)} style={styles.settingsButton}><Text style={styles.settingsGlyph}>⚙</Text></Pressable>
            <Pressable onPress={openProfile} style={styles.levelBadge}>
              <Text style={styles.levelBadgeOverline}>LEVEL</Text>
              <Text style={styles.levelBadgeNumber}>{level}</Text>
            </Pressable>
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
            <View style={[styles.trailRunnerWrap, { left: `${Math.min(Math.max(progress, 4), 96)}%` }]}>
              <TrailRunner avatar={avatar} />
            </View>
          </View>
          <View style={styles.trailLandmarks}><Text>⌂</Text><Text>⌁</Text><Text>▲</Text></View>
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

        <View style={styles.insightCard}>
          <View style={styles.insightOrb}><Text style={styles.insightOrbText}>◎</Text></View>
          <View style={styles.insightCopy}><Text style={styles.insightOverline}>TRAIL WHISPER</Text><Text style={styles.insightText}>{insight}</Text></View>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>TRAIL CIRCLE</Text>
          <Text style={styles.sectionCount}>YOUR FIELD NOTE</Text>
        </View>
        <View style={styles.circleCard}>
          <View style={styles.circleGlowOne} /><View style={styles.circleGlowTwo} />
          <View style={styles.circleHeader}>
            <View style={styles.circlePortrait}><TrailRunner avatar={avatar} /></View>
            <View style={styles.circleIdentity}><Text style={styles.circleName}>{profileName}</Text><Text style={styles.circleRank}>LEVEL {level} · {rankTitle.toUpperCase()}</Text></View>
            <View style={styles.circleStreak}><Text style={styles.circleStreakValue}>{streak}</Text><Text style={styles.circleStreakLabel}>DAY{streak === 1 ? '' : 'S'}</Text></View>
          </View>
          <View style={styles.circleRouteLine}>
            <View style={styles.circleRouteDot} /><View style={styles.circleRouteDash} /><View style={styles.circleRouteDot} /><View style={styles.circleRouteDash} /><View style={styles.circleRouteSummit}><Text style={styles.circleRouteSummitText}>▲</Text></View>
          </View>
          <Text style={styles.circleNote}>{dailySteps === 0 ? 'The trail is quiet. Your first step will write today’s story.' : `${dailySteps.toLocaleString()} steps recorded on today’s path.`}</Text>
          <Pressable onPress={shareTrail} style={({ pressed }) => [styles.circleShareButton, pressed && styles.circleShareButtonPressed]}>
            <Text style={styles.circleShareGlyph}>↗</Text><Text style={styles.circleShareText}>Share today’s trail</Text><Text style={styles.circleShareArrow}>→</Text>
          </Pressable>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>TODAY’S EXPEDITION</Text>
          <Text style={styles.sectionCount}>KORA VALLEY</Text>
        </View>
        <View style={styles.expeditionMap}>
          <View style={styles.mapGlowOne} /><View style={styles.mapGlowTwo} />
          <View style={styles.mapHeader}><View><Text style={styles.mapOverline}>TRAIL 01 · DAILY CROSSING</Text><Text style={styles.mapTitle}>Kora Valley</Text></View><View style={styles.mapProgressChip}><Text style={styles.mapProgressText}>{reachedStops}/{expeditionStops.length} SITES</Text></View></View>
          <View style={styles.mapRoute}>
            <View style={styles.mapRouteBase} />
            <View style={[styles.mapRouteFill, { width: `${progress}%` }]} />
            {expeditionStops.map((stop) => {
              const reached = shownSteps >= stop.step;
              const position = (stop.step / dailyGoal) * 100;
              return <View key={stop.name} style={[styles.mapStopWrap, { left: `${position}%` }]}><View style={[styles.mapStop, reached && styles.mapStopReached]}><Text style={[styles.mapStopIcon, reached && styles.mapStopIconReached]}>{stop.icon}</Text></View><Text style={[styles.mapStopLabel, reached && styles.mapStopLabelReached]}>{stop.name}</Text></View>;
            })}
            <View style={[styles.mapRunner, { left: `${Math.min(Math.max(progress, 3), 96)}%` }]}><TrailRunner avatar={avatar} /></View>
          </View>
          <View style={styles.mapFooter}><Text style={styles.mapFooterText}>{shownSteps >= dailyGoal ? 'Summit reached — the Kora beacon is lit.' : `Next landmark: ${expeditionStops.find((stop) => stop.step > shownSteps)?.name ?? 'Kora Summit'}`}</Text><Text style={styles.mapFooterDistance}>{distance} KM</Text></View>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>THE LIVING WORLD</Text>
          <Text style={styles.sectionCount}>{unlockedWorldCount}/{worldRegions.length} REGIONS FOUND</Text>
        </View>
        <View style={styles.worldAtlas}>
          <View style={[styles.worldSky, { backgroundColor: worldMood.sky }]} /><View style={styles.worldMist} />
          <View style={styles.worldAtlasHeader}><View><Text style={styles.worldOverline}>CURRENT EXPEDITION</Text><Text style={styles.worldTitle}>{currentWorldRegion.name}</Text></View><View style={[styles.worldSeal, { borderColor: currentWorldRegion.accent }]}><Text style={[styles.worldSealIcon, { color: currentWorldRegion.accent }]}>{currentWorldRegion.icon}</Text></View></View>
          <Text style={styles.worldStory}>{currentWorldRegion.story}</Text>
          <View style={[styles.worldMoodStrip, { borderColor: worldMood.accent }]}><View style={[styles.worldMoodGlyph, { backgroundColor: worldMood.accent }]}><Text style={styles.worldMoodGlyphText}>{worldMood.icon}</Text></View><View style={styles.worldMoodCopy}><Text style={[styles.worldMoodLabel, { color: worldMood.accent }]}>{worldMood.label}</Text><Text style={styles.worldMoodNote}>{worldMood.note}</Text></View></View>
          <View style={styles.worldTerrain}><View style={[styles.worldPeak, styles.worldPeakTall, { backgroundColor: currentWorldRegion.accent }]} /><View style={[styles.worldPeak, styles.worldPeakMid, { backgroundColor: currentWorldRegion.accent }]} /><View style={styles.worldTrail}><TrailRunner avatar={avatar} /></View></View>
          <View style={styles.worldRouteList}>
            {worldRegions.map((region, index) => {
              const unlocked = totalXp >= region.requirement;
              const active = region.name === currentWorldRegion.name;
              return <View key={region.name} style={styles.worldRouteRow}>
                <View style={styles.worldRouteRail}><View style={[styles.worldRouteMarker, unlocked && { backgroundColor: region.accent, borderColor: region.accent }, active && styles.worldRouteMarkerActive]}><Text style={[styles.worldRouteGlyph, unlocked && styles.worldRouteGlyphUnlocked]}>{unlocked ? region.icon : '·'}</Text></View>{index < worldRegions.length - 1 && <View style={[styles.worldRouteStem, unlocked && styles.worldRouteStemUnlocked]} />}</View>
                <View style={styles.worldRouteCopy}><Text style={[styles.worldRouteBiome, unlocked && { color: region.accent }]}>{region.biome}</Text><Text style={[styles.worldRouteName, !unlocked && styles.worldRouteNameLocked]}>{region.name}</Text></View>
                <Text style={[styles.worldRouteStatus, unlocked && { color: region.accent }]}>{unlocked ? (active ? 'HERE' : 'FOUND') : `${(region.requirement - totalXp).toLocaleString()} XP`}</Text>
              </View>;
            })}
          </View>
          <View style={styles.relicHeader}><View><Text style={styles.relicOverline}>FIELD ARCHIVE</Text><Text style={styles.relicTitle}>{foundRelics}/{currentWorldRegion.relics.length} local finds</Text></View><Text style={[styles.relicRegionMark, { color: currentWorldRegion.accent }]}>{currentWorldRegion.icon}</Text></View>
          <View style={styles.relicShelf}>
            {currentWorldRegion.relics.map((relic) => {
              const found = totalXp >= relic.at;
              return <View key={relic.name} style={styles.relicItem}><View style={[styles.relicToken, found && { backgroundColor: currentWorldRegion.accent, borderColor: currentWorldRegion.accent }]}><Text style={[styles.relicTokenIcon, found && styles.relicTokenIconFound]}>{found ? relic.icon : '?'}</Text></View><Text style={[styles.relicName, !found && styles.relicNameLocked]}>{found ? relic.name : `${relic.at.toLocaleString()} XP`}</Text></View>;
            })}
          </View>
          <View style={styles.worldFooter}><Text style={styles.worldFooterText}>{nextWorldRegion ? `${nextWorldRegion.name} appears in ${(nextWorldRegion.requirement - totalXp).toLocaleString()} XP.` : 'Every known horizon is open. Keep writing the legend.'}</Text><Text style={[styles.worldFooterMark, { color: currentWorldRegion.accent }]}>✦</Text></View>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>CHALLENGE BOARD</Text>
          <Text style={styles.sectionCount}>3 OPEN TODAY</Text>
        </View>
        <View style={styles.challengeBoard}>
          {challenges.map((challenge) => {
            const completed = challenge.current >= challenge.target;
            const percent = Math.min(Math.round((challenge.current / challenge.target) * 100), 100);
            return <View key={challenge.code} style={styles.challengeCard}>
              <View style={[styles.challengeRail, { backgroundColor: challenge.accent }]} />
              <View style={styles.challengeHeader}><Text style={[styles.challengeCode, { color: challenge.accent }]}>{challenge.code}</Text><Text style={styles.challengeReward}>+{challenge.reward} XP</Text></View>
              <Text style={styles.challengeTitle}>{challenge.title}</Text><Text style={styles.challengeStory}>{challenge.story}</Text>
              <View style={styles.challengeProgressLine}><View style={[styles.challengeProgressFill, { backgroundColor: challenge.accent, width: `${percent}%` }]} /></View>
              <View style={styles.challengeBottom}><Text style={styles.challengeMetric}>{formatChallengeValue(challenge.current, challenge.label)} <Text style={styles.challengeMetricMuted}>/ {formatChallengeValue(challenge.target, challenge.label)}</Text></Text><Text style={[styles.challengeState, completed && { color: challenge.accent }]}>{completed ? 'CLEARED' : `${percent}%`}</Text></View>
            </View>;
          })}
        </View>
        <View style={styles.tomorrowTrail}>
          <View style={styles.tomorrowOrb}><Text style={styles.tomorrowOrbText}>◌</Text></View>
          <View style={styles.tomorrowCopy}><Text style={styles.tomorrowOverline}>TOMORROW’S TRAIL</Text><Text style={styles.tomorrowTitle}>{tomorrowChallengeSet.map((challenge) => challenge.title).join(' · ')}</Text></View>
          <Text style={styles.tomorrowArrow}>›</Text>
        </View>

        <View style={styles.levelCard}>
          <View style={styles.levelCardTop}>
          <View style={styles.levelEmblem}><Text style={styles.levelEmblemText}>▲</Text></View>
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
          <QuestBadge accent="#C8FF50" icon="✦" title="First trail" unlocked={shownSteps >= 1000} onPress={() => setBadgeDetailIndex(0)} />
          <QuestBadge accent="#A994FF" icon="↯" title="Momentum" unlocked={shownSteps >= 3000} onPress={() => setBadgeDetailIndex(1)} />
          <QuestBadge accent="#FFBE69" icon="♛" title="Daily legend" unlocked={shownSteps >= dailyGoal} onPress={() => setBadgeDetailIndex(2)} />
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

      </ScrollView>

      <Modal transparent visible={guideVisible} animationType="none" onRequestClose={dismissGuide}>
        <Animated.View style={[styles.modalBackdrop, { opacity: overlayOpacity }]}>
          <Animated.View style={[styles.modalCard, { transform: [{ scale: modalScale }] }]}>
            <View style={styles.guideAuraLarge} />
            <View style={styles.guideAuraSmall} />
            <Text style={styles.modalOverline}>WELCOME, EXPLORER</Text>
            <Text style={styles.modalTitle}>Every walk becomes a quest.</Text>
            <Text style={styles.modalDescription}>PAILA turns your real-world movement into a small daily adventure.</Text>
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

      <Modal transparent visible={profileVisible} animationType="fade" onRequestClose={() => setProfileVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.profileStudio}>
            <Text style={styles.modalOverline}>PROFILE STUDIO</Text>
            <Text style={styles.modalTitle}>Choose your trail guide.</Text>
            <Text style={styles.modalDescription}>Your guide travels with you across every daily quest.</Text>
            <Text style={styles.fieldLabel}>ADVENTURER NAME</Text>
            <TextInput value={draftName} onChangeText={setDraftName} maxLength={18} placeholder="Explorer" placeholderTextColor="#728198" style={styles.nameInput} />
            <View style={styles.avatarChoices}>
              <Pressable onPress={() => setDraftAvatar('nova')} style={[styles.avatarChoice, draftAvatar === 'nova' && styles.avatarChoiceSelected]}><TrailRunner avatar="nova" large /><Text style={styles.avatarName}>NOVA</Text><Text style={styles.avatarTag}>ICE RUNNER</Text></Pressable>
              <Pressable onPress={() => setDraftAvatar('kai')} style={[styles.avatarChoice, draftAvatar === 'kai' && styles.avatarChoiceSelected]}><TrailRunner avatar="kai" large /><Text style={styles.avatarName}>KAI</Text><Text style={styles.avatarTag}>EMBER RUNNER</Text></Pressable>
            </View>
            <Text style={styles.fieldLabel}>DAILY SUMMIT</Text>
            <View style={styles.goalChoices}>{[5000, 8000, 10000].map((goal) => <Pressable key={goal} onPress={() => setDraftGoal(goal)} style={[styles.goalChoice, draftGoal === goal && styles.goalChoiceSelected]}><Text style={[styles.goalChoiceText, draftGoal === goal && styles.goalChoiceTextSelected]}>{goal / 1000}K</Text></Pressable>)}</View>
            <Pressable onPress={saveProfile} style={styles.modalButton}><Text style={styles.modalButtonText}>Save my trail</Text><Text style={styles.modalButtonArrow}>→</Text></Pressable>
          </View>
        </View>
      </Modal>

      <Modal transparent visible={settingsVisible} animationType="fade" onRequestClose={() => setSettingsVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.settingsPanel}>
            <Text style={styles.modalOverline}>TRAIL SETTINGS</Text>
            <Text style={styles.modalTitle}>Keep your journey true.</Text>
            <View style={styles.settingRow}><View><Text style={styles.settingTitle}>Step tracking</Text><Text style={styles.settingDescription}>{isTracking ? 'Active in the background' : 'Currently paused'}</Text></View><View style={[styles.settingPill, isTracking && styles.settingPillActive]}><Text style={styles.settingPillText}>{isTracking ? 'ACTIVE' : 'PAUSED'}</Text></View></View>
            <View style={styles.settingRow}><View><Text style={styles.settingTitle}>Tracking notification</Text><Text style={styles.settingDescription}>Shows while PAILA counts in background.</Text></View><Text style={styles.settingCheck}>✓</Text></View>
            <Pressable onPress={() => { setSettingsVisible(false); openProfile(); }} style={styles.settingsAction}><Text style={styles.settingsActionText}>Edit profile & daily summit</Text><Text style={styles.settingsActionArrow}>›</Text></Pressable>
            <Pressable onPress={() => { setSettingsVisible(false); void shareTrail(); }} style={styles.settingsAction}><Text style={styles.settingsActionText}>Share today’s trail</Text><Text style={styles.settingsActionArrow}>›</Text></Pressable>
            <Pressable onPress={() => { setSettingsVisible(false); toggleTracking(); }} style={styles.settingsAction}><Text style={styles.settingsActionText}>{isTracking ? 'Pause background tracking' : 'Resume background tracking'}</Text><Text style={styles.settingsActionArrow}>›</Text></Pressable>
            <Text style={styles.settingsFootnote}>PAILA keeps movement data on this phone.</Text>
            <Pressable onPress={() => setSettingsVisible(false)} style={styles.modalButton}><Text style={styles.modalButtonText}>Back to my trail</Text><Text style={styles.modalButtonArrow}>→</Text></Pressable>
          </View>
        </View>
      </Modal>

      <Modal transparent visible={selectedBadge !== null} animationType="fade" onRequestClose={() => setBadgeDetailIndex(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.badgeDetailCard}>
            <View style={[styles.badgeDetailMedallion, { borderColor: selectedBadge?.accent }]}><Text style={styles.badgeDetailIcon}>{selectedBadge?.icon}</Text></View>
            <Text style={[styles.modalOverline, { color: selectedBadge?.accent }]}>{selectedBadge?.rarity}</Text>
            <Text style={styles.modalTitle}>{selectedBadge?.title}</Text>
            <Text style={styles.modalDescription}>{selectedBadge?.story}</Text>
            <View style={styles.badgeDetailProgress}><View style={[styles.badgeDetailFill, { backgroundColor: selectedBadge?.accent, width: `${Math.min(Math.round((shownSteps / (selectedBadge?.target ?? 1)) * 100), 100)}%` }]} /></View>
            <Text style={styles.badgeDetailStatus}>{shownSteps >= (selectedBadge?.target ?? 0) ? 'EARNED TODAY' : `${shownSteps.toLocaleString()} / ${selectedBadge?.target.toLocaleString()} STEPS`}</Text>
            <Pressable onPress={() => setBadgeDetailIndex(null)} style={styles.modalButton}><Text style={styles.modalButtonText}>Back to my trail</Text><Text style={styles.modalButtonArrow}>→</Text></Pressable>
          </View>
        </View>
      </Modal>

      <Modal transparent visible={!guideVisible && celebrationIndex === null && challengeReward !== null} animationType="none" onRequestClose={dismissChallengeReward}>
        <Animated.View style={[styles.modalBackdrop, { opacity: overlayOpacity }]}>
          <Animated.View style={[styles.modalCard, styles.challengeRewardCard, { transform: [{ scale: modalScale }] }]}>
            <View style={[styles.challengeRewardSeal, { borderColor: challengeReward?.accent }]}><Text style={[styles.challengeRewardCode, { color: challengeReward?.accent }]}>{challengeReward?.code}</Text></View>
            <Text style={[styles.modalOverline, { color: challengeReward?.accent }]}>{challengeMoment?.overline}</Text>
            <Text style={styles.modalTitle}>{challengeMoment?.title}</Text>
            <Text style={styles.modalDescription}>{challengeMoment?.description}</Text>
            <View style={[styles.rewardChip, { borderColor: challengeReward?.accent }]}><Text style={[styles.rewardChipText, { color: challengeReward?.accent }]}>+{challengeReward?.reward} CHALLENGE XP</Text></View>
            <Pressable onPress={dismissChallengeReward} style={styles.modalButton}><Text style={styles.modalButtonText}>Continue expedition</Text><Text style={styles.modalButtonArrow}>→</Text></Pressable>
          </Animated.View>
        </Animated.View>
      </Modal>
    </SafeAreaView>
  );
}

function TrailRunner({ avatar, large = false }: { avatar: 'nova' | 'kai'; large?: boolean }) {
  const colors = avatar === 'nova' ? { skin: '#C88971', top: '#A994FF', shorts: '#33265A', hair: '#252037' } : { skin: '#A96F50', top: '#C8FF50', shorts: '#254534', hair: '#1B2028' };
  const size = large ? 1.7 : 1;
  return <View style={[styles.runner, { transform: [{ scale: size }] }]}><View style={[styles.runnerHead, { backgroundColor: colors.skin }]} /><View style={[styles.runnerHair, { backgroundColor: colors.hair }]} /><View style={[styles.runnerTorso, { backgroundColor: colors.top }]} /><View style={[styles.runnerArm, { backgroundColor: colors.skin }]} /><View style={[styles.runnerLeg, styles.runnerLegBack, { backgroundColor: colors.shorts }]} /><View style={[styles.runnerLeg, { backgroundColor: colors.shorts }]} /></View>;
}

function QuestBadge({ accent, icon, title, unlocked, onPress }: { accent: string; icon: string; title: string; unlocked: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.badgeSlot}>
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
    </Pressable>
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

function formatChallengeValue(value: number, label: string) {
  return label === 'KM' ? `${value.toFixed(2)} ${label}` : `${Math.floor(value).toLocaleString()} ${label}`;
}

function getDailyChallenges(dailyGoal: number, steps: number, activeSeconds: number, now: Date) {
  const dayOfYear = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(now.getFullYear(), 0, 0)) / 86_400_000);
  const rotation = dayOfYear % 3;
  const activeMinutes = Math.floor(activeSeconds / 60);
  const sets = [
    [
      { accent: '#79D7F0', code: 'CH-01', current: steps * 0.00075, label: 'KM', reward: 180, target: 1.5, title: 'River Run', story: 'Cross 1.5 km before the day fades.' },
      { accent: '#C9A4FF', code: 'CH-02', current: steps, label: 'STEPS', reward: 320, target: 5000, title: 'Ridge Rhythm', story: 'Hold a steady pace through 5,000 steps.' },
      { accent: '#FFBC70', code: 'CH-03', current: activeMinutes, label: 'MIN', reward: 240, target: 15, title: 'Golden Hour', story: 'Collect fifteen active minutes today.' },
    ],
    [
      { accent: '#6DE0C1', code: 'CH-04', current: steps * 0.00075, label: 'KM', reward: 230, target: 3, title: 'Forest Circuit', story: 'Follow the cedar route for three kilometres.' },
      { accent: '#F29AB9', code: 'CH-05', current: steps, label: 'STEPS', reward: 400, target: 6500, title: 'Cedar Climb', story: 'Carry your pace beyond the valley floor.' },
      { accent: '#A7B8FF', code: 'CH-06', current: activeMinutes, label: 'MIN', reward: 300, target: 20, title: 'Open Sky', story: 'Find twenty active minutes under open air.' },
    ],
    [
      { accent: '#58B8F5', code: 'CH-07', current: steps * 0.00075, label: 'KM', reward: 120, target: 0.75, title: 'Harbor Run', story: 'Make a quick crossing to the harbour lights.' },
      { accent: '#F0CF62', code: 'CH-08', current: steps, label: 'STEPS', reward: 220, target: 3000, title: 'Lantern Loop', story: 'Circle the lantern path before nightfall.' },
      { accent: '#E59BFF', code: 'CH-09', current: activeMinutes, label: 'MIN', reward: 170, target: 10, title: 'Quiet Spark', story: 'Gather ten active minutes for a soft reset.' },
    ],
  ];
  return sets[rotation];
}

function getChallengeMoment(code: string) {
  const moments: Record<string, { overline: string; title: string; description: string }> = {
    'CH-01': { overline: 'RIVER CROSSED', title: 'You found the far bank.', description: 'The river route is behind you. A cool current carries your reward into the valley.' },
    'CH-02': { overline: 'RHYTHM FOUND', title: 'The ridge kept your pace.', description: 'Five thousand steps of steady momentum. The trail is learning your stride.' },
    'CH-03': { overline: 'HOUR CAPTURED', title: 'You caught the light.', description: 'Fifteen active minutes turned an ordinary hour into something that belongs to you.' },
    'CH-04': { overline: 'CEDAR ROUTE CLEARED', title: 'The forest opened for you.', description: 'Three kilometres through the cedar circuit. Your trail map grows deeper.' },
    'CH-05': { overline: 'CLIMB COMPLETE', title: 'You rose above the valley.', description: 'You carried your pace past the easy ground and earned a higher view.' },
    'CH-06': { overline: 'SKY UNLOCKED', title: 'You made room to breathe.', description: 'Twenty active minutes beneath open sky. The day feels wider now.' },
    'CH-07': { overline: 'HARBOUR REACHED', title: 'The lights are waiting.', description: 'A swift crossing, completed. The harbour route has marked your arrival.' },
    'CH-08': { overline: 'LANTERNS LIT', title: 'You completed the loop.', description: 'Each step lit another lantern along the path. The whole route is glowing.' },
    'CH-09': { overline: 'SPARK KEPT', title: 'A quiet win, earned.', description: 'Ten active minutes is enough to reset the day and keep your inner spark alive.' },
  };
  return moments[code] ?? { overline: 'CHALLENGE CLEARED', title: 'Trail objective complete.', description: 'Your reward has been added to today’s energy.' };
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
  topActions: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  settingsButton: { alignItems: 'center', backgroundColor: '#151E2C', borderColor: '#2D3E57', borderRadius: 15, borderWidth: 1, height: 42, justifyContent: 'center', width: 42 },
  settingsGlyph: { color: '#B9C5D5', fontSize: 18 },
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
  progressTrack: { backgroundColor: '#2C3C54', borderRadius: 99, height: 10, marginTop: 34, overflow: 'visible' },
  progressFill: { backgroundColor: '#D8FF5E', borderRadius: 99, height: '100%' },
  trailRunnerWrap: { bottom: 8, marginLeft: -9, position: 'absolute', zIndex: 3 },
  trailLandmarks: { color: '#7F8EA4', flexDirection: 'row', fontSize: 11, justifyContent: 'space-between', marginTop: 5, paddingHorizontal: 3 },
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
  insightCard: { alignItems: 'center', backgroundColor: '#172235', borderColor: '#2A3D5A', borderRadius: 17, borderWidth: 1, flexDirection: 'row', marginBottom: 14, padding: 13 },
  insightOrb: { alignItems: 'center', backgroundColor: '#30295A', borderRadius: 13, height: 35, justifyContent: 'center', width: 35 },
  insightOrbText: { color: '#C9B8FF', fontSize: 17 },
  insightCopy: { flex: 1, marginLeft: 10 },
  insightOverline: { color: '#A994FF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, letterSpacing: 1.1 },
  insightText: { color: '#CFD8E5', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 11, lineHeight: 16, marginTop: 3 },
  circleCard: { backgroundColor: '#132238', borderColor: '#36577A', borderRadius: 24, borderWidth: 1, marginTop: 14, overflow: 'hidden', padding: 17 },
  circleGlowOne: { backgroundColor: '#5BC4E9', borderRadius: 72, height: 144, opacity: 0.11, position: 'absolute', right: -50, top: -65, width: 144 },
  circleGlowTwo: { backgroundColor: '#E9B75B', borderRadius: 48, bottom: -52, height: 96, left: -30, opacity: 0.08, position: 'absolute', width: 96 },
  circleHeader: { alignItems: 'center', flexDirection: 'row' },
  circlePortrait: { alignItems: 'center', backgroundColor: '#254360', borderColor: '#6398BB', borderRadius: 17, borderWidth: 1, height: 45, justifyContent: 'center', width: 45 },
  circleIdentity: { flex: 1, marginLeft: 11 },
  circleName: { color: '#F4F8FF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15 },
  circleRank: { color: '#9FC4DB', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, letterSpacing: 0.7, marginTop: 3 },
  circleStreak: { alignItems: 'center', backgroundColor: '#283A4A', borderColor: '#4D7184', borderRadius: 12, borderWidth: 1, minWidth: 43, paddingHorizontal: 7, paddingVertical: 6 },
  circleStreakValue: { color: '#FFD381', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15 },
  circleStreakLabel: { color: '#AFBEC9', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 7, letterSpacing: 0.6 },
  circleRouteLine: { alignItems: 'center', flexDirection: 'row', marginHorizontal: 13, marginTop: 18 },
  circleRouteDot: { backgroundColor: '#6BCDEB', borderColor: '#B3EEFF', borderRadius: 5, borderWidth: 1, height: 10, width: 10 },
  circleRouteDash: { borderTopColor: '#537B9B', borderTopWidth: 1, flex: 1, marginHorizontal: 5 },
  circleRouteSummit: { alignItems: 'center', backgroundColor: '#E8BD65', borderRadius: 11, height: 22, justifyContent: 'center', width: 22 },
  circleRouteSummitText: { color: '#172536', fontSize: 11 },
  circleNote: { color: '#C6D6E3', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 11, lineHeight: 16, marginTop: 13 },
  circleShareButton: { alignItems: 'center', backgroundColor: '#91D8EF', borderRadius: 14, flexDirection: 'row', marginTop: 15, paddingHorizontal: 13, paddingVertical: 12 },
  circleShareButtonPressed: { opacity: 0.8, transform: [{ scale: 0.99 }] },
  circleShareGlyph: { color: '#123044', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, marginRight: 10 },
  circleShareText: { color: '#123044', flex: 1, fontFamily: 'SpaceGrotesk_700Bold', fontSize: 12 },
  circleShareArrow: { color: '#123044', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 19 },
  expeditionMap: { backgroundColor: '#172536', borderColor: '#2B4564', borderRadius: 24, borderWidth: 1, marginTop: 14, overflow: 'hidden', padding: 17 },
  mapGlowOne: { backgroundColor: '#A994FF', borderRadius: 90, height: 150, opacity: 0.11, position: 'absolute', right: -55, top: -73, width: 150 },
  mapGlowTwo: { backgroundColor: '#B4E846', borderRadius: 54, bottom: -40, height: 108, left: -35, opacity: 0.09, position: 'absolute', width: 108 },
  mapHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  mapOverline: { color: '#91A6C4', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, letterSpacing: 1.1 },
  mapTitle: { color: '#F5F8FE', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 20, letterSpacing: -0.6, marginTop: 3 },
  mapProgressChip: { backgroundColor: '#283B45', borderColor: '#42645A', borderRadius: 99, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 6 },
  mapProgressText: { color: '#C7F26A', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, letterSpacing: 0.7 },
  mapRoute: { height: 103, marginHorizontal: 10, marginTop: 17, position: 'relative' },
  mapRouteBase: { backgroundColor: '#344D6C', height: 3, left: 0, position: 'absolute', right: 0, top: 28 },
  mapRouteFill: { backgroundColor: '#A4D842', height: 3, left: 0, position: 'absolute', top: 28, zIndex: 1 },
  mapStopWrap: { alignItems: 'center', marginLeft: -25, position: 'absolute', top: 13, width: 50, zIndex: 2 },
  mapStop: { alignItems: 'center', backgroundColor: '#253953', borderColor: '#54708E', borderRadius: 14, borderWidth: 1, height: 30, justifyContent: 'center', width: 30 },
  mapStopReached: { backgroundColor: '#B4E846', borderColor: '#D8FF5E' },
  mapStopIcon: { color: '#B3C2D6', fontSize: 13 },
  mapStopIconReached: { color: '#172130' },
  mapStopLabel: { color: '#71839B', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, lineHeight: 10, marginTop: 8, textAlign: 'center' },
  mapStopLabelReached: { color: '#DCE7F4' },
  mapRunner: { bottom: 54, marginLeft: -9, position: 'absolute', zIndex: 4 },
  mapFooter: { borderTopColor: '#2A405B', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingTop: 12 },
  mapFooterText: { color: '#A5B3C6', flex: 1, fontFamily: 'SpaceGrotesk_400Regular', fontSize: 10, lineHeight: 15, paddingRight: 12 },
  mapFooterDistance: { color: '#C8FF50', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10, letterSpacing: 0.6 },
  worldAtlas: { backgroundColor: '#142332', borderColor: '#33546C', borderRadius: 25, borderWidth: 1, marginTop: 14, overflow: 'hidden', padding: 18 },
  worldSky: { backgroundColor: '#75BEE2', borderRadius: 100, height: 180, opacity: 0.12, position: 'absolute', right: -86, top: -98, width: 180 },
  worldMist: { backgroundColor: '#C5E876', borderRadius: 80, bottom: -74, height: 140, left: -65, opacity: 0.08, position: 'absolute', width: 140 },
  worldAtlasHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  worldOverline: { color: '#91AAC0', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, letterSpacing: 1.2 },
  worldTitle: { color: '#F6FAFF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 22, letterSpacing: -0.7, marginTop: 4 },
  worldSeal: { alignItems: 'center', backgroundColor: '#192E41', borderRadius: 15, borderWidth: 1, height: 43, justifyContent: 'center', width: 43 },
  worldSealIcon: { fontSize: 20 },
  worldStory: { color: '#B7C8D5', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 11, lineHeight: 16, marginTop: 10, maxWidth: '86%' },
  worldMoodStrip: { alignItems: 'center', backgroundColor: '#112131', borderRadius: 14, borderWidth: 1, flexDirection: 'row', marginTop: 14, padding: 9 },
  worldMoodGlyph: { alignItems: 'center', borderRadius: 10, height: 30, justifyContent: 'center', width: 30 },
  worldMoodGlyphText: { color: '#142332', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 15 },
  worldMoodCopy: { flex: 1, marginLeft: 9 },
  worldMoodLabel: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, letterSpacing: 1.1 },
  worldMoodNote: { color: '#A8BBC9', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 9, lineHeight: 13, marginTop: 2 },
  worldTerrain: { height: 80, marginTop: 4, overflow: 'hidden', position: 'relative' },
  worldPeak: { bottom: -33, opacity: 0.82, position: 'absolute', transform: [{ rotate: '45deg' }] },
  worldPeakTall: { height: 102, right: 27, width: 102 },
  worldPeakMid: { height: 71, right: 103, width: 71 },
  worldTrail: { bottom: 4, left: '48%', position: 'absolute' },
  worldRouteList: { borderTopColor: '#304A60', borderTopWidth: 1, paddingTop: 14 },
  worldRouteRow: { alignItems: 'center', flexDirection: 'row', minHeight: 48 },
  worldRouteRail: { alignItems: 'center', alignSelf: 'stretch', marginRight: 11, width: 22 },
  worldRouteMarker: { alignItems: 'center', backgroundColor: '#263B4E', borderColor: '#536A7D', borderRadius: 9, borderWidth: 1, height: 18, justifyContent: 'center', width: 18, zIndex: 1 },
  worldRouteMarkerActive: { borderWidth: 3, shadowColor: '#D7F599', shadowOpacity: 0.4, shadowRadius: 7 },
  worldRouteGlyph: { color: '#7890A2', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 12, lineHeight: 14 },
  worldRouteGlyphUnlocked: { color: '#142332', fontSize: 10 },
  worldRouteStem: { backgroundColor: '#395168', bottom: 0, position: 'absolute', top: 17, width: 2 },
  worldRouteStemUnlocked: { backgroundColor: '#8AA5B6' },
  worldRouteCopy: { flex: 1 },
  worldRouteBiome: { color: '#6D8598', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 7, letterSpacing: 1 },
  worldRouteName: { color: '#EAF2F9', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 13, marginTop: 2 },
  worldRouteNameLocked: { color: '#778B9D' },
  worldRouteStatus: { color: '#8098AA', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, letterSpacing: 0.5, marginLeft: 10 },
  relicHeader: { alignItems: 'center', borderTopColor: '#304A60', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, paddingTop: 14 },
  relicOverline: { color: '#89A2B8', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, letterSpacing: 1.1 },
  relicTitle: { color: '#E3EDF5', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 11, marginTop: 3 },
  relicRegionMark: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 20 },
  relicShelf: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 13 },
  relicItem: { alignItems: 'center', width: '31%' },
  relicToken: { alignItems: 'center', backgroundColor: '#22394C', borderColor: '#526B7E', borderRadius: 16, borderWidth: 1, height: 43, justifyContent: 'center', width: 43 },
  relicTokenIcon: { color: '#7890A2', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16 },
  relicTokenIconFound: { color: '#142332' },
  relicName: { color: '#D9E6EF', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 8, lineHeight: 11, marginTop: 7, textAlign: 'center' },
  relicNameLocked: { color: '#738A9D' },
  worldFooter: { alignItems: 'center', backgroundColor: '#10202F', borderRadius: 13, flexDirection: 'row', marginTop: 11, paddingHorizontal: 12, paddingVertical: 10 },
  worldFooterText: { color: '#A9BDCA', flex: 1, fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 10, lineHeight: 14 },
  worldFooterMark: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 16, marginLeft: 8 },
  challengeBoard: { gap: 10, marginTop: 14 },
  challengeCard: { backgroundColor: '#151F2E', borderColor: '#2A3C57', borderRadius: 19, borderWidth: 1, overflow: 'hidden', padding: 15, position: 'relative' },
  challengeRail: { bottom: 0, left: 0, opacity: 0.9, position: 'absolute', top: 0, width: 4 },
  challengeHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  challengeCode: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 9, letterSpacing: 1.2 },
  challengeReward: { color: '#CFD9E8', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10, letterSpacing: 0.6 },
  challengeTitle: { color: '#F3F6FC', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 17, marginTop: 8 },
  challengeStory: { color: '#90A0B5', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 11, marginTop: 3 },
  challengeProgressLine: { backgroundColor: '#293B56', borderRadius: 99, height: 6, marginTop: 14, overflow: 'hidden' },
  challengeProgressFill: { borderRadius: 99, height: '100%' },
  challengeBottom: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  challengeMetric: { color: '#E0E7F1', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 11 },
  challengeMetricMuted: { color: '#738399', fontFamily: 'SpaceGrotesk_400Regular' },
  challengeState: { color: '#98A8BC', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10, letterSpacing: 0.8 },
  tomorrowTrail: { alignItems: 'center', backgroundColor: '#141F2C', borderColor: '#2C425C', borderRadius: 17, borderWidth: 1, flexDirection: 'row', marginTop: 14, padding: 13 },
  tomorrowOrb: { alignItems: 'center', backgroundColor: '#283A55', borderRadius: 12, height: 34, justifyContent: 'center', width: 34 },
  tomorrowOrbText: { color: '#91CFFA', fontSize: 20 },
  tomorrowCopy: { flex: 1, marginLeft: 10 },
  tomorrowOverline: { color: '#85AFCF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, letterSpacing: 1.1 },
  tomorrowTitle: { color: '#D8E2ED', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 11, marginTop: 3 },
  tomorrowArrow: { color: '#91CFFA', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 24 },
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
  modalBackdrop: { alignItems: 'center', backgroundColor: 'rgba(3, 7, 14, 0.82)', flex: 1, justifyContent: 'center', padding: 23 },
  modalCard: { backgroundColor: '#172334', borderColor: '#344B6B', borderRadius: 30, borderWidth: 1, maxWidth: 430, overflow: 'hidden', padding: 25, width: '100%' },
  profileStudio: { backgroundColor: '#172334', borderColor: '#344B6B', borderRadius: 30, borderWidth: 1, maxWidth: 430, padding: 25, width: '100%' },
  settingsPanel: { backgroundColor: '#172334', borderColor: '#344B6B', borderRadius: 30, borderWidth: 1, maxWidth: 430, padding: 25, width: '100%' },
  settingRow: { alignItems: 'center', borderBottomColor: '#2A3B54', borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 16 },
  settingTitle: { color: '#F3F6FD', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 13 },
  settingDescription: { color: '#8E9CB1', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 10, marginTop: 4, maxWidth: 215 },
  settingPill: { backgroundColor: '#36313A', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 5 },
  settingPillActive: { backgroundColor: '#294430' },
  settingPillText: { color: '#D9E3EF', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, letterSpacing: 0.7 },
  settingCheck: { color: '#B4E846', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 18 },
  settingsAction: { alignItems: 'center', backgroundColor: '#111B29', borderRadius: 13, flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, paddingHorizontal: 14, paddingVertical: 14 },
  settingsActionText: { color: '#DDE5F0', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 12 },
  settingsActionArrow: { color: '#B4E846', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 24 },
  settingsFootnote: { color: '#718097', fontFamily: 'SpaceGrotesk_400Regular', fontSize: 10, lineHeight: 15, marginTop: 15, textAlign: 'center' },
  badgeDetailCard: { alignItems: 'center', backgroundColor: '#172334', borderColor: '#344B6B', borderRadius: 30, borderWidth: 1, maxWidth: 400, padding: 26, width: '100%' },
  badgeDetailMedallion: { alignItems: 'center', backgroundColor: '#111B29', borderRadius: 48, borderWidth: 2, height: 96, justifyContent: 'center', marginBottom: 18, width: 96 },
  badgeDetailIcon: { color: '#F7F9FF', fontSize: 42 },
  badgeDetailProgress: { backgroundColor: '#2B3B54', borderRadius: 99, height: 8, marginTop: 22, overflow: 'hidden', width: '100%' },
  badgeDetailFill: { borderRadius: 99, height: '100%' },
  badgeDetailStatus: { color: '#A8B5C7', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 10, letterSpacing: 1, marginTop: 9 },
  fieldLabel: { color: '#8594A9', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 9, letterSpacing: 1.2, marginTop: 20 },
  nameInput: { backgroundColor: '#111B29', borderColor: '#32445F', borderRadius: 13, borderWidth: 1, color: '#F5F8FF', fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 15, marginTop: 8, paddingHorizontal: 14, paddingVertical: 11 },
  avatarChoices: { flexDirection: 'row', gap: 10, marginTop: 11 },
  avatarChoice: { alignItems: 'center', backgroundColor: '#111B29', borderColor: '#2F4059', borderRadius: 17, borderWidth: 1, flex: 1, height: 125, justifyContent: 'flex-end', overflow: 'hidden', paddingBottom: 11 },
  avatarChoiceSelected: { borderColor: '#D8FF5E', borderWidth: 2 },
  avatarName: { color: '#F4F7FE', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 12, letterSpacing: 0.8, marginTop: 8 },
  avatarTag: { color: '#91A0B6', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 8, letterSpacing: 0.8, marginTop: 2 },
  goalChoices: { flexDirection: 'row', gap: 9, marginTop: 9 },
  goalChoice: { alignItems: 'center', backgroundColor: '#111B29', borderColor: '#32445F', borderRadius: 12, borderWidth: 1, flex: 1, paddingVertical: 12 },
  goalChoiceSelected: { backgroundColor: '#2D442B', borderColor: '#B4E846' },
  goalChoiceText: { color: '#B8C4D4', fontFamily: 'SpaceGrotesk_700Bold', fontSize: 13 },
  goalChoiceTextSelected: { color: '#D8FF5E' },
  runner: { height: 28, position: 'relative', width: 18 },
  runnerHead: { borderRadius: 5, height: 9, left: 6, position: 'absolute', top: 0, width: 8 },
  runnerHair: { borderTopLeftRadius: 5, borderTopRightRadius: 5, height: 4, left: 6, position: 'absolute', top: 0, width: 8 },
  runnerTorso: { borderRadius: 4, height: 11, left: 5, position: 'absolute', top: 9, transform: [{ rotate: '7deg' }], width: 9 },
  runnerArm: { borderRadius: 3, height: 10, left: 12, position: 'absolute', top: 10, transform: [{ rotate: '-35deg' }], width: 3 },
  runnerLeg: { borderRadius: 3, height: 12, left: 9, position: 'absolute', top: 18, transform: [{ rotate: '29deg' }], width: 4 },
  runnerLegBack: { left: 6, transform: [{ rotate: '-28deg' }] },
  celebrationCard: { alignItems: 'center', paddingBottom: 24, paddingTop: 34 },
  challengeRewardCard: { alignItems: 'center', paddingTop: 35 },
  challengeRewardSeal: { alignItems: 'center', backgroundColor: '#111B29', borderRadius: 45, borderWidth: 2, height: 90, justifyContent: 'center', marginBottom: 18, width: 90 },
  challengeRewardCode: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, letterSpacing: 1.1 },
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
