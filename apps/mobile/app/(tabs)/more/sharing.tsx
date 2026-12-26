import { useCallback, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { sharingControlsShown } from '../../../src/sharingSwitch';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PlannedScreen, GoButton } from '../../../src/ui';
import { retryStart, phoneSharing, sharedAccess, sharingChanged } from '../../../src/sharing/runtime';
import { useSharingRevision } from '../../../src/sharing/useSharing';
import { inviteLink, SHARE_UNAVAILABLE } from '../../../src/sharing/crypto';
import { SHARED_PAYMENTS_NOTE } from '../../../src/sharing/details';
import { ShareRefused } from '../../../src/sharing/client';
import { endingSoon, INVITE_MS, STOP_PENDING_NOTE, type ShareSession } from '../../../src/sharing/session';
import { sharingProblem } from '../../../src/sharing/notice';
import { color, type, space, TITLE_MAX_SCALE } from '../../../src/theme';
import { keepArrow } from '../../../src/arrow';
import { plainDate } from '@core/dated-plan';
import { boundedRead } from '../../../src/boundedRead';
import { StatusText } from '../../../src/StatusText';
// Sharing off (src/sharingSwitch.ts): no Send the link, Join or Stop controls; back to More.
export default function Sharing() {
  return sharingControlsShown() ? <SharingScreen /> : <Redirect href="/more" />;
}
function SharingScreen() {
  const { invite } = useLocalSearchParams<{ invite?: string }>();
  const revision = useSharingRevision();
  const [session, setSession] = useState<ShareSession | null>(null);
  const [invited, setInvited] = useState(false), [taken, setTaken] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [stopPending, setStopPending] = useState(false);
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [confirm, setConfirm] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    boundedRead(async () => {
      const api = await phoneSharing();
      const current = await api.read();
      if (invite && !current) await api.inspect(invite);
      return { current, pending: await api.stopPending(), failure: await AsyncStorage.getItem('dw.sharing.error.v1') };
    }, undefined, retryStart).then(({ current, pending, failure }) => {
      if (active) { setSession(current); setStopPending(pending); setInvited(!!invite && !current); setReady(true); setError(current ? failure ?? '' : ''); }
    }).catch(e => { if (active) { setReady(true); setError(e?.message === 'READ_TIMEOUT' ? 'Could not open sharing. Reopen this screen to try again.' : sharingProblem(e, SHARE_UNAVAILABLE)); } });
    return () => { active = false; };
  }, [invite, revision]));
  async function action(kind: 'invite' | 'replace' | 'resend' | 'newLink' | 'join' | 'stop' | 'leave' | 'sync') {
    setBusy(true); setError('');
    try {
      const api = await phoneSharing();
      const send = async (current: ShareSession) => { await Share.share({ message: inviteLink(current.link) }); };
      if (kind === 'invite' || kind === 'replace') {
        await AsyncStorage.removeItem('dw.sharing.error.v1');
        await send(await api.read() ?? await api.invite({ replace: kind === 'replace' }));
        setTaken(false);
      }
      if (kind === 'resend') { const current = await api.read(); if (current) await send(current); }
      if (kind === 'newLink') { const fresh = await api.newLink(); setConfirmNew(false); await send(fresh); }
      if (kind === 'join' && invite) { await api.join(invite); router.replace('/plan'); }
      if (kind === 'stop') { await (await sharedAccess()).stop(); setConfirm(false); }
      if (kind === 'leave') { await api.leave(); router.replace('/plan'); }
      if (kind === 'sync') await api.sync();
    } catch(e) {
      if (e instanceof ShareRefused && e.code === 'already_shared') setTaken(true);
      setError(sharingProblem(e, 'That did not work. Check your connection and try again.'));
    } finally {
      // Read again after a failure too: a join can succeed and only its first sync fail.
      try { const api = await phoneSharing(); const current = await api.read(); setSession(current); setStopPending(await api.stopPending()); if (current) setInvited(false); } catch { /* the error above stays on screen */ }
      setBusy(false); sharingChanged();
    }
  }
  const button = (label: string, run: () => void, primary = false) => <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: busy }} disabled={busy} onPress={run} style={{ minHeight: 48, padding: space[3], justifyContent: 'center', backgroundColor: primary ? color.blue : color.ivory }}><Text style={[type.button, { color: primary ? color.onBlue : color.blue }]}>{keepArrow(label)}</Text></Pressable>;
  // The same link can be sent again only while nobody has taken it and it can still be joined.
  const resend = !!session && !session.plan.joined && (session.partner ?? 'waiting') === 'waiting' && Date.now() - (session.invitedAt ?? 0) < INVITE_MS;
  const partner = session?.partner === 'left' ? 'Your partner left' : session?.partner === 'joined' || session?.plan.joined ? 'Your partner joined' : resend ? 'Link ready to send' : 'This link can no longer be joined';
  const ends = session ? endingSoon(session, Date.now()) : null;
  const ending = ends === null ? '' : new Date(ends).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  return <PlannedScreen route="/more/sharing">
    {error ? <Text accessibilityRole="alert" style={type.body}>{error}</Text> : null}
    {stopPending ? <Text accessibilityRole="alert" style={type.body}>{STOP_PENDING_NOTE}</Text> : null}
    {!ready ? <Text style={type.body}>Opening sharing…</Text> : session ? <>
      <Text style={type.title} maxFontSizeMultiplier={TITLE_MAX_SCALE}>{session.role === 'owner' ? 'Sharing is on' : 'Shared with you'}</Text>
      <Text style={type.body}>{session.plan.event.name} · {session.plan.event.date ? plainDate(session.plan.event.date) : 'No date yet'}</Text>
      <Text style={type.sub}>{session.role === 'owner' ? `${partner} · ` : ''}Last updated {new Date(session.syncedAt).toLocaleTimeString()}</Text>
      {ending ? <Text style={type.body}>Sharing ends on {ending}. {session.role === 'owner' ? 'Open this app while online to keep it going.' : 'Open the app on the phone that shares this plan.'}</Text> : null}
      <Text style={type.body}>Ticks catch up when both phones are online. {SHARED_PAYMENTS_NOTE}</Text>
      {button('Sync now', () => void action('sync'))}
      {session.role === 'owner' ? <>
        {resend ? button('Send the link again', () => void action('resend'))
          : confirmNew ? <View><Text style={type.body}>The old link stops working, and a phone that joined with it goes back to the free plan.</Text>{button('Send a new link', () => void action('newLink'), true)}{button('Keep this link', () => setConfirmNew(false))}</View>
          : button('Send a new link', () => setConfirmNew(true))}
        {confirm ? <View><Text style={type.body}>Your partner’s phone goes back to the free plan. Nothing is removed from yours.</Text>{button('Stop sharing', () => void action('stop'))}{button('Keep sharing', () => setConfirm(false))}</View> : button('Stop sharing', () => setConfirm(true))}
      </> : button('Leave this plan', () => void action('leave'))}
      <GoButton href="/plan" label="Back to my plan ›" />
    </> : invited ? <>
      <Text style={type.title} maxFontSizeMultiplier={TITLE_MAX_SCALE}>Join your partner’s plan</Text>
      <Text style={type.body}>You will see the same tasks, and who is paid and when. {SHARED_PAYMENTS_NOTE} Ticks show on both phones. No account and nothing more to pay. The link works once, so join on the phone you will use.</Text>
      {button('Join this plan', () => void action('join'), true)}
      {button('Not now', () => router.replace('/plan'))}
    </> : invite ? <GoButton href="/plan" label="Back to my plan ›" /> : <>
      <Text style={type.title} maxFontSizeMultiplier={TITLE_MAX_SCALE}>Invite my partner</Text><Text style={type.body}>Both phones show the same plan. {SHARED_PAYMENTS_NOTE} No account and nothing more to pay.</Text>
      <Text style={type.body}>Whoever opens the link first joins your plan, so send it only to your partner. It works once, for 7 days. Joining needs a connection; ticks catch up later.</Text>
      {taken ? button('End the old link and send a new one', () => void action('replace'), true) : button('Send the link', () => void action('invite'), true)}
      <GoButton href="/more/full-plan" label="See the full plan ›" />
    </>}
    {busy ? <StatusText style={type.sub}>Saving…</StatusText> : null}
  </PlannedScreen>;
}
