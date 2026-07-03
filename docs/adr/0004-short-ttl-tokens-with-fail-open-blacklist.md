# Short-lived access tokens + refresh flow, with a fail-open revocation blacklist

`the source app` issues a single 24-hour JWT and checks a Redis-backed `jti` blacklist that
**fails open** — when Redis is down, `isTokenBlacklisted` returns false, so a revoked token is
accepted for up to 24 hours. We resolve the availability-vs-revocation dilemma by making access
tokens **short-lived (~15 min)** with a **refresh-token flow**, and keeping the blacklist
**fail-open** but now low-risk: during a Redis outage a stale token self-expires within minutes
rather than surviving a day.

## Considered options

- **Fail-closed** (reject all tokens when Redis is down) — rejected: a Redis blip logs out the
  entire app, coupling application availability to the cache tier.
- **24h token + documented fail-open** (the source app as-is) — rejected: a revoked token is honored for
  up to 24h during an outage.
- **Config flag for fail mode** — rejected: a template should make the hard call, not punt it.

## Consequences

- Adds a refresh-token endpoint and rotation that the source app does not have (net-new work).
- Revocation is best-effort during Redis outages, which is acceptable given the short TTL.
