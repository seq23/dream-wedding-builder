'use client';

import { useState } from 'react';
import { contractTotal } from '@/lib/contract-total';

const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

// Phase 6 fee check: a quote in, the total with service charge, tax and gratuity out.
export function ContractTotalCalculator() {
  const [v, setV] = useState({ quote: '10000', service: '22', tax: '8', grat: '0', other: '0' });
  const [taxOnService, setTaxOnService] = useState(true);
  const num = (s: string) => Number(s || 0);
  const result = contractTotal({ quote: num(v.quote), serviceChargePct: num(v.service), taxPct: num(v.tax), taxOnServiceCharge: taxOnService, gratuityPct: num(v.grat), otherFees: num(v.other) });
  const set = (key: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [key]: e.target.value.replace(/[^0-9.]/g, '') });
  const field = 'mt-2 w-full rounded-xl border border-charcoal/20 bg-white p-3 text-lg';
  return <section className="rounded-[12px] bg-white p-7 md:p-9" data-testid="contract-total-calculator">
    <h2 className="font-serif text-4xl">Check a quote’s real total</h2>
    <p className="mt-3 leading-7 text-charcoal/70">Type the numbers from a vendor’s quote. Leave a box at 0 if the quote does not charge it.</p>
    <div className="mt-5 grid gap-4 md:grid-cols-3">
      <label className="text-sm font-bold">Quoted price ($)<input inputMode="decimal" className={field} value={v.quote} onChange={set('quote')} data-testid="contract-quote" /></label>
      <label className="text-sm font-bold">Service charge (%)<input inputMode="decimal" className={field} value={v.service} onChange={set('service')} data-testid="contract-service" /></label>
      <label className="text-sm font-bold">Sales tax (%)<input inputMode="decimal" className={field} value={v.tax} onChange={set('tax')} data-testid="contract-tax" /></label>
      <label className="text-sm font-bold">Gratuity in the contract (%)<input inputMode="decimal" className={field} value={v.grat} onChange={set('grat')} /></label>
      <label className="text-sm font-bold">Other fees ($), e.g. delivery or cake cutting<input inputMode="decimal" className={field} value={v.other} onChange={set('other')} /></label>
      <label className="flex items-center gap-3 self-end pb-3 text-sm font-bold"><input type="checkbox" checked={taxOnService} onChange={(e) => setTaxOnService(e.target.checked)} /> Tax is also charged on the service charge</label>
    </div>
    {result ? <div className="mt-6 rounded-2xl bg-linen p-5" data-testid="contract-total-result">
      <p className="font-serif text-3xl">{usd(result.total)}</p>
      <p className="mt-1 text-sm leading-6 text-charcoal/75">That is {result.addedShare}% more than the quoted price: service charge {usd(result.serviceCharge)}, tax {usd(result.tax)}, gratuity {usd(result.gratuity)}, other fees {usd(result.otherFees)}.</p>
    </div> : <p className="mt-6 text-charcoal/70">Enter a quoted price above 0.</p>}
    <p className="mt-4 text-xs leading-6 text-midnight-muted">Planning arithmetic, not legal or tax advice. Your contract and the vendor’s invoice set the real amount.</p>
  </section>;
}
