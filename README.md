# Water Operations | Water distribution management

Owner-operated, multi-tenant water distribution and refill shop SaaS. Customer accounts, delivery, shop refills, inventory, worker cash and bottle reconciliation, reporting and subscriptions. No worker login required.

Current live release: **Version 12** — [Water Operations](https://hydroveliq.jaffery-9993.chatgpt.site). Detailed overview with seven-day sales trend, recent activity and worker reconciliation. Separate sections: Distribution, Shop refills, Customers, Workers, Inventory, Accounts, Reports and Settings. A combined sales register is accessible from both sales pages. The latest published source is mirrored here. The hosted URL and backup format identifier remain unchanged for continuity.

## Development and verification

Use Node.js 24 and run:

```
npm test
npm run build
npm run validate
npm run dev
```

The local preview uses a disposable SQLite fixture with mock identity; it is not production authentication. The public deployment runs on managed Cloudflare Workers with D1 via ChatGPT Sites. The trusted Sites dispatch controls identity headers: **do not deploy this worker directly on a public standalone Worker without replacing this identity integration with verified authentication**.

## Deployment

Keep the existing project ID and DB binding, preserve SQL migration history, and publish via the managed hosting workflow. Production source is mirrored in the private GitHub repository; the GitHub verification workflow validates builds, but deployment is an explicit managed publish. Configure the Actions repository variable `HYDROVELIQ_PUBLIC_URL` to the current public origin for scheduled health monitoring. Never commit production credentials, backups or customer data.

Historical server settings `AQUAFLOW_ADMIN_EMAIL` and `AQUAFLOW_BILLING_MODE` are intentionally unchanged for continuity. Owner administration binds to the verified stable visitor ID. The legacy workspace is preserved. Subscription mode is `trial_manual` (14-day trial, administrator-recorded payments) or `free_pilot`. Card payments and automatic charging are disabled until a verified merchant provider, signed callbacks, settlement currency and live end-to-end tests are configured.

## Security and operations

- Business-scoped reads and writes; platform administrators cannot read another business's operational records.
- Atomic mutations, optimistic revisions, voided audit trails, read-only expiry, duplicate receipt protection.
- Nonce Content Security Policy, HTTPS HSTS, no-store private responses, request size cap, cross-origin POST rejection.
- Public GET `/healthz` checks the D1 schema without returning tenant data. HTTP 503 indicates unhealthy. Managed worker logs contain redacted operational errors.
- Settings → Download JSON backup exports a consistent business snapshot, including voided transactions, receipts and audit history. The export intentionally omits internal account identifiers. Store encrypted copies outside GitHub; CSV exports alone are not backups.
- The automated test suite reconstructs balances from the exported backup and checks permission isolation. See [operations runbook](docs/OPERATIONS.md) for recovery.
