"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  FastForward,
  Loader2,
  PhoneCall,
  SkipForward,
} from "lucide-react";
import type {
  EscalationRun,
  PurchaseOrder,
  Sku,
  Supplier,
} from "../types/domain";

interface EscalationTimelineCardProps {
  escalations: EscalationRun[];
  suppliers: Supplier[];
  skus: Sku[];
  purchaseOrders: PurchaseOrder[];
  busyAction: string | null;
  onEscalationAction: (
    escalationId: string,
    mode: "fast-forward" | "escalate-next"
  ) => Promise<void>;
  onOpenOutreach: (opts: {
    supplierId?: string;
    skuCode?: string;
    poId?: string;
  }) => void;
}

function formatCountdown(targetIso?: string, nowMs = Date.now()): string {
  if (!targetIso) return "--:--";
  const diffSec = Math.max(
    0,
    Math.round((new Date(targetIso).getTime() - nowMs) / 1000)
  );
  if (diffSec === 0) return "Due now";
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function EscalationTimelineCard({
  escalations,
  suppliers,
  skus,
  purchaseOrders,
  busyAction,
  onEscalationAction,
  onOpenOutreach,
}: EscalationTimelineCardProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const activeRuns = escalations.filter(
    (e) =>
      e.stage === "TEXT_SENT_WAITING_REPLY" || e.stage === "CALL_TRIGGERED"
  );
  const recentResolved = escalations
    .filter((e) => e.stage === "CONFIRMED" || e.stage === "EXHAUSTED")
    .slice(0, 2);
  const visibleRuns =
    activeRuns.length > 0 ? activeRuns : recentResolved;

  useEffect(() => {
    if (activeRuns.length === 0) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeRuns.length]);

  if (visibleRuns.length === 0) return null;

  const supplierMap = new Map(suppliers.map((s) => [s.id, s]));
  const skuMap = new Map(skus.map((s) => [s.code, s]));
  const poMap = new Map(purchaseOrders.map((p) => [p.id, p]));

  return (
    <section aria-label="Automated escalation sequences" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2.5">
          <h2 className="text-base font-semibold tracking-[-0.01em] text-[#1C1C1A]">
            Auto-escalation sequences
          </h2>
          <span className="rounded-full bg-[#E2F298] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#1C1C1A] tabular-nums">
            {activeRuns.length} active
          </span>
        </div>
        <span className="font-hand text-xl font-semibold text-[#0F6E57]">
          text now → call in 6h → cascade P1→P2→P3
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {visibleRuns.map((esc) => {
          const sku = skuMap.get(esc.skuCode);
          const po = esc.poId ? poMap.get(esc.poId) : undefined;
          const activeSupId = esc.queueSupplierIds[esc.activeTierIndex];
          const activeSup = activeSupId ? supplierMap.get(activeSupId) : undefined;
          const isActive =
            esc.stage === "TEXT_SENT_WAITING_REPLY" ||
            esc.stage === "CALL_TRIGGERED";
          const nextTierNum = esc.activeTierIndex + 2;
          const hasNextTier =
            esc.activeTierIndex + 1 < esc.queueSupplierIds.length;
          const countdown = formatCountdown(esc.nextActionAt, nowMs);

          const stageLabel =
            esc.stage === "TEXT_SENT_WAITING_REPLY"
              ? `P${esc.activeTierIndex + 1} waiting text reply · auto-call in ${countdown}`
              : esc.stage === "CALL_TRIGGERED"
              ? `P${esc.activeTierIndex + 1} call triggered · P${nextTierNum} check in ${countdown}`
              : esc.stage === "CONFIRMED"
              ? `Confirmed by P${esc.activeTierIndex + 1} (${activeSup?.name ?? ""})`
              : "All suppliers exhausted · PAUSE CHANNEL";

          const stagePillStyle =
            esc.stage === "CONFIRMED"
              ? "bg-[#E2F298] text-[#0F6E57]"
              : esc.stage === "EXHAUSTED"
              ? "bg-[#F6D0C7] text-[#1C1C1A]"
              : esc.stage === "CALL_TRIGGERED"
              ? "bg-[#D0E5F2] text-[#1C1C1A]"
              : "bg-[#C4F041] text-[#1C1C1A]";

          return (
            <div key={esc.id} className="lp-card p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${stagePillStyle}`}
                    >
                      {esc.stage === "CONFIRMED" ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : esc.stage === "CALL_TRIGGERED" ? (
                        <PhoneCall className="h-3.5 w-3.5" />
                      ) : (
                        <Clock className="h-3.5 w-3.5" />
                      )}
                      {stageLabel}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#1C1C1A]">
                      {esc.skuCode}
                    </span>
                    {po && (
                      <span className="rounded-full bg-[#E8E8E3] px-2 py-0.5 font-mono text-[11px] font-medium text-[#1C1C1A]">
                        {po.poNumber}
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-semibold text-[#1C1C1A]">
                    {sku?.name ?? esc.skuCode}{" "}
                    <span className="font-normal text-[#6B6B66]">
                      · Current: {activeSup?.name ?? "None"} ({activeSup?.phone ?? ""})
                    </span>
                  </p>

                  {/* Ranked P1 -> P2 -> P3 Cascade Chain */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {esc.queueSupplierIds.slice(0, 4).map((supId, idx) => {
                      const sup = supplierMap.get(supId);
                      const isCurrent =
                        idx === esc.activeTierIndex && esc.stage !== "EXHAUSTED";
                      const isPassed =
                        idx < esc.activeTierIndex || esc.stage === "EXHAUSTED";

                      return (
                        <span
                          key={supId}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium ${
                            isCurrent
                              ? "border-[#1C1C1A] bg-[#1C1C1A] text-white"
                              : isPassed
                              ? "border-[#E2E2E2] bg-[#F6F6F4] text-[#6B6B66] line-through"
                              : "border-[#E2E2E2] bg-white text-[#6B6B66]"
                          }`}
                        >
                          <span
                            className={`font-mono text-[10px] font-bold ${
                              isCurrent ? "text-[#C4F041]" : ""
                            }`}
                          >
                            P{idx + 1}
                          </span>
                          {sup?.name.replace(/\s+(Wholesale\s+Hub|Industrial\s+Supply|Supply\s+Co\.?|Distributors|Enterprise)/i, "") ?? supId}
                        </span>
                      );
                    })}
                    {esc.queueSupplierIds.length > 4 && (
                      <span className="font-mono text-[10px] text-[#6B6B66]">
                        +{esc.queueSupplierIds.length - 4} more
                      </span>
                    )}
                  </div>

                  {/* Latest Timeline Log */}
                  <div className="rounded-xl border border-[#E2E2E2] bg-[#F6F6F4] px-3.5 py-2.5">
                    <div className="space-y-1 text-xs">
                      {esc.events.slice(-3).map((ev) => (
                        <div
                          key={ev.id}
                          className="flex flex-wrap items-baseline gap-2"
                        >
                          <span className="font-mono text-[10px] font-semibold text-[#0F6E57]">
                            P{ev.tierNumber}
                          </span>
                          <span className="text-[#1C1C1A]">{ev.detail}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Interview Demo Time-Travel & Failover Controls */}
                <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-end">
                  {isActive && (
                    <>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          onEscalationAction(esc.id, "fast-forward")
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#C4F041] px-4 py-2 text-xs font-semibold text-[#1C1C1A] transition-colors hover:bg-[#E0F661] disabled:opacity-50"
                      >
                        {busyAction === `esc-fast-${esc.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FastForward className="h-3.5 w-3.5" />
                        )}
                        {esc.nextAction === "AUTO_CALL"
                          ? `Fast-forward +${Math.round((esc.textDelayMinutes / 60) * 10) / 10}h → Call P${esc.activeTierIndex + 1}`
                          : `Timeout → Escalate P${nextTierNum}`}
                      </button>

                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          onEscalationAction(esc.id, "escalate-next")
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E2E2] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1C1C1A] transition-colors hover:bg-[#F6D0C7] disabled:opacity-50"
                      >
                        {busyAction === `esc-next-${esc.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <SkipForward className="h-3.5 w-3.5" />
                        )}
                        {hasNextTier
                          ? `No answer → Text P${nextTierNum}`
                          : "No answer → Exhaust all"}
                      </button>
                    </>
                  )}

                  {activeSup && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenOutreach({
                          supplierId: activeSup.id,
                          skuCode: esc.skuCode,
                          poId: esc.poId,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-[#6B6B66] hover:bg-[#E8E8E3] hover:text-[#1C1C1A]"
                    >
                      Open in Outreach &amp; POs
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
