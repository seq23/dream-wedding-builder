# App Review notes (App Store Connect › App Review Information › Notes)

Paste the block below as it stands, with version 1.0.4. It describes the store build, which is the
build everyone gets. `test/storeFiles.unit.ts` checks that every screen name and button quoted in it is
in the app's code, so a renamed button turns the test red before it reaches a reviewer. Google Play's
reviewer access (the review code) is in `store/play-console-answers.md` › App access. Nothing here is
sent by an agent.

Before pasting (App Store Connect, done by the owner or coordinator, never an agent):
- **In-app purchases:** `dw_full_plan`, `dw_planner_printables`, `dw_printables_topup`, `dw_day_of_kit`,
  `dw_new_event`. Read each one's state in App Store Connect first; any that is not Approved is attached to
  version 1.0.4, or a reviewer cannot buy what the notes describe. US prices to set in the store (18 Dec 2026, the full plan at $9.99 for good): $9.99, $29.99,
  $19.99, $9.99, $9.99, the same as `src/billing/offers.ts`.
- **IAP review screenshots:** replace the review screenshot on all five IAPs with
  `store/app-store/iap-review/` (the ones in App Store Connect on 27 Nov show 'A second phone for your
  partner', which this build does not have). Which file goes on which product is `reviewShot` in
  `store/in-app-products.json`: `iap-a-first-purchase.png` on `dw_full_plan` and `dw_planner_printables`,
  `iap-b-owner-extras.png` on `dw_printables_topup` and `dw_day_of_kit`, `iap-c-new-event.png` on
  `dw_new_event`. All three are 1320 × 2868, from the store build on the iOS simulator with App Store prices.
  Taken on 1 Jan 2027 by the "iOS IAP review shots" workflow. Retake them when the buy screen's names or
  prices change: run "iOS store build" on main with simulator ticked, run "iOS IAP review shots", commit the
  three new `-offers` pictures under these names.
- **IAP names and descriptions:** with this version, set each IAP's en-US display name to `name` and its
  description to `appStore` in `store/in-app-products.json`. The names are the buy screen's own words, which
  changed on 1 Jan 2027, so Apple's purchase sheet shows the older names until they are set.
- **App Privacy:** add **Sensitive Info** to the label: not linked to you, not used for tracking, purposes
  App Functionality and Other Purposes (the tradition pick sent to the free AI model; the row is in
  `docs/app-privacy.md`, the same choice Play declares as Religious beliefs and Race and ethnicity).
- **Keywords:** replace them with the line under "Keywords" in `store/app-store-next-version.md`.
- **Build:** select the new build uploaded from main (its number is on line 1 of the task sheet), not build 12.
- **Screen recording:** before submitting, attach `review-recording.mp4` from the `iap-review-shots` artifact
  of an "iOS IAP review shots" run on a simulator build of the code being submitted (the one in App Store
  Connect shows builds 8 to 11, with the older purchase names). It is not stored in this repo. It ends at
  Apple's "Sign in to Apple Account" box, because nobody is signed in on the recording simulator.

---

1. SCREEN RECORDING
Attached in App Review Information. iOS Simulator, from launch: the free wedding description and dated plan, printing it, Payments (part of the Full plan), the Full plan screen and its buy button. It ends at Apple's "Sign in to Apple Account" box: the simulator has no account signed in. All options are In-App Purchases. No accounts or login, and nothing one user writes is shown to another, so there is no account deletion or blocking. Plan data is erased from More > "Delete my plan from this phone".

2. AI CONTENT AND REPORTING (Guideline 1.2)
AI writes two things: the wedding description ("Your wedding, described", after step 1) and the optional draft (Plan > "Add my guests, place and budget ›" > "Fill it in from a sentence (free AI)"). Both are marked as AI. "Report this answer" under each opens a pre-filled email to info@weddingplannerfree.com quoting the AI text; the app stores nothing. No email app: the address is shown. Both ask first: nothing goes to AI without a tick (step 1: "Yes, send my answers to the free AI model", under a note naming the providers). Unticked, fixed lists are used.

3. PURPOSE AND AUDIENCE
Dream Wedding turns a wedding date into a checklist with a real date on every task. The dated plan, their own tasks and a printable copy are free, with no account and no email. The audience is engaged couples planning their own wedding.

4. HOW TO USE IT (no login needed)
- First screen "What should your wedding feel like?": choose "I have an idea" or "I don’t know yet", then "Continue · step 1 of 4 ›". The app describes the wedding, then "Keep what you love", then "When is it?": pick any future date and tap "Continue · step 4 of 4 ›". To skip, tap "I already know what I want. Just give me my plan ›".
- Plan tab: the dated tasks ("Do these next"), ticks, "+ Add your own task", "Print or send my plan ›" (free PDF).
- Traditions tab: optional tradition packs; one free example task each.
- Paid content (one-time In-App Purchases, no subscription): More tab > "See the full plan ›" (also from the Payments tab). Choose "Full wedding plan" and tap "Get Full wedding plan · <price> ›". The Full plan unlocks the Payments tab, "Your wedding week ›", the hand-over packet, every tradition pack and reminders. "Full plan + printables" is the Full plan plus PDF and spreadsheet files and the Day-of kit, which open from More. Full plan owners are then offered "Printables kit" and "Wedding day-of kit".
- New event: More > "Start a new event ›" sells "Full plan for a new event", button "Start my new event ›".
- Sandbox: sign in with a sandbox Apple Account to buy. Restore: on the same screen, "I already bought this: restore it ›". It restores every purchase.

5. EXTERNAL SERVICES
- Apple In-App Purchase, managed through RevenueCat (anonymous IDs, diagnostics off).
- weddingplannerfree.com (our own site): verifies each purchase server-side with RevenueCat and then delivers the paid task list and files; hosts the privacy, terms and disclaimer pages.
- AI (section 2): free Google Gemini or OpenRouter models, called from our server; they may use the text to improve them (step 1 says so). Emails, phone numbers, street addresses and links are removed first. Three AI answers a day; the plan never needs AI.
- Picked photos are read for colors on the phone; none is uploaded.
- Reminders are local notifications. No sign-in, ads or analytics SDK.

6. REGIONS
Same in every region where it is offered. English only; amounts typed on the Payments tab are in US dollars. Store prices are set by Apple per storefront.

7. REGULATED INDUSTRY
Not regulated; no third-party protected material. The app gives general planning steps only and names no vendors, venues, brands or prices. Tradition packs are general information with a link to each public source, and say: "Customs differ by family, faith community and place; your officiant and families have the final word."

## Full plan code from the website (switched off until the owner turns it on)

The Full plan screen can show "Have a full plan code?" only while weddingplannerfree.com says the code screen is
on (`GET /api/web-unlock`). It accepts a 10-character code that a person who bought the printable full plan on
the website sees on their order page. The app sends only the typed code and RevenueCat's anonymous app user ID to
weddingplannerfree.com, which grants the same full_plan entitlement for that phone. The app never names a web
price, never links to the website to buy, and the in-app purchase stays on the same screen. Code:
`src/billing/webUnlock.ts`. Before switching it on, re-read the store rules (Claude Code prompt E).
