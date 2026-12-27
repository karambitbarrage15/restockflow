"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Loader2,
  Minus,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  AppState,
  IntegrationStatus,
  OrderChannel,
} from "../types/domain";
import { generateSampleOrdersCsv, parseOrdersCsv } from "../lib/csv";

type IntakeMode = "ai" | "manual" | "csv" | "webhook";

interface ParsedOrderDraft {
  id: string;
  skuCode: string;
  skuName: string;
  qty: number;
  channel: OrderChannel;
  slaHours: number;
  customerRef: string;
  confidence: number;
}

interface InventoryOrdersViewProps {
  state: AppState;
  integrationStatus: IntegrationStatus;
  busyAction: string | null;
  onAdjustStock: (skuCode: string, stockOnHand: number) => Promise<void>;
  onSubmitOrder: (input: {
    externalOrderId?: string;
    channel: OrderChannel;
    skuCode: string;
    qty: number;
    slaHours: number;
    customerRef?: string;
    notes?: string;
  }) => Promise<{
    duplicate: boolean;
    status: string;
    externalOrderId: string;
  }>;
}

const CHANNELS: OrderChannel[] = [
  "Amazon",
  "Blinkit",
  "Flipkart",
  "Shopify",
  "WhatsApp",
  "Email",
  "CSV",
  "Manual",
  "Webhook",
];

const AI_PRESETS = [
  {
    id: "wa-2pm",
    label: "Amazon 2 PM Bottle",
    text: "Urgent WhatsApp from Amazon ops: need 50 pcs Insulated Steel Water Bottle 1L (RF-BTL-1000) before 2pm dispatch, 6h SLA, ref AMZ-WA-2PM",
  },
  {
    id: "email-mix",
    label: "Flipkart Email Batch",
    text: "Hi team, please pack 15 pcs Braided USB-C Fast Cable 1.5m (RF-USB-C100) and 20 pcs Ceramic Travel Coffee Mug 350ml (RF-MUG-350) for Flipkart batch FLP-882, 48h SLA.",
  },
  {
    id: "blinkit-mug",
    label: "Blinkit Urgent Mug",
    text: "Blinkit Indiranagar dark-store ping: 18 units RF-MUG-350 Ceramic Travel Coffee Mug 350ml needed within 4 hours! Ref BLK-IND-404",
  },
];

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function humanOrderStatus(status: string): string {
  if (status === "fulfilled") return "Fulfilled";
  if (status === "blocked_oos") return "Blocked (OOS)";
  return "Waiting restock";
}

