import { savedProgress } from '../../../src/savedProgress';
import { sharingDetails } from '../../../src/sharing/details';
import { SHARED_PAYMENTS_KEY } from '../../../src/sharing/active';
import { taskKey, toggleDone } from '@core/plan-progress';
import { activePlan, retryStart } from '../../../src/sharing/runtime';
import { useSharingRevision } from '../../../src/sharing/useSharing';
import type { SharedPlan } from '../../../src/sharing/session';
import { SharedNotices, TickedBy, useShare } from '../../../src/sharing/PartnerNotes';
import { useState, useCallback } from 'react';
import { Text, Pressable, View } from 'react-native';
import { TypingBox, flushFields, useTypedState } from '../../../src/TypingBox';
import { useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localToday, plainDate } from '@core/dated-plan';
import { partOfFullPlan } from '../../../src/build';
import { useFullPlanPrice } from '../../../src/useFullPlanPrice';
import { FULL_PLAN_TEASER } from '@core/full-plan-teaser';
import { datedFullPlan } from '@core/full-plan';
import { PlannedScreen, GoButton } from '../../../src/ui';
import { WeddingDatePicker } from '../../../src/WeddingDatePicker';
import { savedDate } from '../../../src/savedDate';
import { color, type, space, TITLE_MAX_SCALE } from '../../../src/theme';
import { keepArrow } from '../../../src/arrow';
import { boundedRead } from '../../../src/boundedRead';
import { refreshPaymentDraft, type PaymentDraft, amountCents, paymentRows, paymentSummary, paymentGroup, paymentsStore, validatePayment, SAMPLE_PAYMENTS, type Payment, type PaymentState } from '../../../src/payments';
const preview = process.env.EXPO_PUBLIC_DW_PREVIEW === '1';
const store = paymentsStore(AsyncStorage, preview ? 'dw.payments.preview.v1' : 'dw.payments.v1');
const money = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n/100);
export default function Payments() {
  const sharingRevision = useSharingRevision();
  const [shared, setShared] = useState<SharedPlan | null>(null);
  const [done,setDone] = useState<Record<string,string>>({});
  const share = useShare(done);
  const [date,setDate] = useState<string|null>(null);
  const [state,setState] = useState<PaymentState>({ own: [], edits: {} });
  const [ready,setReady] = useState(false); const [busy,setBusy] = useState(false);
  const [draft,setDraft,draftNow] = useTypedState<PaymentDraft>({ context: null, editing: null, amount: '' });
  const { editing, amount } = draft;
  const setEditing = (editing: Payment | null) => setDraft(current => ({ ...current, editing }));
  // Each key merges into the newest draft, so a late re-render never puts an older box's text back.
  const editWith = (patch: Partial<Payment>) => setDraft(current => current.editing ? { ...current, editing: { ...current.editing, ...patch } } : current);
  const setAmount = (amount: string) => setDraft(current => ({ ...current, amount }));
  const [error,setError] = useState('');
  const price = useFullPlanPrice();
  const owed = (cents: number) => cents ? money(cents) : 'amount not added yet';
  const [loadFailed,setLoadFailed] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    setReady(false); setLoadFailed(false); setError('');
    boundedRead(async () => {
      const [d,plan,progress] = await Promise.all([savedDate.read(),activePlan(),savedProgress.read()]);
      const s = plan
        ? await sharingDetails(AsyncStorage,SHARED_PAYMENTS_KEY,plan.event.id,()=>({own:[],edits:{}} as PaymentState)).read()
        : await store.read();
      return { d,plan,progress,s };
    }, undefined, retryStart).then(({d,plan,progress,s}) => {
      if (active) {
        setDraft(current => refreshPaymentDraft(current, plan ? `shared:${plan.event.id}` : 'local'));
        setShared(plan); setDate(d); setState(s); setDone(progress.done); setReady(true);
      }
    }).catch(() => {
      if (active) { setLoadFailed(true); setError('Could not load payments. Reopen this tab to try again.'); }
    });
    return () => { active = false; };
  },[sharingRevision]));
  // Purchase delivery remains closed. Preview data is isolated from real records.
  const rows = paymentRows(shared?.list ?? (preview ? SAMPLE_PAYMENTS : null), date ?? '', state.own, state.edits, !!shared || preview).map(row => { const task = shared?.list.tasks.find(t => row.id === `task:${t.id}`); return task ? { ...row, paidOn: done[taskKey(task.window,task.text)]?.slice(0,10) } : row; });
  const summary = paymentSummary(rows); const today = localToday();
  async function save(row: Payment) {
    setBusy(true); setError('');
    try { row = validatePayment(row); const next = row.id.startsWith('task:') ? { ...state, edits: { ...state.edits, [row.id]: row } } : { ...state, own: [...state.own.filter(r=>r.id!==row.id),row] };
      if (shared) await sharingDetails(AsyncStorage,SHARED_PAYMENTS_KEY,shared.event.id,()=>({own:[],edits:{}} as PaymentState)).save(next); else await store.save(next); setState(next); setEditing(null);
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not save. Try again.'); } finally {setBusy(false);}
  }
  async function complete(row: Payment) {
    if (!shared || !row.id.startsWith('task:')) return save({...row,paidOn:row.paidOn ? undefined : today});
    const task = shared.list.tasks.find(t => row.id === `task:${t.id}`);
    if (!task) return;
    setBusy(true);
    try { setDone((await savedProgress.update(p => toggleDone(p,taskKey(task.window,task.text),new Date().toISOString()))).done); }
    catch { setError('Could not save your payment tick. Try again.'); }
    finally { setBusy(false); }
  }
  function button(label:string, action:()=>void) { return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={action} style={{ minHeight:48, justifyContent:'center' }}><Text style={[type.button,{color:color.blue}]}>{keepArrow(label)}</Text></Pressable>; }
  function field(label:string, value:string, change:(s:string)=>void, money=false) { return <TypingBox key={`${editing?.id}:${label}`} accessibilityLabel={label} placeholder={label} value={value} onChangeText={change} keyboardType={money ? 'decimal-pad' : 'default'} inputMode={money ? 'decimal' : 'text'} style={[type.body,{borderWidth:1,borderColor:color.rule,padding:12,color:color.midnight}]} />; }
  const locked = datedFullPlan({ windows:[{id:'locked',label:'Payments'}], tasks:[FULL_PLAN_TEASER['12-plus'][1],FULL_PLAN_TEASER['3-months'][1]].map((t,i)=>({...t,id:String(i),window:'locked',owner:'',kind:'payment' as const})) },date ?? '',today).flatMap(s=>s.tasks);
  return <PlannedScreen route="/payments">
    {error ? <Text accessibilityRole="alert" style={[type.body,{color:color.redPen}]}>{error}</Text> : null}
    <SharedNotices share={share} />
    {loadFailed ? <GoButton href="/plan" label="Back to my plan ›" /> : !ready ? <Text style={type.body}>Loading payments…</Text> : !date ? <GoButton href="/welcome" label="Set your wedding date ›" /> : !preview && !shared ? <>
      <Text style={type.title} maxFontSizeMultiplier={TITLE_MAX_SCALE}>Your payment schedule</Text><Text style={type.body}>Know what is due to each vendor before its date passes: every payment with its date, your own payments, and a running total still owed. {partOfFullPlan(price)}.</Text>
      {locked.map(r=><Text key={r.id} style={type.body}>🔒 {r.text} · {r.overdue ? 'Do now' : plainDate(r.date)}</Text>)}
      <GoButton href="/more/full-plan" label="See the full plan ›" />
    </> : <>
      {shared ? <Text style={type.sub}>Payment amounts saved on this phone</Text> : <Text style={type.body}>Sample of a paid screen. Payments are {partOfFullPlan(price, 'part')}. The two vendors below are made up so you can try it.</Text>}
      {!shared ? <GoButton href="/more/full-plan" label="See the full plan ›" /> : null}
      <Text style={type.title} maxFontSizeMultiplier={TITLE_MAX_SCALE}>{summary.count === 1 ? '1 payment left' : `${summary.count} payments left`}{summary.total ? ` · ${money(summary.left)}` : ''}</Text>
      {summary.total ? <Text style={type.body}>Total agreed {money(summary.total)} · Paid so far {money(summary.paid)}</Text> : <Text style={type.sub}>Tap a payment to add its amount and see the total still owed.</Text>}
      {['Past due','Due in the next 30 days','Later','Paid'].map(group=> { const items=rows.filter(r=>paymentGroup(r,today)===group); return items.length ? <View key={group} style={{gap:space[2]}}><Text style={type.section}>{group}{items.some(r=>r.cents) ? ` · ${money(items.reduce((n,r)=>n+r.cents,0))}` : ''}</Text>{items.map(r=><View key={r.id} style={{borderBottomWidth:1,borderColor:color.rule,paddingVertical:8}}>
        {button(`${r.payee} · ${owed(r.cents)} ✎`,()=>{setEditing(r);setAmount((r.cents/100).toFixed(2));})}
        <Text style={type.sub}>{r.detail} · {plainDate(r.date)} · {r.method || 'how it is paid: not added yet'}</Text>
        {r.paidOn ? <Text style={type.sub}>Paid {plainDate(r.paidOn)}</Text> : null}
        {(task => task ? <TickedBy share={share} id={taskKey(task.window, task.text)} done={!!r.paidOn} /> : null)(shared?.list.tasks.find(t => r.id === `task:${t.id}`))}
        {button(r.paidOn ? 'Undo paid' : 'Mark paid',()=>{void complete(r);})}
      </View>)}</View> : null; })}
      {button('+ Add a payment',()=>{setEditing({id:`own:${Date.now()}`,payee:'',detail:'',date,cents:0,method:''});setAmount('');})}
      {editing ? <View style={{gap:12}}><Text style={type.section}>Payment details</Text>
        {field('Who is paid',editing.payee,payee=>editWith({payee}))}
        {!editing.id.startsWith('task:') ? field('What the payment is for',editing.detail,detail=>editWith({detail})) : null}
        {field('Amount in USD',amount,setAmount,true)}
        <WeddingDatePicker label="Payment due date" value={editing.date} onChange={v=>setEditing({...editing,date:v,ownDate:true})} />
        {field('How it is paid',editing.method,method=>editWith({method}))}
        {button('Save payment',()=>{void flushFields().then(()=>{const now=draftNow(); if(!now.editing) return; try {void save({...now.editing,cents:amountCents(now.amount)});} catch(e) {setError((e as Error).message);}});})}
        {button('Cancel',()=>setEditing(null))}
      </View> : null}
    </>}
  </PlannedScreen>;
}
