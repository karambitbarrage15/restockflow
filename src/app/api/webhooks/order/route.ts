import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { computeKpis, EngineError, processOrder } from "@/lib/engine";
import { sendAlertNotifications } from "@/lib/notify";
import { mutateStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const WebhookOrderSchema = z.object({
  externalOrderId: z.string().trim().min(1, "externalOrderId is required"),
  channel: z
    .enum([
      "Amazon",
      "Blinkit",
      "Flipkart",
      "Shopify",
      "WhatsApp",
      "Email",
      "CSV",
      "Manual",
      "Webhook",
    ])
    .default("Webhook"),
  skuCode: z.string().trim().min(1, "skuCode is required"),
  qty: z.number().finite().int().min(1),
  slaHours: z.number().finite().min(1).optional(),
  customerRef: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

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
    const parsed = WebhookOrderSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid webhook payload" },
        { status: 400 }
      );
    }

    const { state, result } = await mutateStore((current) => {
      const processed = processOrder(current, parsed.data);
      return {
        state: processed.state,
        result: {
          duplicate: processed.duplicate,
          order: processed.order,
          alert: processed.alert,
          purchaseOrder: processed.purchaseOrder,
        },
      };
    });

    if (!result.duplicate && result.alert) {
      const recSupplier = result.alert.recommendedSupplierId
        ? state.suppliers.find((s) => s.id === result.alert?.recommendedSupplierId)
        : undefined;
      void sendAlertNotifications(result.alert, recSupplier, result.purchaseOrder);
    }

    return NextResponse.json({
      ok: true,
      duplicate: result.duplicate,
      order: result.order,
      alert: result.alert,
      purchaseOrder: result.purchaseOrder,
      state,
      kpis: computeKpis(state),
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to process webhook order" },
      { status: 500 }
    );
  }
}
