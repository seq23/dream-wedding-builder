'use client';
import { useEffect, useState } from 'react';
import { goPath, listedStores } from '@/lib/app-stores';

// Web purchase -> full plan in the app (Phase 8, lib/web-unlock.ts). Shows the buyer's app code from the signed link the
// page already holds. Renders nothing while the switch is off (the server answers 404) or for a product that does not
// include the full plan. This is on the website only: the app itself never links to or prices a web purchase.
export function AppCodeOffer({ token }: { token: string }) {
  const [code, setCode] = useState<{ code: string; max_devices: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/web-unlock/code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }), cache: 'no-store' })
      .then(async res => { const data = res.ok ? await res.json().catch(() => null) : null; if (!cancelled && typeof data?.code === 'string') setCode(data); })
      .catch(() => { /* no code shown; the page still works */ });
    return () => { cancelled = true; };
  }, [token]);
  return code ? <AppCodeCard code={code.code} maxDevices={code.max_devices} /> : null;
}

export function AppCodeCard({ code, maxDevices }: { code: string; maxDevices: number }) {
  return <div data-testid="app-code" className="no-print mt-6 rounded-2xl border border-charcoal/15 bg-ivory p-4">
    <p className="font-bold">Use your full plan in the Dream Wedding Builder app too</p>
    <p className="flex flex-wrap items-center gap-x-5 text-sm font-bold">Get the app: {listedStores().map(store => <a key={store.id} href={goPath(store.id)} className="inline-flex min-h-11 items-center underline underline-offset-4">{store.label} ›</a>)}</p>
    <p className="mt-2 text-sm leading-6 text-charcoal/70">In the app, open More, then Full plan, tap “Have a full plan code?” and type this code. It works on up to {maxDevices} phones.</p>
    <p data-testid="app-code-value" className="mt-3 font-mono text-2xl tracking-[.2em]">{code}</p>
  </div>;
}
