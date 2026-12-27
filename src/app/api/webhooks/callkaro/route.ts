import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  computeKpis,
  EngineError,
  escalateToNextSupplier,
  markEscalationConfirmed,
  updatePoTerms,
} from "@/lib/engine";
import { sendAlertNotifications } from "@/lib/notify";
import { mutateStore } from "@/lib/store";
import type { AlertEvent } from "@/types/domain";

export const dynamic = "force-dynamic";

const CallKaroWebhookSchema = z.object({
  event: z.string().optional(),
  data: z
    .object({
      call_id: z.string().optional(),
      execution_id: z.string().optional(),
      id: z.string().optional(),
      to_number: z.string().optional(),
      status: z.string().optional(),
      disposition: z.string().optional(),
      duration: z.number().optional(),
      metadata: z.record(z.string(), z.unknown()).optional(),
      post_call: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON webhook payload" }, { status: 400 });
  }

  try {
    const parsed = CallKaroWebhookSchema.safeParse(raw);
    if (!parsed.success || !parsed.data.data) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const d = parsed.data.data;
    const callId = d.call_id ?? d.execution_id ?? d.id;
    const postCall = d.post_call ?? {};
    const meta = d.metadata ?? {};
    const confirmedRaw = String(postCall.stock_confirmed ?? "").trim().toLowerCase();
    const disposition = String(d.disposition ?? d.status ?? "").toLowerCase();
    const confirmed = confirmedRaw === "yes" || confirmedRaw === "confirmed";
    const rejectedOrNoAnswer =
      confirmedRaw === "no" ||
      /no.?answer|unanswered|busy|failed|rejected|incomplete/.test(disposition) ||
      (typeof d.duration === "number" && d.duration <= 2);

    type WebhookMutationResult = {
      matched: boolean;
      action: "none" | "confirmed" | "escalated" | "logged";
      notification: { alert: AlertEvent; supplierId?: string; poId?: string } | null;
    };

    const { state, result } = await mutateStore<WebhookMutationResult>((current) => {
      const escalations = current.escalations ?? [];
      const metaSku =
        typeof meta.sku_code === "string" ? meta.sku_code : undefined;
      const metaPoNum =
        typeof meta.po_number === "string" ? meta.po_number : undefined;
      const poMatch = metaPoNum
        ? current.purchaseOrders.find((p) => p.poNumber === metaPoNum)
        : undefined;

      const targetEsc = escalations.find(
        (e) =>
          (e.stage === "TEXT_SENT_WAITING_REPLY" || e.stage === "CALL_TRIGGERED") &&
          ((callId && e.lastCallId === callId) ||
            (poMatch && e.poId === poMatch.id) ||
            (metaSku && e.skuCode === metaSku))
      );

      if (!targetEsc) {
        return {
          state: current,
          result: {
            matched: false,
            action: "none" as const,
            notification: null as { alert: AlertEvent; supplierId?: string; poId?: string } | null,
          },
        };
      }

      if (confirmed) {
        let nextState = structuredClone(current);
        const qtyVal = Number(postCall.confirmed_qty);
        const priceVal = Number(postCall.unit_price_inr);
        const etaVal = Number(postCall.eta_hours);
        const summary =
          typeof postCall.supplier_summary === "string" && postCall.supplier_summary.trim()
            ? postCall.supplier_summary.trim()
            : `CallKaro confirmed supply for ${targetEsc.skuCode}.`;

        if (targetEsc.poId) {
          const targetPo = nextState.purchaseOrders.find((p) => p.id === targetEsc.poId);
          if (
            targetPo &&
            (targetPo.status === "draft" || targetPo.status === "approved")
          ) {
            nextState = updatePoTerms(nextState, targetPo.id, {
              ...(Number.isFinite(qtyVal) && qtyVal >= 1 ? { qty: Math.round(qtyVal) } : {}),
              ...(Number.isFinite(priceVal) && priceVal > 0 ? { unitCost: priceVal } : {}),
              ...(Number.isFinite(etaVal) && etaVal >= 1 ? { etaHours: Math.round(etaVal) } : {}),
              negotiatedNote: summary,
            }).state;
          }
        }

        nextState = markEscalationConfirmed(nextState, {
          escalationId: targetEsc.id,
          detail: summary,
        }).state;

        return {
          state: nextState,
          result: {
            matched: true,
            action: "confirmed" as const,
            notification: null,
          },
        };
      }

      if (rejectedOrNoAnswer) {
        const escStep = escalateToNextSupplier(
          current,
          targetEsc.id,
          `CallKaro ended (${d.disposition || d.status || "unanswered"}) — auto-escalated to next hub.`
        );
        return {
          state: escStep.state,
          result: {
            matched: true,
            action: "escalated" as const,
            notification: escStep.notifications[0] ?? null,
          },
        };
      }

      return {
        state: current,
        result: { matched: true, action: "logged" as const, notification: null },
      };
    });

    if (result.notification) {
      const sup = result.notification.supplierId
        ? state.suppliers.find((s) => s.id === result.notification?.supplierId)
        : undefined;
      const po = result.notification.poId
        ? state.purchaseOrders.find((p) => p.id === result.notification?.poId) ?? null
        : null;
      await sendAlertNotifications(result.notification.alert, sup, po);
    }

    return NextResponse.json({
      ok: true,
      matched: result.matched,
      action: result.action,
      kpis: computeKpis(state),
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to process CallKaro webhook" },
      { status: 500 }
    );
  }
}
