# Owner journey review — release 8

Tested an empty, disposable business in a local browser-backed SQLite workspace, without mutating production tenant records.

- First-run workspace choice: put business creation ahead of demo and remove decorative card icons.
- First-run overview: add stock and customer guidance; workers are optional; walk-in shop refills do not require a customer.
- Delivery/payment and worker prerequisites: direct the owner to the missing setup form with a clear reason rather than an unusable dropdown.
- Compact forms: collapse optional notes and opening balances, label optional contact fields, focus the main entry field, enforce required customer/worker selections.
- Preserve manually entered payment amounts when quantity or rate changes. Selecting a different customer refreshes the suggested amount.
- Worker settlement: actual amounts start blank; matching the expected amounts is an explicit action. Reason field opens if a difference is entered.
- Reports: display payment method rather than misleading 'Not recorded'; use a dash for stock-only amounts.

Browser test: create a business, customer, 30 filled bottles, worker, issue 10, delivery 5 with 2 returns (Rs. 750 sale, Rs. 200 cash received, Rs. 550 dues), walk-in 3 refills (Rs. 180 bank transfer), collect Rs. 550 JazzCash, worker fuel Rs. 50, settle 5 full/2 empty/Rs. 150. Verified final sales/collections Rs. 930, expenses Rs. 50, dues and worker cash Rs. 0, filled shop 25, empties 2, customer-held 3. Customer directory and report totals match; CSV and JSON backup download events completed, subscription status and persisted balances verified after reload. Backend regression suite covers isolation, auth/CSRF, expiry, undo, migrations and revision conflict. No automated merchant billing or physical-device sign-in test claimed.
