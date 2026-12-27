import Link from "next/link";
import { ArrowUpRight, CheckCircle2 } from "lucide-react";

const WORKFLOW_STEPS = [
  {
    swatch: "bg-[#FA8E66]",
    title: "Detect shortfalls immediately",
    body: "Watches stock levels, reorder points, and incoming Amazon, Blinkit, Flipkart, Shopify, CSV, or webhook orders — catching gaps the second they appear instead of hours later.",
    meta: "Triggers on stock = 0 or SLA risk",
  },
  {
    swatch: "bg-[#98D2EB]",
    title: "Rank 8 Bangalore hubs live",
    body: "Scores every supplier on delivery SLA (40%), landed margin (25%), distance from Yeshwanthpur Hub (20%), and reliability (15%). Automatically flips P1 Red when urgent.",
    meta: "Free Esri map · No API key needed",
  },
  {
    swatch: "bg-[#C4F041]",
    title: "Text, alert & call automatically",
    body: "Initiates the supplier PO text right in Outreach & POs, pushes an actionable card to Discord with a 1-tap WhatsApp link, and places outbound AI calls via CallKaro.",
    meta: "Failover to P2 & B2B links if dry",
  },
];

const FEATURE_ROWS = [
  {
    label: "Bangalore Priority Map",
    note: "Esri + Leaflet · 8 hubs",
    headline: "Every fallback supplier, color-coded by urgency.",
    body: "Toggle SLA from 48h to 6h and watch Red P1 shift immediately from Peenya Industrial Supply to Chickpet Wholesale Hub. Mark a hub dry to trigger automatic failover or Tier 3 B2B links.",
    markers: [
      { label: "P1 Primary", dot: "bg-[#DC2626]" },
      { label: "P2 Backup", dot: "bg-[#EA580C]" },
      { label: "P3 Tertiary", dot: "bg-[#2563EB]" },
      { label: "Out of stock", dot: "bg-[#94A3B8]" },
    ],
  },
  {
    label: "Outreach & POs",
    note: "Gemini · CallKaro · Discord",
    headline: "Live chat, quick prompts & real AI calls.",
    body: "Demo automated outreach with Gemini supplier chat, one-click negotiation questions, a free browser voice simulator, or live outbound dialing through CallKaro AI.",
    prompts: ["Confirm ETA?", "4% discount?", "2h Porter pickup?"],
  },
  {
    label: "PO & GRN Unblocking",
    note: "FIFO order queue",
    headline: "Close the loop with one click.",
    body: "Approve draft POs with GST and freight margin checks, print clean purchase orders, and receive stock (GRN) to automatically unblock waiting marketplace orders in FIFO order.",
  },
  {
    label: "Built-in Failover",
    note: "P1 → P2 → P3 → B2B links",
    headline: "What if Priority 1 runs dry?",
    body: "RestockFlow promotes the next in-stock Bangalore hub immediately and recalculates landed margin. If all 8 local hubs are out of stock, it raises a PAUSE_CHANNEL alert with direct IndiaMART, Udaan, Amazon Business, and Google Shopping sourcing links.",
  },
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

function StackSymbolStrip({ duplicate = false }: { duplicate?: boolean }) {
  return (
    <div
      aria-hidden={duplicate ? "true" : undefined}
      className={`flex shrink-0 items-center gap-14 pr-14 sm:gap-20 sm:pr-20 ${
        duplicate ? "rf-marquee-dup" : ""
      }`}
    >
      {/* Google Gemini AI */}
      <svg
        viewBox="0 0 24 24"
        className="h-7 w-7 text-[#1C1C1A]/75 transition-colors hover:text-[#1C1C1A]"
        role="img"
        aria-label="Google Gemini AI"
      >
        <title>Google Gemini AI</title>
        <path
          fill="currentColor"
          d="M12 2C12 7.523 16.477 12 22 12C16.477 12 12 16.477 12 22C12 16.477 7.523 12 2 12C7.523 12 12 7.523 12 2Z"
        />
      </svg>

      {/* CallKaro AI Outbound Voice */}
      <svg
        viewBox="0 0 24 24"
        className="h-7 w-7 text-[#1C1C1A]/75 transition-colors hover:text-[#1C1C1A]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        role="img"
        aria-label="CallKaro AI"
      >
        <title>CallKaro AI</title>
        <path d="M15.05 5A5 5 0 0 1 19 8.95" />
        <path d="M15.05 1.5A8.5 8.5 0 0 1 22.5 8.95" />
        <path d="M21 16.92v2.5a2 2 0 0 1-2.18 2 19.3 19.3 0 0 1-8.41-3 19 19 0 0 1-5.85-5.85 19.3 19.3 0 0 1-3-8.45A2 2 0 0 1 3.55 2h2.5a2 2 0 0 1 2 1.72c.13.94.36 1.86.69 2.74a2 2 0 0 1-.45 2.08L7.23 9.6a15.5 15.5 0 0 0 6.17 6.17l1.06-1.06a2 2 0 0 1 2.08-.45c.88.33 1.8.56 2.74.69A2 2 0 0 1 21 16.92Z" />
      </svg>

      {/* Discord */}
      <svg
        viewBox="0 0 24 24"
        className="h-7 w-7 text-[#1C1C1A]/75 transition-colors hover:text-[#1C1C1A]"
        fill="currentColor"
        role="img"
        aria-label="Discord"
      >
        <title>Discord</title>
        <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
      </svg>

      {/* Leaflet */}
      <svg
        viewBox="0 0 24 24"
        className="h-7 w-7 text-[#1C1C1A]/75 transition-colors hover:text-[#1C1C1A]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        role="img"
        aria-label="Leaflet Maps"
      >
        <title>Leaflet Maps</title>
        <path d="M19.5 3.5c-7.5.4-13 4.8-14 11.4-.3 2.2.4 3.6.4 3.6s1.5.7 3.7.4C16.2 17.9 20.4 12.4 20.5 4.8c0-.7-.4-1.3-1-1.3Z" />
        <path d="M3.8 20.2C8 16 12.2 11.8 16.6 7.4" />
      </svg>

      {/* n8n Workflow Nodes */}
      <svg
        viewBox="0 0 32 24"
        className="h-7 w-9 text-[#1C1C1A]/75 transition-colors hover:text-[#1C1C1A]"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        role="img"
        aria-label="n8n Workflow"
      >
        <title>n8n Workflow</title>
        <circle cx="4" cy="12" r="2.5" />
        <circle cx="13.5" cy="12" r="2.5" />
        <circle cx="27.5" cy="6" r="2.5" />
        <circle cx="27.5" cy="18" r="2.5" />
        <path d="M6.5 12H11" />
        <path d="M16 12C20.5 12 20.5 6 25 6" />
        <path d="M16 12C20.5 12 20.5 18 25 18" />
      </svg>

      {/* WhatsApp */}
      <svg
        viewBox="0 0 24 24"
        className="h-7 w-7 text-[#1C1C1A]/75 transition-colors hover:text-[#1C1C1A]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
        role="img"
        aria-label="WhatsApp"
      >
        <title>WhatsApp</title>
        <path d="M12 2.5a9.5 9.5 0 0 0-8.18 14.34L2.6 21.4l4.7-1.18A9.5 9.5 0 1 0 12 2.5Z" />
        <path d="M9.4 8.6l1.1 2.2-.9.9a5.8 5.8 0 0 0 2.7 2.7l.9-.9 2.2 1.1c.2.1.3.3.3.5v1.1c0 .4-.4.8-.8.7A7.5 7.5 0 0 1 8.2 9.4c-.1-.4.3-.8.7-.8h.5z" />
      </svg>

      {/* Next.js */}
      <svg
        viewBox="0 0 24 24"
        className="h-7 w-7 text-[#1C1C1A]/75 transition-colors hover:text-[#1C1C1A]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
        role="img"
        aria-label="Next.js"
      >
        <title>Next.js</title>
        <circle cx="12" cy="12" r="9.5" />
        <path d="M9 15.5V8.5l8 10.2" />
        <path d="M15 8.5v4.2" />
      </svg>

      {/* TypeScript */}
      <svg
        viewBox="0 0 24 24"
        className="h-7 w-7 text-[#1C1C1A]/75 transition-colors hover:text-[#1C1C1A]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
        role="img"
        aria-label="TypeScript"
      >
        <title>TypeScript</title>
        <rect x="3" y="3" width="18" height="18" rx="2.5" />
        <path d="M7.2 11h4.6" />
        <path d="M9.5 11v6" />
        <path d="M17.2 11.7c-.4-.4-1-.7-1.7-.7-1 0-1.7.5-1.7 1.3 0 1.8 3.6 1 3.6 2.9 0 1-.8 1.6-1.9 1.6-.8 0-1.5-.3-2-.8" />
      </svg>

      {/* Tailwind CSS */}
      <svg
        viewBox="0 0 24 24"
        className="h-7 w-7 text-[#1C1C1A]/75 transition-colors hover:text-[#1C1C1A]"
        fill="currentColor"
        role="img"
        aria-label="Tailwind CSS"
      >
        <title>Tailwind CSS</title>
        <path d="M12 6c-3.2 0-5.2 1.6-6 4.8 1.2-1.6 2.6-2.2 4.2-1.8.91.23 1.56.89 2.28 1.62C13.65 11.81 15 13 18 13c3.2 0 5.2-1.6 6-4.8-1.2 1.6-2.6 2.2-4.2 1.8-.91-.23-1.56-.89-2.28-1.62C16.35 7.19 15 6 12 6ZM6 13.2c-3.2 0-5.2 1.6-6 4.8 1.2-1.6 2.6-2.2 4.2-1.8.91.23 1.56.89 2.28 1.62C7.65 19.01 9 20.2 12 20.2c3.2 0 5.2-1.6 6-4.8-1.2 1.6-2.6 2.2-4.2 1.8-.91-.23-1.56-.89-2.28-1.62C10.35 14.39 9 13.2 6 13.2Z" />
      </svg>

      {/* Vercel */}
      <svg
        viewBox="0 0 24 24"
        className="h-6 w-6 text-[#1C1C1A]/75 transition-colors hover:text-[#1C1C1A]"
        fill="currentColor"
        role="img"
        aria-label="Vercel"
      >
        <title>Vercel</title>
        <path d="M12 4L21.5 20H2.5L12 4Z" />
      </svg>
    </div>
  );
}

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

        {/* How It Works — open architectural columns, zero boxes */}
        <section
          id="how-it-works"
          className="mx-auto max-w-[1200px] px-5 py-16 sm:px-6"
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
            <span className="font-hand text-2xl font-semibold text-[#0F6E57]">
              zero guesswork
            </span>
          </div>

          <div className="mt-8 grid grid-cols-1 divide-y divide-[#D2D2D2] border-y border-[#D2D2D2] md:grid-cols-3 md:divide-x md:divide-y-0">
            {WORKFLOW_STEPS.map((item) => (
              <div
                key={item.title}
                className="flex flex-col justify-between py-8 md:px-7 md:first:pl-0 md:last:pr-0"
              >
                <div>
                  <span
                    aria-hidden="true"
                    className={`inline-block h-2.5 w-2.5 ${item.swatch}`}
                  />
                  <h3 className="mt-4 text-lg font-bold tracking-[-0.02em] text-[#1C1C1A]">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#6B6B66]">
                    {item.body}
                  </p>
                </div>
                <p className="mt-6 font-mono text-[11px] font-medium text-[#1C1C1A]/75">
                  {item.meta}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Features — open ruled rows directly on canvas, zero nested boxes */}
        <section
          id="features"
          className="mx-auto max-w-[1200px] px-5 py-12 sm:px-6"
        >
          <div className="divide-y divide-[#D2D2D2] border-y border-[#D2D2D2]">
            {FEATURE_ROWS.map((feature) => (
              <div
                key={feature.label}
                className="grid grid-cols-1 gap-4 py-8 lg:grid-cols-12 lg:gap-10"
              >
                <div className="lg:col-span-4">
                  <h3 className="text-lg font-bold tracking-[-0.02em] text-[#1C1C1A]">
                    {feature.label}
                  </h3>
                  <p className="mt-1 font-mono text-[11px] text-[#0F6E57]">
                    {feature.note}
                  </p>
                </div>

                <div className="lg:col-span-8">
                  <p className="text-xl font-semibold tracking-[-0.02em] text-[#1C1C1A]">
                    {feature.headline}
                  </p>
                  <p className="mt-2 max-w-[64ch] text-sm leading-relaxed text-[#6B6B66]">
                    {feature.body}
                  </p>

                  {feature.markers && (
                    <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#1C1C1A]">
                      {feature.markers.map((marker) => (
                        <span
                          key={marker.label}
                          className="inline-flex items-center gap-2"
                        >
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${marker.dot}`}
                          />
                          {marker.label}
                        </span>
                      ))}
                    </div>
                  )}

                  {feature.prompts && (
                    <p className="mt-4 font-mono text-xs text-[#1C1C1A]/80">
                      {feature.prompts.join("  ·  ")}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Manual vs RestockFlow — open table on canvas */}
        <section
          id="compare"
          className="mx-auto max-w-[1200px] px-5 py-14 sm:px-6"
        >
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#D2D2D2] pb-5">
            <div>
              <h2 className="text-2xl font-bold tracking-[-0.03em] text-[#1C1C1A]">
                Manual tracking vs. RestockFlow
              </h2>
              <p className="mt-1 text-xs text-[#6B6B66]">
                Illustrative demo workflow based on urgent marketplace
                replenishment.
              </p>
            </div>
            <span className="font-hand text-2xl font-bold leading-none text-[#0F6E57]">
              ~3.5 hrs → &lt; 1 min
            </span>
          </div>

          <div className="overflow-x-auto border-b border-[#D2D2D2]">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#D2D2D2] font-mono text-[11px] uppercase tracking-[0.06em] text-[#6B6B66]">
                  <th className="py-3.5 pr-6 font-medium">Step</th>
                  <th className="py-3.5 pr-6 font-medium">Manual process</th>
                  <th className="py-3.5 font-medium">With RestockFlow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D2D2D2]">
                {COMPARISON_ROWS.map((row) => (
                  <tr
                    key={row.step}
                    className="transition-colors hover:bg-[#1C1C1A]/[0.03]"
                  >
                    <td className="py-4 pr-6 font-semibold text-[#1C1C1A]">
                      {row.step}
                    </td>
                    <td className="py-4 pr-6 text-[#6B6B66]">{row.manual}</td>
                    <td className="py-4 font-medium text-[#0F6E57]">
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
        </section>

        {/* Connected Stack — running symbol-only strip */}
        <section
          id="integrations"
          className="mx-auto max-w-[1200px] px-5 py-12 sm:px-6"
        >
          <div className="flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-end">
            <h2 className="text-2xl font-bold tracking-[-0.03em] text-[#1C1C1A]">
              Connected stack
            </h2>
            <p className="text-xs text-[#6B6B66]">
              Every adapter ships with a safe local fallback — nothing breaks in
              a live demo.
            </p>
          </div>

          <div
            className="rf-marquee-wrap mt-6 overflow-hidden border-y border-[#D2D2D2] py-7"
            aria-label="Connected technology and integration logos"
          >
            <div className="rf-marquee-track items-center">
              <StackSymbolStrip />
              <StackSymbolStrip duplicate />
            </div>
          </div>
        </section>

        {/* Bottom CTA — open architectural callout */}
        <section className="mx-auto max-w-[1200px] px-5 pb-20 pt-8 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-6 pt-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-2xl font-bold tracking-[-0.03em] text-[#1C1C1A] sm:text-3xl">
                Ready to run the live demo?
              </h2>
              <p className="mt-2 max-w-lg text-sm text-[#6B6B66]">
                Open the console, trigger a 2PM Amazon order, watch Discord ping
                and the Bangalore map flip to Chickpet, and place a live call.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Link
                href="/app"
                aria-label="Open RestockFlow Console"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#1C1C1A] text-white transition-colors hover:bg-[#C4F041] hover:text-[#1C1C1A]"
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
              <Link
                href="/app"
                className="inline-flex h-11 items-center rounded-full bg-[#1C1C1A] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#C4F041] hover:text-[#1C1C1A]"
              >
                Open RestockFlow
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#D2D2D2] bg-[#F0F0F0]">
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
                <li>Gemini order parser &amp; chat</li>
                <li>CallKaro AI outbound voice</li>
                <li>Discord webhook alerts</li>
                <li>Importable n8n workflow</li>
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

          <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-[#D2D2D2] pt-6 text-xs text-[#6B6B66] sm:flex-row sm:items-center">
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
