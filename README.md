# RestockFlow

**Zero-Stock Detection, Bangalore Priority Map & AI Supplier Outreach**

RestockFlow is a full-stack Next.js (App Router + TypeScript + Tailwind CSS) operations workbench for D2C, marketplace (Amazon, Flipkart, Shopify), and quick-commerce (Blinkit) inventory teams. It detects stock-outs and incoming order shortfalls in real time, ranks local Bangalore wholesale hubs on a live priority map, automates supplier outreach via chat or voice, manages PO approvals & GRN check-in, and unblocks waiting orders in strict FIFO order.

---

## Quick Start (Zero API Keys Required)

RestockFlow runs completely out of the box with zero paid API keys. State is persisted atomically in `data/store.json` (auto-created from seeded Bangalore demo data on first request).

```bash
# 1. Install dependencies
npm install

# 2. Start the development server
npm run dev
```

Or run the production build locally:

```bash
npm run build
npm run start
```

Open **[http://localhost:3000](http://localhost:3000)**.

---

## Optional API Keys & `.env.local` Reference

**Google Maps API is NOT needed.** The map uses Leaflet with free CartoDB Positron / OpenStreetMap tiles, Haversine distance math runs locally, and AI/voice features include deterministic fallbacks and a built-in Browser Voice Call Simulator.

| Capability | Default (0 Keys Needed) | Optional Live Upgrade (`.env.local`) |
| :--- | :--- | :--- |
| **Bangalore Priority Map** | Leaflet + CartoDB Positron / OpenStreetMap tiles + Haversine km | None needed (Google Maps API not required) |
| **Supplier Ranking (0–100)** | Deterministic 4-part engine (SLA, Margin, Distance, Reliability/MOQ) | None needed |
| **Messy Order Parser & Supplier Chat** | Deterministic local regex/fuzzy SKU matcher & grounded reply simulator (`AI: Fallback Local`) | `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-flash-lite-latest` (`AI: Gemini`) |
| **Outbound AI Voice Call** | Built-in Browser Voice Call Simulator using Web Speech API (`Voice: Browser Sim`) | `VOICE_PROVIDER` (`bolna` \| `retell` \| `webhook`), `VOICE_API_KEY`, `VOICE_AGENT_ID`, `VOICE_WEBHOOK_URL`, `VOICE_FROM_NUMBER` |
| **Telegram Stock-Out Alerts** | In-app actionable alert feed (`Telegram: Off`) | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (`Telegram: On`) |
| **WhatsApp & Email PO Outreach** | Direct `https://wa.me/<digits>?text=...` deep links & formatted PO email/print modal | None needed |

Example `.env.local` (all values optional):

```env
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-flash-lite-latest

TELEGRAM_BOT_TOKEN=123456789:your-telegram-bot-token
TELEGRAM_CHAT_ID=-1001234567890

# VOICE_PROVIDER: bolna | retell | webhook
VOICE_PROVIDER=bolna
VOICE_API_KEY=your-voice-provider-api-key
VOICE_AGENT_ID=your-voice-agent-id
VOICE_WEBHOOK_URL=https://your-voice-webhook.example.com/call
VOICE_FROM_NUMBER=+918000000000
```

---

## Bangalore Priority Map & Seeded Demo Data

> **Demo Data Notice:** All seeded warehouse coordinates, 16 everyday-essentials SKUs, 8 Bangalore wholesale hubs, 128 supplier quotes, baseline alerts, and the Before vs. After timeline are clearly marked as **Demo Data** (`isDemoData: true`).

- **Central Warehouse:** `Yeshwanthpur Hub, Bangalore` (`13.0285, 77.5409`)
- **8 Seeded Bangalore Supplier Hubs:**
  - **Chickpet Wholesale Hub** (`sup-chickpet`, `12.9684, 77.5772`, default editable phone **`+918467846891`**) — Urgent same-day 2h city pickup
  - **SP Road Utility Traders** (`sup-sp-road`, `12.9634, 77.5836`)
  - **KR Market Bulk Depot** (`sup-kr-market`, `12.9632, 77.5762`)
  - **Peenya Industrial Supply** (`sup-peenya`, `13.0285, 77.5197`)
  - **Majestic Express Distributors** (`sup-majestic`, `12.9767, 77.5713`)
  - **Koramangala Spot Stockist** (`sup-koramangala`, `12.9352, 77.6245`)
  - **Whitefield Regional Depot** (`sup-whitefield`, `12.9698, 77.7500`)
  - **Electronic City Trade Hub** (`sup-ecity`, `12.8456, 77.6603`)
- **Priority Color Coding & Failover:**
  - **Red `#DC2626` (`P1`):** Priority 1 (Buy First) — connected to Yeshwanthpur Hub via dashed route polyline
  - **Amber `#EA580C` (`P2`):** Priority 2 (Backup)
  - **Blue `#2563EB` (`P3`):** Priority 3 (Alternate)
  - **Grey `#94A3B8` (`OOS`):** Out of Stock
- **SLA Urgency Flip:** Under a **Normal 48h SLA** for `RF-BTL-1000` (Insulated Steel Water Bottle 1L), **Peenya Industrial Supply** (`18h`, lowest landed cost) ranks `P1 Red`. Switching to **Urgent 6h SLA** (e.g., the `2:00 PM Amazon Order` demo trigger) flips **Chickpet Wholesale Hub** (`2h` ETA, `+918467846891`) to `P1 Red`. Toggling Chickpet OOS automatically fails over the draft PO to the next fastest backup.
- **Tier 3 B2B Fallbacks (`All Suppliers Dry`):** If all 8 Bangalore suppliers are OOS for a SKU, RestockFlow emits a critical `PAUSE_CHANNEL` alert with 4 direct Tier 3 B2B search links (IndiaMART, Udaan, Amazon Business, Google Shopping).
- **Editable Supplier Contacts:** Any supplier's phone number and contact details can be edited directly in the Map side panel or Outreach Console (`PATCH /api/suppliers/[id]`).

---

## REST API Endpoints (`src/app/api/**`)

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/api/state` | `GET` / `POST` | Read current state, KPIs, and integration status; `POST { "action": "reset" }` resets `data/store.json` to clean demo seed |
| `/api/inventory/[skuCode]` | `PATCH` | Adjust `stockOnHand` / `reorderPoint`, auto-creating `BUY_MORE` / `PAUSE_CHANNEL` alerts and draft POs |
| `/api/orders` | `POST` | Process an incoming order (idempotent on `externalOrderId`), fulfilling from stock or creating `blocked_oos` + draft PO |
| `/api/orders/simulate` | `POST` | Trigger 1-click scenarios (`amazon-2pm`, `stock-zero`, `all-dry`) with unique `externalOrderId` per run |
| `/api/webhooks/order` | `POST` | Idempotent external/n8n order webhook (`duplicate: true` on repeats) + non-blocking Telegram dispatch |
| `/api/suppliers/quote` | `PATCH` | Toggle `inStock` or edit quote pricing/MOQ/ETA and trigger automatic `P1 -> P2` draft PO failover |
| `/api/suppliers/[id]` | `PATCH` | Edit supplier phone number (e.g., Chickpet `+918467846891`), name, contact person, email, or notes |
| `/api/purchase-orders/[id]` | `PATCH` | Execute PO lifecycle actions (`approve`, `switch-supplier`, `update-terms`, `reject`, `receive` with strict FIFO order unblocking) |
| `/api/ai/parse-order` | `POST` | Parse unstructured WhatsApp/email order text into SKU lines (`Gemini` or `Fallback Local`) |
| `/api/outreach/chat` | `POST` | Grounded AI/fallback supplier chat returning structured `{ confirmed, unitPrice, qty, etaHours, summary }` extraction |
| `/api/outreach/voice-call` | `POST` | Trigger live outbound voice call (`bolna`/`retell`/`webhook`) or save Browser Voice Simulator transcript (`save-simulator`) |

---

## n8n Workflow Automation (`n8n/restockflow-workflow.json`)

An importable n8n workflow is included at `n8n/restockflow-workflow.json`:

1. Open your n8n instance and choose **Import from File** -> select `n8n/restockflow-workflow.json`.
2. Ensure RestockFlow is running locally on `http://localhost:3000` (or update the HTTP Request node URLs if deployed elsewhere).
3. Configure your Telegram credential in the `Telegram Alert` node if desired (`TELEGRAM_CHAT_ID`).
4. Flow execution:
   - `Webhook Trigger` (`POST /webhook/restockflow-order`)
   - -> `POST Order Webhook` (`POST http://localhost:3000/api/webhooks/order`)
   - -> `IF Alert & Not Duplicate` (`{{$json.alert !== null && !$json.duplicate}}`)
   - -> `Telegram Alert` (`{{$json.alert.title}}`, `{{$json.alert.message}}`) & `IF Urgent SLA <= 6h` (`{{$json.order && $json.order.slaHours <= 6 && $json.purchaseOrder}}`)
   - -> `Wait 15m` -> `POST Outbound Voice Call` (`POST http://localhost:3000/api/outreach/voice-call`)

---

## Verification Commands

```bash
# Run core engine and AI/adapter unit tests (Node native type stripping)
node --experimental-strip-types --test src/lib/engine.test.ts src/lib/ai.test.ts

# TypeScript strict check
npx tsc --noEmit

# Validate n8n workflow JSON
node -e "JSON.parse(require('fs').readFileSync('n8n/restockflow-workflow.json','utf8'))"

# ESLint
npm run lint

# Production build
npm run build
```
