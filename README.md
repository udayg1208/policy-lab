# Policy Lab

Policy Lab tests company spending policies against past transactions before they go live. A policy can be created in the web app or by asking Claude, and both work on the same database.

There is **no AI in this app** and no AI key anywhere in it. Claude is an outside client that calls the app through MCP. Every decision comes from one pure TypeScript function, `evaluateTransaction` in `lib/engine/evaluate.ts`.

## How a transaction is decided

Rules are checked in this order. The first match decides, and every other match is still recorded.

| Order | Rule | Decision |
|---|---|---|
| 1 | Restricted vendor | Blocked |
| 2 | Blocked category (any amount, or above a set amount) | Blocked |
| 3 | Hard limit | Blocked |
| 4 | Category approval (any amount, or above a set amount) | Needs approval |
| 5 | Approval threshold (the highest one exceeded) | Needs approval |
| 6 | Nothing matched | Allowed |

- **Limits are exclusive.** With a threshold of ₹25,000, exactly ₹25,000 is allowed and ₹25,000.01 needs approval.
- **Amounts are compared as whole paise**, so floating point never affects an outcome.
- **Vendor names must match in full**, ignoring capitals, spaces and punctuation. Restricting "Orbit" does not block "Orbital Freight".
- **Department policies skip other departments' transactions** and report how many were skipped.
- If a category approval and a threshold both match, both approvers are required.

## Versions and publishing

Changing rules or department saves a new draft version. Old versions and simulations are never altered.

`draft` → simulate → `approved` by a person in the web app → `published` from the web app or by Claude

No MCP tool can approve a policy, so Claude cannot publish anything a person has not reviewed.

## MCP server

- Endpoint: `https://YOUR-APP.vercel.app/api/mcp`
- Transport: stateless Streamable HTTP, built on `@modelcontextprotocol/server` v2

| Tool | What it does |
|---|---|
| `create_policy` | Create a draft policy |
| `list_policies` | List policies and available datasets |
| `update_policy` | Edit a policy. Rule changes save a new draft version |
| `simulate_transactions` | Test a version against a dataset and save the outcome |
| `get_simulation_results` | Read each transaction's decision, rule and explanation |
| `get_policy_impact` | Compare two versions on the same transactions |
| `publish_policy` | Publish a version that a person has approved |

### Connect Claude

1. In Claude, open **Customize > Connectors**.
2. Select **Add**, then **Add custom connector**.
3. Name it Policy Lab, paste the endpoint URL, and select **Add**. No sign-in is needed.
4. Turn on Policy Lab in a new chat and ask: *"Create a Policy Lab policy for Marketing. The marketing director approves anything over ₹40,000 and gift cards are blocked. Then test it on the Q3 transactions."*

The app's **Connect Claude** page shows the exact URL and can check the connection.

## Run it locally

You need Node 22 or later and a Postgres database (Supabase or local).

```bash
npm install
cp .env.example .env.local    # then fill in DATABASE_URL
npm run db:migrate
npm run db:seed               # fictional demo data
npm run dev
```

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Supabase transaction pooler string (port 6543). `POSTGRES_URL` also works |
| `APP_URL` | No | Public address used in links that MCP tools return |
| `MCP_ACCESS_TOKEN` | No | If set, `/api/mcp` needs it as a Bearer token or `?key=` |
| `DATABASE_CA_CERT` | No | Supabase CA certificate. If set, the database certificate is verified |

## Deploy

1. Create a Supabase project and run `supabase/migrations/20261223000000_init.sql` in its SQL editor (or `npm run db:migrate`).
2. Import this repository in Vercel and add `DATABASE_URL`.
3. Deploy, open the site and choose **Load demo data**.
4. Check the live endpoint: `npm run mcp:check -- https://YOUR-APP.vercel.app/api/mcp`

## Tests

```bash
createdb policylab_test       # the name must contain "test", because its tables are rebuilt
TEST_DATABASE_URL=postgresql://localhost/policylab_test npm test
```

`tests/engine.test.ts` covers boundaries, overlapping rules and invalid input. `tests/mcp.test.ts` connects a real MCP client to the real route and database and runs every tool.

## Security

- The browser never receives a database key. Row level security is on with no policies, so Supabase's public API can read nothing.
- **The app has no user accounts.** Anyone with the link can create, edit, approve and publish, and the approver's name is typed, not verified. That suits a public demo and is not suitable for real financial data.
- `MCP_ACCESS_TOKEN` protects the MCP endpoint only, not the web app.
