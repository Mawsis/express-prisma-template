# File uploads go through a pluggable storage interface (local default, S3-ready)

The source app writes uploads to local disk (`UPLOADS_DIR`, served via `express.static`), which
does not survive container restarts and breaks across multiple instances without a shared volume —
the same single-process limitation as its in-memory lock. The template introduces a small
**storage interface** (`put / get / delete / url`) with a **local-disk driver** as the zero-config
default and an **S3-compatible driver** selected via env. Local keeps day-one clone-and-run
frictionless; S3 makes real multi-instance deploys correct without code changes.

## Consequences

- Upload code depends on the interface, not `fs` directly — a future reader sees indirection and
  this explains why.
- Static-file serving for the local driver stays, but URLs are produced by the driver so S3 signed
  URLs slot in transparently.
- Pairs with the Redis distributed lock (both replace the source app single-process primitives for the
  multi-instance target).
