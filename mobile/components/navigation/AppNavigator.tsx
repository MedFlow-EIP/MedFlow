import React, { useEffect, useMemo, useState, useRef } from 'react';
import {
  View,
  ActivityIndicator,
  TouchableOpacity,
  Modal,
  Text,
  StyleSheet,
  Dimensions,
  Platform,
  Pressable,
  PanResponder,
  Animated as RNAnimated,
  AppState,
  Linking,
} from 'react-native';
import { checkForUpdate, dismissUpdate } from '../../utils/appUpdate';
import { appAlert } from '../../utils/appAlert';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator, NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { onAuthStateChanged, User } from 'firebase/auth';
import { useNavigation } from '@react-navigation/native';
import type { NavigatorScreenParams } from '@react-navigation/native';
import { auth } from '../../firebaseConfig';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  interpolate,
  FadeIn,
  FadeOut,
  SlideInUp,
} from 'react-native-reanimated';

import { LoginScreen } from '../screens/LoginScreen';
import { RegisterScreen } from '../screens/RegisterScreen';
import { ForgotPasswordScreen } from '../screens/ForgotPasswordScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { ProgressScreen } from '../screens/ProgressScreen';
import { DashboardScreen } from '../screens/DashboardScreen';
import { AccountScreen } from '../screens/AccountScreen';
import { AIChatScreen } from '../screens/AIChatScreen';
import { UploadCourseScreen } from '../screens/UploadCourseScreen';
import { PathScreen } from '../screens/PathScreen';
import { LessonScreen } from '../screens/LessonScreen';
import { CourseDetailScreen } from '../screens/CourseDetail';
import { ExamsScreen } from '../screens/ExamsScreen';
import { MockExamScreen } from '../screens/MockExamScreen';
import { ChallengeScreen } from '../screens/ChallengeScreen';
import { FlashcardReviewScreen } from '../screens/FlashcardReviewScreen';
import { DocumentsScreen } from '../screens/DocumentsScreen';
import { ClinicalCasesScreen } from '../screens/ClinicalCasesScreen';
import { ClinicalCaseScreen } from '../screens/ClinicalCaseScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { LegalScreen } from '../screens/LegalScreen';
import { PlansScreen } from '../screens/PlansScreen';
import { forgetStoreUser, identifyStoreUser } from '../../utils/purchases';
import { syncSubscription } from '../../utils/subscription';
import { LeaderboardScreen } from '../screens/LeaderboardScreen';
import { FriendsScreen } from '../screens/FriendsScreen';
import { TutorialScreen } from '../screens/TutorialScreen';
import { RevisionScreen } from '../screens/RevisionScreen';
import { SearchScreen } from '../screens/SearchScreen';
import { MasteredScreen } from '../screens/MasteredScreen';
import { useTheme } from '../../theme/ThemeContext';
import type { ThemeColors } from '../../theme/colors';
import { useTutorial } from '../../context/TutorialContext';
import { navigationRef } from '../../navigationRef';
import { isFirstTimeUser } from '../../utils/firstTime';
import { checkSocialNotifications, resetSocialBadge, useSocialBadge } from '../../utils/socialNotifications';
import { resetImportJobs, resumeImportJobs, useImportJobs } from '../../utils/importJobs';
import { resetCaseJobs, resumeCaseJobs, useCaseJobs } from '../../utils/caseJobs';
import { JobDoneBanner } from '../ui/JobDoneBanner';
import * as Notifications from 'expo-notifications';
import { notificationTarget, registerForPushNotifications } from '../../utils/pushNotifications';
import { TAB_BAR_HEIGHT, useScreenInsets } from './constants';

const { width, height } = Dimensions.get('window');
const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator();

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList>;
  CourseDetail: { courseId: string };
  UploadCourse: undefined;
  LessonScreen: { path: any; lesson: any };
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
  Path: undefined;
  Lesson: { path: any; lesson: any };
  Settings: undefined;
  Legal: undefined;
  Plans: undefined;
  Progress: undefined;
  Leaderboard: undefined;
  Friends: undefined;
  Revision: { courseId?: string; startMode?: 'scheduled' | 'practice' | 'leeches' } | undefined;
  Search: undefined;
  Mastered: undefined;
  Exams: undefined;
  MockExam: undefined;
  Challenge: { challengeId: number };
  FlashcardReview: { courseId?: string } | undefined;
  Documents: undefined;
  ClinicalCases: { courseId?: string } | undefined;
  ClinicalCase: { caseId: number };
  Auth: undefined;
};

