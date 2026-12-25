import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, router, type Href } from 'expo-router';
import { color, radius, space, type } from './theme';
import { keepArrow } from './arrow';
import { byRoute, onboardingLeft } from './screens';
import { BackButton, useBackKeys } from './nav';
import { Logo } from './Logo';

// The shell every screen uses. Inside a tab the header (src/nav.tsx) carries the title and Back or Close,
// and the tab bar stays below. Onboarding has no header, so its Back and Skip are drawn here.
/** `scrollKey`: when it changes (a new step of the journey), the screen opens at the top again. */
export function PlannedScreen({ route, children, scrollKey }: { route: string; children?: React.ReactNode; scrollKey?: string | number }) {
  const s = byRoute(route);
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useEffect(() => { scroller.current?.scrollTo({ y: 0, animated: false }); }, [scrollKey]);
  useBackKeys(route);
  const onboarding = s.kind === 'onboarding';
  const body = (
    <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space[4], gap: space[4] }}>
      {onboarding ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}>
          {/* The journey's first screen always carries the brand; its steps have their own Back links. */}
          {(() => { const left = onboardingLeft(!!s.back, router.canGoBack());
            return left === 'parent' ? <BackButton route={route} /> : left === 'back' ? <TextButton label="← Back" onPress={() => router.back()} /> : <Logo />; })()}
        </View>
      ) : null}
      {children}
    </ScrollView>
  );
  return onboarding
    ? <SafeAreaView style={{ flex: 1, backgroundColor: color.ivory }}>{body}</SafeAreaView>
    : s.kind === 'sheet'
      ? <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: color.ivory }}>
          <View style={{ height: '90%', backgroundColor: color.ivoryRaised, borderTopWidth: 1, borderColor: color.rule, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md }}>{body}</View>
        </View>
      : <View style={{ flex: 1, backgroundColor: color.ivory }}>{body}</View>;
}

function TextButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center' }}>
      <Text style={[type.button, { color: color.blue }]}>{keepArrow(label)}</Text>
    </Pressable>
  );
}

const buttonStyle = (primary: boolean) => ({ minHeight: 48, borderRadius: radius.md, borderWidth: 1.5, borderColor: primary ? color.blue : color.midnight,
  backgroundColor: primary ? color.blue : color.ivoryRaised, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: space[5], paddingVertical: space[3] });

export function GoButton({ href, label, primary = false }: { href: string; label: string; primary?: boolean }) {
  return (
    <Link href={href as Href} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={label} style={buttonStyle(primary)}>
        <Text style={[type.button, { color: primary ? color.onBlue : color.midnight }]}>{keepArrow(label)}</Text>
      </Pressable>
    </Link>
  );
}

/** A tick with its words: the whole row is the tap target and the box is drawn at a normal size. */
export function CheckRow({ label, checked, disabled, onPress }: { label: string; checked: boolean; disabled?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="checkbox" aria-checked={checked} disabled={disabled} onPress={onPress} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'flex-start', gap: space[3], paddingVertical: space[2] }}>
    <View style={{ width: 24, height: 24, marginTop: 2, borderRadius: 4, borderWidth: 2, borderColor: color.blue, backgroundColor: checked ? color.blue : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
      {checked ? <View style={{ width: 6, height: 12, marginTop: -3, borderRightWidth: 2, borderBottomWidth: 2, borderColor: color.onBlue, transform: [{ rotate: '45deg' }] }} /> : null}
    </View>
    <Text style={[type.body, { flex: 1 }]}>{label}</Text>
  </Pressable>;
}
