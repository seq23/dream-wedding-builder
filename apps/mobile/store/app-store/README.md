# App Store screenshots (iPhone 6.9", 1320 x 2868), all ten slots

`dream-wedding-01.png` to `dream-wedding-10.png` are drawn by code from the app's own screens, with one
example wedding (a garden supper in Nashville, 80 guests, 16 Oct 2027), never an invented couple or a
real business. Captions, colours, paid labels and order are in `../../scripts/store-shots/storyboard.json`
(the 1 Jan 2027 store panel). Google Play's `../google-play/phone-1.png` to `phone-8.png` are pictures
1, 2, 3, 4, 5, 6, 7 and 10 at 1080 x 1920, and `feature-graphic.png` is the banner (1024 x 500).

She approved them as committed at 4459a34d (1 Jan 2027). The owner or coordinator uploads them to App Store
Connect and Play Console when she says to submit, never an agent.

## Redraw them

Run the **Store pictures** workflow (Actions tab, or open a pull request that changes
`scripts/store-shots/`), download the `store-pictures` artifact, look at the contact sheets, and commit
the pictures you want into this folder and `../google-play/`.

The steps it runs, in `scripts/store-shots/`:

1. `fetch-content.mjs` reads the full plan, tradition packs and kits from the private bucket into a
   folder outside the repo (the repo is public: none of it is committed or uploaded).
2. `capture.mjs` takes the screens from a web export of the app built with `DW_STORE_CAPTURE=1`, on a
   fixed day (4 Jan 2027), so no date on a screen is in the past.
3. `compose.mjs` draws the pictures.
4. `check-pictures.mjs` reads every picture, the screen inside it included, and fails on a price,
   "free" or "no charge" (App Review guideline 2.3.7). The only money it allows is the example
   couple's own vendor payments. It runs on every pull request that touches `store/`.

`test/storeFiles.unit.ts` fails when a slot is empty or the wrong size.
