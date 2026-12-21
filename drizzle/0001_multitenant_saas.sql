CREATE TABLE IF NOT EXISTS saas_admin (id INTEGER PRIMARY KEY CHECK(id=1), user_id TEXT NOT NULL UNIQUE, bound_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS saas_business (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, owner_email TEXT NOT NULL DEFAULT '', name TEXT NOT NULL, settings TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, write_token TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS saas_business_owner ON saas_business(owner_id,created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS saas_customer (business_id TEXT NOT NULL, id TEXT NOT NULL, sequence INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (business_id,id), FOREIGN KEY (business_id) REFERENCES saas_business(id));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS saas_customer_sequence ON saas_customer(business_id,sequence);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS saas_worker (business_id TEXT NOT NULL, id TEXT NOT NULL, sequence INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (business_id,id), FOREIGN KEY (business_id) REFERENCES saas_business(id));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS saas_worker_sequence ON saas_worker(business_id,sequence);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS saas_transaction (business_id TEXT NOT NULL, id TEXT NOT NULL, sequence INTEGER NOT NULL, data TEXT NOT NULL, voided_at TEXT, PRIMARY KEY (business_id,id), FOREIGN KEY (business_id) REFERENCES saas_business(id));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS saas_transaction_sequence ON saas_transaction(business_id,sequence);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS saas_subscription (business_id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK(status IN ('trial','active','suspended','cancelled')), valid_until TEXT, monthly_fee INTEGER, requested_at TEXT, request_note TEXT, updated_at TEXT NOT NULL, FOREIGN KEY (business_id) REFERENCES saas_business(id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS saas_subscription_receipt (business_id TEXT NOT NULL, id TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), reference TEXT NOT NULL, recorded_at TEXT NOT NULL, recorded_by TEXT NOT NULL, PRIMARY KEY (business_id,id), UNIQUE (business_id,reference), FOREIGN KEY (business_id) REFERENCES saas_business(id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS saas_audit (business_id TEXT NOT NULL, id TEXT NOT NULL, actor_id TEXT NOT NULL, action TEXT NOT NULL, revision INTEGER NOT NULL, record_id TEXT, created_at TEXT NOT NULL, PRIMARY KEY (business_id,id), FOREIGN KEY (business_id) REFERENCES saas_business(id));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS saas_audit_sequence ON saas_audit(business_id,revision);
