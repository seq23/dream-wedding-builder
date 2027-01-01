// The example wedding's payments: what SHE owes her own vendors. These are the only amounts a
// store picture may show (check-pictures.mjs refuses any other, so the app's own price cannot slip in).
export const EXAMPLE_PAYMENTS = [
  { id: 'own:1', payee: 'Caterer', detail: 'Second payment', cents: 185000, date: '2027-01-15', method: 'Bank transfer', ownDate: true },
  { id: 'own:2', payee: 'Photographer', detail: 'Booking balance', cents: 90000, date: '2027-01-22', method: 'Card', ownDate: true },
  { id: 'own:3', payee: 'Florist', detail: 'Deposit', cents: 45000, date: '2027-03-01', method: 'Card', ownDate: true },
  { id: 'own:4', payee: 'Venue', detail: 'Final balance', cents: 320000, date: '2027-10-09', method: 'Bank transfer', ownDate: true },
];