type MainTabParamList = {
  Home: undefined;
  Dashboard: undefined;
  AIChat: { prompt?: string } | undefined;
  Account: undefined;
};

const TABS: {
  route: keyof MainTabParamList;
  label: string;
  a11y: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
}[] = [
  { route: 'Home', label: 'Accueil', a11y: 'Accueil', icon: 'home-outline', iconActive: 'home' },
  { route: 'AIChat', label: 'IA Chat', a11y: 'Assistant IA', icon: 'chatbubble-ellipses-outline', iconActive: 'chatbubble-ellipses' },
  { route: 'Dashboard', label: 'Cours', a11y: 'Mes cours', icon: 'book-outline', iconActive: 'book' },
  { route: 'Account', label: 'Compte', a11y: 'Compte', icon: 'person-outline', iconActive: 'person' },
];

const SHEET_DISMISS_DISTANCE = 80;

function CustomTabBar({ state, navigation }: any) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { bottom, tabBarHeight } = useScreenInsets();

  const [addModalVisible, setAddModalVisible] = useState(false);
  const stackNavigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const sheetOffset = useRef(new RNAnimated.Value(0)).current;

  const openAddModal = () => {
    sheetOffset.setValue(0);
    setAddModalVisible(true);
  };

  const closeAddModal = () => {
    setAddModalVisible(false);
  };

  const goToUploadCourse = () => {
    setAddModalVisible(false);
    stackNavigation.navigate('UploadCourse');
  };

  const goTo = (screen: 'MockExam' | 'Exams' | 'ClinicalCases') => {
    setAddModalVisible(false);
    stackNavigation.navigate(screen);
  };

  // Glisser la feuille vers le bas pour la fermer (poignée en haut).
  const sheetPan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => sheetOffset.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > SHEET_DISMISS_DISTANCE || g.vy > 1.2) {
            closeAddModal();
          } else {
            RNAnimated.spring(sheetOffset, { toValue: 0, useNativeDriver: true }).start();
          }
        },
      }),
    [sheetOffset]
  );

  const isFocused = (routeName: string) => state.routes[state.index].name === routeName;
  // Demandes d'ami et défis en attente : pastille sur l'onglet Compte.
  const socialCount = useSocialBadge();
  // Imports de cours en cours de génération (on peut naviguer pendant ce temps).
  const importing = useImportJobs().filter((j) => j.status === 'processing');
  const preparingCases = useCaseJobs().filter((j) => j.status === 'generating');
  const backgroundLabel =
    importing.length + preparingCases.length > 1
      ? `${importing.length + preparingCases.length} générations en cours…`
      : importing.length === 1
      ? `Génération de « ${importing[0].fileName} »…`
      : preparingCases.length === 1
      ? 'Préparation d’un cas clinique…'
      : '';

  const renderTab = (tab: (typeof TABS)[number]) => {
    const focused = isFocused(tab.route);
    return (
      <TouchableOpacity
        key={tab.route}
        style={styles.navItem}
        onPress={() => navigation.navigate(tab.route)}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={
          tab.route === 'Account' && socialCount > 0 ? `${tab.a11y}, ${socialCount} nouveauté${socialCount > 1 ? 's' : ''}` : tab.a11y
        }
      >
        <View style={styles.navIndicator}>
          {/* Vue à part : sur Android, un fond ajouté après coup perd les coins arrondis. */}
          {focused && <View style={styles.navIndicatorActive} />}
          <Ionicons
            name={focused ? tab.iconActive : tab.icon}
            size={22}
            color={focused ? colors.onAction : colors.textSecondary}
          />
          {tab.route === 'Account' && socialCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText} maxFontSizeMultiplier={1.2}>{socialCount > 9 ? '9+' : socialCount}</Text>
            </View>
          )}
        </View>
        {/* Barre de hauteur fixe : le texte grandit avec la taille système, mais pas au point de déborder. */}
        <Text style={[styles.navText, focused && styles.navTextActive]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
          {tab.label}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <>
      {!!backgroundLabel && (
        <View style={[styles.importPill, { bottom: tabBarHeight + 10 }]} accessibilityLiveRegion="polite" pointerEvents="none">
          <ActivityIndicator size="small" color={colors.onAction} />
          <Text style={styles.importPillText} numberOfLines={1}>
            {backgroundLabel}
          </Text>
        </View>
      )}
      <View style={[styles.bottomNav, { height: tabBarHeight, paddingBottom: bottom }]}>
        {renderTab(TABS[0])}
        {renderTab(TABS[1])}

        {/* Bouton Ajouter central */}
        <TouchableOpacity
          style={styles.navItem}
          onPress={openAddModal}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Ajouter du contenu"
        >
          <View style={styles.addButton}>
            <Ionicons name="add" size={28} color={colors.onAction} />
          </View>
          <Text style={styles.addText} maxFontSizeMultiplier={1.3} numberOfLines={1}>Ajouter</Text>
        </TouchableOpacity>

        {renderTab(TABS[2])}
        {renderTab(TABS[3])}
      </View>

      <Modal
        visible={addModalVisible}
        transparent
        animationType="slide"
        onRequestClose={closeAddModal}
      >
        <View style={styles.modalOverlay}>
          {/* Toucher n'importe où sur la zone assombrie ferme le menu */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closeAddModal}
            accessibilityRole="button"
            accessibilityLabel="Fermer le menu"
          />
          <RNAnimated.View
            style={[styles.sheet, { paddingBottom: bottom + 22, transform: [{ translateY: sheetOffset }] }]}
            {...sheetPan.panHandlers}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Ajouter du contenu</Text>
              <TouchableOpacity
                onPress={closeAddModal}
                style={styles.modalClose}
                accessibilityLabel="Fermer"
                accessibilityRole="button"
              >
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.optionButton}
              onPress={goToUploadCourse}
              accessibilityRole="button"
              accessibilityLabel="Importer un cours"
            >
              <View style={styles.optionIcon}>
                <Ionicons name="cloud-upload-outline" size={26} color={colors.primaryDark} />
              </View>
              <View style={styles.optionTextContainer}>
                <Text style={styles.optionTitle}>Importer un cours</Text>
                <Text style={styles.optionDescription}>PDF, Word, PowerPoint ou photo d’un poly</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionButton}
              onPress={() => goTo('ClinicalCases')}
              accessibilityRole="button"
              accessibilityLabel="Faire un cas clinique"
            >
              <View style={styles.optionIcon}>
                <Ionicons name="medkit-outline" size={26} color={colors.primaryDark} />
              </View>
              <View style={styles.optionTextContainer}>
                <Text style={styles.optionTitle}>Cas clinique</Text>
                <Text style={styles.optionDescription}>Prends les décisions face à un patient</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionButton}
              onPress={() => goTo('MockExam')}
              accessibilityRole="button"
              accessibilityLabel="Lancer un examen blanc"
            >
              <View style={styles.optionIcon}>
                <Ionicons name="timer-outline" size={26} color={colors.primaryDark} />
              </View>
              <View style={styles.optionTextContainer}>
                <Text style={styles.optionTitle}>Examen blanc</Text>
                <Text style={styles.optionDescription}>Chronométré, noté sur 20</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionButton}
              onPress={() => goTo('Exams')}
              accessibilityRole="button"
              accessibilityLabel="Ajouter un examen au calendrier"
            >
              <View style={styles.optionIcon}>
                <Ionicons name="calendar-outline" size={26} color={colors.primaryDark} />
              </View>
              <View style={styles.optionTextContainer}>
                <Text style={styles.optionTitle}>Ajouter un examen</Text>
                <Text style={styles.optionDescription}>Ses cours passent en priorité dans tes révisions</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </RNAnimated.View>
        </View>
      </Modal>
    </>
  );
}

