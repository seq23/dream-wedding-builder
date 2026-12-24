import { useEffect, useState } from 'react';
import { Redirect } from 'expo-router';
import { Text, View } from 'react-native';
import { savedDate } from '../src/savedDate';
import { boundedRead } from '../src/boundedRead';
import { retryStart } from '../src/sharing/runtime';
import { firstOpen } from '../src/firstOpenTimes';
import { firstRoute } from '../src/firstScreen';
import { color, space, type } from '../src/theme';
const note = (line: string) => <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space[4], backgroundColor: color.ivory }}><Text style={[type.body, { textAlign: 'center' }]}>{line}</Text></View>;
export default function Start() {
  const [date, setDate] = useState<string | null | undefined>();
  const [error, setError] = useState(false);
  useEffect(() => { boundedRead(() => firstOpen.time('launch', () => savedDate.read()), undefined, retryStart).then(setDate).catch(() => { void firstOpen.record(null); setError(true); }); }, []);
  if (error) return note('Could not read your saved plan. Please reopen the app.');
  if (date === undefined) return note('Opening your plan…');
  return <Redirect href={firstRoute(date)} />;
}
