# After-the-wedding closeout email (Phase 7)

Built 18 Dec 2026 and **switched off**. Nothing is stored and nothing is sent until the Worker has
`CLOSEOUT_EMAIL_ENABLED=true` (exactly `true`).

## How it works once switched on
1. On the order page (`components/OrderStatus.tsx`), a paid buyer sees "After the wedding": a date box and a tick box.
   `app/api/order-status` only returns `closeout_token` (which shows the form) while the flag is `true`.
2. `POST /api/closeout-reminder` (`lib/closeout-request.ts`) checks the signed order link and that the purchase is
   still ACTIVE, then stores one row in `closeout_reminders` (migration `0017_closeout_reminders.sql`). The address is
   the one on the order, never typed in the form.
3. The hourly Worker run (`lib/nurture.ts`, `runNurture`) sends the one email (kind `closeout`) from 3 to 30 days after
   the wedding date, only while the address still has a live (not refunded) purchase, never to an opted-out address, never twice, and
   only when the 3-day spacing and the daily ceiling allow it.
4. While the $9 Closeout Kit is off sale the email names no price and links the free
   `/name-change-after-marriage` guide. Once the kit's `on_sale` is `true`, the email adds one button for it.

## To switch it on (owner's yes first)
```
npx wrangler d1 execute dream-wedding-builder --remote --file=migrations/0017_closeout_reminders.sql
npx wrangler secret put CLOSEOUT_EMAIL_ENABLED   # type: true
```
To switch it off again, delete the secret or set it to `false`. Stored requests are kept and simply not sent. The hourly cron deletes any request about a month after its wedding date, sent or not, whether the switch is on or off (the privacy page says so).
