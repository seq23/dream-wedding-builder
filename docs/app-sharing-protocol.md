# App sharing (task 7): server and phone, switched off

The route is off unless APP_SHARING_ENABLED=true. Leave it unset in production.

The same switch decides what `/two-phones` (the page an invite link opens) shows: while it is off,
the page says partner sharing is not on yet (`lib/sharing-status.ts`). Turning sharing on is the
owner's call. When she does, in the same change: set `EXPO_PUBLIC_DW_SHARING=1` for the store build,
set `APP_SHARING_ENABLED=true` on the Worker, and change the privacy page's app paragraph
(`app/privacy/page.tsx`, "Partner sharing is not switched on in the app yet") to say it is on.
In that change too, take `/more/sharing` out of the `switched_off` list in `tap-through.json`:
with sharing off that screen sends people to More, and the entry tells the preview walk so.
The phone has one matching switch, EXPO_PUBLIC_DW_SHARING=1 (apps/mobile/src/sharingSwitch.ts),
off by default: with it off the app does not list a second phone on the full plan and shows
no Two phones link, share screen or invite handling. Turn both on together.
Before enabling: apply migrations 0009, 0019 and 0020 to production through the governed
deploy and verify two real phones: join, stop, leave, a new link and a conflict retry, end
to end. The phone half is built and tested against this server code and on two iPhone
Simulators (below), not yet on two real phones.

## Server protocol (`/api/plan-share`)

Everything except create and join needs the header `x-share-secret` (64 hex characters).
The server keeps only hashes of the two secrets, never the secrets.

