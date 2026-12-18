// Phase 6 (18 Dec 2026): the contract-true total of a vendor quote. A quote's headline
// price is rarely what is paid: a service charge, tax (sometimes charged on the service
// charge too) and a gratuity line are added on top. Planning arithmetic only; the
// contract and the vendor's invoice decide the real amount.
export interface ContractInput {
  quote: number;
  serviceChargePct: number;
  taxPct: number;
  /** Whether tax is also charged on the service charge (it is in some places and contracts). */
  taxOnServiceCharge: boolean;
  gratuityPct: number;
  otherFees: number;
}
export interface ContractTotal { serviceCharge: number; tax: number; gratuity: number; otherFees: number; total: number; addedShare: number }

const money = (n: number) => Math.round(n * 100) / 100;
const ok = (n: number, max: number) => Number.isFinite(n) && n >= 0 && n <= max;

export function contractTotal(input: ContractInput): ContractTotal | null {
  const { quote, serviceChargePct, taxPct, taxOnServiceCharge, gratuityPct, otherFees } = input;
  if (!ok(quote, 10_000_000) || quote === 0 || !ok(serviceChargePct, 100) || !ok(taxPct, 100) || !ok(gratuityPct, 100) || !ok(otherFees, 10_000_000)) return null;
  const serviceCharge = money(quote * serviceChargePct / 100);
  const tax = money((quote + otherFees + (taxOnServiceCharge ? serviceCharge : 0)) * taxPct / 100);
  const gratuity = money(quote * gratuityPct / 100);
  const total = money(quote + serviceCharge + tax + gratuity + otherFees);
  return { serviceCharge, tax, gratuity, otherFees: money(otherFees), total, addedShare: money((total - quote) / quote * 100) };
}
