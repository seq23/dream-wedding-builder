import { Tabs } from 'expo-router';
import { color } from '../../src/theme';
import { TABS } from '../../src/screens';
import { TabLabel } from '../../src/TabLabel';

// The shipped tabs: Plan (home) · Traditions · Payments · ☰ More
// (make-it-calm section 7). Android back from another tab's root returns to Plan.
export default function TabsLayout() {
  return (
    <Tabs backBehavior="firstRoute" screenOptions={{ headerShown: false, tabBarActiveTintColor: color.blue, tabBarInactiveTintColor: color.midnightMuted,
      tabBarStyle: { backgroundColor: color.ivoryRaised, borderTopColor: color.rule }, tabBarIconStyle: { display: 'none' },
      // The tabs have no icons. The "below-icon" layout pins a lone label to the top of the
      // 49pt bar and leaves a white band under it (simulator retest, 14 Nov 2026); the
      // "beside-icon" layout centres the label in the bar, above the home-indicator inset.
      tabBarLabelPosition: 'beside-icon',
      // Our own name, so it stays whole at her text size (src/TabLabel.tsx).
      tabBarLabel: ({ color: tint, children }) => <TabLabel color={tint} tabs={TABS.length}>{children}</TabLabel> }}>
      {TABS.map(t => <Tabs.Screen key={t.tab} name={t.tab} options={{ title: t.label }} />)}
    </Tabs>
  );
}
