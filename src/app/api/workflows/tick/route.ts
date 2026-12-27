import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  computeKpis,
  EngineError,
  escalateToNextSupplier,
  fastForwardEscalationStep,
  recordEscalationCallOutcome,
  runDueEscalations,
} from "@/lib/engine";
import { sendAlertNotifications } from "@/lib/notify";
import { mutateStore, readStore } from "@/lib/store";
import { triggerOutboundVoiceCall } from "@/lib/voice";

export const dynamic = "force-dynamic";

const TickSchema = z.object({
  mode: z.enum(["due", "fast-forward", "escalate-next"]).default("due"),
  escalationId: z.string().trim().min(1).optional(),
  reason: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  let raw: unknown = {};
  try {
    const text = await req.text();
    raw = text.trim() ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  try {
    const parsed = TickSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid workflow tick payload" },
        { status: 400 }
      );
    }

    const { mode, escalationId, reason } = parsed.data;
    if ((mode === "fast-forward" || mode === "escalate-next") && !escalationId) {
      return NextResponse.json(
        { error: `escalationId is required for mode "${mode}"` },
        { status: 400 }
      );
    }

    const { state, result } = await mutateStore((current) => {
      const stepRes =
        mode === "fast-forward"
          ? fastForwardEscalationStep(current, escalationId!)
          : mode === "escalate-next"
          ? escalateToNextSupplier(current, escalationId!, reason)
          : runDueEscalations(current);

      return {
        state: stepRes.state,
        result: {
          changed: stepRes.changed,
          callDispatches: stepRes.callDispatches,
          notifications: stepRes.notifications,
          touchedEscalationIds: stepRes.touchedEscalationIds,
        },
      };
    });

    const callResults: Array<{
      escalationId: string;
      dispatched: boolean;
      mode: string;
      externalCallId?: string;
      message: string;
    }> = [];

    for (const dispatch of result.callDispatches) {
      const supplier = state.suppliers.find((s) => s.id === dispatch.supplierId);
      const sku = state.skus.find((s) => s.code === dispatch.skuCode);
      const po = dispatch.poId
        ? state.purchaseOrders.find((p) => p.id === dispatch.poId) ?? null
        : null;
      if (!supplier || !sku) continue;

      const voiceOut = await triggerOutboundVoiceCall({
        supplier,
        po,
        sku,
        script: dispatch.script,
        warehouseName: state.settings.warehouse.name,
        quoteUnitCost: dispatch.quoteUnitCost,
      });

      callResults.push({
        escalationId: dispatch.escalationId,
        dispatched: voiceOut.dispatched,
        mode: voiceOut.mode,
        externalCallId: voiceOut.externalCallId,
        message: voiceOut.message,
      });

      await mutateStore((curr) => ({
        state: recordEscalationCallOutcome(curr, dispatch.escalationId, {
          dispatched: voiceOut.dispatched,
          provider: voiceOut.mode,
          externalCallId: voiceOut.externalCallId,
          message: voiceOut.message,
          phone: supplier.phone,
          script: dispatch.script,
          supplierId: supplier.id,
          skuCode: sku.code,
          poId: po?.id,
        }).state,
        result: null,
      }));
    }

    const notificationResults: Array<{
      alertId: string;
      discordSent: boolean;
      discordReason?: string;
    }> = [];

    for (const note of result.notifications) {
      const sup = note.supplierId
        ? state.suppliers.find((s) => s.id === note.supplierId)
        : undefined;
      const po = note.poId
        ? state.purchaseOrders.find((p) => p.id === note.poId) ?? null
        : null;
      const sent = await sendAlertNotifications(note.alert, sup, po);
      notificationResults.push({
        alertId: note.alert.id,
        discordSent: sent.discord.sent,
        discordReason: sent.discord.reason,
      });
    }

    const latestState = callResults.length > 0 ? await readStore() : state;

    return NextResponse.json({
      state: latestState,
      kpis: computeKpis(latestState),
      changed: result.changed,
      touchedEscalationIds: result.touchedEscalationIds,
      callResults,
      notificationResults,
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to advance escalation workflow" },
      { status: 500 }
    );
  }
}
