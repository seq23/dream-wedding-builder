import { useEffect } from 'react';
import { AccessibilityInfo, Platform, Text, type TextProps } from 'react-native';

/** A line that appears while she is on the screen ("Saving…"), read out by the screen reader.
 *  No accessibilityRole: Android stops the app on a role it does not know, and it has no "status".
 *  Android gets a polite live region; iPhone has no live regions, so the line is announced there. */
export function StatusText({ children, ...props }: TextProps & { children: string }) {
  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibilityWithOptions(children, { queue: true });
  }, [children]);
  return <Text {...props} accessibilityLiveRegion="polite">{children}</Text>;
}
