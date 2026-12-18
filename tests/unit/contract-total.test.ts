import { describe, expect, it } from 'vitest';
import { contractTotal } from '@/lib/contract-total';

describe('contract-true total', () => {
  it('adds service charge, tax on quote and service charge, and gratuity', () => {
    expect(contractTotal({ quote: 10000, serviceChargePct: 22, taxPct: 8, taxOnServiceCharge: true, gratuityPct: 0, otherFees: 0 }))
      .toEqual({ serviceCharge: 2200, tax: 976, gratuity: 0, otherFees: 0, total: 13176, addedShare: 31.76 });
  });
  it('can leave the service charge out of the taxed amount', () => {
    expect(contractTotal({ quote: 10000, serviceChargePct: 22, taxPct: 8, taxOnServiceCharge: false, gratuityPct: 5, otherFees: 100 })!.total).toBe(10000 + 2200 + 808 + 500 + 100);
  });
  it('rejects empty or impossible input', () => {
    expect(contractTotal({ quote: 0, serviceChargePct: 0, taxPct: 0, taxOnServiceCharge: false, gratuityPct: 0, otherFees: 0 })).toBeNull();
    expect(contractTotal({ quote: 100, serviceChargePct: 150, taxPct: 0, taxOnServiceCharge: false, gratuityPct: 0, otherFees: 0 })).toBeNull();
  });
});
