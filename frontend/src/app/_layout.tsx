import { Slot } from 'expo-router';
import { ActivityIndicator, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import BottomBar from '../components/BottomBar';
import { AuthProvider, useAuth } from '../lib/auth';
import { BottomBarProvider } from '../lib/bottomBar';
import { useTheme } from '../styles/useTheme';

// Development on the web only. react-native-web double-checks its own touch
// bookkeeping in development builds and logs this error when a two-finger
// gesture (pinching the grid to change columns) confuses it, which some
// phone browsers trigger on every pinch. The gesture itself is handled by
// react-native-gesture-handler and is unaffected, and production builds
// don't contain the check, so drop just this one message instead of letting
// it cover the screen.
if (__DEV__ && Platform.OS === 'web') {
  const logError = console.error;
  console.error = (...args: unknown[]) => {
    if (args[0] === 'Cannot find single active touch.') return;
    logError(...args);
  };
}

function AuthGate() {
  const theme = useTheme();
  const { loading } = useAuth();
  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colors.background,
        }}
      >
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <Slot />
      <BottomBar />
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <BottomBarProvider>
            <AuthGate />
          </BottomBarProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
