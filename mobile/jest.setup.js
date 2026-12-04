// Safe areas : sans SafeAreaProvider dans les tests, on utilise le mock officiel (insets à 0).
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

// Analytique : appels réseau sans effet visible, neutralisés partout.
jest.mock('./utils/analytics', () => ({ logEvent: jest.fn(), logScreenView: jest.fn() }));

// jest-expo 52 : le module natif des polices renvoie undefined pour getLoadedFonts.
jest.mock('expo-font/build/ExpoFontLoader', () => ({
  __esModule: true,
  default: { getLoadedFonts: () => [], loadAsync: async () => {} },
}));
