# App Store listing: the text for the 1.0 resubmission

**Status: 1.0.1, STORE TEXT AND SHOTS REWRITTEN FOR SEARCH (11 Dec 2026).** 1.0 has been on the App Store since 9 Dec 2026
(build 16). 1.0.1 carries the new name, subtitle and keywords below (Apple changes those only with a new version) and the
reordered shots; the promotional text and the Google Play listing (title, short text, description, 8 shots) were changed
on 11 Dec 2026 and read back. English only: the app ships no other language.

**23 Dec 2026: 1.0.3 carries them.** No app code changed since build 18; the build exists because Apple takes new keywords, description and screenshots only with a new version. What's New is in `store/app-store-release-notes.json`, the pictures are `store/app-store/dream-wedding-01.png` to `10.png`.

**18 Dec 2026: tradition wording added (text only, no app change).** The promotional text goes live on iOS now (no new version
needed). The first description paragraph and the keywords (Hindu, Jewish, Catholic, nikah, Muslim, Mexican, Chinese replace
schedule, day of, payments, small, courthouse and seating) ship with 1.0.3 (1.0.2 was in review when they were written).
No search-score data exists for the new keywords (the 11 Dec scoring covered the old list); they follow the seven pack names.
The app dates tradition steps in its plan windows (a year out to wedding week); the text never says day-by-day or multi-day in the app.

## Why the first lines changed

AI answers to "best wedding planner app" and similar questions are built mostly from
`apps.apple.com` listings (growth research, 21 Nov 2026). The first paragraph now answers the
buyer's three questions in plain words an answer engine can quote: what it does (a wedding
checklist dated to your day), who it is for (couples planning their own wedding without a paid
planner) and the price model (free, no account; the full plan is one payment per wedding, never a
subscription). No dollar amount is written, so the text stays true when the store price changes
(the planned rise to $19.99 at about 20 ratings is her call, made in the store).

## Every promise, and where it is built (ship-ready check 13)

| Line | Built in |
|---|---|
| Checklist dated to your day, now / next / catch up | `app/(tabs)/plan/index.tsx` (`planBlocks`, `catchUpRows` in `src/planTasks.ts`) |
| No account, no email; no vendor ads; we never sell your plan | `src/firstScreen.ts` `NO_ACCOUNT_LINE`; `docs/app-privacy.md` |
| One payment per wedding, never a subscription | `src/billing` (one-time products only; `dw_new_event` for a new wedding) |
| Free copy of your dated tasks to print or send | `app/(tabs)/more/packet.tsx` |
| One example task for each tradition free; the steps for your traditions, each with its source, in the full plan | `src/traditionPacks.ts` (`TRADITION_PREVIEWS` one `example` per pack; `parseTraditionPack` refuses a task with no https `source`; `addTraditionExample`); `app/(tabs)/traditions/index.tsx` (a full-plan buyer sees every task of the pack with its own "Read the source"), held by `test/traditionSources.unit.ts` |
| Full-plan list (payments, wedding week, packet, all tasks, reminders, traditions) | `src/billing/offers.ts` `fullPlanSummary`; `app/(tabs)/payments`, `app/(tabs)/plan/wedding-week.tsx`, `app/reminders.tsx`, `src/traditionPacks.ts` (the seven names) |
| Planner + Printables and Day-of kit lines | `store/paid-files.json` `storeText`, held to the private files by `test/promises.unit.ts` |
| Photos never leave the phone; only their colors are used | `src/journey.ts` (`SentPhoto` holds loves and colors only); `app/feel.tsx` "Photos stay on your phone; only their colors are used." |
| Nothing goes to the AI without the tick; without it, fixed lists | `app/feel.tsx` consent tick ("Yes, send my answers to the free AI model"); `src/journey.ts` `consent` |
| AI planner, three answers a day, then fixed lists | `/lib/wedding-read.ts` `ANSWERS_PER_VISITOR_PER_DAY = 3` |

The partner-on-a-second-phone line stays out: store builds have sharing switched off
(`src/sharingSwitch.ts`). Bring it back only in the version whose store build sets
`EXPO_PUBLIC_DW_SHARING=1` (its deadline is in the spry brain, 28 Feb 2027).

