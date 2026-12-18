'use client';

import { useState } from 'react';
import { alcoholEstimate } from '@/lib/alcohol-estimate';

// The published rule of thumb from The Knot's bar guide (updated 30 Sep 2025):
// one drink per guest per hour, split 50% liquor, 25% beer, 25% wine. Planning
// estimates only; the page states the source and the boundary.
export function AlcoholCalculator() {
  const [guests, setGuests] = useState('100');
  const [hours, setHours] = useState('5');
  const [toast, setToast] = useState(true);
  const result = alcoholEstimate(Number(guests), Number(hours), toast);
  const field = 'mt-2 w-full rounded-xl border border-charcoal/20 bg-white p-3 text-lg';
  return <section className="rounded-[12px] bg-white p-7 md:p-9" data-testid="alcohol-calculator">
    <h2 className="font-serif text-4xl">Work out your bar</h2>
    <div className="mt-5 grid gap-4 md:grid-cols-3">
      <label className="text-sm font-bold">Drinking guests<input inputMode="numeric" className={field} value={guests} onChange={(e) => setGuests(e.target.value.replace(/[^0-9]/g, ''))} data-testid="alcohol-guests" /></label>
      <label className="text-sm font-bold">Hours of bar service<input inputMode="numeric" className={field} value={hours} onChange={(e) => setHours(e.target.value.replace(/[^0-9]/g, ''))} data-testid="alcohol-hours" /></label>
      <label className="flex items-center gap-3 self-end pb-3 text-sm font-bold"><input type="checkbox" checked={toast} onChange={(e) => setToast(e.target.checked)} /> Champagne toast</label>
    </div>
    {result ? <ul className="mt-6 grid gap-3 md:grid-cols-2" data-testid="alcohol-result">
      <li className="rounded-2xl bg-linen p-4 leading-7"><strong>{result.drinks}</strong> drinks in total</li>
      <li className="rounded-2xl bg-linen p-4 leading-7"><strong>{result.wineBottles}</strong> bottles of wine (750ml)</li>
      <li className="rounded-2xl bg-linen p-4 leading-7"><strong>{result.beers}</strong> beers</li>
      <li className="rounded-2xl bg-linen p-4 leading-7"><strong>{result.liquorBottles}</strong> bottles of liquor (750ml)</li>
      {result.champagneBottles > 0 && <li className="rounded-2xl bg-linen p-4 leading-7"><strong>{result.champagneBottles}</strong> bottles of champagne for the toast (750ml)</li>}
    </ul> : <p className="mt-6 text-charcoal/70">Enter a guest count and the hours of bar service.</p>}
    <p className="mt-4 text-xs leading-6 text-midnight-muted">Planning estimates only, using The Knot&rsquo;s rule of thumb. Adjust the mix for your guests.</p>
  </section>;
}
