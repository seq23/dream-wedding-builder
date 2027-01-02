import { useCallback, useRef, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { TypingBox, flushFields, useTypedState } from '../../../src/TypingBox';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { getRandomBytes } from 'expo-crypto';
import { bytesToHex } from '@noble/ciphers/utils.js';
import { checkout, checkoutRead, checkoutCatalog } from '../../../src/billing/checkout';
import { downloadStore, EXTRA_DOWNLOAD_MESSAGE } from '../../../src/billing/downloadStore';
import { dateStore } from '../../../src/weddingDate';
import { sharingChanged } from '../../../src/sharing/runtime';
import { PlannedScreen } from '../../../src/ui';
import { buyButtonLabel, compareLine, initialChoice, offersFor, priceLine, storeIsAway, OFFER_DETAIL, OFFER_TAG, PRICE_PROMISE, PRICE_WAIT_MS, type ProductId } from '../../../src/billing/offers';
import type { StoreProduct } from '../../../src/billing/provider';
import { purchases } from '../../../src/billing/current';
import { defaultEventName, eventNameStore } from '../../../src/billing/eventName';
import { eventStore } from '../../../src/billing/eventStore';
import { offerEntitlementsFor, unusedNewEvents } from '../../../src/billing/events';
import { newEventDate } from '../../../src/billing/newEvent';
import { phoneSharing } from '../../../src/sharing/runtime';
import { syncReminders } from '../../../src/localReminders';
import { color, type, font, space, radius, TITLE_MAX_SCALE } from '../../../src/theme';
import { keepArrow } from '../../../src/arrow';
import { useStacked } from '../../../src/stack';
import { PREVIEW, PREVIEW_NOTE, RESTORE_AWAY, STORE_AWAY } from '../../../src/build';
import { PRODUCTS, OFFER_NAME } from '../../../src/billing/offers';
import { fullPlanLines } from '../../../src/sharingSwitch';
import { REVIEW_BUTTON, REVIEW_LINK, REVIEW_MESSAGES, redeemReviewCode, reviewCodeAllowed, reviewWindowOpen } from '../../../src/billing/review';
import { WEB_UNLOCK_BUTTON, WEB_UNLOCK_LINK, WEB_UNLOCK_MESSAGES, cleanWebCode, redeemWebCode, showWebCode, webCodeAllowed, webCodeOpen } from '../../../src/billing/webUnlock';
import { StatusText } from '../../../src/StatusText';
const phoneCheckout = checkout(AsyncStorage, purchases, downloadStore(AsyncStorage), () => bytesToHex(getRandomBytes(16)));
export default function FullPlan() {
  const stacked = useStacked();
  const { newEvent: requestedNewEvent, date: requestedDate } = useLocalSearchParams<{ newEvent?: string; date?: string }>();
  const newEvent = requestedNewEvent === '1';
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [pricesFailed, setPricesFailed] = useState(false);
  const offering = useRef('default');
  const [offers, setOffers] = useState<ProductId[]>([]);
  const [selected, setSelected] = useState<ProductId>();
  const [name, setName, nameNow] = useTypedState('');
  const [defaultName, setDefaultName] = useState('');
  const [locked, setLocked] = useState(false);
  const [paidUnused, setPaidUnused] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [buying, setBuying] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  // Google Play's reviewer only: Android, store build, unpaid, window open on the server (src/billing/review.ts).
  const [reviewWindow, setReviewWindow] = useState(false);
  const [reviewExpanded, setReviewExpanded] = useState(false);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewCode, setReviewCode, reviewCodeNow] = useTypedState('');
  // A full plan code from a web order: iOS and Android, store build, unpaid, door switched on (src/billing/webUnlock.ts).
  const [webWindow, setWebWindow] = useState(false);
  const [webExpanded, setWebExpanded] = useState(false);
  const [webNote, setWebNote] = useState('');
  const [webCode, setWebCode, webCodeNow] = useTypedState('');
  // Prices only: asked on open, after a purchase and by Try again. No answer in PRICE_WAIT_MS is "the store is away".
  async function loadPrices(isActive = () => true) {
    setPricesFailed(false); setProducts([]);
    const catalog = await checkoutCatalog(purchases, offering.current, PRICE_WAIT_MS);
    if (!isActive()) return;
    setProducts(catalog.products); setPricesFailed(!catalog.products.length);
  }
  useFocusEffect(useCallback(() => {
    let active = true;
    setLoaded(false); setProducts([]); setPricesFailed(false); setError(''); setMessage(''); setReviewWindow(false); setWebWindow(false); setWebNote('');
    const timeout = setTimeout(() => {
      active = false;
      setError('Your event took too long to load. Close this screen and try again.');
    }, 10000);
    dateStore(AsyncStorage).read().then(d => { if (active) setDefaultName(defaultEventName(newEvent ? newEventDate(requestedDate, d) : d)); }).catch(() => {});
    Promise.all([eventNameStore(AsyncStorage, newEvent).read(), eventStore(AsyncStorage).read(), eventStore(AsyncStorage).active()])
      .then(async ([draft, ledger, event]) => {
        if (!active) return;
        clearTimeout(timeout);
        const next = offersFor(offerEntitlementsFor(ledger, event?.id ?? ''), newEvent && ledger.firstEventId !== null);
        setName(draft.name); setLocked(draft.locked); setOffers(next); setSelected(initialChoice(next)); setPaidUnused(unusedNewEvents(ledger).length); setLoaded(true);
        if (reviewCodeAllowed(Platform.OS, purchases.available, draft.locked, newEvent)) void reviewWindowOpen().then(open => { if (active) setReviewWindow(open); });
        if (webCodeAllowed(Platform.OS, purchases.available, draft.locked, newEvent)) void webCodeOpen().then(open => { if (active) setWebWindow(open); });
        if (ledger.purchasedExtras?.some(extra => !ledger.extras.includes(extra))) setMessage(EXTRA_DOWNLOAD_MESSAGE);
        // Event details are ready: Restore does not depend on store prices.
        offering.current = next[0] === 'dw_new_event' ? 'new_event' : event?.fullPlan ? 'after_unlock' : 'default';
        await loadPrices(() => active);
      }).catch(() => { clearTimeout(timeout); if (active) setError('Could not read your event. Close this screen and try again.'); });
    return () => { active = false; clearTimeout(timeout); };
  }, [newEvent]));
  async function transact(kind: 'buy' | 'restore' | 'review' | 'web' = 'buy') {
    const restore = kind !== 'buy';
    if (kind === 'restore' && !purchases.available) { setMessage(''); setError(RESTORE_AWAY); return; }
    setSaving(true); setBuying(!restore); setError(''); setMessage(''); setReviewNote(''); setWebNote('');
    try {
      // The name box hands up its last letters before the store sheet reads it.
      await flushFields();
      const typedName = nameNow();
      const saved = await checkoutRead(() => dateStore(AsyncStorage).read());
      const buyingNewEvent = !restore && selected === 'dw_new_event';
      // The date she asked for when starting a new event, else the current one.
      // No date is fine: "I don't have a date yet" is an offered path, and she adds it any time after.
      const date = (buyingNewEvent ? newEventDate(requestedDate, saved) : saved) ?? '';
      if (buyingNewEvent && await checkoutRead(async () => (await phoneSharing()).read())) throw Error('Stop sharing your current event first (More, then Two phones). Then start the new event.');
      // Buying never waits on a name: an empty one becomes "Our wedding – <date>" (or "Our wedding"), renamed any time after.
      const eventName = typedName.trim() || defaultEventName(date);
      if (kind === 'review') {
        // The code is checked on the server; then the purchase door verifies and delivers, exactly as for Restore.
        const result = await redeemReviewCode(reviewCodeNow(), await purchases.appUserId().catch(() => null));
        if (result !== 'unlocked') throw Error(REVIEW_MESSAGES[result]);
        await phoneCheckout.review(eventName, date);
        setReviewWindow(false);
      } else if (kind === 'web') {
        // Same path as the review code: the server checks the code, then the purchase door verifies and delivers.
        const result = await redeemWebCode(webCodeNow(), await purchases.appUserId().catch(() => null));
        if (result !== 'unlocked') throw Error(WEB_UNLOCK_MESSAGES[result]);
        await phoneCheckout.review(eventName, date);
        setWebWindow(false);
      } else if (restore) await phoneCheckout.restore(eventName, date);
      else {
        if (!selected) throw Error('Choose a product first.');
        await phoneCheckout.purchase(eventName, date, selected);
      }
      sharingChanged();
      const downloaded = await checkoutRead(() => downloadStore(AsyncStorage).saved());
      const [event, ledger] = await checkoutRead(() => Promise.all([eventStore(AsyncStorage).active(), eventStore(AsyncStorage).read()]));
      const unused = unusedNewEvents(ledger).length;
      setPaidUnused(unused);
      if (buyingNewEvent) {
        // The new event is now the open one: its reminders follow its date.
        await syncReminders().catch(() => {});
        setMessage(`Your new event is ready: ${event?.name ?? eventName}. Open your plan to see it.`);
        setOffers([]); setSelected(undefined); setProducts([]); setName(event?.name ?? eventName); setLocked(true);
        return;
      }
      if (newEvent) {
        // Restore on the new-event screen: the name typed here is still for the new event.
        setMessage(unused ? 'Restored. Your new event is already paid for. Start it below at no extra charge.' : 'Restored. No unstarted event was found for this store account.');
        return;
      }
      setLocked(true);
      setMessage(downloaded?.warning ?? (unused ? `Your full plan is saved on this phone. You also have ${unused === 1 ? 'a paid event' : `${unused} paid events`} not started yet: use Start a new event in More, at no extra charge.` : 'Your full plan is saved on this phone.'));
      if (event) setName(event.name);
      setOffers(offersFor(offerEntitlementsFor(ledger, event?.id ?? '')));
      setSelected(undefined);
      offering.current = 'after_unlock';
      await loadPrices();
    } catch (e) {
      const text = e instanceof Error ? e.message : 'Could not check your purchase. Restore and try again.';
      // A review-code message sits right under "Use this code", like a buying message under the buy button.
      if (kind === 'review') setReviewNote(text); else if (kind === 'web') setWebNote(text); else setError(text);
    }
    finally { setSaving(false); setBuying(false); }
  }
  // An event already paid for and not started needs no store price: it is not charged again.
  const prepaid = selected === 'dw_new_event' && paidUnused > 0;
  const canBuy = purchases.available && loaded && !saving && !!selected && offers.includes(selected) && (prepaid || products.some(p => p.id === selected));
  const away = storeIsAway({ available: purchases.available, preview: PREVIEW, failed: pricesFailed, offers: offers.length });
  async function saveName() {
    setSaving(true); setError(''); setMessage('');
    try {
      await flushFields();
      const saved = await eventNameStore(AsyncStorage, newEvent).save(nameNow());
      setName(saved);
      // A paid, shared plan: the partner's phone shows the new name too.
      if (locked) { const api = await phoneSharing(); const session = await api.read(); if (session?.role === 'owner') await api.updateOwnerEvent({ ...session.plan.event, name: saved }); sharingChanged(); }
      setMessage(locked ? 'Wedding name changed.' : 'Event name saved on this phone.');
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save your event name. Please try again.'); }
    finally { setSaving(false); }
  }
  return <PlannedScreen route="/more/full-plan">
    <Text accessibilityRole="header" style={type.title} maxFontSizeMultiplier={TITLE_MAX_SCALE}>{newEvent ? 'A new wedding event' : 'The planner’s whole system, without the planner’s fee'}</Text>
    <Text style={type.body}>{PRICE_PROMISE}</Text>
    <View style={{ gap: space[2] }}>
      {fullPlanLines().map(line => <Text key={line} style={type.body}>• {line}</Text>)}
    </View>
    {PREVIEW && !purchases.available ? <StatusText style={type.sub}>{PREVIEW_NOTE}</StatusText> : null}
    {away ? <View>
      <StatusText style={type.sub}>{STORE_AWAY}</StatusText>
      <Pressable accessibilityRole="button" onPress={() => { void loadPrices(); }} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={[type.button, { color: color.blue }]}>Try again</Text></Pressable>
    </View> : null}
    {newEvent ? <Text style={type.body}>A new event is a new full plan, paid once, with its own name and date. Everything you have ticked and added stays on this phone.</Text> : null}
    {newEvent && paidUnused > 0 ? <StatusText style={type.body}>You have already paid for this event. Starting it costs nothing more.</StatusText> : null}
    {loaded ? <View style={{ gap: space[2] }}>
      <Text style={type.subhead}>{locked ? 'Your wedding’s name' : 'Name this wedding (optional)'}</Text>
      <TypingBox accessibilityLabel="Name this wedding (optional)" placeholder="Our wedding" placeholderTextColor={color.midnightMuted} value={name} onChangeText={value => { setName(value); setMessage(''); }} maxLength={140} editable={!saving} style={[type.body, { borderWidth: 1, borderColor: color.rule, borderRadius: radius.md, padding: space[3] }]} />
      <Text style={type.sub}>{locked ? 'The name goes on your full plan and the printed packet. Change it any time.' : `The name goes on your full plan and the printed packet. Leave it empty and it is called “${defaultName || 'Our wedding'}”. You can change it any time, before or after you buy.`}</Text>
      {name.trim() ? <Pressable accessibilityRole="button" disabled={saving} onPress={() => { void saveName(); }} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={[type.button, { color: color.blue }]}>{locked ? 'Save the new name ›' : 'Save this name ›'}</Text></Pressable> : null}
    </View> : null}
    {message ? <StatusText style={type.sub}>{message}</StatusText> : null}
    {offers.map(id => { const offer = { price: products.find(p => p.id === id)?.price, paid: id === 'dw_new_event' && paidUnused > 0, preview: PREVIEW, away, usd: PRODUCTS[id].priceUsd }; const price = priceLine(offer); const compare = compareLine(id, offer); return <Pressable key={id} accessibilityRole="radio" aria-checked={selected === id} onPress={() => setSelected(id)}
      style={{ minHeight: 64, padding: space[3], borderRadius: radius.md, borderWidth: selected === id ? 2 : 1, borderColor: selected === id ? color.blue : color.rule, gap: space[1] }}>
      {OFFER_TAG[id] ? <Text style={[type.label, { color: color.blue }]}>{OFFER_TAG[id]}</Text> : null}
      <Text style={type.button}>{OFFER_NAME[id]}</Text>
      <Text style={type.sub}>{OFFER_DETAIL[id]}</Text>
      {price ? <Text style={[type.sub, { fontFamily: font.sansBold }]}>{price}</Text> : null}
      {compare ? <Text style={type.sub}>{compare}</Text> : null}
    </Pressable>; })}
    <Pressable accessibilityRole="button" accessibilityLabel={buyButtonLabel({ available: purchases.available && (!away || prepaid), preview: PREVIEW, selected, name: selected ? OFFER_NAME[selected] : '', price: products.find(p => p.id === selected)?.price, buying, storeName: Platform.OS === 'android' ? 'Google Play store' : 'App Store' })} accessibilityState={{ disabled: !canBuy }} disabled={!canBuy} onPress={() => { void transact(); }}
      style={{ minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space[4], paddingVertical: space[2], backgroundColor: color.blue, borderRadius: radius.md, opacity: canBuy ? 1 : 0.5 }}>
      <Text style={[type.button, { color: color.onBlue, textAlign: 'center' }]}>{keepArrow(buyButtonLabel({ available: purchases.available && (!away || prepaid), preview: PREVIEW, selected, name: selected ? OFFER_NAME[selected] : '', price: products.find(p => p.id === selected)?.price, buying, storeName: Platform.OS === 'android' ? 'Google Play store' : 'App Store' }))}</Text>
    </Pressable>
    {/* Any message about buying sits right under the button she tapped, never scrolled away. */}
    {error ? <Text accessibilityRole="alert" style={[type.body, { color: color.redPen }]}>{error}</Text> : null}
    {!PREVIEW ? <Pressable accessibilityRole="button" accessibilityState={{ disabled: saving || !loaded }} disabled={saving || !loaded} onPress={() => { void transact('restore'); }} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={[type.button, { color: color.blue }]}>I already bought this: restore it ›</Text></Pressable> : null}
    {reviewWindow && !locked ? (reviewExpanded ? <View style={{ gap: space[2] }}>
      <Text style={type.subhead}>App review code</Text>
      <TypingBox accessibilityLabel="App review code" placeholder="10 digits" placeholderTextColor={color.midnightMuted} keyboardType="number-pad" maxLength={10}
        clean={raw => raw.replace(/\D/g, '').slice(0, 10)} value={reviewCode} onChangeText={value => { setReviewCode(value); setReviewNote(''); }} editable={!saving}
        style={[type.body, { borderWidth: 1, borderColor: color.rule, borderRadius: radius.md, padding: space[3] }]} />
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: saving }} disabled={saving} onPress={() => { void transact('review'); }} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={[type.button, { color: color.blue }]}>{REVIEW_BUTTON} ›</Text>
      </Pressable>
      {reviewNote ? <Text accessibilityRole="alert" style={[type.body, { color: color.redPen }]}>{reviewNote}</Text> : null}
    </View> : <Pressable accessibilityRole="button" onPress={() => setReviewExpanded(true)} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={[type.sub, { color: color.midnightMuted }]}>{REVIEW_LINK}</Text>
    </Pressable>) : null}
    {webWindow && !locked ? (webExpanded ? <View style={{ gap: space[2] }}>
      <Text style={type.subhead}>Full plan code</Text>
      <TypingBox accessibilityLabel="Full plan code" placeholder="XXXXX-XXXXX" placeholderTextColor={color.midnightMuted} autoCapitalize="characters" autoCorrect={false} maxLength={11}
        clean={raw => showWebCode(raw)} value={webCode} onChangeText={value => { setWebCode(value); setWebNote(''); }} editable={!saving}
        style={[type.body, { borderWidth: 1, borderColor: color.rule, borderRadius: radius.md, padding: space[3] }]} />
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: saving || cleanWebCode(webCode).length !== 10 }} disabled={saving || cleanWebCode(webCode).length !== 10} onPress={() => { void transact('web'); }} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={[type.button, { color: color.blue }]}>{WEB_UNLOCK_BUTTON} ›</Text>
      </Pressable>
      {webNote ? <Text accessibilityRole="alert" style={[type.body, { color: color.redPen }]}>{webNote}</Text> : null}
    </View> : <Pressable accessibilityRole="button" onPress={() => setWebExpanded(true)} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={[type.sub, { color: color.midnightMuted }]}>{WEB_UNLOCK_LINK}</Text>
    </Pressable>) : null}
    <View style={{ flexDirection: stacked ? 'column' : 'row', gap: space[4] }}>
      <Pressable accessibilityRole="link" onPress={() => Linking.openURL('https://weddingplannerfree.com/terms')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={type.sub}>Terms</Text></Pressable>
      <Pressable accessibilityRole="link" onPress={() => Linking.openURL('https://weddingplannerfree.com/privacy')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={type.sub}>Privacy</Text></Pressable>
    </View>
  </PlannedScreen>;
}