| Call | Who | Answers |
|---|---|---|
| `POST` `{ciphertext, replace?}` with `Authorization: Bearer <buyer id>` | a paid buyer | 201 `{id, revision: 1, secret}` (the owner's secret) |
| `POST ?id=` | the first phone to join | 201 `{secret, revision}`; then 409 `link_used`; after 7 days 410 `invite_expired` |
| `GET ?id=&revision=N` | owner or partner | 200 `{ciphertext, revision}`, or 204 with no body when N is current. Headers `x-share-expires`, `x-share-partner` (`waiting`, `joined`, `left`) |
| `PUT ?id=` `{ciphertext, revision}` | owner or partner | 200 `{revision}`, or 409 when stale (fetch, merge ticks by latest timestamp, re-encrypt with a fresh nonce, retry) |
| `PATCH ?id=` with the buyer id | owner | renews for 90 days after a fresh purchase check |
| `DELETE ?id=` with the owner's secret | owner | deletes the copy. 200 again if it is already gone, so a phone can retry Stop until it is confirmed |
| `DELETE ?id=` with the partner's secret | partner | 200 `{left: true}`: only their access ends, and the used link stays used |

A new link means a new share: create with `replace: true` removes the purchase's old one
(one live share per purchase). No answer to a secret says whether a share exists:

- `GET`, `PUT` and `PATCH`: a made-up or ended id and a wrong secret are both 404.
- `DELETE` with a secret: a made-up or ended id and a wrong secret are both 200 `{ok: true}`,
  and a wrong secret changes nothing. So a 200 means "nothing left for this secret to stop".
- `DELETE` with no secret: 404, whether or not the share is there.

`POST ?id=` (join) does tell whoever holds the link that it was used or is too old: that is
what a one-time link has to say. None of these spends anybody's daily allowance. All replies
are no-store. With the switch off every call is 503: that is the emergency brake.

Limits (UTC days): 120 requests a minute and 600 a day per connection, 300 a day per share,
10,000 requests and 4,000 writes a day in all. Stop counts against none of the shared or
per-share allowances; it has its own limit of 30 an hour per connection. A request is at
most 256 KB, chunked or not.

The id and secrets are only sent to the canonical HTTPS host. The encryption key is
independently random and kept in the link fragment; never put it in a request, query, log
or analytics. The server cannot check that the payload is encrypted: it is opaque bytes.
Deleting a share cannot erase content already downloaded to another phone; the joined phone
must drop its event entitlement and paid content when the share is gone.

## What the phone does (`apps/mobile/src/sharing`)

- **Invite** sends the buyer id and keeps the secret it gets back. A purchase that already has
  a share answers `already_shared`; the screen then offers to end the old link and send a new
  one (`replace: true`). **Send a new link** does the same for a phone that still has its secret.
- **Opening a link asks the server nothing.** Join takes the one partner place, so the screen
  says the link works once. The secret is saved before the plan is fetched: if the fetch fails,
  Join again uses the same place instead of a used link.
- **Sync** merges ticks and added tasks by latest timestamp. A joined phone whose share is gone
  removes the shared plan, keeps its own, and says once that sharing has ended, on whichever
  of Plan, Payments, Wedding week or Two phones is opened first. The inviting phone is told its
  shared copy ended and keeps its ticks until Stop.
- **Who wins**: per tick and per added task the later action wins. Times are corrected by the
  server's clock, and un-ticks and removals are markers. What the other phone replaced or removed
  can be put back with Undo for 30 days. When both phones changed the same added task, the note
  gives the words it has now and the other version, with "Use that version". A task removed here
  and changed later on the other phone comes back, and this phone says so, with "Remove it again".
- **A newer app on the other phone**: this phone writes nothing to the server. Changes made here
  stay on it and are sent after the update. A new link is refused until then.
- **Leave** sends what is waiting first, when it can.
- **Renewal**: the inviting phone asks once a day, noting the attempt first. Only a `refunded`
  answer ends the share there, after copying its ticks and added tasks into the phone's own
  plan. Anything unsure changes nothing.
- **Leave** and **Stop** work with no connection. The phone writes the secret to
  `dw.sharing.pending-stop.v1`, drops the shared plan, then asks the server, and asks again on
  every sync until it answers (success, or "already gone"). Until then the screen says the
  partner can still see the copy.
- **Delete my plan** ends sharing first and waits at most 5 seconds. If the inviting phone's
  Stop is not confirmed, nothing is deleted: the person chooses "Try again" or "Delete from
  this phone anyway" (the pending stop survives the delete). A joined phone's Leave never holds
  a delete up.
- **How often**: on open and on return to the app, five seconds after a change, every minute for
  the first five minutes, then every five. A sync names the revision it holds, so a quiet one
  answers 204 and downloads nothing; changes not yet sent are listed on the phone (`unsent`).
- **End date**: the phone keeps `x-share-expires` and mentions it in the last 14 days.
- **Errors**: only words written by the app (or the server's named refusals) are shown or
  stored. Anything else can quote the plan, so it becomes "Could not sync".

The tests (`apps/mobile/test/shareServer.ts`) run the phone against `lib/plan-share.ts` over
every migration; only the purchase provider is a stand-in.

## Two phones in CI (`device-gate.yml`, job `two-phones`)

The app's Release build runs on two iPhone Simulators against that same server code on the
runner (`apps/mobile/scripts/two-phones/server.ts`, this machine only). One phone invites, the
other joins from the link, the server is taken down, each ticks a different task, and the server
comes back. `walk.ts` then requires both ticks on both phones, each partner tick named as the
partner's, and no further writes once both are quiet.

Each try runs on two new Simulators, booted one at a time, and a phone reaches the walk only once
`simctl` lists its apps and AXe reads its home screen, twice in a row (`phones.ts`). A walk that
could not be made (never an app answer) is tried twice more, each time after CoreSimulatorService
is restarted; three of those stay red (`run.sh`). `test-build.patch` is what points that one
build at the test server and switches sharing on in it; the walk refuses to run without it, and
no store build applies it.

To prove the check can fail, run the workflow by hand with a deliberately broken merge
(`broken-merge.patch`, the other phone's ticks win outright). The run is green only when the
walk reports a lost tick:

    gh workflow run device-gate.yml --ref <branch> -f two_phones_break=true
