import { Text, View } from 'react-native';
import { color, font } from './theme';

// The approved mark (design system https://claude.ai/artifact/6ncBMWsGoHNHP16FzbmM9o; the same
// geometry scripts/make-icons.mjs draws the icon from): two stepped binder tabs, coral behind,
// blue in front, then "Dream Wedding" with "BUILDER" beneath.
// The wordmark grows with the system text size only this far: at the biggest sizes it ran off the
// right edge of the first screen.
const WORDMARK_MAX_SCALE = 1.5;

export function Logo({ size = 30 }: { size?: number }) {
  const u = size / 64;
  const tab = (x0: number, x1: number, y0: number, y1: number, c: string) =>
    <View style={{ position: 'absolute', left: x0 * u, top: y0 * u, width: (x1 - x0) * u, height: (y1 - y0) * u, backgroundColor: c, borderTopRightRadius: 8 * u }} />;
  return <View accessible accessibilityRole="image" accessibilityLabel="Dream Wedding Builder" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
    <View style={{ width: size, height: size }}>{tab(24, 52, 8, 56, color.coral)}{tab(12, 40, 18, 64, color.blue)}</View>
    <View>
      {/* The 24 point line is shorter than the serif, and Android shaved the foot of the g. The room is
          taken back by the margin, so nothing below moves. */}
      <Text maxFontSizeMultiplier={WORDMARK_MAX_SCALE} style={{ fontFamily: font.serif, fontSize: 22, lineHeight: 24, paddingBottom: 4, marginBottom: -4, color: color.midnight }}>Dream <Text style={{ fontFamily: font.serifItalic }}>Wedding</Text></Text>
      <Text maxFontSizeMultiplier={WORDMARK_MAX_SCALE} style={{ fontFamily: font.mono, fontSize: 12, lineHeight: 14, letterSpacing: 2, color: color.midnightMuted }}>BUILDER</Text>
    </View>
  </View>;
}