## Name (≤ 30)

Dream Wedding: Checklist

## Subtitle (≤ 30)

Planner & budget tracker

The name was "Dream Wedding Builder" and the subtitle "Ideas, planner & checklist" (read from App Store Connect
11 Dec 2026). "Dream Wedding" alone is also a bridal makeover game with 117,000 ratings, and no couple searches
"builder"; "wedding checklist", "wedding planner" and "wedding budget tracker" are what they type (the brand name
stays Dream Wedding, per the Dream Wedding brain's Voice). No price word ("free") in the name or subtitle
(App Review 2.3.7, the ApprovalPrep rejection of 10 Dec 2026). Changes only with a new App Store version.

## Keywords (≤ 100)

Chosen 11 Dec 2026 from App Store search results (scratchpad scoring of 58 wedding searches: how many ratings the top 10 apps
have). None repeats a word already in the name ("Dream Wedding: Checklist") or subtitle ("Planner & budget tracker"):
Apple combines words across the three fields. No "coordinator": the app is software, never a human planner.

bride,bridal,to do,timeline,diy,elopement,engaged,hindu,jewish,catholic,nikah,muslim,mexican,chinese

## Promotional text (≤ 170)

Planning a Hindu, Jewish, Catholic or nikah wedding, or a Mexican or Chinese tea ceremony? A checklist dated to your day, with sourced steps. Free to start, no account.

## Description (≤ 4000) — 3,044 characters

Dream Wedding is a wedding planner and wedding checklist app for couples planning their own wedding without paying a wedding planner, including weddings with Catholic, Jewish, Hindu, Muslim nikah, Nigerian traditional, Mexican or Chinese tea ceremony traditions. Give your wedding date and get a wedding checklist dated to your day: what to do now, what comes next, and what to catch up on if your date is close. Free to download and use with no account and no email, with one example task for each tradition. The full plan adds a wedding budget tracker, payment by payment, and the steps for your traditions, each with its source, and is one payment per wedding, never a subscription.

Not sure what you want yet? Start there.

Say what you picture in a sentence, add photos you love, or tap "I don't know yet" and choose a season, a setting and a mood. Dream Wedding shows you your wedding on one page: the look and feel, your colors, the kinds of venues that carry it, ideas to match, and what to ask. Keep the parts you love.

Then give your date. Everything you kept goes into your plan, worked back from your day. Tick tasks off and add your own.

Free: your wedding on one page, your dated plan, ticks and your own tasks, and a copy of your dated tasks to print or send. No account and no password; your plan stays on your phone. Your photos never leave your phone; only their colors are used. Nothing goes to the AI unless you tick yes, and without it your wedding page comes from our fixed lists. No vendor ads, and we never sell your plan.

Your wedding budget, one payment at a time (full plan): add each vendor payment with its amount and due date, mark it paid, and see the total agreed, what is paid so far and what is still owed, grouped into past due, due in the next 30 days and later.

The full plan is one payment, no subscription:
• Your payments and final-payment schedule, dated to your day.
• Your wedding-week sheet, with who to call.
• The printable hand-over packet with payments and contacts.
• Every task from the Wedding Checklist PDF dated to your day, reminders for your dated tasks, and the common steps for your traditions (Catholic, Jewish, Hindu, Muslim nikah, Nigerian traditional, Mexican, Chinese tea ceremony).

Planner + Printables adds the printable checklist, budget, timeline and seating planners. The Day-of kit adds the day's run sheet and a handoff sheet to print.

Who it is for: brides and couples planning a DIY wedding, a small wedding, an elopement or a courthouse wedding, and anyone who just got engaged and wants a wedding to-do list and timeline without signing up for a vendor site.

Your wedding page is written by an AI planner, not a person: three AI answers a day, and after that it comes from our fixed lists. It never names businesses, prices or availability. Dream Wedding is software. It gives general planning steps, not a human planner, vendor bookings or prices. Customs vary by family, region and denomination, so check details with your vendors, officiant, family and county.

## End of description
