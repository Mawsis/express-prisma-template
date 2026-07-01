# Keep every battery; replace the parking domain with a generic Resource + Transaction example

`parkhit-backend`'s subsystems are entangled with its parking domain: Stripe charges a
"booking", the PDF generator renders a "contract", emails announce "réservation confirmée". We
decided to **keep every subsystem** (Stripe, PDF/Puppeteer, Bull queues, email, uploads, auth,
caching, RBAC) but **strip the parking domain entirely**, re-homing the machinery on two neutral
example entities: `Resource` (an ownable thing; the simple CRUD 90%-case) and `Transaction` (a
payment event; the home for Stripe + PDF receipt + confirmation email). Parking→Resource,
Booking/Payment→Transaction, so genericizing is largely a rename.

## Considered options

- **Strip to one generic CRUD only** — rejected: leaves Stripe/PDF/email with nothing meaningful
  to attach to, so those batteries read as contrived.
- **Keep a slimmed parking demo** — rejected: domain noise leaks into a template meant to be
  domain-free.

## Consequences

- Payment / PDF / notification batteries attach to `Transaction`, which makes their *intent*
  (not just mechanism) legible to an AI reading the example.
- Everything parking-specific beyond these two entities (Invoice, Promo, Supplement, Extension,
  Feedback, Verification, VisitorSession, …) is dropped.
