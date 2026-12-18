# Web purchase unlocks the full plan in the app (Phase 8)

Switched off. Nothing changes for anyone until the owner sets the secrets below.

## What it does

- A web buyer of the Wedding Checklist PDF or the Operations Suite (`FULL_PLAN_PRODUCT_IDS`) sees one app code, `XXXXX-XXXXX`, on the order page and on the dated-plan page (`/full-plan`, which the order email links to). Both pages already hold the signed link from the order, so nothing new is emailed.
- In the app, More > Full plan > "Have a full plan code?" takes the code. The app sends only the code and RevenueCat's anonymous purchase ID to `POST /api/web-unlock`.
- The server checks the code, checks that the web purchase is still ACTIVE in `entitlements`, takes a device slot (3 phones per purchase), and asks RevenueCat to grant this phone the `full_plan` entitlement for 1825 days (`WEB_UNLOCK_GRANT_DAYS`).
- The content door (`/api/app-unlock`, lib/app-unlock.ts) then delivers the full plan, as it does for an in-app buyer, only while a live `web_unlock_device` row exists, the web purchase is not refunded and RevenueCat still shows the granted entitlement. A refund closes the door at once. The grant stays in RevenueCat until it ends, but the app unlocks nothing the door does not confirm. A refund does not revoke the RevenueCat grant or delete the device rows (both stay as a record); the door's ACTIVE check is what shuts it. The app keeps its own record that the event was unlocked, so after a refund the phone can still read as unlocked while the door sends no new paid content. If that matters, revoke the grant by hand in the RevenueCat dashboard.
- A failed or slow grant is undone only when it may have gone through (timeout, network error, 5xx) and the phone held no full_plan before, so a retry never takes away an earlier web grant or a Play review grant.
- It never unlocks printables or the day-of kit, and never mints an extra event.

Code: lib/web-unlock.ts, app/api/web-unlock/route.ts, app/api/web-unlock/code/route.ts, components/AppCodeOffer.tsx, migrations/0018_web_unlock.sql. Tests: tests/unit/web-unlock.test.ts.

## Store rules (check before switching on)

- Apple App Review Guideline 3.1.3(b) (Multiplatform Services) lets an app unlock content bought on its own website if the same content is also sold as an in-app purchase. The app sells `dw_full_plan` in the app. The app's unlock screen only takes a code: it does not link to the website, name a web price or tell people to buy on the web (3.1.1 and 3.1.3).
- Google Play's payments policy allows access to content bought outside the app, with the same no-steering limits for the app itself.
- The website may say the code works in the app; that is on the website, not in the app.
- These are the owner's call. Re-read both pages on the day you switch it on, because store rules change.

## Switch on (owner only, after reading the rules above)

1. `npx wrangler d1 execute dream-wedding-builder --remote --file=migrations/0018_web_unlock.sql` (additive, safe to re-run).
2. `npx wrangler secret put WEB_UNLOCK_SECRET`: 32 or more random characters, also saved in the vault. Changing it later changes every purchase's code: the order and plan pages then show the new code and store its hash, and old codes stop working. Phones already unlocked keep working until their next check, then need the new code. So keep it.
3. `npx wrangler secret put WEB_TO_APP_UNLOCK_ENABLED` and type `true`.
4. Optional: `WEB_UNLOCK_MAX_DEVICES` (1 to 10, default 3) and `WEB_UNLOCK_GRANT_DAYS` (1 to 3650, default 1825).
5. Needs what the Play review code already needs: `REVENUECAT_SECRET` as a v2 key with Customer information: Read & write, and `APP_PURCHASES_ENABLED=true`.
6. Ship the app build with the unlock screen (Phase 9). Until that build is live, the code shows on the website but nobody can type it in the app, so switch on after the build is approved.

Unverified: RevenueCat's longest allowed `expires_at` for `grant_entitlement`. If RevenueCat refuses 1825 days, the redeem answers 503 with `WEB_UNLOCK_RC_UNAVAILABLE` in the log; lower `WEB_UNLOCK_GRANT_DAYS` and try a test code again.

## Switch off

`npx wrangler secret delete WEB_TO_APP_UNLOCK_ENABLED`. Codes stop showing, redeem answers 404, and phones already unlocked stop getting the full plan from the door on their next check.

## Named stops (Workers logs)

WEB_UNLOCK_CODE_WRONG, WEB_UNLOCK_PURCHASE_INACTIVE, WEB_UNLOCK_DEVICE_CAP, WEB_UNLOCK_ID_UNKNOWN, WEB_UNLOCK_RC_UNAVAILABLE, WEB_UNLOCK_RC_KEY_READONLY, WEB_UNLOCK_IP_DAILY_CAP, WEB_UNLOCK_DAILY_CAP, WEB_UNLOCK_DB_UNAVAILABLE, WEB_UNLOCK_DOOR_UNAVAILABLE, WEB_UNLOCK_SIGNING_SECRET_MISSING.
