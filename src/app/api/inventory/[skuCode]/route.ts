import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adjustStock, computeKpis, EngineError } from "@/lib/engine";
import { sendAlertNotifications } from "@/lib/notify";
import { mutateStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const PatchInventorySchema = z
  .object({
    stockOnHand: z.number().finite().min(0).optional(),
    reorderPoint: z.number().finite().min(0).optional(),
  })
  .refine(
    (v) => v.stockOnHand !== undefined || v.reorderPoint !== undefined,
    { message: "Provide stockOnHand or reorderPoint" }
  );

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ skuCode: string }> }
) {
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
    const { skuCode } = await context.params;
    const parsed = PatchInventorySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid inventory update payload" },
        { status: 400 }
      );
    }

    const { state, result } = await mutateStore((current) => {
      const existingSku = current.skus.find((s) => s.code === skuCode);
      if (!existingSku) {
        throw new EngineError(`SKU not found: ${skuCode}`, 404);
      }
      const nextStock = parsed.data.stockOnHand ?? existingSku.stockOnHand;
      const adjusted = adjustStock(
        current,
        skuCode,
        nextStock,
        parsed.data.reorderPoint
      );
      return {
        state: adjusted.state,
        result: {
          alert: adjusted.alert,
          purchaseOrder: adjusted.purchaseOrder,
        },
      };
    });

    let notificationStatus:
      | {
          telegram: { sent: boolean; reason?: string };
          discord: { sent: boolean; reason?: string };
        }
      | null = null;
    if (result.alert) {
      const recSupplier = result.alert.recommendedSupplierId
        ? state.suppliers.find((s) => s.id === result.alert?.recommendedSupplierId)
        : undefined;
      notificationStatus = await sendAlertNotifications(
        result.alert,
        recSupplier,
        result.purchaseOrder
      );
    }

    return NextResponse.json({
      state,
      kpis: computeKpis(state),
      alert: result.alert,
      purchaseOrder: result.purchaseOrder,
      notificationStatus,
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to update inventory" },
      { status: 500 }
    );
  }
}
