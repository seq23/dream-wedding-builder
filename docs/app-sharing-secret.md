# Replacing the sharing signing secret

A share is tied to its purchase by a hash keyed with `DOWNLOAD_SIGNING_SECRET`. Invite links
and the two phones' secrets do not use that key, so they keep opening their own plan after a
replacement. The owner's daily renewal does use it. So when the secret is replaced:

1. Set `DOWNLOAD_SIGNING_SECRET_PREVIOUS` on the worker to the value being replaced.
2. Then set the new `DOWNLOAD_SIGNING_SECRET`.
3. Keep the previous value for 90 days (one share life), then delete it.

With both set, the next renewal or "invite again" moves that buyer's share to the new hash, and
only theirs. Without the previous value a renewal answers `not_bought` and the share ends 90
days after its last renewal. This covers sharing only: download links, unsubscribe and
confirm links and app unlock tokens signed with the old secret are not carried over.
