import { fullPlanSummary, sharingControlsShown, twoPhonesLink } from '../../../src/sharingSwitch';
import { retryStart, phoneSharing, pauseSharing, activePlan, sharedAccess } from '../../../src/sharing/runtime';
import { sharingDeadline } from '../../../src/sharing/deadline';
import { UNREADABLE_STOP_NOTE } from '../../../src/sharing/session';
import { useSharingRevision } from '../../../src/sharing/useSharing';
import release from '../../../release/config.json';
import { useCallback, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { emptyProgress } from '@core/plan-progress';
import { GoButton, PlannedScreen } from '../../../src/ui';
import { savedDate } from '../../../src/savedDate';
import { savedProgress } from '../../../src/savedProgress';
import { reminderChoice, stopPlanReminders } from '../../../src/localReminders';
import { phoneArchives } from '../../../src/billing/archiveFiles';
import { phonePhotos } from '../../../src/keptPhotos';
import { deleteLocalPlan, removePlanFiles } from '../../../src/deletePlan';
import { downloadStore } from '../../../src/billing/downloadStore';
import { openPurchasedFile, purchasedFiles, FILE_MISSING_MESSAGE, type PurchasedFile } from '../../../src/billing/purchasedFiles';
import { eventStore } from '../../../src/billing/eventStore';
import type { PaidEvent } from '../../../src/billing/events';
import { calendarFile } from '../../../src/calendar';
import { saveCalendar } from '../../../src/calendarOutput';
import { color, space, type } from '../../../src/theme';
import { keepArrow } from '../../../src/arrow';
import { useFullPlanPrice } from '../../../src/useFullPlanPrice';
import { plainDate } from '@core/dated-plan';
import { boundedRead } from '../../../src/boundedRead';

const DISCLAIMER_URL = 'https://weddingplannerfree.com/disclaimer';

export default function More() {
  const sharingRevision = useSharingRevision();
  // "Close my plan" after the wedding lands here with the delete question already open.
  const { close } = useLocalSearchParams<{ close?: string }>();
  const [sharing, setSharing] = useState(false);
  const [sharedName, setSharedName] = useState('');
  const [joined, setJoined] = useState(false);
  // undefined: the plan is not read yet, or could not be read. No price is offered then: it may be paid for.
  const [event, setEvent] = useState<PaidEvent | null | undefined>(undefined);
  // undefined: not read yet, or the read failed. Only a date read as empty may say "Choose".
  const [date, setDate] = useState<string | null | undefined>(undefined);
  // Until the phone has been read this screen claims nothing: no "not chosen", no offer to a plan already paid.
  const [ready, setReady] = useState(false);
  const [reminders, setReminders] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [stillShared, setStillShared] = useState(false);
  const [unreadable, setUnreadable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const price = useFullPlanPrice();
  const paid = sharing || !!event?.fullPlan;
  const twoPhones = twoPhonesLink(paid);
  const [exporting, setExporting] = useState(false);
  const [files, setFiles] = useState<{ ready: PurchasedFile[]; missing: boolean }>({ ready: [], missing: false });
  async function openFile(file: PurchasedFile) {
    setError('');
    try { await openPurchasedFile(phoneArchives, file); }
    catch (e) { setError(e instanceof Error ? e.message : FILE_MISSING_MESSAGE); }
  }
  async function calendar() {
    if (exporting) return;
    setExporting(true); setError('');
    try {
      const [date, progress] = await Promise.all([savedDate.read(), savedProgress.read()]);
      await saveCalendar(calendarFile(date, progress));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save your calendar. Please try again.'); }
    finally { setExporting(false); }
  }
  useFocusEffect(useCallback(() => { if (close === '1') setConfirm(true); }, [close]));
  useFocusEffect(useCallback(() => {
    let active = true;
    // The date, the partner role and the plan are kept as soon as each is read, so one failed setting loses none of them.
    boundedRead(() => Promise.all([savedDate.read().then(d => { if (active) setDate(d); return d; }), reminderChoice(), eventStore(AsyncStorage).active().then(e => { if (active) setEvent(e); return e; }), activePlan(), phoneSharing().then(api => api.read()).then(s => { if (active) setJoined(s?.role === 'joined'); return s; }), eventStore(AsyncStorage).read(), downloadStore(AsyncStorage).saved().catch(() => null)]), undefined, retryStart).then(([, choice, , shared, , ledger, content]) => {
      if (active) { setFiles(purchasedFiles(ledger, content)); setSharing(!!shared); setSharedName(shared?.event.name ?? ''); setReminders(choice === 'enabled' ? 'On' : 'Off'); setReady(true); }
    }).catch(() => { if (active) setError('Could not read your settings. Reopen this screen to try again.'); });
    return () => { active = false; };
  }, [sharingRevision]));
  async function remove(anyway = false) {
    setBusy(true); setError(''); setStillShared(false);
    let resume: (() => void) | undefined;
    try {
      resume = await pauseSharing();
      // The web build (the tap-through preview) has no phone file system (removePlanFiles).
      const deleted = await deleteLocalPlan(AsyncStorage, stopPlanReminders, savedProgress.drain, () => removePlanFiles(Platform.OS, phoneArchives, phonePhotos), async () => {
        // A customer build has no sharing, so there is nothing to end and nothing to say about it.
        if (!sharingControlsShown()) return true;
        const api = await phoneSharing();
        const role = (await api.read())?.role;
        // Leaving never holds a delete up; it only tells the other phone.
        if (role === 'joined') { await sharingDeadline(() => api.leave(), 5000).catch(() => {}); return true; }
        return sharingDeadline(async () => role === 'owner' ? (await sharedAccess()).stop() : api.flushStops(), 5000);
      }, anyway);
      if (deleted) router.replace('/');
      else {
        // A damaged change can never be re-sent, so "try again" and "removed later" would be untrue for it.
        setUnreadable(await phoneSharing().then(api => api.stopUnreadable()).catch(() => false));
        setStillShared(true);
      }
    } catch { setError('Deletion could not finish. Please try again.'); }
    finally { resume?.(); setBusy(false); }
  }
  const button = (label: string, action: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} accessibilityState={{ disabled: busy }} onPress={action} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={[type.button, { color: color.blue }]}>{keepArrow(label)}</Text></Pressable>;
  async function open(path: string) {
    try { await Linking.openURL(path === 'privacy' ? release.privacyUrl : path === 'disclaimer' ? DISCLAIMER_URL : release.termsUrl); }
    catch { setError('Could not open the page. Please try again.'); }
  }
  return <PlannedScreen route="/more">
    {error ? <Text accessibilityRole="alert" style={[type.body, { color: color.redPen }]}>{error}</Text> : null}
    {busy ? <Text style={type.body}>Deleting your plan…</Text> : <>
      {!ready ? (error ? null : <Text style={type.body}>Opening your settings…</Text>) : <Text style={type.body}>{date ? `Wedding date: ${plainDate(date)}` : 'You have not chosen a wedding date yet.'}</Text>}
      {sharedName || event?.fullPlan ? <Text style={type.body}>{sharedName || event?.name}</Text> : null}
      {!joined && event?.fullPlan ? <GoButton href="/more/full-plan" label="Change the wedding’s name ›" /> : null}
      {!ready && !error ? null : joined ? <Text style={type.sub}>Your partner manages the shared wedding date.</Text> : <GoButton href="/welcome?from=more" label={date === null ? 'Choose my wedding date ›' : 'Change the wedding date ›'} />}
      {joined ? null : <GoButton href="/feel" label="Describe my wedding ›" />}
      <GoButton href="/more/packet" label="Print or send my plan ›" />
      <Pressable accessibilityRole="button" disabled={exporting} accessibilityState={{ disabled: exporting }} onPress={() => { void calendar(); }} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={[type.button, { color: color.blue }]}>{exporting ? 'Preparing calendar…' : 'Save my calendar file ›'}</Text></Pressable>
      <Text style={type.sub}>Free calendar dates for your unfinished tasks and wedding day. Made on this phone. Save a new file after changing your plan. Changed your date? Delete the old entries first.</Text>
      {files.ready.map(file => <View key={file.id}>{button(file.label, () => { void openFile(file); })}</View>)}
      {files.missing ? <><Text style={type.sub}>{FILE_MISSING_MESSAGE}</Text><GoButton href="/more/full-plan" label="Restore my purchase ›" /></> : null}
      <Text accessibilityRole="header" style={type.section}>{paid ? 'Your full plan' : 'The full plan'}</Text>
      {paid || (!ready && !error) ? null : event === undefined ? null : <Text style={type.sub}>Add {fullPlanSummary().short}: {price ? `${price}, paid once` : 'paid once'}.</Text>}
      {paid || (!ready && !error) ? null : <GoButton href="/more/full-plan" label="See the full plan ›" />}
      <GoButton href="/payments" label="Payments ›" />
      <GoButton href="/plan/wedding-week" label="Your wedding week ›" />
      <GoButton href="/reminders" label={paid && reminders ? `Reminders: ${reminders} ›` : 'Reminders ›'} />
      {twoPhones ? <GoButton href={twoPhones.href} label={twoPhones.label} /> : null}
      {paid ? <GoButton href="/more/full-plan" label="Add printables to my plan ›" /> : null}
      <GoButton href="/more/full-plan?newEvent=1" label="Start a new event ›" />
      {button('Privacy policy ›', () => { void open('privacy'); })}
      {button('Terms ›', () => { void open('terms'); })}
      {button('Disclaimer ›', () => { void open('disclaimer'); })}
      {confirm ? <View style={{ gap: space[3], borderWidth: 1, borderColor: color.rule, padding: space[4] }}>
        <Text accessibilityRole="header" style={type.section}>Delete this plan from this phone?</Text>
        <Text style={type.body}>This removes the date, task ticks, your own tasks, tradition tasks, saved payments, downloaded files, planning details and saved AI signup and marketing choices from this phone, and turns off its reminders. It cannot be undone. Purchases are kept. Copies on other phones and signups already sent to the website stay there.</Text>
        {button('Keep my plan', () => { setConfirm(false); setStillShared(false); })}
        {stillShared ? <>
          <Text accessibilityRole="alert" style={type.body}>{unreadable ? `${UNREADABLE_STOP_NOTE} Nothing has been deleted. You can still delete from this phone.` : 'Sharing could not be ended yet, so your partner can still see the shared copy. Nothing has been deleted. Check your connection and try again. If you delete anyway, the shared copy is removed the next time you open the app online.'}</Text>
          {button('Try again', () => { void remove(); })}
          {button('Delete from this phone anyway', () => { void remove(true); })}
        </> : button('Yes, delete from this phone', () => { void remove(); })}
      </View> : button('Delete my plan from this phone', () => setConfirm(true))}
    </>}
  </PlannedScreen>;
}
