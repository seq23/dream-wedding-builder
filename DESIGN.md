# DESIGN.md — Dream Wedding

**What breaks if this goes?** Agents drift back to generic bridal blush/script or invent new button styles, and the four sites and mobile app stop looking like one binder.

Read this before building or changing any screen, page, pin, email or store asset. Every value below comes from the approved brand (6 Nov 2026) or the repo's live code, cited `file:line`.

- **Brand (wins for meaning):** `~/.claude/skills/design-dream-wedding/SKILL.md` and `~/Brains/dream-wedding.md` (Voice › Dream Wedding); `~/Brains/spry.md` for Spry Labs shared rules. The brain wins on any difference.
- **Code (wins for live values):** `tailwind.config.ts` + `app/globals.css` (web: `weddingplannerfree.com` and the 3 tool hosts) and `apps/mobile/src/theme.ts` (iOS/Android app).

## 1. Tokens

### Colour (light only — a planner's tabbed binder in "something blue")

Light mode only (`app/globals.css:5`, `apps/mobile/src/theme.ts:2`). No dark mode, champagne, blush, sage or gold (`SKILL.md:10`).

| Name | Hex | Web (`tailwind.config.ts`) | Mobile (`theme.ts`) | Role |
|---|---|---|---|---|
| Ivory | `#FAF7F2` | `ivory` (`:12`) | `ivory` (`:5`) | Page and screen ground (`globals.css:7`, `ui.tsx:32`) |
| Raised white | `#FFFFFF` | `linen` (`:12`) | `ivoryRaised`, `onBlue` (`:5-6`) | Cards, binder page, secondary buttons, text on blue |
| Midnight | `#1B1F3B` | `midnight`, `charcoal` (`:12-13`) | `midnight`, `focus` (`:5,7`) | Body/heading ink, focus ring (`globals.css:17`), footer |
| Midnight muted | `#555A73` | `midnight-muted` (`:13`) | `midnightMuted` (`:5`) | Secondary copy, eyebrows, inactive mobile tabs |
| Rule | `#E3DCCF` | `rule` (`:13`) | `rule` (`:5`) | Hairlines, task dividers, soft-shadow hairline (`:26`) |
| Blue | `#2747D9` | `blue` (`:14`) | `blue` (`:6`) | **The ONE primary button** (white text), active tab, links |
| Blue deep | `#1E38B0` | `blue.deep` (`:14`) | — | Primary button hover (`globals.css:16`) |
| Blue soft | `#E8ECFC` | `blue.soft` (`:14`) | `blueSoft` (`:6`) | Top planner banner (`AppShell.tsx:58`), selection (`globals.css:26`) |
| Coral | `#F28C6B` | `coral` (`:15`) | `coral` (`:6`) | **Inactive binder tabs only** (and rear logo tab) |
| Coral soft | `#FDE9E1` | `coral.soft` (`:15`) | `coralSoft` (`:6`) | Soft coral surface token |
| Red pen | `#B42318` | `red-pen` (`:16`) | `redPen` (`:7`) | Real errors only (`theme.ts:10`) |
| Done | `#2F6B4A` | `done` (`:16`) | `done` (`:7`) | Ticked/completed tasks only (`theme.ts:10`) |

*Legacy web aliases:* `tailwind.config.ts:12,18` maps retired names (`champagne` → `#2747D9`, `sage` → `#2F6B4A`, `rose` → `#F28C6B`, `charcoal` → `#1B1F3B`, `linen` → `#FFFFFF`) and `app/globals.css:15-16` remaps `:is(a, button).bg-charcoal` to `#2747D9` so older markup renders in the new look. Do not add new uses of retired names.

### Type

Google Fonts with `display=swap` on web (`app/layout.tsx:16`); OFL `@expo-google-fonts/*` bundled on mobile (`apps/mobile/app/_layout.tsx:9-11`).

| Role | Font & weights | Source |
|---|---|---|
| Headings, display, wordmark | `Instrument Serif` 400 + italic | `SKILL.md:11`, `tailwind.config.ts:22`, `theme.ts:15` |
| Body, buttons, UI copy | `Instrument Sans` 400 / 600 / 700 (mobile: 400 / 600) | `app/layout.tsx:16`, `tailwind.config.ts:21`, `theme.ts:16` |
| Tabs, kickers, prices, `BUILDER` | `DM Mono` 400 / 500 (mobile: 500) | `app/layout.tsx:16`, `globals.css:12`, `theme.ts:16` |

- `Instrument Serif` has one weight: `font-synthesis-weight: none; font-weight: 400; letter-spacing: -0.01em` (`app/globals.css:11`). Rank headings by size; never faux-bold.
- Desktop web H1 is capped at `clamp(44px, 4.4vw, 64px)`, line-height `1.04` (`app/globals.css:62-64`). Web `.uppercase:not(a):not(button)` renders in `DM Mono` 500 (`app/globals.css:12`).
- Mobile scale (`apps/mobile/src/theme.ts:18-27`): `display` 40/42, `title` 26/30 (Serif) · `section` 18/24, `subhead` 16/22, `button` 16/20 (Sans 600) · `body` 15/23, `sub` 13/18 (Sans 400) · `label` 12/16 uppercase tracking `1.44` (Mono 500).

### Spacing, radius, shadow & tap targets

