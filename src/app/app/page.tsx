"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { buildWhatsAppLink } from "../../lib/notify";
import type {
  AppState,
  IntegrationStatus,
  KpiSummary,
  OrderChannel,
  PurchaseOrder,
} from "../../types/domain";
import OverviewView from "../../components/OverviewView";
import MapTabView from "../../components/MapTabView";
import InventoryOrdersView from "../../components/InventoryOrdersView";
import OutreachPosView from "../../components/OutreachPosView";

type TabId = "overview" | "map" | "inventory" | "outreach";

interface ToastNotice {
  kind: "success" | "error" | "info";
  text: string;
  mapFocus?: { skuCode: string; slaHours: number; neededQty: number };
}

interface AutoOutreachCard {
  id: string;
  alertTitle: string;
  poId?: string;
  poNumber?: string;
  skuCode: string;
  skuName: string;
  supplierId: string;
  supplierName: string;
  supplierPhone: string;
  messageText: string;
  discordState: "sent" | "failed" | "off";
  discordReason?: string;
  callState: "idle" | "dialing" | "dispatched" | "failed";
  callMessage?: string;
}

export default function HomePage() {
  const [state, setState] = useState<AppState | null>(null);
  const [kpis, setKpis] = useState<KpiSummary | null>(null);
  const [integrationStatus, setIntegrationStatus] =
    useState<IntegrationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [autoOutreach, setAutoOutreach] = useState<AutoOutreachCard | null>(null);

  // Cross-tab focus state
  const [mapSkuCode, setMapSkuCode] = useState<string>("RF-BTL-1000");
  const [mapSlaHours, setMapSlaHours] = useState<number>(6);
  const [mapNeededQty, setMapNeededQty] = useState<number>(68);

  const [outreachSupplierId, setOutreachSupplierId] =
    useState<string>("sup-peenya");
  const [outreachSkuCode, setOutreachSkuCode] =
    useState<string>("RF-THERM-500");
  const [outreachPoId, setOutreachPoId] = useState<string | null>(null);
  const [resetVersion, setResetVersion] = useState(0);

  const fetchState = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load RestockFlow state");
      }
      setState(data.state);
      setKpis(data.kpis);
      setIntegrationStatus(data.integrationStatus);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Unable to connect to /api/state"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/state", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to load RestockFlow state");
        }
        if (!cancelled) {
          setState(data.state);
          setKpis(data.kpis);
          setIntegrationStatus(data.integrationStatus);
          setLoadError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Unable to connect to /api/state"
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const applyServerState = useCallback(
    (nextState: AppState, nextKpis?: KpiSummary) => {
      setState(nextState);
      if (nextKpis) {
        setKpis(nextKpis);
      } else {
        fetchState();
      }
    },
    [fetchState]
  );

  const handleResetDemo = async () => {
    setBusyAction("reset");
    setToast(null);
    try {
      const res = await fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset demo state");
      setState(data.state);
      setKpis(data.kpis);
      setIntegrationStatus(data.integrationStatus);
      setMapSkuCode("RF-BTL-1000");
      setMapSlaHours(6);
      setMapNeededQty(68);
      setOutreachSupplierId("sup-peenya");
      setOutreachSkuCode("RF-THERM-500");
      setOutreachPoId(null);
      setResetVersion((v) => v + 1);
      setToast({
        kind: "info",
        text: "Demo data restored to baseline.",
      });
      setAutoOutreach(null);
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Reset failed",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulateScenario = async (
    scenario: "amazon-2pm" | "stock-zero" | "all-dry"
  ) => {
    setBusyAction(`sim-${scenario}`);
    setToast(null);
    try {
      const res = await fetch("/api/orders/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Simulation failed");
      applyServerState(data.state, data.kpis);

      const targetSku =
        scenario === "amazon-2pm"
          ? "RF-BTL-1000"
          : scenario === "stock-zero"
          ? "RF-MUG-350"
          : "RF-PWR-10K";
      const targetSla = scenario === "amazon-2pm" ? 6 : 48;
      const targetQty =
        data.purchaseOrder?.qty ?? (scenario === "amazon-2pm" ? 68 : 52);

      setMapSkuCode(targetSku);
      setMapSlaHours(targetSla);
      setMapNeededQty(targetQty);

      if (data.alert && data.purchaseOrder) {
        const nextState = data.state as AppState;
        const po = data.purchaseOrder as PurchaseOrder;
        const sup = nextState.suppliers.find((s) => s.id === po.supplierId);
        const sku = nextState.skus.find((s) => s.code === po.skuCode);
        const dc = data.notificationStatus?.discord as
          | { sent: boolean; reason?: string }
          | undefined;
        if (sup && po.whatsappScript) {
          setAutoOutreach({
            id: `${po.id}-${Date.now()}`,
            alertTitle: data.alert.title,
            poId: po.id,
            poNumber: po.poNumber,
            skuCode: po.skuCode,
            skuName: sku?.name ?? po.skuCode,
            supplierId: sup.id,
            supplierName: sup.name,
            supplierPhone: sup.phone,
            messageText: po.whatsappScript,
            discordState: dc?.sent
              ? "sent"
              : dc?.reason === "Discord webhook not configured"
              ? "off"
              : dc
              ? "failed"
              : "off",
            discordReason: dc?.sent ? undefined : dc?.reason,
            callState: "idle",
          });
        }
      }

      setToast({
        kind: scenario === "all-dry" ? "info" : "success",
        text: data.alert?.title ?? `Scenario executed.`,
        mapFocus: {
          skuCode: targetSku,
          slaHours: targetSla,
          neededQty: targetQty,
        },
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Simulation failed",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSupplierPhone = async (supplierId: string, phone: string) => {
    setBusyAction(`phone-${supplierId}`);
    try {
      const res = await fetch(`/api/suppliers/${encodeURIComponent(supplierId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update supplier phone");
      applyServerState(data.state, data.kpis);
      setToast({
        kind: "success",
        text: `Saved ${data.supplier.name} · ${data.supplier.phone}`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Phone update failed",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleQuoteStock = async (
    skuCode: string,
    supplierId: string,
    inStock: boolean,
    slaHours: number
  ) => {
    setBusyAction(`quote-${supplierId}`);
    try {
      const res = await fetch("/api/suppliers/quote", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skuCode, supplierId, inStock, slaHours }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update supplier quote");
      applyServerState(data.state, data.kpis);
      setToast({
        kind: "info",
        text: inStock
          ? `Supplier marked in stock for ${skuCode}. Rankings updated.`
          : `Supplier marked out of stock for ${skuCode}. Failover recalculated.`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Quote toggle failed",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePoAction = async (
    poId: string,
    payload:
      | { action: "approve"; sendNow?: boolean }
      | { action: "switch-supplier"; supplierId: string }
      | {
          action: "update-terms";
          qty?: number;
          unitCost?: number;
          etaHours?: number;
          negotiatedNote?: string;
        }
      | { action: "reject"; reason?: string }
      | { action: "receive" }
  ): Promise<{ unblockedCount?: number; unblockedIds?: string[] }> => {
    setBusyAction(`po-${poId}`);
    try {
      const res = await fetch(`/api/purchase-orders/${encodeURIComponent(poId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "PO update failed");
      applyServerState(data.state, data.kpis);

      const unblockedOrders = Array.isArray(data.unblockedOrders)
        ? data.unblockedOrders
        : [];
      const unblockedIds = unblockedOrders.map(
        (o: { externalOrderId: string }) => o.externalOrderId
      );

      if (payload.action === "receive") {
        setToast({
          kind: "success",
          text:
            unblockedIds.length > 0
              ? `${data.purchaseOrder.poNumber} received — unblocked ${unblockedIds.join(", ")}.`
              : `${data.purchaseOrder.poNumber} received into inventory.`,
        });
      } else {
        setToast({
          kind: "success",
          text: `${data.purchaseOrder.poNumber} marked ${data.purchaseOrder.status}.`,
        });
      }

      return {
        unblockedCount: unblockedIds.length,
        unblockedIds,
      };
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "PO update failed",
      });
      return {};
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateOrApproveFromMap = async (opts: {
    skuCode: string;
    supplierId: string;
    neededQty: number;
    slaHours: number;
    existingPo?: PurchaseOrder;
  }) => {
    setBusyAction("map-po");
    const patchPo = async (
      poId: string,
      payload:
        | { action: "approve"; sendNow?: boolean }
        | { action: "switch-supplier"; supplierId: string }
    ) => {
      const res = await fetch(
        `/api/purchase-orders/${encodeURIComponent(poId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `PO ${payload.action} failed`);
      }
      applyServerState(data.state, data.kpis);
      return data.purchaseOrder as PurchaseOrder;
    };

    try {
      if (opts.existingPo) {
        if (opts.existingPo.status === "sent") {
          setOutreachSupplierId(opts.existingPo.supplierId);
          setOutreachSkuCode(opts.skuCode);
          setOutreachPoId(opts.existingPo.id);
          setActiveTab("outreach");
          return;
        }
        if (opts.existingPo.supplierId !== opts.supplierId) {
          await patchPo(opts.existingPo.id, {
            action: "switch-supplier",
            supplierId: opts.supplierId,
          });
        }
        const approvedPo = await patchPo(opts.existingPo.id, {
          action: "approve",
          sendNow: true,
        });
        setToast({
          kind: "success",
          text: `${approvedPo.poNumber} approved and sent.`,
        });
        return;
      }

      const sku = state?.skus.find((s) => s.code === opts.skuCode);
      if (!sku) return;

      if (sku.stockOnHand <= sku.reorderPoint) {
        const res = await fetch(
          `/api/inventory/${encodeURIComponent(sku.code)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ stockOnHand: sku.stockOnHand }),
          }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to draft PO");
        applyServerState(data.state, data.kpis);
        if (
          data.purchaseOrder &&
          data.purchaseOrder.supplierId !== opts.supplierId
        ) {
          await patchPo(data.purchaseOrder.id, {
            action: "switch-supplier",
            supplierId: opts.supplierId,
          });
        }
        setToast({
          kind: "success",
          text: data.purchaseOrder
            ? `Drafted ${data.purchaseOrder.poNumber} for ${sku.code}.`
            : `Updated restock status for ${sku.code}.`,
        });
      } else {
        const res = await fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            channel: "Manual",
            skuCode: sku.code,
            qty: opts.neededQty,
            slaHours: opts.slaHours,
            customerRef: "Map Order Trigger",
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to trigger order");
        applyServerState(data.state, data.kpis);
        if (data.purchaseOrder) {
          if (data.purchaseOrder.supplierId !== opts.supplierId) {
            await patchPo(data.purchaseOrder.id, {
              action: "switch-supplier",
              supplierId: opts.supplierId,
            });
          }
          const approvedPo = await patchPo(data.purchaseOrder.id, {
            action: "approve",
            sendNow: true,
          });
          setToast({
            kind: "success",
            text: `Order logged & ${approvedPo.poNumber} approved for ${sku.code}.`,
          });
        } else {
          setToast({
            kind: "info",
            text: `Order ${data.order.externalOrderId} processed for ${sku.code}.`,
          });
        }
      }
    } catch (err) {
      setToast({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to create/approve PO",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAdjustStock = async (skuCode: string, stockOnHand: number) => {
    setBusyAction(`stock-${skuCode}`);
    try {
      const res = await fetch(`/api/inventory/${encodeURIComponent(skuCode)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stockOnHand }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Stock update failed");
      applyServerState(data.state, data.kpis);
      if (data.alert) {
        setToast({
          kind: data.alert.type === "PAUSE_CHANNEL" ? "error" : "info",
          text: data.alert.title,
        });
        if (data.purchaseOrder) {
          const nextState = data.state as AppState;
          const po = data.purchaseOrder as PurchaseOrder;
          const sup = nextState.suppliers.find((s) => s.id === po.supplierId);
          const sku = nextState.skus.find((s) => s.code === po.skuCode);
          const dc = data.notificationStatus?.discord as
            | { sent: boolean; reason?: string }
            | undefined;
          if (sup && po.whatsappScript) {
            setAutoOutreach({
              id: `${po.id}-${Date.now()}`,
              alertTitle: data.alert.title,
              poId: po.id,
              poNumber: po.poNumber,
              skuCode: po.skuCode,
              skuName: sku?.name ?? po.skuCode,
              supplierId: sup.id,
              supplierName: sup.name,
              supplierPhone: sup.phone,
              messageText: po.whatsappScript,
              discordState: dc?.sent
                ? "sent"
                : dc?.reason === "Discord webhook not configured"
                ? "off"
                : dc
                ? "failed"
                : "off",
              discordReason: dc?.sent ? undefined : dc?.reason,
              callState: "idle",
            });
          }
        }
      }
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Stock update failed",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitOrder = async (input: {
    externalOrderId?: string;
    channel: OrderChannel;
    skuCode: string;
    qty: number;
    slaHours: number;
    customerRef?: string;
    notes?: string;
  }) => {
    setBusyAction("submit-order");
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Order submission failed");
      applyServerState(data.state, data.kpis);
      if (data.alert && data.purchaseOrder && !data.duplicate) {
        const nextState = data.state as AppState;
        const po = data.purchaseOrder as PurchaseOrder;
        const sup = nextState.suppliers.find((s) => s.id === po.supplierId);
        const sku = nextState.skus.find((s) => s.code === po.skuCode);
        const dc = data.notificationStatus?.discord as
          | { sent: boolean; reason?: string }
          | undefined;
        if (sup && po.whatsappScript) {
          setAutoOutreach({
            id: `${po.id}-${Date.now()}`,
            alertTitle: data.alert.title,
            poId: po.id,
            poNumber: po.poNumber,
            skuCode: po.skuCode,
            skuName: sku?.name ?? po.skuCode,
            supplierId: sup.id,
            supplierName: sup.name,
            supplierPhone: sup.phone,
            messageText: po.whatsappScript,
            discordState: dc?.sent
              ? "sent"
              : dc?.reason === "Discord webhook not configured"
              ? "off"
              : dc
              ? "failed"
              : "off",
            discordReason: dc?.sent ? undefined : dc?.reason,
            callState: "idle",
          });
        }
      }
      return {
        duplicate: Boolean(data.duplicate),
        status: data.order.status as string,
        externalOrderId: data.order.externalOrderId as string,
      };
    } finally {
      setBusyAction(null);
    }
  };

  const handleCallFromAutoCard = async (card: AutoOutreachCard) => {
    setAutoOutreach((prev) =>
      prev && prev.id === card.id
        ? { ...prev, callState: "dialing", callMessage: undefined }
        : prev
    );
    try {
      const res = await fetch("/api/outreach/voice-call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "trigger",
          supplierId: card.supplierId,
          skuCode: card.skuCode,
          poId: card.poId,
          phoneOverride: card.supplierPhone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Voice dispatch failed");
      if (data.state) applyServerState(data.state, data.kpis);
      setAutoOutreach((prev) =>
        prev && prev.id === card.id
          ? {
              ...prev,
              callState: data.dispatched ? "dispatched" : "failed",
              callMessage: data.message,
            }
          : prev
      );
    } catch (err) {
      setAutoOutreach((prev) =>
        prev && prev.id === card.id
          ? {
              ...prev,
              callState: "failed",
              callMessage:
                err instanceof Error ? err.message : "Voice dispatch failed",
            }
          : prev
      );
    }
  };

  const handleEscalationAction = async (
    escalationId: string,
    mode: "fast-forward" | "escalate-next"
  ) => {
    setBusyAction(`esc-${mode === "fast-forward" ? "fast" : "next"}-${escalationId}`);
    try {
      const res = await fetch("/api/workflows/tick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, escalationId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Escalation update failed");
      applyServerState(data.state, data.kpis);

      const firstCall = Array.isArray(data.callResults) ? data.callResults[0] : null;
      const firstNote = Array.isArray(data.notificationResults)
        ? data.notificationResults[0]
        : null;

      if (firstCall) {
        setToast({
          kind: firstCall.dispatched ? "success" : "error",
          text: firstCall.message,
        });
      } else if (firstNote) {
        setToast({
          kind: "info",
          text: `Escalated to next priority supplier · Discord: ${
            firstNote.discordSent ? "Sent" : firstNote.discordReason ?? "Off"
          }`,
        });
      } else {
        setToast({ kind: "info", text: "Escalation sequence updated." });
      }
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Escalation step failed",
      });
    } finally {
      setBusyAction(null);
    }
  };

  // Check due scheduled auto-calls / fallback timeouts every 15s while workspace is open
  useEffect(() => {
    const hasActive = (state?.escalations ?? []).some(
      (e) =>
        (e.stage === "TEXT_SENT_WAITING_REPLY" || e.stage === "CALL_TRIGGERED") &&
        Boolean(e.nextActionAt)
    );
    if (!hasActive) return;

    const timer = window.setInterval(async () => {
      try {
        const res = await fetch("/api/workflows/tick", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "due" }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.changed && data.state) {
          applyServerState(data.state, data.kpis);
          const firstCall = data.callResults?.[0];
          if (firstCall) {
            setToast({
              kind: firstCall.dispatched ? "success" : "info",
              text: `Scheduled step executed: ${firstCall.message}`,
            });
          } else {
            setToast({
              kind: "info",
              text: "Scheduled escalation advanced to the next priority supplier.",
            });
          }
        }
      } catch {
        // Silent background poll skip
      }
    }, 15000);

    return () => window.clearInterval(timer);
  }, [state?.escalations, applyServerState]);

  const openMapFocused = (opts: {
    skuCode: string;
    slaHours?: number;
    neededQty?: number;
  }) => {
    setMapSkuCode(opts.skuCode);
    if (opts.slaHours !== undefined) setMapSlaHours(opts.slaHours);
    if (opts.neededQty !== undefined) setMapNeededQty(opts.neededQty);
    setActiveTab("map");
  };

  const openOutreachFocused = (opts: {
    supplierId?: string;
    skuCode?: string;
    poId?: string;
  }) => {
    if (opts.supplierId) setOutreachSupplierId(opts.supplierId);
    if (opts.skuCode) setOutreachSkuCode(opts.skuCode);
    setOutreachPoId(opts.poId ?? null);
    setActiveTab("outreach");
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1360px] px-5 py-8">
        <div className="space-y-4">
          <div className="h-14 animate-pulse rounded-full border border-[#E2E2E2] bg-white/80" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="h-28 animate-pulse rounded-2xl bg-[#F6D0C7]/70" />
            <div className="h-28 animate-pulse rounded-2xl bg-[#D0E5F2]/70" />
            <div className="h-28 animate-pulse rounded-2xl bg-[#E2F298]/70" />
            <div className="h-28 animate-pulse rounded-2xl bg-white/80" />
          </div>
          <div className="h-72 animate-pulse rounded-2xl border border-[#E2E2E2] bg-white/80" />
        </div>
      </div>
    );
  }

  if (loadError || !state || !kpis || !integrationStatus) {
    return (
      <div className="mx-auto max-w-md px-5 py-24">
        <div className="lp-card p-7">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#DC2626]">
            <AlertCircle className="h-4 w-4" />
            Unable to load workspace
          </div>
          <p className="mt-2.5 text-sm text-[#6B6B66]">
            {loadError || "Check that the local server is running."}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              fetchState();
            }}
            className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#C4F041] px-4 py-2 text-xs font-semibold text-[#1C1C1A] transition-colors hover:bg-[#E0F661]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: TabId; label: string; count?: number }> = [
    {
      id: "overview",
      label: "Overview",
      count: kpis.activeBuyMoreAlerts > 0 ? kpis.activeBuyMoreAlerts : undefined,
    },
    { id: "map", label: "Bangalore Map" },
    {
      id: "inventory",
      label: "Inventory & Intake",
      count: kpis.blockedOrdersCount > 0 ? kpis.blockedOrdersCount : undefined,
    },
    {
      id: "outreach",
      label: "Outreach & POs",
      count: kpis.openPosCount > 0 ? kpis.openPosCount : undefined,
    },
  ];

  const liveAi = integrationStatus.aiMode === "gemini";
  const liveVoice = integrationStatus.voiceMode !== "simulator";

  return (
    <div className="min-h-screen text-[#1C1C1A]">
      {/* Loopsii Floating Pill Top Bar */}
      <header className="no-print sticky top-0 z-30 px-4 pt-3 sm:px-6">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-3 rounded-full border border-[#E2E2E2] bg-white/90 px-3 shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-12px_rgba(28,28,26,0.12)] backdrop-blur-md sm:px-4">
          {/* Left: Lime rounded mark + wordmark linking back to landing page */}
          <Link
            href="/"
            title="Back to landing page"
            className="flex shrink-0 items-center gap-2 rounded-full pl-1 pr-2 py-1 text-left transition-colors hover:bg-[#F6F6F4]"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#C4F041]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#1C1C1A]" />
            </span>
            <span className="text-[15px] font-bold tracking-[-0.03em] text-[#1C1C1A]">
              RestockFlow
            </span>
          </Link>

          {/* Center: Pill Navigation */}
          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 rounded-full bg-[#F6F6F4] p-1 md:flex"
          >
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                    isActive
                      ? "bg-[#1C1C1A] text-white"
                      : "text-[#6B6B66] hover:text-[#1C1C1A]"
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-px font-mono text-[10px] font-semibold tabular-nums ${
                        isActive
                          ? "bg-[#C4F041] text-[#1C1C1A]"
                          : "bg-[#E8E8E3] text-[#1C1C1A]"
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Quiet status chip + Reset pill */}
          <div className="flex shrink-0 items-center gap-2">
            <span
              className="hidden items-center gap-1.5 rounded-full bg-[#F6F6F4] px-3 py-1.5 font-mono text-[11px] font-medium text-[#1C1C1A] sm:inline-flex"
              title={`AI: ${liveAi ? "Gemini" : "Local fallback"} · Voice: ${
                liveVoice ? integrationStatus.voiceMode : "Browser simulator"
              } · Discord: ${integrationStatus.discordEnabled ? "On" : "Off"} · Telegram: ${
                integrationStatus.telegramEnabled ? "On" : "Off"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  liveAi || liveVoice ? "bg-[#0F6E57]" : "bg-[#C5C5C5]"
                }`}
              />
              {liveAi ? "Live AI" : "Demo"}
            </span>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E2E2] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1C1A] transition-colors hover:bg-[#E8E8E3] disabled:opacity-50"
            >
              {busyAction === "reset" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              Reset
            </button>
          </div>
        </div>

        {/* Mobile pill nav */}
        <nav
          aria-label="Mobile navigation"
          className="mx-auto mt-2 flex max-w-[1360px] gap-1.5 overflow-x-auto pb-1 md:hidden"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${
                  isActive
                    ? "border-[#1C1C1A] bg-[#1C1C1A] text-white"
                    : "border-[#E2E2E2] bg-white text-[#6B6B66]"
                }`}
              >
                {tab.label}
                {tab.count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-px font-mono text-[10px] font-semibold tabular-nums ${
                      isActive
                        ? "bg-[#C4F041] text-[#1C1C1A]"
                        : "bg-[#E8E8E3] text-[#1C1C1A]"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1360px] px-4 py-7 sm:px-6">
        {toast && (
          <div
            role="status"
            className={`no-print mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-[13px] ${
              toast.kind === "error"
                ? "border-[#FF6E6E]/60 bg-[#F6D0C7] text-[#1C1C1A]"
                : toast.kind === "success"
                ? "border-[#0F6E57]/25 bg-[#E2F298] text-[#1C1C1A]"
                : "border-[#E2E2E2] bg-white text-[#1C1C1A]"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {toast.kind === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-[#DC2626]" />
              ) : (
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 ${
                    toast.kind === "success" ? "text-[#0F6E57]" : "text-[#6B6B66]"
                  }`}
                />
              )}
              <span className="font-medium">{toast.text}</span>
            </div>
            <div className="flex items-center gap-3 text-xs font-medium">
              {toast.mapFocus && (
                <button
                  type="button"
                  onClick={() => openMapFocused(toast.mapFocus!)}
                  className="rounded-full bg-white/80 px-2.5 py-1 hover:bg-white"
                >
                  Open map
                </button>
              )}
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-[#1C1C1A]/70 hover:text-[#1C1C1A]"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {autoOutreach && (
          <section
            aria-label="Auto-initiated supplier outreach"
            className="no-print mb-6 rounded-2xl border-2 border-[#1C1C1A] bg-white p-5 shadow-[0_12px_32px_-16px_rgba(28,28,26,0.22)]"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8E8E3] pb-3.5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-[#C4F041] px-2.5 py-0.5 font-semibold text-[#1C1C1A]">
                    Auto-initiated outreach
                  </span>
                  {autoOutreach.poNumber && (
                    <span className="rounded-full bg-[#E8E8E3] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1C1C1A]">
                      {autoOutreach.poNumber}
                    </span>
                  )}
                  <span className="font-mono text-[11px] text-[#6B6B66]">
                    {autoOutreach.supplierName} · {autoOutreach.supplierPhone}
                  </span>
                </div>
                <p className="text-base font-bold tracking-[-0.02em] text-[#1C1C1A]">
                  {autoOutreach.alertTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAutoOutreach(null)}
                className="rounded-full px-2.5 py-1 text-xs font-medium text-[#6B6B66] hover:bg-[#E8E8E3] hover:text-[#1C1C1A]"
              >
                Dismiss
              </button>
            </div>

            <div className="mt-3.5 rounded-xl border border-[#E2E2E2] bg-[#F6F6F4] p-4">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#6B6B66]">
                <MessageSquare className="h-3.5 w-3.5" />
                Initiated supplier message ({autoOutreach.skuName})
              </div>
              <p className="text-[13px] leading-relaxed text-[#1C1C1A]">
                {autoOutreach.messageText}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px] text-[#6B6B66]">
                <span>
                  Chat:{" "}
                  <strong className="text-[#1C1C1A]">Queued in Outreach &amp; POs</strong>
                </span>
                <span>
                  Discord:{" "}
                  <strong
                    className={
                      autoOutreach.discordState === "sent"
                        ? "text-[#0F6E57]"
                        : autoOutreach.discordState === "failed"
                        ? "text-[#DC2626]"
                        : "text-[#6B6B66]"
                    }
                  >
                    {autoOutreach.discordState === "sent"
                      ? "Sent"
                      : autoOutreach.discordState === "failed"
                      ? `Failed (${autoOutreach.discordReason ?? "error"})`
                      : "Off"}
                  </strong>
                </span>
                {autoOutreach.callState !== "idle" && (
                  <span
                    className={
                      autoOutreach.callState === "dispatched"
                        ? "text-[#0F6E57]"
                        : autoOutreach.callState === "failed"
                        ? "text-[#DC2626]"
                        : "text-[#1C1C1A]"
                    }
                  >
                    Call:{" "}
                    <strong>
                      {autoOutreach.callState === "dialing"
                        ? "Dialing…"
                        : autoOutreach.callMessage ?? autoOutreach.callState}
                    </strong>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={autoOutreach.callState === "dialing"}
                  onClick={() => handleCallFromAutoCard(autoOutreach)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#C4F041] px-4 py-2 text-xs font-semibold text-[#1C1C1A] transition-colors hover:bg-[#E0F661] disabled:opacity-50"
                >
                  {autoOutreach.callState === "dialing" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <PhoneCall className="h-3.5 w-3.5" />
                  )}
                  Call {autoOutreach.supplierPhone}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openOutreachFocused({
                      supplierId: autoOutreach.supplierId,
                      skuCode: autoOutreach.skuCode,
                      poId: autoOutreach.poId,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1C1A] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0F6E57]"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Open in Outreach &amp; POs
                </button>
                <a
                  href={buildWhatsAppLink(
                    autoOutreach.supplierPhone,
                    autoOutreach.messageText
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-[#E2E2E2] bg-white px-3.5 py-2 text-xs font-medium text-[#0F6E57] transition-colors hover:bg-[#E2F298]"
                >
                  WhatsApp
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </section>
        )}

        {activeTab === "overview" && (
          <OverviewView
            state={state}
            kpis={kpis}
            busyAction={busyAction}
            onSimulateScenario={handleSimulateScenario}
            onApprovePo={async (poId) => {
              await handlePoAction(poId, { action: "approve", sendNow: true });
            }}
            onEscalationAction={handleEscalationAction}
            onOpenMap={openMapFocused}
            onOpenOutreach={openOutreachFocused}
          />
        )}

        {activeTab === "map" && (
          <MapTabView
            state={state}
            skuCode={mapSkuCode}
            slaHours={mapSlaHours}
            neededQty={mapNeededQty}
            busyAction={busyAction}
            onChangeSku={setMapSkuCode}
            onChangeSlaHours={setMapSlaHours}
            onChangeNeededQty={setMapNeededQty}
            onToggleQuoteStock={handleToggleQuoteStock}
            onSaveSupplierPhone={handleSaveSupplierPhone}
            onCreateOrApprovePo={handleCreateOrApproveFromMap}
            onOpenOutreach={openOutreachFocused}
          />
        )}

        {activeTab === "inventory" && (
          <InventoryOrdersView
            state={state}
            integrationStatus={integrationStatus}
            busyAction={busyAction}
            onAdjustStock={handleAdjustStock}
            onSubmitOrder={handleSubmitOrder}
          />
        )}

        {activeTab === "outreach" && (
          <OutreachPosView
            key={resetVersion}
            state={state}
            integrationStatus={integrationStatus}
            focusedSupplierId={outreachSupplierId}
            focusedSkuCode={outreachSkuCode}
            focusedPoId={outreachPoId}
            busyAction={busyAction}
            onChangeFocus={(opts) => {
              if (opts.supplierId !== undefined)
                setOutreachSupplierId(opts.supplierId);
              if (opts.skuCode !== undefined) setOutreachSkuCode(opts.skuCode);
              if (opts.poId !== undefined) setOutreachPoId(opts.poId);
            }}
            onSaveSupplierPhone={handleSaveSupplierPhone}
            onPoAction={handlePoAction}
            onStateRefresh={applyServerState}
          />
        )}
      </main>
    </div>
  );
}
