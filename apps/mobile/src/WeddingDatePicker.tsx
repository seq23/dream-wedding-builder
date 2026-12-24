import { useState } from 'react';
import { Platform, Pressable, Text, useWindowDimensions } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { plainDate } from '@core/dated-plan';
import { keepArrow } from './arrow';
import { color, type } from './theme';
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
// Past the ordinary text sizes (the biggest is 1.35, the accessibility sizes start at 1.79) the
// iPhone's date pill keeps its size while its words grow, so only a slice of the date shows.
const PILL_MAX_SCALE = 1.4;
/** An empty value shows "Choose …" and no date: nothing is picked until she picks it. */
export function WeddingDatePicker({ value, onChange, label = 'Wedding date' }: { value: string; onChange(value: string): void; label?: string }) {
  const [open, setOpen] = useState(false);
  const { fontScale } = useWindowDimensions();
  // Where the calendar opens when she has no date yet; it becomes her date only when she picks it.
  const date = value ? new Date(value + 'T12:00:00') : new Date(new Date().getFullYear() + 1, new Date().getMonth(), new Date().getDate(), 12);
  // Android always writes the date out and opens its calendar on a tap; an iPhone does the same at large text.
  const written = Platform.OS === 'android' || fontScale > PILL_MAX_SCALE;
  return <>
    {written || (!value && !open) ? <Pressable accessibilityRole="button" accessibilityLabel={value ? `${label}: ${plainDate(value)}` : `Choose ${label.toLowerCase()}`} onPress={() => setOpen(!open)} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={[type.button, { color: color.blue }]}>{keepArrow(value ? plainDate(value) : `Choose ${label.toLowerCase()} ›`)}</Text></Pressable> : null}
    {open || (!written && value) ? <DateTimePicker accessibilityLabel={label} mode="date" value={date} display={Platform.OS === 'ios' && (!value || written) ? 'inline' : 'default'} onChange={(_event, selected) => {
      setOpen(false);
      if (selected) onChange(iso(selected));
    }} /> : null}
  </>;
}
