import { describe, expect, it } from 'vitest';
import { datedFullPlan, paymentCalendar, type FullPlanList } from '@/lib/full-plan';

const list: FullPlanList = {
  windows: [{ id: 'a', label: 'Early' }, { id: 'b', label: 'Late' }],
  tasks: [
    { id: '1', window: 'a', text: 'Venue deposit', daysBefore: 300, owner: '', kind: 'payment' },
    { id: '2', window: 'a', text: 'Book photographer', daysBefore: 280, owner: '', kind: 'task' },
    { id: '3', window: 'b', text: 'Caterer final balance', daysBefore: 14, owner: '', kind: 'payment' },
    { id: '4', window: 'b', text: 'Florist balance', daysBefore: 10, owner: '', kind: 'payment' }
  ]
};

describe('payment calendar', () => {
  it('groups only payments, by month, in date order', () => {
    const months = paymentCalendar(datedFullPlan(list, '2027-10-02', '2026-12-18'));
    expect(months.map(m => m.month)).toEqual(['2026-12', '2027-09']);
    expect(months[0]!.label).toBe('December 2026');
    expect(months[0]!.payments.map(p => p.text)).toEqual(['Venue deposit']);
    expect(months[1]!.payments.map(p => p.text)).toEqual(['Caterer final balance', 'Florist balance']);
  });
  it('is empty with no wedding date', () => {
    expect(paymentCalendar(datedFullPlan(list, '', '2026-12-18'))).toEqual([]);
  });
});
