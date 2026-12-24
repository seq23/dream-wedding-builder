import { Text, View, useWindowDimensions } from 'react-native';
import { color, font, space } from './theme';

export const STEPS = ['Tell us', 'See it', 'Keep', 'Plan'];
// DM Mono is monospaced: every letter is 0.6 of the size wide, plus the spacing below.
const SIZE = 12, SPACING = 0.9, GAP = 6;
const LONGEST = Math.max(...STEPS.map(s => s.length));

/** The four step names, each under its own bar and each on one line at her own text size: four
 * across while they fit, then two by two, then one under another. No word is ever split. */
export function StepBar({ step }: { step: 1 | 2 | 3 | 4 }) {
  const { width, fontScale } = useWindowDimensions();
  const name = LONGEST * (SIZE * 0.6 + SPACING) * fontScale;
  const across = [4, 2].find(n => (width - 2 * space[4] - (n - 1) * GAP) / n >= name) ?? 1;
  return <View accessibilityLabel={`Step ${step} of 4: ${STEPS[step - 1]}`} style={{ flexDirection: 'row', flexWrap: across === 4 ? 'nowrap' : 'wrap', columnGap: GAP, rowGap: space[3] }}>
    {STEPS.map((s, i) => <View key={s} style={{ flexGrow: 1, flexShrink: 1, flexBasis: across === 4 ? 0 : across === 2 ? '45%' : '100%', gap: GAP }}>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: i < step ? color.blue : color.rule }} />
      <Text style={{ fontFamily: font.mono, fontSize: SIZE, letterSpacing: SPACING, textTransform: 'uppercase', color: color.midnightMuted }}>{s}</Text>
    </View>)}
  </View>;
}
