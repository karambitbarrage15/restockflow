import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { generateSupplierReply } from "@/lib/ai";
import {
  computeKpis,
  EngineError,
  markEscalationConfirmed,
  updatePoTerms,
} from "@/lib/engine";
import { mutateStore, readStore } from "@/lib/store";
import type { SupplierMessage } from "@/types/domain";

export const dynamic = "force-dynamic";

const OutreachChatSchema = z.object({
  supplierId: z.string().trim().min(1),
  skuCode: z.string().trim().min(1),
  poId: z.string().trim().optional(),
  message: z.string().trim().min(1),
  slaHours: z.number().finite().min(1).optional(),
  applyExtractionToPo: z.boolean().optional(),
});

function makeMsgId(): string {
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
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
    const parsed = OutreachChatSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid outreach chat payload" },
        { status: 400 }
      );
    }

    const { supplierId, skuCode, poId, message, slaHours, applyExtractionToPo } =
      parsed.data;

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
    const quote = snapshot.quotes.find(
      (q) => q.skuCode === skuCode && q.supplierId === supplierId
    );
    const po = poId
      ? snapshot.purchaseOrders.find((p) => p.id === poId) ?? null
      : null;
    if (poId && !po) {
      return NextResponse.json(
        { error: `Purchase order not found: ${poId}` },
        { status: 404 }
      );
    }

    const history = snapshot.messages.filter(
      (m) => m.supplierId === supplierId && m.skuCode === skuCode
    );

    const aiReply = await generateSupplierReply(
      { supplier, sku, quote, po, slaHours },
      history,
      message
    );

    const { state } = await mutateStore((current) => {
      let nextState = structuredClone(current);
      const now = new Date().toISOString();

      const agentMsg: SupplierMessage = {
        id: makeMsgId(),
        ...(poId ? { poId } : {}),
        supplierId,
        skuCode,
        sender: "agent",
        channel: "chat",
        text: message,
        timestamp: now,
      };
      const supplierMsg: SupplierMessage = {
        id: makeMsgId(),
        ...(poId ? { poId } : {}),
        supplierId,
        skuCode,
        sender: "supplier",
        channel: "chat",
        text: aiReply.replyText,
        mode: aiReply.mode,
        timestamp: now,
      };

      nextState.messages.push(agentMsg, supplierMsg);

      if (applyExtractionToPo && poId && aiReply.extraction.confirmed) {
        const targetPo = nextState.purchaseOrders.find((p) => p.id === poId);
        if (
          targetPo &&
          (targetPo.status === "draft" || targetPo.status === "approved")
        ) {
          const updated = updatePoTerms(nextState, poId, {
            ...(aiReply.extraction.qty !== undefined
              ? { qty: aiReply.extraction.qty }
              : {}),
            ...(aiReply.extraction.unitPrice !== undefined
              ? { unitCost: aiReply.extraction.unitPrice }
              : {}),
            ...(aiReply.extraction.etaHours !== undefined
              ? { etaHours: aiReply.extraction.etaHours }
              : {}),
            negotiatedNote: aiReply.extraction.summary,
          });
          nextState = updated.state;
        }
      }

      if (aiReply.extraction.confirmed) {
        nextState = markEscalationConfirmed(nextState, {
          poId,
          skuCode,
          detail: `Supplier confirmed via outreach chat: ${aiReply.extraction.summary}`,
          nowIso: now,
        }).state;
      }

      nextState.lastUpdatedAt = now;
      return { state: nextState, result: null };
    });

    return NextResponse.json({
      mode: aiReply.mode,
      replyText: aiReply.replyText,
      extraction: aiReply.extraction,
      state,
      kpis: computeKpis(state),
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to process supplier outreach chat" },
      { status: 500 }
    );
  }
}
