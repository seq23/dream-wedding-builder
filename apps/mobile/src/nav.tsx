import React, { useEffect } from 'react';
import { BackHandler, Platform, Pressable, Text } from 'react-native';
import { router, type Href } from 'expo-router';
import { color, type } from './theme';
import { HOME, byRoute } from './screens';

// One way back from every screen. "← Back" goes to the screen's parent in the map
// (src/screens.ts); if this screen was opened straight from a link with nothing under it,
// it still lands on the parent, never out of the app.
export function goBack(route: string) {
  const s = byRoute(route);
  if (router.canGoBack()) router.back();
  else router.replace((s.back ?? HOME) as Href);
}

// The iPhone's header pill does not grow, so words that grow are cut in half inside it. Its words
// keep their size there, as the tab names do (React Navigation turns scaling off for those).
const HEADER_WORDS_SCALE = Platform.OS !== 'ios';

export function BackButton({ route }: { route: string }) {
  const s = byRoute(route);
  if (!s.back) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack(route)} hitSlop={8}
      style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', paddingRight: 12 }}>
      <Text allowFontScaling={HEADER_WORDS_SCALE} style={[type.button, { color: color.blue }]}>← Back</Text>
    </Pressable>
  );
}

export function CloseButton({ route }: { route: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => goBack(route)} hitSlop={8}
      style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', paddingRight: 12 }}>
      <Text allowFontScaling={HEADER_WORDS_SCALE} style={[type.button, { color: color.midnight }]}>✕ Close</Text>
    </Pressable>
  );
}

// Leaving onboarding: clear the steps under it so Android back on the plan never walks
// back into them, then land on the plan.
export function goHome() {
  if (router.canDismiss()) router.dismissAll();
  router.replace(HOME as Href);
}

// Header options for a screen inside a stack: its title names where you are; sub-screens
// get "← Back", sheets get "✕ Close", tab roots get neither (the tab bar is there).
// Sheets open inside the tab's stack (not as a native modal), so the four tabs stay
// visible under them too.
export function headerFor(route: string) {
  const s = byRoute(route);
  return {
    title: s.title,
    headerBackVisible: false,
    // A tab root gets no headerLeft at all: on iOS 26 even an empty one draws a blank glass
    // button that does nothing (first-time test on the simulator, 14 Nov 2026).
    ...(s.kind === 'sheet' ? { headerLeft: () => <CloseButton route={route} /> } : s.back ? { headerLeft: () => <BackButton route={route} /> } : {}),
  };
}

// Android back and Escape (web, hardware keyboards) on a sub-screen or sheet go to its
// parent, the same as "← Back"; on a tab root Android back keeps its normal meaning.
export function useBackKeys(route: string) {
  const s = byRoute(route);
  useEffect(() => {
    if (!s.back) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { goBack(route); return true; });
    let off = () => {};
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') goBack(route); };
      document.addEventListener('keydown', onKey);
      off = () => document.removeEventListener('keydown', onKey);
    }
    return () => { sub.remove(); off(); };
  }, [route, s.back]);
}