- **Spacing** (4-based, `apps/mobile/src/theme.ts:11`): `4 · 8 · 12 · 16 · 24 · 32 · 48` (`space[1..7]`). Web shell max-width `1440px` (`AppShell.tsx:60,67`); mobile web preview `maxWidth: 430` (`apps/mobile/app/_layout.tsx:31`).
- **Radius:** Web `xl` / `2xl` = `10px`, `3xl` = `12px` (`tailwind.config.ts:25`); Mobile `sm: 4 · md: 10 · pill: 999` (`theme.ts:12`).
- **Shadow:** Web `shadow-soft` = `0 1px 0 #E3DCCF, 0 12px 28px rgba(27, 31, 59, 0.08)` (`tailwind.config.ts:26`).
- **Tap targets & print:** Minimum `44px` on interactive links/buttons (`globals.css:59`, `nav.tsx:21`, `ui.tsx:22,42`); primary buttons `48px` (`CheckoutButton.tsx:10`, `ui.tsx:48`). Print CSS hides `.no-print`, sets `14mm` margins, and prints `.print-card` black on white (`globals.css:31-45,56`).

## 2. Components in use

- **Logo & mark:** Two stepped binder tabs (`#2747D9` over `#F28C6B`) + `Dream` *`Wedding`* (Serif + italic) with `BUILDER` (Mono) beneath; alt/accessibility label always `"Dream Wedding Builder"` (`SKILL.md:12`, `public/brand/dream-wedding-logo.svg`, `dream-wedding-logo-dark.svg`, `dream-wedding-tab.svg`, `apps/mobile/src/Logo.tsx`).
- **Web shell (`components/AppShell.tsx`):** Full-width `bg-blue-soft` planner banner (`:58`), sticky `bg-ivory/95` header (`:59-66`), midnight footer with dark logo, `StoreBadges` band (`:71`; 48px Apple + Google badges 12px apart, one Apple badge per layout via `components/StoreBadges.tsx:6-7`), and crawlable site directory (`:78`).
- **BinderTabs (`components/BinderTabs.tsx`):** The four real checklist windows (`12+ months · 9 months · 6 months · Wedding week`) over the live task list; active tab `bg-blue text-white`, inactive `bg-coral text-midnight`.
- **Journey & Planner (`components/WeddingJourney.tsx`, `components/DatedPlanView.tsx`, `components/StepFold.tsx`):** 4-step free journey (`Tell us · See it · Keep · Plan`), browser-saved dated checklist, and single-open collapsible `StepFold` sections.
- **CTAs & Cards (`components/CheckoutButton.tsx`, `components/FullPlanCard.tsx`, `components/ProductCard.tsx`, `components/Card.tsx`, `components/PlannerCta.tsx`, `components/StickyPurchaseBar.tsx`):** Primary blue CTA + midnight-outlined secondary CTA, end-of-plan `FullPlanCard` ($9 PDF / $39 bundle / app link), dismissible 40%-scroll `PlannerCta` pill, and intersection-gated `StickyPurchaseBar`.
- **Mobile primitives (`apps/mobile/src/ui.tsx`, `apps/mobile/src/nav.tsx`, `apps/mobile/app/(tabs)/_layout.tsx`):** `PlannedScreen` (onboarding / stack / sheet), `GoButton` (48pt blue primary or white-with-midnight-border secondary), `BackButton` / `CloseButton`, and 4 text-only tabs (`Plan · Traditions · Payments · ☰ More`).

## 3. Voice in one line

Calm, direct, planner-grade and practical — *"The planner's whole system, without the planner's fee."* (`SKILL.md:14`, `~/Brains/dream-wedding.md:28`)

## 4. Do / don't

**Do**
- Lead with the free planner (`"Open the free wedding planner ›"` / free 4-step journey), then `"Get the Wedding Checklist PDF — $9 ›"` and the `$39` bundle; keep site/app prices aligned with `SKILL.md:15`.
- Keep one blue primary CTA (`#2747D9`, white text) per major surface; use midnight-outlined white buttons for secondary actions (`CheckoutButton.tsx:10`, `ui.tsx:48-49`).
- Carry the tagline above the H1 on tool sites (`SKILL.md:14`), keep real planning windows on tabs (`SKILL.md:13`), and keep planner output print-ready (`globals.css:31-45`).
- Read every mobile colour, space, radius and type style from `apps/mobile/src/theme.ts`.

**Don't**
- Use blush, champagne, sage, gold, script fonts, or dark mode (`SKILL.md:10,16`).
- Use coral outside inactive binder tabs and the rear logo tab, or red-pen outside real errors (`SKILL.md:10`, `theme.ts:9-10`).
- Use stock couples, AI pictures, invented couple names, countdowns, or copy implying a human planner (`SKILL.md:16`, `~/Brains/dream-wedding.md:75`).
- Add affiliate links without the commission line, synthesize bold on `Instrument Serif`, or change existing H1, H2, definition, FAQ or link wording (`SKILL.md:16`, `globals.css:8-11`).

## 5. Where to look

- **Brand skill & brains:** `~/.claude/skills/design-dream-wedding/SKILL.md`, `~/Brains/dream-wedding.md`, `~/Brains/spry.md`
- **Web tokens & fonts:** `tailwind.config.ts`, `app/globals.css`, `app/layout.tsx`
- **Mobile tokens & UI:** `apps/mobile/src/theme.ts`, `apps/mobile/src/ui.tsx`, `apps/mobile/src/Logo.tsx`, `apps/mobile/app/_layout.tsx`
- **Brand SVGs:** `public/brand/dream-wedding-logo.svg`, `public/brand/dream-wedding-logo-dark.svg`, `public/brand/dream-wedding-tab.svg`
- **Known differences (not settled here):** `DESIGN_SYSTEM.md` and `REPO_VISUAL_STYLE_GUIDE.md` still carry the retired pre-6-Nov champagne/sage/rose wording (superseded by the 6 Nov skill and `tailwind.config.ts`); `app/page.tsx:52` (`bg-rose/20` kicker pill) and `components/Card.tsx:6` (`amber-100`/`green-100`/`rose/20` badge tones) still apply non-tab tinted pills outside the strict coral-tabs-only rule.
