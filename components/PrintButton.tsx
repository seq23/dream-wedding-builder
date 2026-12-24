'use client';
export function PrintButton({ label = 'Print' }: { label?: string }) { return <button onClick={() => window.print()} className="rounded-full bg-charcoal px-6 py-3 font-bold text-linen">{label}</button>; }
