# Harvest WMS | Water Distribution
Owner-operated water distribution SaaS on a Cloudflare Worker with D1. No worker accounts are required. A signed-in owner creates one or more distinct businesses; all operational queries and writes check the stable Sites visitor ID and the selected business ID on the server.

## Local QA
```
npm test
npm run build
npm run validate
```
`npm run dev` runs a **disposable** SQLite fixture with a mock owner identity; it is never the hosted authentication layer. Hosted identity comes only from the Sites dispatch integration.

## Deployment
Keep the existing project ID and DB binding. Migrations apply in order. The old single-workspace row is preserved and imported once, only after the platform owner signs in. Set the server-only `AQUAFLOW_ADMIN_EMAIL` to the verified Site owner email to initialize the platform admin role. Once initialized the stable visitor ID, not email, controls admin access. `AQUAFLOW_BILLING_MODE` is `trial_manual` (14-day trial, manually managed renewal) or `free_pilot`. No gateway, automatic charging, or card handling is configured.

## Data and access
- Business-scoped customer, worker, event, audit, subscription and receipt rows.
- Transaction writes use atomic batches with revision/token checks; undo voids rather than deletes the latest transaction.
- Inactive subscriptions allow reading/exporting, but not operational writes.
- Platform administration can view tenant metadata and subscription records only; it does not grant access to a tenant’s operational records.
- All current business records are loaded to compute owner dashboards. Add ledger pagination, snapshots, load tests, monitoring and an independently verified backup/recovery process before scaling to high-volume deployments.
