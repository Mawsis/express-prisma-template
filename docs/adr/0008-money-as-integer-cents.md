# Store Transaction.amount as an integer (cents), not a Float

`Transaction.amount` was originally a Prisma `Float`, taken user-facing input in major units
(e.g. `19.99`) and converted to Stripe's minor-unit `unit_amount` with `Math.round(amount * 100)`
at the call site. Floats cannot represent most decimal currency amounts exactly, and every
Stripe/display call site had to remember the same `* 100` / `/ 100` conversion — a template meant
to demonstrate correct payment handling should not ship a class of bug real payment code should
never have.

We changed `amount` to an `Int` storing the smallest currency unit (cents) directly — the same
unit Stripe's own `unit_amount` already uses. The Zod validator now requires an integer
(`z.number().int().positive()`); the Stripe call site passes `amount` straight through with no
conversion; display code divides by 100 once, at the point of formatting.

## Considered options

- **Keep `Float`, round consistently everywhere** — rejected: still float-imprecise, and every new
  call site is a fresh chance to forget the rounding.
- **`Decimal` (Prisma's arbitrary-precision type)** — rejected for this template: correct, but
  heavier (requires `Prisma.Decimal` handling in every consumer) for a generic example whose job
  is to demonstrate the pattern, not handle every currency's precision needs.
- **Integer cents** (chosen) — matches Stripe's own unit, no conversion at the charge call site,
  no floating-point error, single division point at display time.

## Consequences

- API consumers now send/receive `amount` in cents (e.g. `1999` for $19.99), documented in the
  OpenAPI schema and the validator's error message.
- Display formatting (`amountLabel` in `TransactionService.markCompleted`) divides by 100 once;
  this assumes a 2-decimal currency like USD — a zero-decimal currency (e.g. JPY) would need a
  currency-aware formatter, noted inline where the conversion happens.
- Since this template had never been pushed publicly, the migration was regenerated as a single
  clean `init` rather than stacked as an `ALTER COLUMN` — there was no deployed database to
  preserve history for.
