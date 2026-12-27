import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { draftOutreachScripts } from "@/lib/ai";
import {
  computeKpis,
  EngineError,
  markEscalationConfirmed,
  updatePoTerms,
} from "@/lib/engine";
import { mutateStore, readStore } from "@/lib/store";
import { triggerOutboundVoiceCall } from "@/lib/voice";
import type { AlertEvent, CallRecord, SupplierMessage } from "@/types/domain";

export const dynamic = "force-dynamic";

const TranscriptTurnSchema = z.object({
  speaker: z.enum(["agent", "supplier"]),
  text: z.string().trim().min(1),
  timestamp: z.string().optional(),
});

const ExtractionSchema = z.object({
  confirmed: z.boolean(),
  unitPrice: z.number().finite().positive().optional(),
  qty: z.number().finite().positive().optional(),
  etaHours: z.number().finite().positive().optional(),
  summary: z.string().trim().min(1),
});

const VoiceCallSchema = z.object({
  action: z.enum(["trigger", "save-simulator"]).default("trigger"),
  supplierId: z.string().trim().min(1),
  skuCode: z.string().trim().min(1),
  poId: z.string().trim().optional(),
  phoneOverride: z.string().trim().optional(),
  durationSeconds: z.number().finite().min(0).optional(),
  transcript: z.array(TranscriptTurnSchema).optional(),
  extraction: ExtractionSchema.optional(),
  applyToPo: z.boolean().optional(),
});

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function POST(req: NextRequest) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 }
    );
  }

  try {
    const parsed = VoiceCallSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid voice call payload" },
        { status: 400 }
      );
    }

    const {
      action,
      supplierId,
      skuCode,
      poId,
      phoneOverride,
      durationSeconds,
      transcript,
      extraction,
      applyToPo,
    } = parsed.data;

    const snapshot = await readStore();
    const supplier = snapshot.suppliers.find((s) => s.id === supplierId);
    if (!supplier) {
      return NextResponse.json(
        { error: `Supplier not found: ${supplierId}` },
        { status: 404 }
      );
    }
    const sku = snapshot.skus.find((s) => s.code === skuCode);
    if (!sku) {
      return NextResponse.json(
        { error: `SKU not found: ${skuCode}` },
        { status: 404 }
      );
    }
    const po = poId
      ? snapshot.purchaseOrders.find((p) => p.id === poId) ?? null
      : null;
    if (poId && !po) {
      return NextResponse.json(
        { error: `Purchase order not found: ${poId}` },
        { status: 404 }
      );
    }

    if (action === "trigger") {
      let script = po?.callScript;
      if (!script) {
        if (po) {
          const drafted = await draftOutreachScripts(
            po,
            sku,
            supplier,
            snapshot.settings.warehouse
          );
          script = drafted.callScript;
        } else {
          const contact = supplier.contactPerson || supplier.name;
          script = `Hello ${contact} at ${supplier.name}, this is RestockFlow calling for ${snapshot.settings.warehouse.name}. Checking urgent stock availability and pickup ETA for ${sku.name} (${sku.code}).`;
        }
      }

      const quote = snapshot.quotes.find(
        (q) => q.supplierId === supplierId && q.skuCode === skuCode
      );
      const voiceResult = await triggerOutboundVoiceCall({
        supplier,
        po,
        sku,
        script,
        phoneOverride,
        warehouseName: snapshot.settings.warehouse.name,
        quoteUnitCost: quote?.unitCost,
      });

      if (voiceResult.mode === "simulator" || !voiceResult.dispatched) {
        return NextResponse.json({
          mode: voiceResult.mode,
          dispatched: false,
          message: voiceResult.message,
          callRecord: null,
          state: snapshot,
          kpis: computeKpis(snapshot),
        });
      }

      const { state, result: callRecord } = await mutateStore((current) => {
        const nextState = structuredClone(current);
        const now = new Date().toISOString();
        const phone = (phoneOverride?.trim() || supplier.phone).trim();

        const record: CallRecord = {
          id: makeId("call"),
          ...(poId ? { poId } : {}),
          supplierId,
          skuCode,
          provider: voiceResult.mode,
          status: "dispatched",
          phone,
          durationSeconds: 0,
          transcript: [{ speaker: "agent", text: script, timestamp: now }],
          ...(voiceResult.externalCallId
            ? { externalCallId: voiceResult.externalCallId }
            : {}),
          createdAt: now,
        };
        nextState.calls.unshift(record);

        const sysMsg: SupplierMessage = {
          id: makeId("msg"),
          ...(poId ? { poId } : {}),
          supplierId,
          skuCode,
          sender: "system",
          channel: "voice_live",
          text: `Outbound ${voiceResult.mode} call dispatched to ${phone}${voiceResult.externalCallId ? ` (Call ID: ${voiceResult.externalCallId})` : ""}.`,
          timestamp: now,
        };
        nextState.messages.push(sysMsg);
        nextState.lastUpdatedAt = now;

        return { state: nextState, result: record };
      });

      return NextResponse.json({
        mode: voiceResult.mode,
        dispatched: true,
        message: voiceResult.message,
        callRecord,
        state,
        kpis: computeKpis(state),
      });
    }

    // action === "save-simulator"
    const { state, result: callRecord } = await mutateStore((current) => {
      let nextState = structuredClone(current);
      const now = new Date().toISOString();
      const phone = (phoneOverride?.trim() || supplier.phone).trim();

      const normalizedTranscript = (transcript ?? []).map((t) => ({
        speaker: t.speaker,
        text: t.text,
        timestamp: t.timestamp ?? now,
      }));

      const record: CallRecord = {
        id: makeId("call"),
        ...(poId ? { poId } : {}),
        supplierId,
        skuCode,
        provider: "simulator",
        status: "completed",
        phone,
        durationSeconds: Math.max(0, Math.round(durationSeconds ?? 0)),
        transcript: normalizedTranscript,
        ...(extraction ? { extraction } : {}),
        createdAt: now,
      };
      nextState.calls.unshift(record);

      const summaryText =
        extraction?.summary ??
        `Browser voice simulator call completed with ${supplier.name} (${record.durationSeconds}s).`;

      const simMsg: SupplierMessage = {
        id: makeId("msg"),
        ...(poId ? { poId } : {}),
        supplierId,
        skuCode,
        sender: "system",
        channel: "voice_sim",
        text: summaryText,
        timestamp: now,
      };
      nextState.messages.push(simMsg);

      if (extraction?.confirmed) {
        if (applyToPo && poId) {
          const targetPo = nextState.purchaseOrders.find((p) => p.id === poId);
          if (
            targetPo &&
            (targetPo.status === "draft" || targetPo.status === "approved")
          ) {
            const updated = updatePoTerms(nextState, poId, {
              ...(extraction.qty !== undefined
                ? { qty: Math.max(1, Math.round(extraction.qty)) }
                : {}),
              ...(extraction.unitPrice !== undefined
                ? { unitCost: extraction.unitPrice }
                : {}),
              ...(extraction.etaHours !== undefined
                ? { etaHours: Math.max(1, Math.round(extraction.etaHours)) }
                : {}),
              negotiatedNote: extraction.summary,
            });
            nextState = updated.state;
          }
        }

        const voiceAlert: AlertEvent = {
          id: makeId("alt"),
          type: "VOICE_CONFIRMED",
          severity: "success",
          skuCode,
          ...(poId ? { poId } : {}),
          title: `Voice Confirmed: ${supplier.name} (${skuCode})`,
          message: extraction.summary,
          recommendedSupplierId: supplierId,
          acknowledged: true,
          createdAt: now,
        };
        nextState.alerts.unshift(voiceAlert);
        nextState = markEscalationConfirmed(nextState, {
          poId,
          skuCode,
          detail: `Supplier confirmed on call: ${extraction.summary}`,
          nowIso: now,
        }).state;
      }

      nextState.lastUpdatedAt = now;
      return { state: nextState, result: record };
    });

    return NextResponse.json({
      mode: "simulator",
      dispatched: true,
      message: "Simulator voice call saved.",
      callRecord,
      state,
      kpis: computeKpis(state),
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to process outbound voice call" },
      { status: 500 }
    );
  }
}
