import { sharingDetails } from '../../../src/sharing/details';
import { SHARED_WEEK_KEY, SHARED_PAYMENTS_KEY } from '../../../src/sharing/active';
import type { PaymentState } from '../../../src/payments';
import { taskKey } from '@core/plan-progress';
import { retryStart, activePlan } from '../../../src/sharing/runtime';
import { useSharingRevision } from '../../../src/sharing/useSharing';
import type { SharedPlan } from '../../../src/sharing/session';
import { useCallback, useRef, useState } from 'react';
import { Text, Pressable, View } from 'react-native';
import { TypingBox, flushFields, useTypedState } from '../../../src/TypingBox';
import { useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SharedNotices, TickedBy, useShare } from '../../../src/sharing/PartnerNotes';
import { emptyProgress, toggleDone, type PlanProgress } from '@core/plan-progress';
import { PlannedScreen, GoButton } from '../../../src/ui';
import { savedDate } from '../../../src/savedDate';
import { savedProgress } from '../../../src/savedProgress';
import { hasFullPlan } from '../../../src/localReminders';
import { paymentRows, paymentsStore, SAMPLE_PAYMENTS, type Payment } from '../../../src/payments';
import { weekTasks, weekEnvelopes, weekStore, withWho, type WeekDetails, type Contact } from '../../../src/weddingWeek';
import { color, type } from '../../../src/theme';
import { keepArrow } from '../../../src/arrow';
import { plainDate } from '@core/dated-plan';
import { partOfFullPlan } from '../../../src/build';
import { useFullPlanPrice } from '../../../src/useFullPlanPrice';
import { boundedRead } from '../../../src/boundedRead';
const preview = process.env.EXPO_PUBLIC_DW_PREVIEW === '1';
const store = weekStore(AsyncStorage,preview);
export default function WeddingWeek() {
  const sharingRevision = useSharingRevision();
  const [shared, setShared] = useState<SharedPlan | null>(null);
  const [date,setDate] = useState(''); const [progress,setProgress] = useState<PlanProgress>(emptyProgress);
  const share = useShare(progress);
  const [details,setDetails] = useState<WeekDetails>({who:{},contacts:[]});
  const [payments,setPayments] = useState<Payment[]>([]); const [allowed,setAllowed] = useState(false);
  const [ready,setReady] = useState(false); const [busy,setBusy] = useState(false); const [error,setError] = useState('');
  const price = useFullPlanPrice();
  const [contact,setContact,contactNow] = useTypedState<Contact|null>(null); const [who,setWho] = useState<Record<string,string>>({});
  // Names save as she types (and when she leaves), never one button per box.
  const latest = useRef<{ details: WeekDetails; who: Record<string,string>; shared: SharedPlan | null; dirty: boolean }>({ details: { who: {}, contacts: [] }, who: {}, shared: null, dirty: false });
  latest.current = { ...latest.current, details, who, shared };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  async function flushWho() {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const now = latest.current;
    if (!now.dirty) return;
    latest.current.dirty = false;
    const next = withWho(now.details, now.who);
    try { if (now.shared) await sharingDetails(AsyncStorage,SHARED_WEEK_KEY,now.shared.event.id,()=>({who:{},contacts:[]} as WeekDetails)).save(next); else await store.save(next); setDetails(next); }
    catch { setError('Could not save the names. Try again.'); }
  }
  function typeWho(key: string, value: string) {
    setWho(old => ({ ...old, [key]: value }));
    // Kept at once too, so a save straight after a flush reads the newest name, not the last render's.
    latest.current = { ...latest.current, who: { ...latest.current.who, [key]: value }, dirty: true };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flushWho(); }, 600);
  }
  useFocusEffect(useCallback(() => { let active=true;
    boundedRead(() => Promise.all([savedDate.read(),savedProgress.read(),store.read(),activePlan(),paymentsStore(AsyncStorage,preview ? 'dw.payments.preview.v1':'dw.payments.v1').read()]).then(async ([d,p,s,paid,m])=> { if(paid) { s = await sharingDetails(AsyncStorage,SHARED_WEEK_KEY,paid.event.id,()=>({who:{},contacts:[]} as WeekDetails)).read(); m = await sharingDetails(AsyncStorage,SHARED_PAYMENTS_KEY,paid.event.id,()=>({own:[],edits:{}} as PaymentState)).read(); } return [d,p,s,paid,m] as const; }), undefined, retryStart).then(([d,p,s,paid,m])=>{if(active){setDate(d??'');setProgress(p);setDetails(s);setWho(s.who);setShared(paid);setAllowed(!!paid);setPayments(paymentRows(paid?.list ?? (preview?SAMPLE_PAYMENTS:null),d??'',m.own,m.edits,!!paid||preview).map(row=>{const t=paid?.list.tasks.find(t=>row.id===`task:${t.id}`);return t?{...row,paidOn:p.done[taskKey(t.window,t.text)]?.slice(0,10)}:row;}));setReady(true);}}).catch(()=>{if(active)setError('Could not open your wedding week. Reopen to try again.');});
    return ()=>{active=false; void flushWho();}; },[sharingRevision]));
  async function save(next: WeekDetails) { setBusy(true); try {if(shared) await sharingDetails(AsyncStorage,SHARED_WEEK_KEY,shared.event.id,()=>({who:{},contacts:[]} as WeekDetails)).save(next); else await store.save(next);setDetails(next);setContact(null);setError('');} catch {setError('Could not save. Try again.');} finally {setBusy(false);} }
  async function tick(key:string) {setBusy(true);try {setProgress(await savedProgress.update(p=>toggleDone(p,key,new Date().toISOString())));}catch{setError('Could not save your tick. Try again.');}finally{setBusy(false);}}
  const button=(label:string,action:()=>void)=><Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={action} style={{minHeight:48,justifyContent:'center'}}><Text style={[type.button,{color:color.blue}]}>{keepArrow(label)}</Text></Pressable>;
  const field=(label:string,value:string,change:(v:string)=>void)=><View><Text style={type.sub}>{label}</Text><TypingBox accessibilityLabel={label} value={value} onChangeText={change} editable={!busy} maxLength={140} style={[type.body,{borderWidth:1,borderColor:color.rule,padding:12}]} /></View>;
  const tasks=weekTasks(shared?.list ?? (preview?SAMPLE_PAYMENTS:null),date,progress,allowed||preview);
  return <PlannedScreen route="/plan/wedding-week">
    {error?<Text accessibilityRole="alert" style={[type.body,{color:color.redPen}]}>{error}</Text>:null}
    <SharedNotices share={share} />
    {!ready?(error?null:<Text style={type.body}>Opening your wedding week…</Text>):!date?<GoButton href="/welcome" label="Set your wedding date ›" />:!allowed&&!preview?<><Text style={type.body}>Walk into your wedding week with your final days, who to call and the payment envelopes on one sheet. {partOfFullPlan(price)}.</Text><GoButton href="/more/full-plan" label="See the full plan ›" /></>:<>
      {!shared?<><Text style={type.body}>Sample of a paid screen. Your wedding week is {partOfFullPlan(price, 'part')}. The tasks below are made up so you can try it.</Text><GoButton href="/more/full-plan" label="See the full plan ›" /></>:null}
      {Array.from({length:8},(_,i)=>7-i).filter(day=>tasks.some(t=>t.daysBefore===day)).map(day=><View key={day}><Text style={type.section}>{day===0?'Wedding day':day===1?'1 day before':`${day} days before`}</Text>{tasks.filter(t=>t.daysBefore===day).map(t=><View key={t.key}>
        <Pressable accessibilityRole="checkbox" aria-checked={!!t.doneAt} aria-disabled={busy} disabled={busy} onPress={()=>void tick(t.key)} style={{minHeight:48}}><Text style={type.body}>{t.doneAt?'✓':'○'} {t.text}</Text></Pressable>
        <TickedBy share={share} id={t.key} done={!!t.doneAt} />
        <Text style={type.sub}>{t.date ? plainDate(t.date) : ''} · Suggested owner: {t.owner || 'you choose'}</Text>
        {field('Who',who[t.key]??details.who[t.key]??'',v=>typeWho(t.key,v))}
      </View>)}</View>)}
      <Text style={type.section}>Who to call</Text>
      {details.contacts.map(c=><View key={c.id}><Text style={type.body}>{c.name} · {c.phone}</Text><Text style={type.sub}>Arrival: {c.arrival} · If late: {c.caller}</Text>{button('Edit contact',()=>setContact(c))}{button('Remove contact',()=>void save({...details,contacts:details.contacts.filter(x=>x.id!==c.id)}))}</View>)}
      {button('+ Add a contact',()=>setContact({id:String(Date.now()),name:'',phone:'',arrival:'',caller:''}))}
      {contact?<View>{(['name','phone','arrival','caller'] as const).map((key,i)=><View key={`${contact.id}:${key}`}>{field(['Vendor name','Phone','Arrival time','Who calls if late'][i],contact[key],v=>setContact(c=>c?{...c,[key]:v}:c))}</View>)}{button('Save contact',()=>{void flushFields().then(()=>{const typed=contactNow(); if(!typed) return; if(!typed.name.trim()){setError('Add a vendor name.');return;}void save({...details,contacts:[...details.contacts.filter(c=>c.id!==typed.id),typed]});});})}{button('Cancel',()=>setContact(null))}</View>:null}
      <Text style={type.section}>Envelopes</Text>
      {weekEnvelopes(payments,date,allowed||preview).map(p=><Text key={p.id} style={type.body}>{p.payee} · {p.cents ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(p.cents/100) : 'amount not added yet'} · {plainDate(p.date)} · {p.paidOn?'Paid':'Not paid yet'}</Text>)}
      <GoButton href="/payments" label="Edit payments ›" />
    </>}
  </PlannedScreen>;
}
