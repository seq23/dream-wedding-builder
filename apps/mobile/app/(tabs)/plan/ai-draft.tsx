import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { TypingBox, flushFields, useTypedState } from '../../../src/TypingBox';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AI_DRAFT_LINE, aiDraftClient } from '../../../src/aiDraft';
import { detailLabels, detailStore, initialDetails, journeyDetails, reviewFields, type Details } from '../../../src/draftReview';
import { journeyStore } from '../../../src/journey';
import { savedDate } from '../../../src/savedDate';
import { WeddingDatePicker } from '../../../src/WeddingDatePicker';
import { CheckRow, PlannedScreen } from '../../../src/ui';
import { ReportAnswer } from '../../../src/ReportAnswerLink';
import { color, space, type, TITLE_MAX_SCALE } from '../../../src/theme';
import { keepArrow } from '../../../src/arrow';
const store = detailStore(AsyncStorage);
// An example inside each box; the label above it stays while she types.
const EXAMPLES = { guestCount: 'e.g. 120', locations: 'e.g. Austin, Texas', budgetTarget: 'e.g. 25,000', priorities: 'e.g. food and photos' } as const;
export default function AiDraft() {
  const client = useMemo(() => aiDraftClient(AsyncStorage), []);
  const [fields, setFields, fieldsNow] = useTypedState<Details>({});
  const [sentence, setSentence, sentenceNow] = useTypedState('');
  const [helper, setHelper] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  const [review, setReview] = useState<Details | null>(null);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [undo, setUndo] = useState<{ fields: Details; date: string } | null>(null);
  useEffect(() => { Promise.all([initialDetails(store, savedDate), journeyStore(AsyncStorage).read().catch(() => null)]).then(([d, j]) => setFields(j ? journeyDetails(d, j.answers) : d)).then(() => setReady(true)).catch(() => setMessage('Could not read your details. Close and try again.')); }, []);
  async function request() {
    setBusy(true);
    try {
      await flushFields();
      const reply = await client.request({ description: sentenceNow(), consent });
      setMessage(reply.message);
      if (reply.ok && reply.draft) { setReview(reviewFields(reply.draft)); setExcluded([]); }
    } finally { setBusy(false); }
  }
  async function save(selected: Details) {
    setBusy(true);
    try {
      await flushFields();
      const previous = { fields: await store.read(), date: await savedDate.read() ?? '' };
      const next = { ...fieldsNow(), ...selected };
      if (selected.weddingDate !== undefined) await savedDate.save(selected.weddingDate);
      await store.save(next);
      setFields(next); setUndo(previous); setReview(null); setMessage('Saved. Go back to your plan to see them on your tasks.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save your details. Try again.'); }
    finally { setBusy(false); }
  }
  const button = (label: string, action: () => void, disabled = false) => <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled || busy} onPress={action} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={[type.button, { color: disabled || busy ? color.midnightMuted : color.blue }]}>{keepArrow(label)}</Text></Pressable>;
  return <PlannedScreen route="/plan/ai-draft">
    <Text style={type.title} maxFontSizeMultiplier={TITLE_MAX_SCALE}>{review ? 'Check your draft' : 'Guests, place and budget'}</Text>
    {review ? <>
      <Text style={type.sub}>{AI_DRAFT_LINE}</Text>
      <Text style={type.body}>Nothing has changed yet. Choose the details you want to keep.</Text>
      {(Object.keys(review) as (keyof Details)[]).map(key => <CheckRow key={key} label={`${detailLabels[key]}: ${review[key]}`} checked={!excluded.includes(key)} disabled={busy} onPress={() => setExcluded(old => old.includes(key) ? old.filter(k => k !== key) : [...old, key])} />)}
      {button('Save the ticked details ›', () => save(Object.fromEntries(Object.entries(review).filter(([key]) => !excluded.includes(key)))), Object.keys(review).every(key => excluded.includes(key)))}
      {button('Discard draft', () => { setReview(null); setMessage(''); })}
      <ReportAnswer where="Check your draft" answer={(Object.keys(review) as (keyof Details)[]).map(key => `${detailLabels[key]}: ${review[key]}`).join('\n')} />
    </> : <>
      <Text style={type.body}>What you add here shows on the tasks it affects: your guest count on the venue and caterer tasks, your place on the venue and license tasks, and your budget shared out across what you book. Everything is optional and stays on this phone.</Text>
      <Text style={type.label}>Wedding date (optional)</Text>
      <WeddingDatePicker value={fields.weddingDate ?? ''} onChange={weddingDate => setFields(old => ({ ...old, weddingDate }))} />
      {fields.weddingDate ? button('I don’t have a date yet: clear it ›', () => setFields(old => ({ ...old, weddingDate: '' }))) : null}
      {(['guestCount', 'locations', 'budgetTarget', 'priorities'] as const).map(key => <View key={key} style={{ gap: space[1] }}>
        <Text style={type.label}>{detailLabels[key]} (optional)</Text>
        <TypingBox accessibilityLabel={`${detailLabels[key]} (optional)`} placeholder={EXAMPLES[key]} value={fields[key] ?? ''} editable={ready && !busy} maxLength={200} onChangeText={value => setFields(old => ({ ...old, [key]: value }))} style={{ minHeight: 48, borderWidth: 1, borderColor: color.rule, padding: space[3], color: color.midnight }} />
      </View>)}
      {button('Save and show on my plan ›', () => { void flushFields().then(() => save(fieldsNow())); }, !ready)}
      {button(helper ? 'Fill it in from a sentence (free AI) ▴' : 'Fill it in from a sentence (free AI) ▾', () => setHelper(!helper))}
      {helper ? <>
        <Text style={type.label}>Your wedding in a sentence</Text>
        <TypingBox accessibilityLabel="Describe your wedding" placeholder="e.g. 120 guests in Austin next October, about 25,000" value={sentence} onChangeText={setSentence} editable={!busy} multiline maxLength={1600} style={{ minHeight: 96, borderColor: color.rule, borderWidth: 1, padding: space[3] }} />
        <Text style={type.sub}>No email needed. Three free drafts a day.</Text>
        <CheckRow label="Send my sentence to a free AI model outside the app. Nothing is sent until I tick this and press the button." checked={consent} disabled={busy} onPress={() => setConsent(!consent)} />
        {button('Privacy policy', () => { void Linking.openURL('https://weddingplannerfree.com/privacy'); })}
        {message ? <Text accessibilityRole="alert" style={type.body}>{message}</Text> : null}
        {button(busy ? 'Preparing your draft…' : 'Send for a free draft', request, !ready || !consent || !sentence.trim())}
      </> : null}
    </>}
    {message && (!helper || review) ? <Text accessibilityRole="alert" style={type.body}>{message}</Text> : null}
    {undo ? button('Undo saved details', async () => { setBusy(true); try { await savedDate.save(undo.date); await store.save(undo.fields); setFields(undo.fields); setUndo(null); setMessage('Previous details restored.'); } catch { setMessage('Could not undo. Try again.'); } finally { setBusy(false); } }) : null}
  </PlannedScreen>;
}
