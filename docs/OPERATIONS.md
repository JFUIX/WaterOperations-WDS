# Release and recovery runbook

## Deployment
1. Run npm test, npm run build and npm run validate; verify CI on the same source tree.
2. Review migration diffs and acquire a recoverable database bookmark/backup from the hosting operator before schema changes.
3. Publish through Sites with the original project ID and D1 binding. Confirm public health and landing page and verify owner sign-in, demo, and an isolated test tenant.
4. If errors appear, redeploy the previous known-good version. Do not reverse migrations automatically or detach the database.

## Monitoring
Set the GitHub Actions variable HYDROVELIQ_PUBLIC_URL to the exact hosted origin. Run the monitoring workflow manually; monitor daily scheduled results and configure Actions failure notifications. A failing health probe indicates database or hosting failure; check managed Worker logs, deployment status and quota before making changes. This is daily monitoring, not continuous alerting.

## Backup and recoverability
Business owners can download a complete, scoped JSON snapshot from Settings; store it encrypted in a secure location with versioned copies and test that it can be read periodically. Export excludes internal account identifiers and does not replace a platform database backup. The SQLite regression suite verifies reconstruction from a snapshot, including accurate balances and voided entries. It does not restore the production D1 database.

Cloudflare's D1 Time Travel documentation describes point-in-time recovery for supported databases. For the managed Sites database, direct provider access and recovery retention must be confirmed with the hosting operator. Before any actual restore, take a fresh backup, restore into a separate database where supported, verify records and balances, then obtain approval for a live cutover. Do not overwrite production data with a local fixture.

## Commercial launch gate
- Verify identity provider under an independent hosting arrangement before bypassing managed Sites. Current public access intentionally relies on trusted Sites dispatch; spoofable identity headers must never be trusted on a standalone public worker.
- Configure a merchant account in the registered business jurisdiction; recurring payments require merchant approval, pricing/currency, webhook verification, replay protection, reconciliation and sandbox and live end-to-end tests. Until then, use manual receipt/renewal workflows and never collect card details.
- Confirm privacy/terms, support contact, cancellation/refund choices and retention with the business owner before charging. Do not invent legal assertions.
- Before high-volume onboarding, introduce ledger pagination/snapshots and capacity-test representative tenant size/concurrency. Current whole-ledger computations are suited to smaller businesses, not unlimited transaction volume.
