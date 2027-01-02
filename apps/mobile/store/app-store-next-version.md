# App Store listing: the next version's text

**Status (1 Jan 2027): approved by her, "yes to dream wedding pics and words" (about 10:15 Central): the pictures as
committed at 4459a34d, the name, the subtitle and the What's New line. Not yet entered in either store.**
Apple takes the name, subtitle, keywords, description and pictures only with a new app version; the promotional
text can change at any time. Nothing is entered or submitted in either store until she says to submit; the
owner or coordinator enters it, never an agent. 1.0.3, live now, carries "Dream Wedding: Checklist". English only: the app ships no other language.

Decided by her on 1 Jan 2027: the name "Dream Wedding Planner & Kits" on both stores (her full phrase, "Dream
Wedding Planner & Builder Kits", is over both stores' 30 characters and is the first description line) and the
subtitle "Builder, Budget & Checklist". The website stays Dream Wedding Builder. Fallback only if Apple says the
name is taken: "Dream Wedding Builder". `config/app-stores.json` `listing_name` changes only once the new
version is live, because a check compares it with the real listing.

Price model, unchanged: free to start; the full plan is one payment per wedding, never a subscription. No price
word is in the name, subtitle, short text or any picture (App Review 2.3.7).

## Every promise, and where it is built (ship-ready check 13)

| Line | Built in |
|---|---|
| Wedding checklist with ticks, dated to your day, now / next / catch up, your own tasks | `app/(tabs)/plan/index.tsx` (`planBlocks`, `catchUpRows` in `src/planTasks.ts`) |
| Print or send the plan; put it on your calendar | `app/(tabs)/more/packet.tsx`; `app/(tabs)/more/index.tsx` calendar file |
| No account, no email; no vendor ads; we never sell your plan | `src/firstScreen.ts` `NO_ACCOUNT_LINE`; `docs/app-privacy.md` |
| Wedding budget: each payment's amount and due date; agreed, paid, still owed; past due, next 30 days, later | `app/(tabs)/payments/index.tsx` |
| Seven tradition packs, each step with its source; one example step free per tradition | `src/traditionPacks.ts` (`TRADITION_PREVIEWS`; `parseTraditionPack` refuses a task with no https `source`), held by `test/traditions.unit.ts` |
| Who to call, arrival, who calls if late, envelopes | `app/(tabs)/plan/wedding-week.tsx` |
| One payment per wedding, never a subscription | `src/billing` (one-time products only; `dw_new_event` for a new wedding) |
| Morning reminder when each set of tasks begins | `app/reminders.tsx` |
| Full plan + printables and Day-of kit lines | `store/paid-files.json` `storeText`, held to the private files by `test/promises.unit.ts` |
| Photos never leave the phone; only their colors are used | `src/journey.ts` (`SentPhoto` holds loves and colors only); `app/feel.tsx` |
| AI only if you say yes, else our own lists | `app/feel.tsx` consent tick; `src/journey.ts` `consent` |

Never said (the app does not do them, or store builds switch them off): guest list, RSVP, wedding website,
registry, a partner on a second phone (`src/sharingSwitch.ts`), vendor search or booking, a human planner,
"never miss a payment", any rating, rank or number of couples.

## Name (≤ 30)

Dream Wedding Planner & Kits

## Subtitle (≤ 30)

Builder, Budget & Checklist

## Keywords (≤ 100)

No word repeats the name or subtitle (Apple combines words across the three fields). "checklist" is in the
subtitle and the app's Plan tab is that checklist. No "coordinator": the app is software, never a human planner.

planning,organizer,timeline,bride,bridal,to do,engaged,elopement,spreadsheet,seating,hindu,nikah

## Promotional text (≤ 170)

Just engaged? See your whole wedding on one page, then get a plan dated to your day. Free to start. No account, no email, no vendor ads.

## Description (≤ 4000) — 2,969 characters

Dream Wedding Planner & Builder Kits
See your whole wedding on one page. Then get a wedding planner and checklist dated to your day.
Just engaged and not sure where to start? Tap what you love, give your date, and see what to do next and when.
Free to start. No account. No email. No vendor ads. The full plan keeps your wedding budget: every payment, when it is due and what is still owed.

SEE IT
Describe your day in a sentence, add photos you love, or tap "I don't know yet" and choose a season, a place and a mood. Dream Wedding gives you your wedding on one page: the look and feel, your colors, the kinds of places that suit it, ideas to match and the questions to ask. Keep the parts you love and they become tasks in your plan.

PLAN IT
Give your date and every task on your wedding checklist gets a date of its own, worked back from your day. Tick off what is done, see what to do now and what comes next, and what to catch up on if your day is close. Add your own tasks. Move the date as often as you like and the plan moves with it. Print it, send it to family or put it on your calendar.

KNOW WHO IS OWED, AND WHEN
With the full plan, add each vendor payment with its amount and due date. See what you agreed, what you have paid and what is still owed: past due, due in the next 30 days, and later.

HONOR YOUR TRADITIONS
Catholic, Jewish, Hindu, Muslim nikah, Nigerian traditional, Mexican and Chinese tea ceremony. The steps join your plan at the right time, each with its source. Try one step from each tradition free; the full plan opens them all.

WALK INTO YOUR WEDDING WEEK READY
Who to call, when they arrive, who calls if they are late and which payments fall due that week, on one sheet. Print the hand-over packet and give it to the person running your day.

THE FULL PLAN
The planner's whole system, without the planner's fee.
• Every payment, with its due date and what is still owed
• Your wedding-week sheet and hand-over packet
• Every task in our complete planning list, dated to your day
• All seven tradition packs
• A morning reminder when each set of tasks begins
One payment for your wedding. Never a subscription.

THE KITS
Want it on paper or in a spreadsheet? Full plan + printables adds the seating chart maker, budget spreadsheet, timeline, venue comparison, vendor and payment trackers, checklist PDF and the day-of kit. The day-of kit has your run sheet, contact list, day-of checklists and handoff sheet.

YOUR WEDDING STAYS YOURS
Your plan stays on your phone. Your photos never leave it; only their colors are used. We never sell your plan. Your wedding page is written by an AI planner only if you say yes, or comes from our own lists if you don't.

For backyard weddings, big family weddings, elopements and courthouse days. For couples planning it themselves.

Dream Wedding is planning software. Customs vary, so confirm the details with your officiant, family and vendors.

Just got the ring? Start with what you love.

## End of description


## What's New in This Version (≤ 4000)

Clearer names on the buy screen, so you can see what each purchase gets you.

## Also on the next submission

- **Play, content rating:** retake the questionnaire with alcohol references "Yes" (`play-console-answers.md` › Content rating).
- **Apple, age rating:** on the next iPhone submission answer "Alcohol, Tobacco, or Drug Use or References" as
  **Infrequent** (alcohol references only). Why: it is true (the "Bar and drinks" tab and a task that names alcohol),
  it matches Play's answer, and the rating it gives, 13+ (4+ live on 1 Jan 2027), suits a wedding app. Apple's
  definition: <https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions>.
  Decided by the coordinating session on 1 Jan 2027.
