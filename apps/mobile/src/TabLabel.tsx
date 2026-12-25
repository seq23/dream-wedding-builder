import { Platform, Text, useWindowDimensions, type ColorValue } from 'react-native';
import { font } from './theme';

const SIZE = 14;
// The widest tab name, "Traditions", is 4.86 of the size wide in Instrument Sans SemiBold;
// 5 leaves room for the phone rounding each letter up to whole pixels.
const WIDEST = 5 * SIZE;
// The tab bar keeps 5 points clear each side of a tab and, beside an icon, 12 after the name.
const PAD = 10, AFTER = 12;

/** A tab's name, always whole. It grows with her text size until the widest name fills its
 * tab and then stops, as a phone's own tab bar does: larger still cut it to "Tradi...".
 * The iPhone tab bar never grows these names, and still does not. */
export function TabLabel({ color, children, tabs }: { color: ColorValue; children: string; tabs: number }) {
  const { width, fontScale } = useWindowDimensions();
  const room = width / tabs - PAD;
  const cap = Math.max(1, room / WIDEST);
  const grows = Platform.OS !== 'ios';
  const drawn = WIDEST * (grows ? Math.min(fontScale, cap) : 1);
  return <Text numberOfLines={1} allowFontScaling={grows} maxFontSizeMultiplier={cap}
    style={{ color, fontFamily: font.sansBold, fontSize: SIZE, lineHeight: 24, textAlign: 'center', marginEnd: room - AFTER >= drawn ? AFTER : 0 }}>{children}</Text>;
}
