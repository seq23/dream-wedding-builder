// The partner's changes, as words on the screens a couple already uses. Nothing here interrupts: no pop-up,
// and nothing is announced over what she is typing.
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SHARING } from '../sharingSwitch';
import { color, space, type } from '../theme';
import { phoneSharing, sharingChanged } from './runtime';
import { useSharingRevision } from './useSharing';
import { sharingProblem } from './notice';
import { endedNoteShown, endedUnseen, type ShareSession } from './session';
import { ENDED_NOTE, noticeWords, tickedLine } from './words';
import { UPDATE_APP } from './merge';

export interface ShareView { session: ShareSession | null; actor: string; ended: boolean }
const NONE: ShareView = { session: null, actor: '', ended: false };

/** `changed` is whatever the screen holds of the ticks, so this is read again after one is made here. */
export function useShare(changed?: unknown): ShareView {
  const revision = useSharingRevision();
  const [view, setView] = useState<ShareView>(NONE);
  useFocusEffect(useCallback(() => {
    if (!SHARING) return;
    let active = true;
    void (async () => {
      const api = await phoneSharing();
      const session = await api.read();
      const ended = await endedUnseen(AsyncStorage, session);
      if (active) setView(old => ({ session, actor: api.actor, ended: !session && (ended || old.ended) }));
    })().catch(() => { /* these are extra lines: a failed read says nothing rather than something untrue */ });
    return () => { active = false; };
  }, [revision, changed]));
  return view;
}

/** Sits under the task, never beside it. */
export function TickedBy({ share, id, done }: { share: ShareView; id: string; done: boolean }) {
  const line = share.session ? tickedLine(share.session, share.actor, id, done, Date.now()) : null;
  return line ? <Text style={type.sub}>{line}</Text> : null;
}

export function SharedNotices({ share }: { share: ShareView }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function answer(id: string, undo: boolean) {
    setBusy(true); setError('');
    try {
      const api = await phoneSharing();
      await (undo ? api.undo(id) : api.dismiss(id));
    } catch (e) { setError(sharingProblem(e, 'That did not work. Try again.')); }
    finally { setBusy(false); sharingChanged(); }
  }
  const { session, ended } = share;
  // Said once: the mark goes only when the note is on screen.
  useEffect(() => { if (ended) void endedNoteShown(AsyncStorage).catch(() => {}); }, [ended]);
  if (ended) return <Text style={type.body}>{ENDED_NOTE}</Text>;
  if (!session) return null;
  const button = (label: string, run: () => void) => <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={run} style={{ minHeight: 48, justifyContent: 'center', paddingRight: space[3] }}><Text style={[type.button, { color: color.blue }]}>{label}</Text></Pressable>;
  return <>
    {/* Changes made now stay on this phone and are sent after the update. */}
    {session.outdated ? <Text style={type.body}>{UPDATE_APP}</Text> : null}
    {(session.notices ?? []).map(notice => {
      const words = noticeWords(notice, session.plan);
      if (!words) return null;
      return <View key={notice.id}>
        <Text style={type.body}>{words.text}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
          {words.undo ? button(words.undo, () => void answer(notice.id, true)) : null}
          {button('OK', () => void answer(notice.id, false))}
        </View>
      </View>;
    })}
    {error ? <Text style={type.body}>{error}</Text> : null}
  </>;
}
