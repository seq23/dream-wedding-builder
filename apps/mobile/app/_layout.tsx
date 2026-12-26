import { useEffect } from 'react';
import { syncSharing, watchEdits } from '../src/sharing/runtime';
import { sharingLifecycle } from '../src/sharing/lifecycle';
import { SHARING } from '../src/sharingSwitch';
import { AppState, Platform, StatusBar, View } from 'react-native';
import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif';
import { InstrumentSans_400Regular, InstrumentSans_600SemiBold } from '@expo-google-fonts/instrument-sans';
import { DMMono_500Medium } from '@expo-google-fonts/dm-mono';
import { color } from '../src/theme';
import { barStyleFor } from '../src/statusBar';
import { rating } from '../src/rating';

// Onboarding (welcome, reminders) draws its own Back and Skip; the tabs carry their own
// stacks with headers (app/(tabs)/*/_layout.tsx). Fonts are OFL and bundled.
export default function Layout() {
  // Remembers the first day the app opened: the rating ask never comes on that day (src/ratingAsk.ts).
  useEffect(() => { void rating.opened(); }, []);
  useEffect(() => {
    if (!SHARING) return;
    const lifecycle = sharingLifecycle(syncSharing, (run, ms) => { const timer = setTimeout(run, ms); return () => clearTimeout(timer); });
    const unwatch = watchEdits(lifecycle.changed);
    const state = AppState.addEventListener('change', value => { if (value === 'active') void lifecycle.foreground(); });
    return () => { lifecycle.stop(); unwatch(); state.remove(); };
  }, []);
  const [loaded, fontError] = useFonts({ InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic, InstrumentSans_400Regular, InstrumentSans_600SemiBold, DMMono_500Medium });
  // A font that cannot load must never leave a blank app: draw with the system font instead.
  if (!loaded && !fontError) return null;
  return (
    <SafeAreaProvider>
      <StatusBar barStyle={barStyleFor(color.ivory)} />
      <View style={{ flex: 1, ...(Platform.OS === 'web' ? { width: '100%' as const, maxWidth: 430, alignSelf: 'center' as const } : {}) }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ivory } }} />
    </View>
    </SafeAreaProvider>
  );
}
