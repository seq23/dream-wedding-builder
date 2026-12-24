import { Platform, useWindowDimensions } from 'react-native';
import { Stack } from 'expo-router';
import { color, font } from './theme';
import { SCREENS, type Tab } from './screens';
import { headerFor } from './nav';

// The longest header title, "Your wedding details", is 9.95 of its size wide in Instrument Sans
// SemiBold (10.2 leaves rounding room); "✕ Close", the wider header button, is 4 of its 16.
const SIZE = 17, LONGEST = 10.2, BUTTON = 4 * 16;

// One stack per tab, so a sub-screen keeps the tab bar under it and Back (and Android
// back) stays inside the tab. Tapping the tab you are on pops back to its root (the
// stack's own tabPress behaviour). Sheets open in the stack with "✕ Close", tabs still showing.
export function TabStack({ tab }: { tab: Tab }) {
  const screens = SCREENS.filter(s => s.tab === tab);
  // Android grows the title with her text size and cut it to "Your wedding deta..": it now grows until
  // the longest title fills the room beside the button, then stops. The iPhone title never grows.
  const { width, fontScale } = useWindowDimensions();
  const titleSize = Platform.OS === 'ios' ? SIZE : Math.min(SIZE, Math.floor((width - 44 - BUTTON * fontScale) / (LONGEST * fontScale)));
  return (
    <Stack screenOptions={{ headerShadowVisible: false, headerStyle: { backgroundColor: color.ivory }, headerTintColor: color.midnight,
      headerTitleStyle: { fontFamily: font.sansBold, fontSize: titleSize }, contentStyle: { backgroundColor: color.ivory } }}>
      {screens.map(s => {
        const name = s.file.split('/').pop()!.replace(/\.tsx$/, '');
        return <Stack.Screen key={s.route} name={name} options={headerFor(s.route)} />;
      })}
    </Stack>
  );
}
