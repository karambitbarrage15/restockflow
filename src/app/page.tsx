import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  CheckCircle2,
  MapPin,
  MessageSquare,
  PackageCheck,
  PhoneCall,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Workflow,
} from "lucide-react";

const WORKFLOW_STEPS = [
  {
    bg: "bg-[#F6D0C7]",
    icon: ShieldAlert,
    title: "Detect shortfalls immediately",
    body: "Watches stock levels, reorder points, and incoming Amazon, Blinkit, Flipkart, Shopify, CSV, or webhook orders — catching gaps the second they appear instead of hours later.",
    meta: "Triggers on stock = 0 or SLA risk",
  },
  {
    bg: "bg-[#D0E5F2]",
    icon: MapPin,
    title: "Rank 8 Bangalore hubs live",
    body: "Scores every supplier on delivery SLA (40%), landed margin (25%), distance from Yeshwanthpur Hub (20%), and reliability (15%). Automatically flips P1 Red when urgent.",
    meta: "Free Esri map · No API key needed",
  },
  {
    bg: "bg-[#E2F298]",
    icon: PhoneCall,
    title: "Text, alert & call automatically",
    body: "Initiates the supplier PO text right in Outreach & POs, pushes an actionable card to Discord with a 1-tap WhatsApp link, and places outbound AI calls via CallKaro.",
    meta: "Failover to P2 & B2B links if dry",
  },
];

const INTEGRATIONS = [
  { name: "Gemini AI", role: "Order parsing & chat replies", live: true },
  { name: "CallKaro AI", role: "Real outbound supplier calls", live: true },
  { name: "Discord Webhooks", role: "Instant BUY MORE alerts", live: true },
  { name: "Esri + Leaflet", role: "Free Bangalore priority map", live: true },
  { name: "WhatsApp wa.me", role: "One-tap drafted PO text", live: true },
  { name: "n8n Workflow", role: "Importable webhook recipe", live: true },
];

