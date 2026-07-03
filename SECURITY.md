# Security Policy

## Supported Versions

This is a template repository. Only the `main` branch is supported — there are
no maintained release lines. If you've generated a project from this template,
security fixes here will not automatically reach your fork; re-diff against
`main` periodically or subscribe to release notifications.

## Reporting a Vulnerability

Please do **not** open a public issue for security vulnerabilities.

Instead, report privately to **wassimkh448@gmail.com** with:

- A description of the vulnerability and its potential impact
- Steps to reproduce (a minimal repro is ideal)
- Any suggested remediation, if you have one

You should expect an initial response within a few days. This project does not
currently run a paid bug bounty program.

## Scope Notes

This template ships example batteries (auth, payments, uploads) that are meant
to be adapted, not run as-is in production without review. If you find an
issue in a *pattern* the template teaches (e.g. token handling, ownership
checks, input sanitization) rather than a specific dependency, that's still in
scope — those are exactly the kinds of mistakes this template exists to help
people avoid.
