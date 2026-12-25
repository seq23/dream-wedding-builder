import { Pressable, ScrollView, Text, useWindowDimensions } from 'react-native';
import { color, space, type } from './theme';

/** The plan's time bands. The row scrolls sideways; one band is never wider than the screen, so its words wrap. */
export function WindowTabs({ windows, selected, onSelect }: { windows: readonly { id: string; label: string }[]; selected: string; onSelect(id: string): void }) {
  const { width } = useWindowDimensions();
  return <ScrollView horizontal accessibilityRole="tablist" contentContainerStyle={{ gap: space[2] }}>
    {windows.map(w => <Pressable key={w.id} accessibilityRole="tab" aria-selected={selected === w.id} onPress={() => onSelect(w.id)} style={{ minHeight: 48, maxWidth: width - 2 * space[4], padding: space[3], backgroundColor: selected === w.id ? color.blueSoft : color.coralSoft }}><Text style={type.button}>{w.label}</Text></Pressable>)}
  </ScrollView>;
}
