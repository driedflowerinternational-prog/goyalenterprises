# Goyal Enterprises Inventory (Next.js)

Next.js 16 / React / TypeScript version of the standalone v6 inventory app. Data is stored in a
local SQLite file; nothing is sent to an outside service except the Swipe reads you request.

## Run

Needs Node.js 22.13 or newer.

1. `npm install`
2. `npm run build`, then `npm start`
3. Open http://127.0.0.1:3000

On a Mac you can instead double-click **Start Goyal Inventory.command**, which does steps 1–3. Keep its
window open while using the app.

Use `npm run dev` instead of step 2 while changing the code.

## Data

- Everything is in `inventory.sqlite3` in this folder (change with `GE_DB`). A new database starts
  with the v6 opening stock.
- To move from the Python version, stop both servers and copy its `inventory.sqlite3` here, or
  restore a JSON backup in **Activity & backup**. Do not run both versions side by side: their
  databases are independent.
- Enter real quantities on the **Update stock** screen.
- Add new customers on the **Customers** screen, then add their products there.
- A JSON backup is written automatically every day the app is used (last 90 kept) to `backups/`, or to
  `GE_BACKUP_DIR`. Point that at a cloud-synced folder so a broken computer does not lose the data.
- **Activity & backup → Start fresh** clears trial data and sets the go-live date.
- A restore point is kept before every save (last 200), under **Activity & backup**. They live in the
  database file itself.

## Online use

See [DEPLOY.md](DEPLOY.md). On this computer there is no sign-in and the app refuses connections from
elsewhere. Online it uses Supabase, and only signed-in addresses listed in `ALLOWED_EMAILS` get in.

## Code

| Path | Contents |
| --- | --- |
| `app/` | One folder per screen, plus `api/inventory` and `api/swipe` |
| `components/` | Shell, shared state, UI pieces and entry dialogs |
| `lib/domain.ts` | Units, balances and stock changes |
| `lib/planning.ts` | Purchase planning and alerts |
| `lib/daily.ts`, `lib/parser.ts` | Forming and packaging entries, list reading |
| `lib/stock-count.ts`, `lib/corrections.ts` | Physical counts, removals and cancellations |
| `lib/swipe.ts` | Swipe mapping and import rules |
| `lib/swipe-sync.ts` | Automatic stock changes from new, edited and cancelled Swipe documents |
| `lib/server/` | Sign-in, SQLite / Supabase storage, backups and Swipe API access |
| `supabase/schema.sql` | Online database set-up |
| `proxy.ts` | Sign-in online; this-computer-only locally |
| `public/ocr/` | Bundled Tesseract OCR (runs in the browser) |
| `tests/` | Automated tests (`npm test`); they use a temporary database |
