"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  PhoneCall,
} from "lucide-react";
import type {
  AlertEvent,
  AppState,
  KpiSummary,
  PurchaseOrder,
  Sku,
} from "../types/domain";
import { rankSuppliersForSku } from "../lib/engine";
import EscalationTimelineCard from "./EscalationTimelineCard";

interface OverviewViewProps {
  state: AppState;
  kpis: KpiSummary;
  busyAction: string | null;
  onSimulateScenario: (
    scenario: "amazon-2pm" | "stock-zero" | "all-dry"
  ) => Promise<void>;
  onApprovePo: (poId: string) => Promise<void>;
  onEscalationAction: (
    escalationId: string,
    mode: "fast-forward" | "escalate-next"
  ) => Promise<void>;
  onOpenMap: (opts: {
    skuCode: string;
    slaHours?: number;
    neededQty?: number;
  }) => void;
  onOpenOutreach: (opts: {
    supplierId?: string;
    skuCode?: string;
    poId?: string;
  }) => void;
}

function formatInr(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatTimestamp(iso: string): string {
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

function humanAlertLabel(type: AlertEvent["type"]): string {
  switch (type) {
    case "BUY_MORE":
      return "Buy more";
    case "PAUSE_CHANNEL":
      return "Channel paused";
    case "SUPPLIER_FAILOVER":
      return "Supplier switched";
    case "PO_APPROVED":
      return "PO approved";
    case "GRN_RECEIVED":
      return "Received";
    case "ORDER_UNBLOCKED":
      return "Unblocked";
    case "VOICE_CONFIRMED":
      return "Call confirmed";
    default:
      return type.toLowerCase().replace(/_/g, " ");
  }
}

export default function OverviewView({
  state,
  kpis,
  busyAction,
  onSimulateScenario,
  onApprovePo,
  onEscalationAction,
  onOpenMap,
  onOpenOutreach,
}: OverviewViewProps) {
  const [approvingPoId, setApprovingPoId] = useState<string | null>(null);

  const skuMap = new Map<string, Sku>(state.skus.map((s) => [s.code, s]));
  const supplierMap = new Map(state.suppliers.map((s) => [s.id, s]));
  const poMap = new Map<string, PurchaseOrder>(
    state.purchaseOrders.map((po) => [po.id, po])
  );

  const actionableAlerts = state.alerts.filter(
    (a) =>
      !a.acknowledged &&
      (a.type === "BUY_MORE" ||
        a.type === "PAUSE_CHANNEL" ||
        a.type === "SUPPLIER_FAILOVER")
  );

  const recentActivity = state.alerts
    .filter(
      (a) =>
        a.acknowledged &&
        (a.type === "ORDER_UNBLOCKED" ||
          a.type === "GRN_RECEIVED" ||
          a.type === "PO_APPROVED" ||
          a.type === "VOICE_CONFIRMED")
    )
    .slice(0, 5);

  const handleApproveClick = async (poId: string) => {
    setApprovingPoId(poId);
    try {
      await onApprovePo(poId);
    } finally {
      setApprovingPoId(null);
    }
  };

  const resolveAlertContext = (alert: AlertEvent) => {
    const sku = alert.skuCode ? skuMap.get(alert.skuCode) : undefined;
    const po = alert.poId ? poMap.get(alert.poId) : undefined;
    const supplier =
      (po ? supplierMap.get(po.supplierId) : undefined) ??
      (alert.recommendedSupplierId
        ? supplierMap.get(alert.recommendedSupplierId)
        : undefined);

    let p1Ranked = null;
    if (sku) {
      const needed = po?.qty ?? Math.max(1, sku.targetStock - sku.stockOnHand);
      const sla =
        po?.slaHours ??
        (alert.severity === "critical" &&
        alert.type === "BUY_MORE" &&
        sku.stockOnHand > 0
          ? state.settings.urgentSlaThresholdHours
          : sku.defaultSlaHours);
      const ranked = rankSuppliersForSku(state, sku.code, needed, sla);
      p1Ranked = ranked.find((r) => r.tier !== "OOS") ?? null;
    }

    const lowMargin =
      po?.lowMarginWarning ?? p1Ranked?.lowMarginWarning ?? false;
    const marginPct = po?.netMarginPct ?? p1Ranked?.netMarginPct ?? null;
    const slaHours =
      po?.slaHours ?? (alert.severity === "critical" ? 6 : sku?.defaultSlaHours ?? 48);
    const neededQty =
      po?.qty ?? (sku ? Math.max(1, sku.targetStock - sku.stockOnHand) : 25);

    return {
      sku,
      po,
      supplier: supplier ?? p1Ranked?.supplier,
      p1Ranked,
      lowMargin,
      marginPct,
      slaHours,
      neededQty,
    };
  };

  return (
    <div className="space-y-8">
      {/* Header + scenario pills */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-[-0.03em] text-[#1C1C1A] sm:text-4xl">
            Replenishment Desk
          </h1>
          <p className="mt-1.5 text-sm text-[#6B6B66]">
            {state.settings.warehouse.name} · {state.suppliers.length} Bangalore supply hubs
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-hand mr-1 text-xl font-semibold text-[#6B6B66]">
            try a trigger →
          </span>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => onSimulateScenario("amazon-2pm")}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#C4F041] px-4 py-2 text-xs font-semibold text-[#1C1C1A] shadow-[0_1px_2px_rgba(28,28,26,0.08)] transition-colors hover:bg-[#E0F661] disabled:opacity-50"
          >
            {busyAction === "sim-amazon-2pm" && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            )}
            2PM Amazon order
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => onSimulateScenario("stock-zero")}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E2E2] bg-white px-4 py-2 text-xs font-medium text-[#1C1C1A] transition-colors hover:bg-[#E8E8E3] disabled:opacity-50"
          >
            {busyAction === "sim-stock-zero" && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            )}
            Stock hits 0
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => onSimulateScenario("all-dry")}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E2E2] bg-white px-4 py-2 text-xs font-medium text-[#1C1C1A] transition-colors hover:bg-[#F6D0C7] disabled:opacity-50"
          >
            {busyAction === "sim-all-dry" && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            )}
            All suppliers out
          </button>
        </div>
      </div>

      {/* Loopsii Pastel-Blocked KPI Strip */}
      <section
        aria-label="Key metrics"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <div className="rounded-2xl border border-[#1C1C1A]/10 bg-[#F6D0C7] p-5 transition-transform duration-150 hover:-translate-y-0.5">
          <div className="text-xs font-medium text-[#1C1C1A]/70">Out of stock</div>
          <div className="mt-3 flex items-baseline gap-2 tabular-nums">
            <span className="text-4xl font-bold tracking-[-0.03em] text-[#1C1C1A]">
              {kpis.oosSkusCount}
            </span>
            <span className="font-mono text-[11px] text-[#1C1C1A]/70">
              +{kpis.lowStockSkusCount} low / {kpis.totalSkus}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#1C1C1A]/10 bg-[#D0E5F2] p-5 transition-transform duration-150 hover:-translate-y-0.5">
          <div className="text-xs font-medium text-[#1C1C1A]/70">
            Waiting orders
          </div>
          <div className="mt-3 flex items-baseline gap-2 tabular-nums">
            <span className="text-4xl font-bold tracking-[-0.03em] text-[#1C1C1A]">
              {kpis.blockedOrdersCount}
            </span>
            <span className="font-mono text-[11px] text-[#1C1C1A]/70">
              {kpis.activeBuyMoreAlerts} open alert
              {kpis.activeBuyMoreAlerts === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#1C1C1A]/10 bg-[#E2F298] p-5 transition-transform duration-150 hover:-translate-y-0.5">
          <div className="text-xs font-medium text-[#1C1C1A]/70">Open POs</div>
          <div className="mt-3 flex items-baseline gap-2 tabular-nums">
            <span className="text-4xl font-bold tracking-[-0.03em] text-[#1C1C1A]">
              {kpis.openPosCount}
            </span>
            <span className="font-mono text-[11px] text-[#1C1C1A]/70">
              {state.purchaseOrders.filter((p) => p.status === "draft").length} draft
            </span>
          </div>
        </div>

        <div className="lp-card p-5 transition-transform duration-150 hover:-translate-y-0.5">
          <div className="text-xs font-medium text-[#6B6B66]">
            Pending restock value
          </div>
          <div className="mt-3 flex items-baseline gap-2 tabular-nums">
            <span className="text-3xl font-bold tracking-[-0.03em] text-[#1C1C1A] lg:text-[34px]">
              {formatInr(kpis.pendingGrnValueInr)}
            </span>
            <span className="font-mono text-[11px] text-[#6B6B66]">incl. GST</span>
          </div>
        </div>
      </section>

      <EscalationTimelineCard
        escalations={state.escalations ?? []}
        suppliers={state.suppliers}
        skus={state.skus}
        purchaseOrders={state.purchaseOrders}
        busyAction={busyAction}
        onEscalationAction={onEscalationAction}
        onOpenOutreach={onOpenOutreach}
      />

      {/* Main Action Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold tracking-[-0.01em] text-[#1C1C1A]">
              Action queue
            </h2>
            <span className="rounded-full bg-[#1C1C1A] px-2 py-0.5 font-mono text-[11px] font-medium text-[#C4F041] tabular-nums">
              {actionableAlerts.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenOutreach({})}
            className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-[#6B6B66] transition-colors hover:bg-white hover:text-[#1C1C1A]"
          >
            All POs &amp; logs
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {actionableAlerts.length === 0 ? (
          <div className="lp-card flex flex-col items-center justify-center px-6 py-14 text-center">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#E2F298]">
              <CheckCircle2 className="h-5 w-5 text-[#0F6E57]" />
            </span>
            <p className="mt-3 text-sm font-semibold text-[#1C1C1A]">
              All stocked — queue is clear
            </p>
            <p className="mt-1 text-xs text-[#6B6B66]">
              Click a trigger above or set any SKU to 0 in Inventory to watch auto-outreach fire.
            </p>
          </div>
        ) : (
          <div className="lp-card divide-y divide-[#E8E8E3] overflow-hidden">
            {actionableAlerts.map((alert) => {
              const ctx = resolveAlertContext(alert);
              const isPause = alert.type === "PAUSE_CHANNEL";
              const badgeStyle = isPause
                ? "bg-[#F6D0C7] text-[#1C1C1A]"
                : alert.severity === "critical"
                ? "bg-[#C4F041] text-[#1C1C1A]"
                : "bg-[#E8E8E3] text-[#1C1C1A]";

              return (
                <div
                  key={alert.id}
                  className="flex flex-col gap-4 p-5 transition-colors hover:bg-[#F6F6F4] lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badgeStyle}`}
                      >
                        {humanAlertLabel(alert.type)}
                      </span>
                      <span className="font-mono text-[11px] text-[#6B6B66] tabular-nums">
                        {formatTimestamp(alert.createdAt)}
                      </span>
                      {ctx.lowMargin && (
                        <span className="rounded-full bg-[#F3BD77]/45 px-2 py-0.5 font-mono text-[11px] font-medium text-[#1C1C1A] tabular-nums">
                          Margin {ctx.marginPct}% &lt; {state.settings.marginWarningPct}%
                        </span>
                      )}
                    </div>

                    <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[#1C1C1A]">
                      {alert.title}
                    </h3>
                    <p className="max-w-2xl text-[13px] leading-relaxed text-[#6B6B66]">
                      {alert.message}
                    </p>

                    {!isPause && ctx.supplier && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 font-mono text-[11px] text-[#1C1C1A] tabular-nums">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <span className="h-2 w-2 rounded-full bg-[#DC2626]" />
                          {ctx.supplier.name}
                        </span>
                        <span className="text-[#6B6B66]">{ctx.supplier.phone}</span>
                        {ctx.p1Ranked && (
                          <span className="text-[#6B6B66]">
                            {ctx.p1Ranked.distanceKm}km · {ctx.p1Ranked.quote.leadTimeHours}h · ₹{ctx.p1Ranked.unitLandedCost}/u · Score {ctx.p1Ranked.breakdown.totalScore}
                          </span>
                        )}
                        {ctx.po && (
                          <span className="rounded-full bg-[#E8E8E3] px-2 py-0.5 font-medium text-[#1C1C1A]">
                            {ctx.po.poNumber} · {ctx.po.qty} {ctx.sku?.unit ?? "pcs"} ({formatInr(ctx.po.totalCost)})
                          </span>
                        )}
                      </div>
                    )}

                    {alert.b2bFallbacks && alert.b2bFallbacks.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        {alert.b2bFallbacks.map((link) => (
                          <a
                            key={link.platform}
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-[#E2E2E2] bg-[#F6F6F4] px-3 py-1 text-xs font-medium text-[#1C1C1A] transition-colors hover:bg-[#1C1C1A] hover:text-white"
                          >
                            {link.platform}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Right Actions */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {alert.skuCode && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenMap({
                            skuCode: alert.skuCode!,
                            slaHours: ctx.slaHours,
                            neededQty: ctx.neededQty,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E2E2] bg-white px-3.5 py-2 text-xs font-medium text-[#1C1C1A] transition-colors hover:bg-[#E8E8E3]"
                      >
                        <MapPin className="h-3.5 w-3.5 text-[#DC2626]" />
                        Map
                      </button>
                    )}

                    {ctx.supplier && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenOutreach({
                            supplierId: ctx.supplier!.id,
                            skuCode: alert.skuCode,
                            poId: ctx.po?.id,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E2E2] bg-white px-3.5 py-2 text-xs font-medium text-[#1C1C1A] transition-colors hover:bg-[#E8E8E3]"
                      >
                        <PhoneCall className="h-3.5 w-3.5 text-[#6B6B66]" />
                        Call / Chat
                      </button>
                    )}

                    {ctx.po &&
                      (ctx.po.status === "draft" || ctx.po.status === "approved") && (
                        <button
                          type="button"
                          disabled={busyAction !== null || approvingPoId === ctx.po.id}
                          onClick={() => handleApproveClick(ctx.po!.id)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1C1A] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0F6E57] disabled:opacity-50"
                        >
                          {approvingPoId === ctx.po.id && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          Approve {ctx.po.poNumber}
                        </button>
                      )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bottom 2-column: Manual vs Automated + Recent Activity */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="lp-card overflow-hidden lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#E8E8E3] bg-[#F6F6F4] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#1C1C1A]">
              Manual vs. RestockFlow
            </h2>
            <span className="font-hand rounded-full bg-[#E2F298] px-3 py-0.5 text-base font-bold leading-none text-[#1C1C1A]">
              ~3.5 hrs → &lt;1 min!
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E8E8E3] font-mono text-[10px] uppercase tracking-[0.08em] text-[#6B6B66]">
                  <th className="px-5 py-3 font-medium">Step</th>
                  <th className="px-4 py-3 font-medium">Manual</th>
                  <th className="px-4 py-3 font-medium">Automated</th>
                  <th className="px-5 py-3 text-right font-medium">Saved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E8E3]">
                {state.beforeAfterTimeline.map((row) => (
                  <tr key={row.step} className="hover:bg-[#F6F6F4]">
                    <td className="px-5 py-3 font-medium text-[#1C1C1A]">
                      {row.step}
                    </td>
                    <td className="px-4 py-3 text-[#6B6B66]">
                      {row.beforeManual}
                    </td>
                    <td className="px-4 py-3 text-[#1C1C1A]">
                      {row.afterRestockFlow}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-[11px] font-semibold text-[#0F6E57] tabular-nums">
                      {row.timeSaved}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lp-card overflow-hidden lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[#E8E8E3] bg-[#F6F6F4] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#1C1C1A]">
              Recent activity
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#6B6B66]">
              Latest
            </span>
          </div>
          {recentActivity.length === 0 ? (
            <p className="px-5 py-12 text-center text-xs text-[#6B6B66]">
              Approvals, calls, and GRN receipts appear here.
            </p>
          ) : (
            <div className="divide-y divide-[#E8E8E3]">
              {recentActivity.map((evt) => (
                <div key={evt.id} className="px-5 py-3 hover:bg-[#F6F6F4]">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#1C1C1A]">
                      {humanAlertLabel(evt.type)}
                    </span>
                    <span className="font-mono text-[11px] text-[#6B6B66] tabular-nums">
                      {formatTimestamp(evt.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#6B6B66]">{evt.title}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