export default function InventoryOrdersView({
  state,
  integrationStatus,
  busyAction,
  onAdjustStock,
  onSubmitOrder,
}: InventoryOrdersViewProps) {
  const [intakeMode, setIntakeMode] = useState<IntakeMode>("ai");
  const [skuSearch, setSkuSearch] = useState("");
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});

  // AI Parser state
  const [rawOrderText, setRawOrderText] = useState(AI_PRESETS[0].text);
  const [parsingAi, setParsingAi] = useState(false);
  const [parserMode, setParserMode] = useState<"gemini" | "fallback">(
    integrationStatus.aiMode
  );
  const [parserNotes, setParserNotes] = useState<string | null>(null);
  const [parsedDrafts, setParsedDrafts] = useState<ParsedOrderDraft[]>([]);
  const [submittingParsed, setSubmittingParsed] = useState(false);

  // Manual Order state
  const [manualChannel, setManualChannel] = useState<OrderChannel>("Amazon");
  const [manualSku, setManualSku] = useState(
    state.skus[0]?.code ?? "RF-BTL-1000"
  );
  const [manualQty, setManualQty] = useState(10);
  const [manualSla, setManualSla] = useState(24);
  const [manualExtId, setManualExtId] = useState("");
  const [manualRef, setManualRef] = useState("");
  const [manualFeedback, setManualFeedback] = useState<string | null>(null);

  // CSV state
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<
    Array<{
      externalOrderId?: string;
      channel: OrderChannel;
      skuCode: string;
      qty: number;
      slaHours: number;
      customerRef?: string;
    }>
  >([]);
  const [csvProgress, setCsvProgress] = useState<string | null>(null);
  const [csvSubmitting, setCsvSubmitting] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const filteredSkus = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    if (!q) return state.skus;
    return state.skus.filter(
      (s) =>
        s.code.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
    );
  }, [state.skus, skuSearch]);

  const curlSnippet = `curl -X POST http://localhost:3000/api/webhooks/order \\
  -H "Content-Type: application/json" \\
  -d '{
    "externalOrderId": "N8N-AMZ-2026-001",
    "channel": "Webhook",
    "skuCode": "RF-BTL-1000",
    "qty": 50,
    "slaHours": 6,
    "customerRef": "Amazon Prime BLR"
  }'`;

  const handleParseAi = async () => {
    if (!rawOrderText.trim()) return;
    setParsingAi(true);
    setParserNotes(null);
    try {
      const res = await fetch("/api/ai/parse-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: rawOrderText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to parse order");
      setParserMode(data.mode);
      setParserNotes(data.notes || null);
      setParsedDrafts(
        (data.orders || []).map(
          (
            o: {
              skuCode: string;
              skuName: string;
              qty: number;
              channel: OrderChannel;
              slaHours: number;
              customerRef?: string;
              confidence: number;
            },
            idx: number
          ) => ({
            id: `draft-${idx}-${o.skuCode}`,
            skuCode: o.skuCode,
            skuName: o.skuName,
            qty: o.qty,
            channel: o.channel,
            slaHours: o.slaHours,
            customerRef: o.customerRef ?? "",
            confidence: o.confidence,
          })
        )
      );
    } catch (err) {
      setParserNotes(
        err instanceof Error ? err.message : "Failed to parse order"
      );
    } finally {
      setParsingAi(false);
    }
  };

  const handleSubmitParsedDrafts = async () => {
    if (parsedDrafts.length === 0) return;
    setSubmittingParsed(true);
    try {
      let fulfilled = 0;
      let blocked = 0;
      for (const row of parsedDrafts) {
        const res = await onSubmitOrder({
          channel: row.channel,
          skuCode: row.skuCode,
          qty: row.qty,
          slaHours: row.slaHours,
          customerRef: row.customerRef || undefined,
          notes: "Parsed via Order Intake",
        });
        if (res.status === "fulfilled") fulfilled += 1;
        else blocked += 1;
      }
      setParserNotes(
        `Submitted ${parsedDrafts.length} order(s): ${fulfilled} fulfilled, ${blocked} waiting restock.`
      );
      setParsedDrafts([]);
    } catch (err) {
      setParserNotes(
        err instanceof Error ? err.message : "Error submitting orders"
      );
    } finally {
      setSubmittingParsed(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualFeedback(null);
    try {
      const res = await onSubmitOrder({
        externalOrderId: manualExtId.trim() || undefined,
        channel: manualChannel,
        skuCode: manualSku,
        qty: manualQty,
        slaHours: manualSla,
        customerRef: manualRef.trim() || undefined,
      });
      setManualFeedback(
        res.duplicate
          ? `${res.externalOrderId} already recorded (${humanOrderStatus(res.status)}).`
          : `Recorded ${res.externalOrderId} — ${humanOrderStatus(res.status)}.`
      );
      setManualExtId("");
    } catch (err) {
      setManualFeedback(
        err instanceof Error ? err.message : "Failed to submit order"
      );
    }
  };

  const handleDownloadSampleCsv = () => {
    const csv = generateSampleOrdersCsv(state.skus);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "restockflow-sample-orders.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCsvFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseOrdersCsv(text);
    setCsvRows(parsed.rows);
    setCsvErrors(parsed.errors);
    setCsvProgress(
      `Ready: ${parsed.rows.length} row(s)${
        parsed.errors.length ? ` · ${parsed.errors.length} error(s)` : ""
      }.`
    );
    e.target.value = "";
  };

  const handleSubmitCsvRows = async () => {
    if (csvRows.length === 0) return;
    setCsvSubmitting(true);
    let fulfilled = 0;
    let blocked = 0;
    let dupes = 0;
    const errs: string[] = [];

    for (let i = 0; i < csvRows.length; i += 1) {
      const r = csvRows[i];
      try {
        const res = await onSubmitOrder({
          externalOrderId: r.externalOrderId || undefined,
          channel: r.channel,
          skuCode: r.skuCode,
          qty: r.qty,
          slaHours: r.slaHours,
          customerRef: r.customerRef || undefined,
        });
        if (res.duplicate) dupes += 1;
        else if (res.status === "fulfilled") fulfilled += 1;
        else blocked += 1;
      } catch (err) {
        errs.push(
          `Row ${i + 1} (${r.skuCode}): ${
            err instanceof Error ? err.message : "Failed"
          }`
        );
      }
    }

    setCsvSubmitting(false);
    setCsvErrors(errs);
    setCsvProgress(
      `Done: ${fulfilled} fulfilled, ${blocked} waiting restock, ${dupes} duplicate skipped.`
    );
    if (errs.length === 0) setCsvRows([]);
  };

  const handleCopyCurl = async () => {
    try {
      await navigator.clipboard.writeText(curlSnippet);
      setCopiedCurl(true);
      setTimeout(() => setCopiedCurl(false), 2000);
    } catch {
      setCopiedCurl(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-[-0.03em] text-[#1C1C1A]">
          Inventory &amp; Order Intake
        </h1>
        <p className="mt-1 text-sm text-[#6B6B66]">
          Adjust stock counts inline or push orders through AI paste, manual entry, CSV, or webhook.
        </p>
      </div>

      {/* Tabbed Order Intake Card (clean, uncluttered) */}
      <section className="overflow-hidden rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E2E2] px-5 pt-3">
          <div className="flex gap-5 overflow-x-auto">
            {(
              [
                ["ai", "Paste message"],
                ["manual", "Manual order"],
                ["csv", "CSV upload"],
                ["webhook", "Webhook / n8n"],
              ] as Array<[IntakeMode, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setIntakeMode(id)}
                className={`border-b-2 pb-3 text-[13px] font-medium transition-colors ${
                  intakeMode === id
                    ? "border-[#1C1C1A] text-[#1C1C1A]"
                    : "border-transparent text-[#6B6B66] hover:text-[#1C1C1A]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {intakeMode === "ai" && (
            <span className="pb-2.5 text-xs text-[#6B6B66]">
              Parser:{" "}
              <strong className="font-medium text-[#1C1C1A]">
                {parserMode === "gemini" ? "Gemini" : "Local fallback"}
              </strong>
            </span>
          )}
        </div>

        <div className="p-5">
          {intakeMode === "ai" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-[#6B6B66]">Examples:</span>
                {AI_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setRawOrderText(preset.text)}
                    className="rounded-full border border-[#E2E2E2] bg-[#F6F6F4] px-2.5 py-1 text-xs font-medium text-[#1C1C1A] hover:bg-[#E8E8E3] hover:text-[#1C1C1A]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={3}
                value={rawOrderText}
                onChange={(e) => setRawOrderText(e.target.value)}
                placeholder="Paste a WhatsApp or email order message…"
                className="w-full rounded-xl border border-[#E2E2E2] bg-[#F6F6F4] p-3 text-[13px] text-[#1C1C1A] placeholder:text-[#73736E] focus:bg-white"
              />

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={parsingAi || !rawOrderText.trim()}
                  onClick={handleParseAi}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1C1A] px-4 py-2 text-xs font-medium text-white hover:bg-[#0F6E57] disabled:opacity-50"
                >
                  {parsingAi && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Extract order
                </button>
                {parserNotes && (
                  <span className="text-xs text-[#6B6B66]">{parserNotes}</span>
                )}
              </div>

              {parsedDrafts.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-[#E2E2E2]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E2E2] bg-[#F6F6F4] text-[#6B6B66]">
                        <th className="px-3 py-2 font-medium">SKU</th>
                        <th className="px-3 py-2 font-medium">Channel</th>
                        <th className="px-3 py-2 font-medium">Qty</th>
                        <th className="px-3 py-2 font-medium">SLA (h)</th>
                        <th className="px-3 py-2 font-medium">Ref</th>
                        <th className="px-3 py-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E8E3]">
                      {parsedDrafts.map((row) => (
                        <tr key={row.id}>
                          <td className="px-3 py-2">
                            <select
                              value={row.skuCode}
                              onChange={(e) =>
                                setParsedDrafts((prev) =>
                                  prev.map((d) =>
                                    d.id === row.id
                                      ? { ...d, skuCode: e.target.value }
                                      : d
                                  )
                                )
                              }
                              className="rounded border border-[#1C1C1A] bg-white px-2 py-1 text-xs"
                            >
                              {state.skus.map((s) => (
                                <option key={s.code} value={s.code}>
                                  {s.code}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={row.channel}
                              onChange={(e) =>
                                setParsedDrafts((prev) =>
                                  prev.map((d) =>
                                    d.id === row.id
                                      ? {
                                          ...d,
                                          channel: e.target.value as OrderChannel,
                                        }
                                      : d
                                  )
                                )
                              }
                              className="rounded border border-[#1C1C1A] bg-white px-2 py-1 text-xs"
                            >
                              {CHANNELS.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min={1}
                              value={row.qty}
                              onChange={(e) =>
                                setParsedDrafts((prev) =>
                                  prev.map((d) =>
                                    d.id === row.id
                                      ? {
                                          ...d,
                                          qty: Math.max(
                                            1,
                                            Number(e.target.value) || 1
                                          ),
                                        }
                                      : d
                                  )
                                )
                              }
                              className="w-16 rounded border border-[#E2E2E2] px-2 py-1 text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min={1}
                              value={row.slaHours}
                              onChange={(e) =>
                                setParsedDrafts((prev) =>
                                  prev.map((d) =>
                                    d.id === row.id
                                      ? {
                                          ...d,
                                          slaHours: Math.max(
                                            1,
                                            Number(e.target.value) || 6
                                          ),
                                        }
                                      : d
                                  )
                                )
                              }
                              className="w-16 rounded border border-[#E2E2E2] px-2 py-1 text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={row.customerRef}
                              onChange={(e) =>
                                setParsedDrafts((prev) =>
                                  prev.map((d) =>
                                    d.id === row.id
                                      ? { ...d, customerRef: e.target.value }
                                      : d
                                  )
                                )
                              }
                              placeholder="Optional"
                              className="w-28 rounded border border-[#E2E2E2] px-2 py-1 text-xs"
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              aria-label="Remove row"
                              onClick={() =>
                                setParsedDrafts((prev) =>
                                  prev.filter((d) => d.id !== row.id)
                                )
                              }
                              className="text-[#73736E] hover:text-[#DC2626]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="flex justify-end border-t border-[#E2E2E2] bg-[#F6F6F4] px-3 py-2">
                    <button
                      type="button"
                      disabled={submittingParsed || busyAction !== null}
                      onClick={handleSubmitParsedDrafts}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1C1A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0F6E57] disabled:opacity-50"
                    >
                      {submittingParsed ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Submit {parsedDrafts.length} order(s)
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {intakeMode === "manual" && (
            <form
              onSubmit={handleManualSubmit}
              className="grid grid-cols-1 gap-3 sm:grid-cols-6 sm:items-end"
            >
              <div>
                <label className="block text-[11px] font-medium text-[#6B6B66]">
                  Channel
                </label>
                <select
                  value={manualChannel}
                  onChange={(e) =>
                    setManualChannel(e.target.value as OrderChannel)
                  }
                  className="mt-1 w-full rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2.5 py-2 text-xs"
                >
                  {CHANNELS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#6B6B66]">
                  SKU
                </label>
                <select
                  value={manualSku}
                  onChange={(e) => setManualSku(e.target.value)}
                  className="mt-1 w-full rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2.5 py-2 text-xs"
                >
                  {state.skus.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name} ({s.stockOnHand})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#6B6B66]">
                  Qty
                </label>
                <input
                  type="number"
                  min={1}
                  value={manualQty}
                  onChange={(e) =>
                    setManualQty(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="mt-1 w-full rounded-full border border-[#E2E2E2] px-2.5 py-2 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#6B6B66]">
                  SLA (hrs)
                </label>
                <input
                  type="number"
                  min={1}
                  value={manualSla}
                  onChange={(e) =>
                    setManualSla(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="mt-1 w-full rounded-full border border-[#E2E2E2] px-2.5 py-2 text-xs tabular-nums"
                />
              </div>
              <div>
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#1C1C1A] px-3 py-2 text-xs font-medium text-white hover:bg-[#0F6E57] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  Submit
                </button>
              </div>

              <div className="sm:col-span-3">
                <input
                  type="text"
                  value={manualExtId}
                  onChange={(e) => setManualExtId(e.target.value)}
                  placeholder="External order ID (optional, prevents duplicates)"
                  className="w-full rounded-full border border-[#E2E2E2] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <input
                  type="text"
                  value={manualRef}
                  onChange={(e) => setManualRef(e.target.value)}
                  placeholder="Customer or batch reference (optional)"
                  className="w-full rounded-full border border-[#E2E2E2] px-2.5 py-1.5 text-xs"
                />
              </div>
              {manualFeedback && (
                <p className="text-xs font-medium text-[#1C1C1A] sm:col-span-6">
                  {manualFeedback}
                </p>
              )}
            </form>
          )}

          {intakeMode === "csv" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#1C1C1A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0F6E57]">
                  <Upload className="h-3.5 w-3.5" />
                  Upload CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvFileChange}
                    className="sr-only"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleDownloadSampleCsv}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-3 py-2 text-xs font-medium text-[#1C1C1A] hover:bg-[#E8E8E3]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download sample
                </button>
                {csvRows.length > 0 && (
                  <button
                    type="button"
                    disabled={csvSubmitting}
                    onClick={handleSubmitCsvRows}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0F6E57] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#047857] disabled:opacity-50"
                  >
                    {csvSubmitting && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Process {csvRows.length} rows
                  </button>
                )}
              </div>
              {csvProgress && (
                <p className="text-xs text-[#6B6B66] tabular-nums">
                  {csvProgress}
                </p>
              )}
              {csvErrors.length > 0 && (
                <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Issues found
                  </div>
                  <ul className="mt-1 list-disc pl-4">
                    {csvErrors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {intakeMode === "webhook" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#6B6B66]">
                  Connect Google Sheets, n8n, Make, or email parsers to{" "}
                  <code className="rounded bg-[#E8E8E3] px-1.5 py-0.5 font-mono text-[#1C1C1A]">
                    POST /api/webhooks/order
                  </code>
                </p>
                <button
                  type="button"
                  onClick={handleCopyCurl}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2.5 py-1.5 text-xs font-medium text-[#1C1C1A] hover:bg-[#E8E8E3]"
                >
                  {copiedCurl ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#0F6E57]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy curl
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-xl bg-[#1C1C1A] p-3.5 font-mono text-xs leading-relaxed text-[#E2E2E2]">
                {curlSnippet}
              </pre>
            </div>
          )}
        </div>
      </section>

      {/* Clean Spreadsheet Inventory Table */}
      <section className="overflow-hidden rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)]">
        <div className="flex flex-col gap-3 border-b border-[#E2E2E2] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-[#1C1C1A]">
            Inventory
            <span className="ml-2 font-normal text-[#6B6B66] tabular-nums">
              {state.skus.length} SKUs
            </span>
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#73736E]" />
            <input
              type="text"
              value={skuSearch}
              onChange={(e) => setSkuSearch(e.target.value)}
              placeholder="Search SKU or product…"
              className="w-full rounded-full border border-[#E2E2E2] bg-[#F6F6F4] py-1.5 pl-8 pr-3 text-xs text-[#1C1C1A] placeholder:text-[#73736E] focus:bg-white"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E2E2E2] text-xs text-[#6B6B66]">
                <th className="px-5 py-2.5 font-medium">Product</th>
                <th className="px-4 py-2.5 font-medium">SKU</th>
                <th className="px-4 py-2.5 font-medium">Channel</th>
                <th className="px-4 py-2.5 text-right font-medium">Price</th>
                <th className="px-4 py-2.5 text-right font-medium">ROP</th>
                <th className="px-4 py-2.5 font-medium">On hand</th>
                <th className="px-5 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E8E3]">
              {filteredSkus.map((sku) => {
                const draftVal = stockDrafts[sku.code] ?? String(sku.stockOnHand);
                const parsedDraft = Number(draftVal);
                const isDirty =
                  stockDrafts[sku.code] !== undefined &&
                  Number.isFinite(parsedDraft) &&
                  Math.max(0, Math.round(parsedDraft)) !== sku.stockOnHand;

                const statusDot =
                  sku.stockOnHand === 0
                    ? "bg-[#DC2626]"
                    : sku.stockOnHand <= sku.reorderPoint
                    ? "bg-[#D97706]"
                    : "bg-[#0F6E57]";
                const statusText =
                  sku.stockOnHand === 0
                    ? "Out of stock"
                    : sku.stockOnHand <= sku.reorderPoint
                    ? "Low stock"
                    : "In stock";

                return (
                  <tr key={sku.code} className="hover:bg-[#F6F6F4]">
                    <td className="px-5 py-2.5">
                      <div className="font-medium text-[#1C1C1A]">{sku.name}</div>
                      <div className="text-[11px] text-[#6B6B66]">
                        {sku.category}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-[#6B6B66]">
                      {sku.code}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[#6B6B66]">
                      {sku.channelPrimary}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[#1C1C1A]">
                      ₹{sku.sellingPrice}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[#6B6B66]">
                      {sku.reorderPoint}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Decrease ${sku.code}`}
                          disabled={busyAction !== null || sku.stockOnHand <= 0}
                          onClick={() =>
                            onAdjustStock(
                              sku.code,
                              Math.max(0, sku.stockOnHand - 1)
                            )
                          }
                          className="inline-flex h-7 w-7 items-center justify-center rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] text-[#1C1C1A] hover:bg-[#E8E8E3] disabled:opacity-35"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          aria-label={`Stock for ${sku.code}`}
                          value={draftVal}
                          onChange={(e) =>
                            setStockDrafts((prev) => ({
                              ...prev,
                              [sku.code]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && isDirty) {
                              onAdjustStock(
                                sku.code,
                                Math.max(0, Math.round(parsedDraft))
                              ).then(() =>
                                setStockDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[sku.code];
                                  return next;
                                })
                              );
                            }
                          }}
                          className="h-7 w-14 rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] text-center text-xs font-semibold text-[#1C1C1A] tabular-nums"
                        />
                        <button
                          type="button"
                          aria-label={`Increase ${sku.code}`}
                          disabled={busyAction !== null}
                          onClick={() =>
                            onAdjustStock(sku.code, sku.stockOnHand + 1)
                          }
                          className="inline-flex h-7 w-7 items-center justify-center rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] text-[#1C1C1A] hover:bg-[#E8E8E3] disabled:opacity-35"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        {isDirty ? (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              onAdjustStock(
                                sku.code,
                                Math.max(0, Math.round(parsedDraft))
                              ).then(() =>
                                setStockDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[sku.code];
                                  return next;
                                })
                              )
                            }
                            className="h-7 rounded-xl bg-[#1C1C1A] px-2 text-[11px] font-medium text-white"
                          >
                            Set
                          </button>
                        ) : (
                          sku.stockOnHand > 0 && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => onAdjustStock(sku.code, 0)}
                              className="ml-1 text-[11px] font-medium text-[#6B6B66] hover:text-[#DC2626]"
                            >
                              Zero
                            </button>
                          )
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-2.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C1C1A]">
                        <span className={`h-2 w-2 rounded-full ${statusDot}`} />
                        {statusText}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Incoming Orders Table */}
      <section className="overflow-hidden rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)]">
        <div className="flex items-center justify-between border-b border-[#E2E2E2] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#1C1C1A]">
            Recent orders
            <span className="ml-2 font-normal text-[#6B6B66] tabular-nums">
              {state.orders.length}
            </span>
          </h2>
          <span className="text-xs text-[#6B6B66]">
            Waiting orders unlock automatically on GRN receipt
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E2E2E2] text-xs text-[#6B6B66]">
                <th className="px-5 py-2.5 font-medium">Order ID</th>
                <th className="px-4 py-2.5 font-medium">Channel</th>
                <th className="px-4 py-2.5 font-medium">SKU</th>
                <th className="px-4 py-2.5 text-right font-medium">Qty</th>
                <th className="px-4 py-2.5 text-right font-medium">SLA</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-5 py-2.5 text-right font-medium">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E8E3]">
              {state.orders.map((order) => {
                const dot =
                  order.status === "fulfilled"
                    ? "bg-[#0F6E57]"
                    : order.status === "blocked_oos"
                    ? "bg-[#DC2626]"
                    : "bg-[#D97706]";
                return (
                  <tr key={order.id} className="hover:bg-[#F6F6F4]">
                    <td className="px-5 py-2.5 font-mono text-xs font-medium text-[#1C1C1A]">
                      {order.externalOrderId}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[#6B6B66]">
                      {order.channel}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-[#6B6B66]">
                      {order.skuCode}
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums text-[#1C1C1A]">
                      {order.qty}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[#6B6B66]">
                      {order.slaHours}h
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C1C1A]">
                        <span className={`h-2 w-2 rounded-full ${dot}`} />
                        {humanOrderStatus(order.status)}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 text-right text-xs tabular-nums text-[#6B6B66]">
                      {formatTime(order.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