const COMPARISON_ROWS = [
  {
    step: "Notice stock-out",
    manual: "2–3 hrs after order arrives",
    auto: "Instant (< 1 sec)",
  },
  {
    step: "Find nearest hub",
    manual: "Call 3–4 dealers from memory",
    auto: "Auto-ranked P1 / P2 / P3",
  },
  {
    step: "Send supplier text",
    manual: "Type SKU, qty, GST manually",
    auto: "Auto-drafted + Discord push",
  },
  {
    step: "Confirm rate & ETA",
    manual: "Back-and-forth phone chase",
    auto: "CallKaro AI / Outreach console",
  },
  {
    step: "Unblock orders",
    manual: "Update sheets by hand",
    auto: "Receive GRN → FIFO unblock",
  },
];

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F0F0F0] text-[#1C1C1A]">
      {/* Loopsii Capsule Pill Header */}
      <header className="sticky top-0 z-40 px-4 pt-3 sm:px-6">
        <div className="mx-auto flex h-14 max-w-[1340px] items-center justify-between gap-4 rounded-full border border-[#1C1C1A]/25 bg-white/95 px-4 shadow-[0_2px_10px_-4px_rgba(28,28,26,0.08)] backdrop-blur-md sm:px-5">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 py-1 text-left"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="12"
                r="8.5"
                stroke="#1C1C1A"
                strokeWidth="2.4"
                strokeDasharray="42 12"
                strokeLinecap="round"
              />
              <path
                d="M15.5 6.5L18.5 9.5L14.5 10.5"
                stroke="#1C1C1A"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-[16px] font-bold uppercase tracking-[-0.04em] text-[#1C1C1A]">
              RestockFlow
            </span>
          </Link>

          <nav
            aria-label="Landing navigation"
            className="hidden items-center gap-7 md:flex"
          >
            <a
              href="#how-it-works"
              className="text-[13px] font-medium text-[#1C1C1A]/80 transition-colors hover:text-[#1C1C1A]"
            >
              Why RestockFlow
            </a>
            <a
              href="#features"
              className="text-[13px] font-medium text-[#1C1C1A]/80 transition-colors hover:text-[#1C1C1A]"
            >
              Features
            </a>
            <a
              href="#compare"
              className="text-[13px] font-medium text-[#1C1C1A]/80 transition-colors hover:text-[#1C1C1A]"
            >
              Impact
            </a>
            <a
              href="#integrations"
              className="text-[13px] font-medium text-[#1C1C1A]/80 transition-colors hover:text-[#1C1C1A]"
            >
              Integrations
            </a>
          </nav>

          {/* Signature Loopsii Dual Dark CTA Pill */}
          <div className="flex shrink-0 items-center gap-1">
            <Link
              href="/app"
              aria-label="Open RestockFlow Console"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#1C1C1A] text-white transition-colors hover:bg-[#C4F041] hover:text-[#1C1C1A]"
            >
              <ArrowUpRight className="h-4 w-4" />
            </Link>
            <Link
              href="/app"
              className="inline-flex h-10 items-center rounded-full bg-[#1C1C1A] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#C4F041] hover:text-[#1C1C1A]"
            >
              Open Console
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Asymmetric Split Hero (Loopsii composition) */}
        <section className="mx-auto max-w-[1340px] px-5 pb-10 pt-10 sm:px-8 sm:pt-14">
          <div className="grid grid-cols-1 items-end gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h1 className="text-balance text-5xl font-semibold leading-[0.98] tracking-[-0.04em] text-[#1C1C1A] sm:text-6xl lg:text-[66px]">
                One app for
                <br />
                zero stock-outs
              </h1>
            </div>

            <div className="lg:col-span-5 lg:pb-1">
              <p className="max-w-[36ch] text-[15px] font-medium leading-[1.35] tracking-[-0.01em] text-[#1C1C1A] sm:text-[17px]">
                The automated replenishment hub for sellers. Keeps your 0-stock
                alerts, Bangalore suppliers, Discord and CallKaro AI calls
                connected.
              </p>
            </div>
          </div>
        </section>

        {/* Architectural Blueprint Mosaic Frame */}
        <section aria-label="Automated restock visual" className="relative overflow-hidden">
          <div className="h-7 border-t border-[#D2D2D2]" />

          <div className="border-y border-[#D2D2D2]">
            <div className="relative mx-auto max-w-[1080px] border-x border-[#D2D2D2]">
              {/* Corner registration dots & blueprint callouts */}
              <span
                aria-hidden="true"
                className="absolute -left-[3.5px] -top-[3.5px] z-10 h-[6px] w-[6px] bg-[#1C1C1A]"
              />
              <span
                aria-hidden="true"
                className="absolute -right-[3.5px] -top-[3.5px] z-10 h-[6px] w-[6px] bg-[#1C1C1A]"
              />
              <span
                aria-hidden="true"
                className="absolute -bottom-[3.5px] -left-[3.5px] z-10 h-[6px] w-[6px] bg-[#1C1C1A]"
              />
              <span
                aria-hidden="true"
                className="absolute -bottom-[3.5px] -right-[3.5px] z-10 h-[6px] w-[6px] bg-[#1C1C1A]"
              />

              <span className="pointer-events-none absolute -top-5 right-full hidden pr-2 font-mono text-[10px] tracking-[0.06em] uppercase text-[#1C1C1A]/80 md:block whitespace-nowrap">
                Stock Alerts
              </span>
              <span className="pointer-events-none absolute -top-5 left-full hidden pl-2 font-mono text-[10px] tracking-[0.06em] uppercase text-[#1C1C1A]/80 md:block whitespace-nowrap">
                Auto-Calls
              </span>
              <span className="pointer-events-none absolute -bottom-5 left-full hidden pl-2 font-mono text-[10px] tracking-[0.06em] uppercase text-[#1C1C1A]/80 md:block whitespace-nowrap">
                Supplier Hubs
              </span>

              {/* 10x3 Geometric Bauhaus-style Loopsii Mosaic */}
              <Link
                href="/app"
                title="Open RestockFlow Console"
                className="block bg-[#F0F0F0] transition-opacity hover:opacity-95"
              >
                <svg
                  viewBox="0 0 1000 300"
                  className="block h-auto w-full"
                  role="img"
                  aria-label="RestockFlow geometric modular workflow mosaic"
                >
                  {/* Row 1 (y: 0..100) */}
                  <polygon points="50,5 95,50 50,95 5,50" fill="#BCE6FA" />
                  <path d="M 100 0 V 100 H 200 V 60 A 60 60 0 0 1 140 0 Z" fill="#AAC2AA" />
                  <path d="M 200 0 H 300 V 45 A 55 55 0 0 1 245 100 H 200 Z" fill="#FA8E66" />
                  <polygon points="450,5 495,50 450,95 405,50" fill="#C4F041" />
                  <path d="M 500 100 V 48 A 50 50 0 0 1 600 48 V 100 Z" fill="#AAC2AA" />
                  <path d="M 600 0 H 640 A 60 60 0 0 0 700 60 V 100 H 600 Z" fill="#C4F041" />
                  <path d="M 700 0 V 100 H 800 V 60 A 60 60 0 0 1 740 0 Z" fill="#AAC2AA" />
                  <rect x="800" y="0" width="100" height="100" fill="#F3BD77" />

                  {/* Row 2 (y: 100..200) */}
                  <rect x="100" y="100" width="100" height="100" fill="#C4F041" />
                  <polygon points="200,200 300,100 300,200" fill="#F3BD77" />
                  <polygon points="300,200 400,100 400,200" fill="#FA8E66" />
                  <path d="M 400 100 H 500 V 200 H 460 A 60 60 0 0 0 400 140 Z" fill="#BCE6FA" />

                  {/* Focal Coral Circle Badge + Restock Loop Arrow in Col 6 */}
                  <circle cx="550" cy="150" r="46" fill="#FA8E66" />
                  <path
                    d="M 560 138 A 14 14 0 1 0 563 156"
                    fill="none"
                    stroke="#1C1C1A"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                  />
                  <polygon points="562,128 572,141 554,143" fill="#1C1C1A" />

                  <rect x="600" y="100" width="100" height="100" fill="#BCE6FA" />
                  <path d="M 700 200 V 140 A 60 60 0 0 0 760 100 H 800 V 200 Z" fill="#AAC2AA" />
                  <polygon points="850,105 895,150 850,195 805,150" fill="#AAC2AA" />
                  <path d="M 900 100 H 1000 V 200 H 960 A 60 60 0 0 0 900 140 Z" fill="#C4F041" />

                  {/* Row 3 (y: 200..300) */}
                  <path d="M 0 300 V 260 A 60 60 0 0 0 60 200 H 100 V 300 Z" fill="#AAC2AA" />
                  <path d="M 100 300 V 260 A 60 60 0 0 0 160 200 H 200 V 300 Z" fill="#D9F35F" />
                  <polygon points="300,200 400,300 300,300" fill="#AAC2AA" />
                  <path d="M 400 300 A 100 100 0 0 1 500 200 A 100 100 0 0 1 400 300 Z" fill="#FA8E66" />
                  <path d="M 500 300 V 200 H 540 A 60 60 0 0 1 600 260 V 300 Z" fill="#AAC2AA" />
                  <polygon points="600,200 700,300 600,300" fill="#D9F35F" />
                  <path d="M 700 300 V 248 A 50 50 0 0 1 800 248 V 300 Z" fill="#BCE6FA" />
                  <polygon points="800,300 900,200 900,300" fill="#C4F041" />
                  <rect x="900" y="200" width="100" height="100" fill="#C4F041" />
                </svg>
              </Link>
            </div>
          </div>

          {/* Faint coral blueprint strip matching bottom edge of Loopsii hero */}
          <div
            className="h-10 border-b border-[#E2E2E2]"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(255, 110, 110, 0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 110, 110, 0.14) 1px, transparent 1px)",
              backgroundSize: "28px 28px",
            }}
          />
        </section>

        {/* How It Works */}
        <section
          id="how-it-works"
          className="mx-auto max-w-[1200px] px-5 py-14 sm:px-6"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-3xl font-bold tracking-[-0.03em] text-[#1C1C1A]">
                How RestockFlow runs
              </h2>
              <p className="mt-2 max-w-xl text-sm text-[#6B6B66]">
                One loop from missed order to confirmed backup supply across 8
                Bangalore wholesale markets.
              </p>
            </div>
            <span className="font-hand text-2xl font-semibold text-[#6B6B66]">
              zero guesswork
            </span>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
            {WORKFLOW_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className={`flex flex-col justify-between rounded-2xl border border-[#1C1C1A]/10 p-6 transition-transform duration-150 hover:-translate-y-0.5 ${item.bg}`}
                >
                  <div>
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1C1C1A]">
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="mt-5 text-lg font-bold tracking-[-0.02em] text-[#1C1C1A]">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#1C1C1A]/80">
                      {item.body}
                    </p>
                  </div>
                  <p className="mt-6 font-mono text-[11px] font-medium text-[#1C1C1A]/75">
                    {item.meta}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Feature Bento Grid */}
        <section
          id="features"
          className="mx-auto max-w-[1200px] px-5 py-14 sm:px-6"
        >
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Map Highlight */}
            <div className="lp-card flex flex-col justify-between p-6 lg:col-span-7 sm:p-8">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F6F6F4] px-3 py-1 font-mono text-[11px] font-medium text-[#1C1C1A]">
                  <MapPin className="h-3.5 w-3.5 text-[#DC2626]" />
                  Bangalore Priority Map
                </div>
                <h3 className="mt-4 text-2xl font-bold tracking-[-0.03em] text-[#1C1C1A]">
                  Every fallback supplier, color-coded by urgency.
                </h3>
                <p className="mt-2 max-w-[54ch] text-sm leading-relaxed text-[#6B6B66]">
                  Toggle SLA from 48h to 6h and watch Red P1 shift immediately
                  from Peenya Industrial Supply to Chickpet Wholesale Hub. Mark
                  a hub dry to trigger automatic failover or Tier 3 B2B links.
                </p>
              </div>

              <div className="mt-6 flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F6F6F4] px-3 py-1.5 text-xs font-medium text-[#1C1C1A]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
                  P1 Primary
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F6F6F4] px-3 py-1.5 text-xs font-medium text-[#1C1C1A]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#EA580C]" />
                  P2 Backup
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F6F6F4] px-3 py-1.5 text-xs font-medium text-[#1C1C1A]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#2563EB]" />
                  P3 Tertiary
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F6F6F4] px-3 py-1.5 text-xs font-medium text-[#6B6B66]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#94A3B8]" />
                  Out of stock
                </span>
              </div>
            </div>

            {/* Outreach Highlight */}
            <div className="lp-card flex flex-col justify-between p-6 lg:col-span-5 sm:p-8">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E2F298] px-3 py-1 font-mono text-[11px] font-medium text-[#1C1C1A]">
                  <MessageSquare className="h-3.5 w-3.5" />
                  Outreach &amp; POs
                </div>
                <h3 className="mt-4 text-2xl font-bold tracking-[-0.03em] text-[#1C1C1A]">
                  Live chat, quick prompts &amp; real AI calls.
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#6B6B66]">
                  Demo automated outreach with Gemini supplier chat, one-click
                  negotiation questions, a free browser voice simulator, or live
                  outbound dialing through CallKaro AI.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded-full border border-[#E2E2E2] bg-[#F6F6F4] px-2.5 py-1 text-[#1C1C1A]">
                  Confirm ETA?
                </span>
                <span className="rounded-full border border-[#E2E2E2] bg-[#F6F6F4] px-2.5 py-1 text-[#1C1C1A]">
                  4% discount?
                </span>
                <span className="rounded-full border border-[#E2E2E2] bg-[#F6F6F4] px-2.5 py-1 text-[#1C1C1A]">
                  2h Porter pickup?
                </span>
              </div>
            </div>

            {/* PO / GRN Card */}
            <div className="lp-card p-6 lg:col-span-5 sm:p-8">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#D0E5F2] px-3 py-1 font-mono text-[11px] font-medium text-[#1C1C1A]">
                <PackageCheck className="h-3.5 w-3.5" />
                PO &amp; GRN Unblocking
              </div>
              <h3 className="mt-4 text-xl font-bold tracking-[-0.02em] text-[#1C1C1A]">
                Close the loop with one click.
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#6B6B66]">
                Approve draft POs with GST + freight margin checks, print clean
                purchase orders, and receive stock (GRN) to automatically
                unblock waiting marketplace orders in FIFO order.
              </p>
            </div>

            {/* Failover / Safety Card */}
            <div className="lp-card p-6 lg:col-span-7 sm:p-8">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F6D0C7] px-3 py-1 font-mono text-[11px] font-medium text-[#1C1C1A]">
                <RefreshCw className="h-3.5 w-3.5" />
                Built-in Failover
              </div>
              <h3 className="mt-4 text-xl font-bold tracking-[-0.02em] text-[#1C1C1A]">
                What if Priority 1 runs dry?
              </h3>
              <p className="mt-2 max-w-[56ch] text-sm leading-relaxed text-[#6B6B66]">
                RestockFlow promotes the next in-stock Bangalore hub immediately
                and recalculates landed margin. If all 8 local hubs are out of
                stock, it raises a <span className="font-mono text-xs text-[#1C1C1A]">PAUSE_CHANNEL</span>{" "}
                alert with direct IndiaMART, Udaan, Amazon Business, and Google
                Shopping sourcing links.
              </p>
            </div>
          </div>
        </section>

        {/* Manual vs RestockFlow */}
        <section
          id="compare"
          className="mx-auto max-w-[1200px] px-5 py-14 sm:px-6"
        >
          <div className="lp-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E8E3] bg-[#F6F6F4] px-6 py-4">
              <div>
                <h2 className="text-xl font-bold tracking-[-0.02em] text-[#1C1C1A]">
                  Manual tracking vs. RestockFlow
                </h2>
                <p className="text-xs text-[#6B6B66]">
                  Illustrative demo workflow based on urgent marketplace replenishment.
                </p>
              </div>
              <span className="font-hand rounded-full bg-[#C4F041] px-4 py-1 text-xl font-bold leading-none text-[#1C1C1A]">
                ~3.5 hrs → &lt; 1 min
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E8E8E3] font-mono text-[11px] uppercase tracking-[0.06em] text-[#6B6B66]">
                    <th className="px-6 py-3 font-medium">Step</th>
                    <th className="px-6 py-3 font-medium">Manual process</th>
                    <th className="px-6 py-3 font-medium">With RestockFlow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E8E3]">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.step} className="hover:bg-[#F6F6F4]">
                      <td className="px-6 py-3.5 font-semibold text-[#1C1C1A]">
                        {row.step}
                      </td>
                      <td className="px-6 py-3.5 text-[#6B6B66]">
                        {row.manual}
                      </td>
                      <td className="px-6 py-3.5 font-medium text-[#0F6E57]">
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          {row.auto}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Integrations */}
        <section
          id="integrations"
          className="mx-auto max-w-[1200px] px-5 py-12 sm:px-6"
        >
          <div className="text-center">
            <h2 className="text-2xl font-bold tracking-[-0.03em] text-[#1C1C1A]">
              Connected stack
            </h2>
            <p className="mt-1.5 text-sm text-[#6B6B66]">
              Every adapter ships with a safe local fallback — nothing breaks in
              a live demo.
            </p>
          </div>

          <div className="mt-7 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            {INTEGRATIONS.map((item) => (
              <div
                key={item.name}
                className="lp-card flex flex-col justify-between p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <Sparkles className="h-3.5 w-3.5 text-[#0F6E57]" />
                  <span className="h-2 w-2 rounded-full bg-[#C4F041] ring-1 ring-[#1C1C1A]/20" />
                </div>
                <div className="mt-4">
                  <div className="text-sm font-semibold text-[#1C1C1A]">
                    {item.name}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-snug text-[#6B6B66]">
                    {item.role}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="mx-auto max-w-[1200px] px-5 pb-20 pt-8 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-[#1C1C1A] p-8 text-white sm:flex-row sm:items-center sm:p-12">
            <div>
              <h2 className="text-2xl font-bold tracking-[-0.03em] sm:text-3xl">
                Ready to run the live demo?
              </h2>
              <p className="mt-2 max-w-lg text-sm text-white/70">
                Open the console, trigger a 2PM Amazon order, watch Discord ping
                and the Bangalore map flip to Chickpet, and place a live call.
              </p>
            </div>
            <Link
              href="/app"
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#C4F041] px-6 py-3 text-sm font-semibold text-[#1C1C1A] transition-colors hover:bg-[#E0F661]"
            >
              Open RestockFlow
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E2E2E2] bg-white">
        <div className="mx-auto max-w-[1200px] px-5 py-12 sm:px-6">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#C4F041]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#1C1C1A]" />
                </span>
                <span className="text-base font-bold tracking-[-0.03em] text-[#1C1C1A]">
                  RestockFlow
                </span>
              </div>
              <p className="max-w-xs text-xs leading-relaxed text-[#6B6B66]">
                Automated replenishment, supplier triage, and outbound AI
                calling for multi-channel e-commerce &amp; quick-commerce teams.
              </p>
            </div>

            <div>
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#1C1C1A]">
                Product
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[#6B6B66]">
                <li>
                  <Link href="/app" className="hover:text-[#1C1C1A]">
                    Replenishment Desk
                  </Link>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-[#1C1C1A]">
                    How it works
                  </a>
                </li>
                <li>
                  <a href="#features" className="hover:text-[#1C1C1A]">
                    Priority Map &amp; Outreach
                  </a>
                </li>
                <li>
                  <a href="#compare" className="hover:text-[#1C1C1A]">
                    Manual vs. Automated
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#1C1C1A]">
                Automation
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[#6B6B66]">
                <li className="flex items-center gap-1.5">
                  <Sparkles className="h-3 w-3 text-[#0F6E57]" />
                  Gemini order parser &amp; chat
                </li>
                <li className="flex items-center gap-1.5">
                  <PhoneCall className="h-3 w-3 text-[#0F6E57]" />
                  CallKaro AI outbound voice
                </li>
                <li className="flex items-center gap-1.5">
                  <Bell className="h-3 w-3 text-[#0F6E57]" />
                  Discord webhook alerts
                </li>
                <li className="flex items-center gap-1.5">
                  <Workflow className="h-3 w-3 text-[#0F6E57]" />
                  Importable n8n workflow
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#1C1C1A]">
                Demo Scope
              </h3>
              <p className="mt-3 text-xs leading-relaxed text-[#6B6B66]">
                Built with Next.js App Router, TypeScript, Tailwind CSS v4, and
                Leaflet. Workspace seeds 16 illustrative SKUs and 8 Bangalore
                supply hubs for safe interview demonstrations.
              </p>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-[#E8E8E3] pt-6 text-xs text-[#6B6B66] sm:flex-row sm:items-center">
            <span>© {new Date().getFullYear()} RestockFlow. Built for rapid marketplace operations.</span>
            <span className="font-mono text-[11px]">
              Illustrative demo data · Yeshwanthpur Hub, Bangalore
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