// ----------------- Main Tabs -----------------
function MainTabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Dashboard" component={DashboardScreen} />
      <Tab.Screen name="AIChat" component={AIChatScreen} />
      <Tab.Screen name="Account" component={AccountScreen} />
    </Tab.Navigator>
  );
}

// ----------------- Auth Stack -----------------
function AuthStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Register" component={RegisterScreen} />
      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <Stack.Screen name="Legal" component={LegalScreen} />
    </Stack.Navigator>
  );
}

// ----------------- Main App Navigator -----------------
export function AppNavigator() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { visible: tutorialVisible, hide: hideTutorial, show: showTutorial } = useTutorial();

  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Demandes d'ami et défis : vérifiés au retour dans l'app et toutes les
  // 2 minutes tant qu'elle est ouverte (pas de serveur de notifications push).
  useEffect(() => {
    if (!user) {
      resetSocialBadge();
      resetImportJobs();
      resetCaseJobs();
      forgetStoreUser().catch(() => {});
      return;
    }
    resumeImportJobs(user);
    resumeCaseJobs(user);
    registerForPushNotifications(user);
    // Abonnement connu de la boutique (autre appareil, webhook manqué) : le serveur le revérifie.
    identifyStoreUser(user.uid)
      .then(async (subscribed) => { if (subscribed) await syncSubscription(user); })
      .catch(() => {});
    // Testeurs : proposer l'APK le plus récent (une fois par version).
    checkForUpdate().then((update) => {
      if (!update) return;
      appAlert(
        'Nouvelle version disponible',
        'Une version plus récente de MedFlow est prête. Télécharge-la puis installe-la par-dessus : ton compte et tes cours sont gardés.',
        [
          { text: 'Plus tard', style: 'cancel', onPress: () => dismissUpdate(update.build) },
          { text: 'Télécharger', onPress: () => Linking.openURL(update.url) },
        ]
      );
    });
    checkSocialNotifications(user);
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') checkSocialNotifications(user);
    }, 2 * 60 * 1000);
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') checkSocialNotifications(user);
    });
    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [user]);

  // Toucher une notification ouvre l'écran concerné (cours prêt, défi, amis).
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const target = notificationTarget(response.notification.request.content.data);
      if (target && navigationRef.isReady()) {
        (navigationRef as any).navigate(target.screen, target.params);
      }
    });
    return () => sub.remove();
  }, []);

  // Vérifié une fois par session (au login), pas à chaque focus d'écran —
  // maintenant que TutorialScreen est monté ici et non plus dans HomeScreen,
  // ce composant ne re-render pas à chaque changement d'onglet.
  useEffect(() => {
    if (user) {
      isFirstTimeUser().then((firstTime) => {
        if (firstTime) showTutorial();
      });
    }
  }, [user]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <LinearGradient
          colors={[colors.action, colors.action]}
          style={styles.loadingGradient}
        >
          <ActivityIndicator size="large" color={colors.onAction} accessibilityLabel="Chargement de l'application" />
          <Text style={styles.loadingText}>Chargement...</Text>
        </LinearGradient>
      </View>
    );
  }

  return (
    <>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {user ? (
          <>
            <Stack.Screen name="MainTabs" component={MainTabs} />
            <Stack.Screen name="UploadCourse" component={UploadCourseScreen} />
            <Stack.Screen name="Path" component={PathScreen} />
            <Stack.Screen name="Lesson" component={LessonScreen} />
            <Stack.Screen name="CourseDetail" component={CourseDetailScreen} />
            <Stack.Screen name="Settings" component={SettingsScreen} />
            <Stack.Screen name="Legal" component={LegalScreen} />
            <Stack.Screen name="Plans" component={PlansScreen} />
            <Stack.Screen name="Progress" component={ProgressScreen} />
            <Stack.Screen name="Leaderboard" component={LeaderboardScreen} />
            <Stack.Screen name="Friends" component={FriendsScreen} />
            <Stack.Screen name="Revision" component={RevisionScreen} />
            <Stack.Screen name="Search" component={SearchScreen} />
            <Stack.Screen name="Mastered" component={MasteredScreen} />
            <Stack.Screen name="Exams" component={ExamsScreen} />
            <Stack.Screen name="MockExam" component={MockExamScreen} />
            <Stack.Screen name="Challenge" component={ChallengeScreen} />
            <Stack.Screen name="FlashcardReview" component={FlashcardReviewScreen} />
            <Stack.Screen name="Documents" component={DocumentsScreen} />
            <Stack.Screen name="ClinicalCases" component={ClinicalCasesScreen} />
            <Stack.Screen name="ClinicalCase" component={ClinicalCaseScreen} />
          </>
        ) : (
          <Stack.Screen name="Auth" component={AuthStack} />
        )}
      </Stack.Navigator>

      {/* Monté ICI, en dehors de tout Tab.Screen/Stack.Screen : react-native-screens
          détache les écrans inactifs de l'arbre natif pour optimiser les perfs, ce
          qui faisait disparaître le Modal du tutoriel dès qu'on changeait d'onglet
          quand il vivait à l'intérieur de HomeScreen. À ce niveau, il ne peut
          jamais être détaché. */}
      {user && (
        <JobDoneBanner
          onOpen={(target) => navigationRef.isReady() && (navigationRef as any).navigate(target.screen, target.params)}
        />
      )}
      {user && (
        <TutorialScreen
          visible={tutorialVisible}
          onComplete={hideTutorial}
          navigation={navigationRef}
        />
      )}
    </>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    bottomNav: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingTop: 8,
      paddingHorizontal: 8,
      // height / paddingBottom : calculés depuis les safe areas (useScreenInsets).
      height: TAB_BAR_HEIGHT,
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
    },

    navItem: {
      width: 72,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },

    navIndicator: {
      width: 56,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },

    navIndicatorActive: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: 16,
      backgroundColor: colors.action,
    },

    importPill: {
      position: 'absolute',
      alignSelf: 'center',
      maxWidth: '86%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: colors.action,
      zIndex: 10,
      elevation: 6,
    },

    importPillText: {
      flexShrink: 1,
      fontSize: 13,
      fontWeight: '600',
      color: colors.onAction,
    },

    badge: {
      position: 'absolute',
      top: -4,
      right: 8,
      minWidth: 18,
      height: 18,
      paddingHorizontal: 4,
      borderRadius: 9,
      borderWidth: 2,
      borderColor: colors.surface,
      backgroundColor: colors.danger,
      alignItems: 'center',
      justifyContent: 'center',
    },

    badgeText: {
      fontSize: 10,
      fontWeight: '700',
      color: '#fff',
    },

    navText: {
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: '500',
    },

    navTextActive: {
      color: colors.action,
      fontWeight: '600',
    },

    addButton: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: colors.action,
      justifyContent: 'center',
      alignItems: 'center',
      shadowColor: colors.primaryDark,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.3,
      shadowRadius: 12,
      elevation: 5,
    },

    addText: {
      fontSize: 11,
      color: colors.textSecondary,
      fontWeight: '500',
    },

    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'flex-end',
    },

    // Feuille opaque plutôt que BlurView : meilleur contraste en clair comme en sombre.
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      paddingTop: 10,
      paddingHorizontal: 20,
      gap: 18,
      alignItems: 'center',
    },

    sheetHandle: {
      width: 40,
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.border,
    },

    modalHeader: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },

    modalTitle: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.textPrimary,
    },

    modalClose: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },

    optionButton: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      padding: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 18,
    },

    optionIcon: {
      width: 52,
      height: 52,
      borderRadius: 14,
      backgroundColor: colors.tintPrimary,
      alignItems: 'center',
      justifyContent: 'center',
    },

    optionTextContainer: {
      flex: 1,
      gap: 3,
    },

    optionTitle: {
      fontSize: 16,
      fontWeight: '600',
      color: colors.textPrimary,
    },

    optionDescription: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textSecondary,
    },

    modalFooterText: {
      alignSelf: 'stretch',
      textAlign: 'center',
      fontSize: 13,
      color: colors.textSecondary,
    },

    loadingContainer: {
      flex: 1,
    },

    loadingGradient: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 12,
    },

    loadingText: {
      fontSize: 16,
      color: colors.onAction,
      fontWeight: '500',
    },
  });
}