# App Store screenshots (iPhone 6.9", 1320 × 2868), all ten slots

`dream-wedding-01.png` to `dream-wedding-05.png`, retaken 27 Nov 2026 from the app's web preview of main
(https://dream-wedding-app-preview.pages.dev, the same React Native screens as the store build) at 392 × 720
CSS × 3, then framed under the captions of the set already in App Store Connect: 1 step one with "I don’t
know yet" chosen, 2 a live AI description (permission ticked), 3 Keep what you love, 4 the dated plan, 5 the
Payments tab (Full plan, labelled as a one-time in-app purchase). Shots 4 and 5 use example payments typed
into the preview's own storage. Upload them to App Store Connect with the 1.0 resubmission (the owner or
coordinator, never an agent). The capture and compose scripts are the 20 Nov 2026 ones (kept with the
review files outside this public repo), with the viewport made a setting so the same run also makes the
1080 × 1920 Play shots in `../google-play/`.

## Shots 6-10 (29 Nov 2026) and Play phone-6..8

Every slot is filled (her rule 29 Nov 2026: "fill it up to max"). `scripts/store-shots/capture.mjs` takes the five new
App Store screens (392 × 720 CSS × 3) and three Play screens (360 × 640 × 3) from the same web preview of main, and
`scripts/store-shots/compose.mjs` frames 6-10 under captions drawn in the set's own type (Instrument Serif, the blue
rule at y=210, the DM Mono plan label on paid screens), as `storyboard.json` lists them: 6 the wedding week with who to
call, 7 the date that moves every task, 8 traditions, 9 the copy to print or send, 10 one payment, never a
subscription. Shots 1-5 and phone-1..5 are unchanged. `test/storeFiles.unit.ts` fails when a slot is empty.

## Shots 1-5 reordered for search (11 Dec 2026)

An App Store marketer's order for the searches couples type ("wedding checklist", "wedding budget tracker"): 1 the dated
plan ("Your wedding checklist, dated to your day."), 2 the Payments tab ("Your wedding budget, every payment dated."),
3 your wedding on one page, 4 "Not sure yet? Start with what you love." (the old shot 1), 5 keep the parts you love. The
screens are the same real screens, cut from the old 1-5 and framed again by `scripts/store-shots/compose.mjs` with these
captions. Google Play's phone-1..8 are now the App Store shots 1, 2, 3, 4, 6, 7, 9 and 10 scaled to 1080 wide and cut to
1920 tall, so both stores lead with the same three.

## Shots 8, 9 and 10 with no price on screen (24 Dec 2026)

A price inside a screenshot is refused by App Store guideline 2.3.7, so these three (and Play phone-7 and phone-8, made
from 9 and 10) were taken again with no amount on screen. Nothing is edited out of a picture. 8 and 9 come from a web
build without the preview flag, where no store answers and the app prints "paid once" with no figure; on a phone where
the store answers, those lines also carry the price. 10 is the offer screen at 360 CSS wide, where the price sits below
the fold. 8 is the traditions screen as it is before buying, so it shows the free examples and no sources; the sources
show once the full plan is bought. The way to take them, and the check that refuses a price, are at the
top of `scripts/store-shots/capture.mjs`. The `play` board in `storyboard.json` is the older mapping: Play phone-7 and
phone-8 are App Store 9 and 10 scaled to 1080 wide and cut to 1920 tall, as above.
