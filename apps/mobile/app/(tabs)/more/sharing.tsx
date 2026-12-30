import { useCallback, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { sharingControlsShown } from '../../../src/sharingSwitch';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PlannedScreen, GoButton } from '../../../src/ui';
import { retryStart, phoneSharing, sharedAccess, sharingChanged, syncSharing } from '../../../src/sharing/runtime';
import { useSharingRevision } from '../../../src/sharing/useSharing';
import { inviteLink, SHARE_UNAVAILABLE } from '../../../src/sharing/crypto';
import { SHARED_PAYMENTS_NOTE } from '../../../src/sharing/details';
import { ShareRefused } from '../../../src/sharing/client';
import { endingSoon, OWNER_SHARE_ENDED, type ShareSession } from '../../../src/sharing/session';
import { sharingProblem } from '../../../src/sharing/notice';
import { SharedNotices, useShare } from '../../../src/sharing/PartnerNotes';
import { INVITE_WORDS, INVITED_WORDS, TAKEN_WORDS, STOP_CONFIRM, NEW_LINK_CONFIRM, LEAVE_CONFIRM, STOP_OUTDATED, lapseChecked, phonesState, phonesWords, statusLine, unsentBeforeLeaving } from '../../../src/sharing/words';
import { color, type, space, TITLE_MAX_SCALE } from '../../../src/theme';
import { keepArrow } from '../../../src/arrow';
import { plainDate } from '@core/dated-plan';
import { boundedRead } from '../../../src/boundedRead';
import { StatusText } from '../../../src/StatusText';
const ERROR_KEY = 'dw.sharing.error.v1';
// Sharing off (src/sharingSwitch.ts): no Send the link, Join or Stop controls; back to More.
export default function Sharing() {
  return sharingControlsShown() ? <SharingScreen /> : <Redirect href="/more" />;
}
function SharingScreen() {
  const { invite } = useLocalSearchParams<{ invite?: string }>();
  const revision = useSharingRevision();
  const share = useShare();
  const [session, setSession] = useState<ShareSession | null>(null);
  const [invited, setInvited] = useState(false), [taken, setTaken] = useState(false);
  const [confirm, setConfirm] = useState<'stop' | 'newLink' | 'leave' | null>(null);
  const [pendingEndNote, setPendingEndNote] = useState<string | null>(null);
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false);
  // `error` is what the last button press hit; `failure` is why the last read or sync did not get through.
  const [error, setError] = useState(''), [failure, setFailure] = useState('');
  useFocusEffect(useCallback(() => {
    let active = true;
    boundedRead(async () => {
      const api = await phoneSharing();
      const current = await api.read();
      if (invite && !current) await api.inspect(invite);
      return { current, pending: await api.pendingEndNote(), stored: await AsyncStorage.getItem(ERROR_KEY) };
    }, undefined, retryStart).then(({ current, pending, stored }) => {
      if (active) { setSession(current); setPendingEndNote(pending); setInvited(!!invite && !current); setReady(true); setFailure(current ? stored ?? '' : ''); }
    }).catch(e => { if (active) { setReady(true); setFailure(e?.message === 'READ_TIMEOUT' ? 'Could not open sharing. Reopen this screen to try again.' : sharingProblem(e, SHARE_UNAVAILABLE)); } });
    return () => { active = false; };
  }, [invite, revision]));
  async function action(kind: 'invite' | 'replace' | 'resend' | 'newLink' | 'join' | 'stop' | 'leave' | 'sync') {
    setBusy(true); setError('');
    try {
      const api = await phoneSharing();
      const send = async (current: ShareSession) => { await Share.share({ message: inviteLink(current.link) }); };
      // Anything but a resend or a sync starts over: the last sync's trouble is not this one's.
      if (kind !== 'resend' && kind !== 'sync') await AsyncStorage.removeItem(ERROR_KEY);
      if (kind === 'invite' || kind === 'replace') {
        await send(await api.read() ?? await api.invite({ replace: kind === 'replace' }));
        setTaken(false);
      }
      if (kind === 'resend') { const current = await api.read(); if (current) await send(current); }
      if (kind === 'newLink') await send(await api.newLink());
      if (kind === 'join' && invite) { await api.join(invite); router.replace('/plan'); }
      if (kind === 'stop') await (await sharedAccess()).stop();
      if (kind === 'leave') { await api.leave(); router.replace('/plan'); }
      if (kind === 'sync') await syncSharing();
      setConfirm(null);
    } catch(e) {
      if (e instanceof ShareRefused && e.code === 'already_shared') setTaken(true);
      setError(sharingProblem(e, 'That did not work. Check your connection and try again.'));
    } finally {
      // Read again after a failure too: a join can succeed and only its first sync fail.
      try {
        const api = await phoneSharing();
        const current = await api.read();
        setSession(current); setPendingEndNote(await api.pendingEndNote()); setFailure(current ? await AsyncStorage.getItem(ERROR_KEY) ?? '' : '');
        if (current) setInvited(false);
      } catch { /* the error above stays on screen */ }
      setBusy(false); sharingChanged();
    }
  }
  const button = (label: string, run: () => void, primary = false) => <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: busy }} disabled={busy} onPress={run} style={{ minHeight: 48, padding: space[3], justifyContent: 'center', backgroundColor: primary ? color.blue : color.ivory }}><Text style={[type.button, { color: primary ? color.onBlue : color.blue }]}>{keepArrow(label)}</Text></Pressable>;
  const line = (words: string) => <Text key={words} style={type.body}>{words}</Text>;

  function shared(current: ShareSession) {
    const now = Date.now(), state = phonesState(current, failure, now), words = phonesWords(current, state);
    const owner = current.role === 'owner', together = state === 'waiting' || state === 'joined';
    const sends = !current.outdated;
    // Nobody can lose anything: the server has said nobody joined, or its copy is gone.
    const nobody = state === 'gone' || (state === 'lapsed' && lapseChecked(current));
    const ends = state === 'gone' || state === 'lapsed' ? null : endingSoon(current, now);
    const unsent = unsentBeforeLeaving(current);
    return <>
      <Text style={type.title} maxFontSizeMultiplier={TITLE_MAX_SCALE}>{words.title}</Text>
      {words.lines.map(line)}
      <Text style={type.sub}>{current.plan.event.name} · {current.plan.event.date ? plainDate(current.plan.event.date) : 'No date yet'}</Text>
      {together && !current.outdated ? <Text style={type.sub}>{statusLine(current, !!failure, now)}</Text> : null}
      {ends === null ? null : line(`Sharing ends on ${new Date(ends).toLocaleDateString('en-US', { day: 'numeric', month: 'long' })}. ${owner ? 'Open this app while online to keep it going.' : 'Open the app on the phone that shares this plan.'}`)}
      <SharedNotices share={share} />
      {state === 'joined' ? line(SHARED_PAYMENTS_NOTE) : null}
      {confirm === 'stop' ? <View>{line(STOP_CONFIRM)}{current.outdated ? line(STOP_OUTDATED) : null}{button('Stop sharing', () => void action('stop'))}{button('Keep sharing', () => setConfirm(null))}</View>
        : confirm === 'newLink' ? <View>{line(NEW_LINK_CONFIRM)}{button('Send a new link', () => void action('newLink'), true)}{button('Keep this link', () => setConfirm(null))}</View>
        : confirm === 'leave' ? <View>{line(LEAVE_CONFIRM)}{unsent ? line(unsent) : null}{button('Leave this plan', () => void action('leave'))}{button('Stay on this plan', () => setConfirm(null))}</View>
        : owner ? <>
          {state === 'waiting' && sends ? button('Send the link again', () => void action('resend'), true) : null}
          {state === 'joined' && sends ? button('Sync now', () => void action('sync')) : null}
          {sends ? button('Send a new link', () => together || (state === 'lapsed' && !nobody) ? setConfirm('newLink') : void action('newLink'), !together) : null}
          {button('Stop sharing', () => nobody ? void action('stop') : setConfirm('stop'))}
        </> : <>
          {sends ? button('Sync now', () => void action('sync')) : null}
          {button('Leave this plan', () => setConfirm('leave'))}
        </>}
      <GoButton href="/plan" label="Back to my plan ›" />
    </>;
  }

  const shown = error || (failure === OWNER_SHARE_ENDED ? '' : failure);
  return <PlannedScreen route="/more/sharing">
    {shown ? <Text accessibilityRole="alert" style={type.body}>{shown}</Text> : null}
    {pendingEndNote ? <Text accessibilityRole="alert" style={type.body}>{pendingEndNote}</Text> : null}
    {!ready ? <Text style={type.body}>Opening sharing…</Text> : session ? shared(session) : invited ? <>
      <SharedNotices share={share} />
      <Text style={type.title} maxFontSizeMultiplier={TITLE_MAX_SCALE}>{INVITED_WORDS.title}</Text>
      {line(INVITED_WORDS.body)}
      {line(INVITED_WORDS.once)}
      {button(INVITED_WORDS.join, () => void action('join'), true)}
      {line(INVITED_WORDS.own)}
      {button('Not now', () => router.replace('/plan'))}
    </> : share.ended || invite ? <>
      <SharedNotices share={share} />
      <GoButton href="/plan" label="Back to my plan ›" />
    </> : <>
      <Text style={type.title} maxFontSizeMultiplier={TITLE_MAX_SCALE}>{INVITE_WORDS.title}</Text>
      {line(INVITE_WORDS.body)}
      {line(INVITE_WORDS.see)}
      {line(INVITE_WORDS.unseen)}
      {taken ? <>{line(TAKEN_WORDS)}{button('End the old link and send a new one', () => void action('replace'), true)}</> : button(INVITE_WORDS.send, () => void action('invite'), true)}
      <GoButton href="/more/full-plan" label="See the full plan ›" />
    </>}
    {busy ? <StatusText style={type.sub}>One moment…</StatusText> : null}
  </PlannedScreen>;
}
