import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  computeKpis,
  EngineError,
  toggleSupplierQuote,
} from "@/lib/engine";
import { sendAlertNotifications } from "@/lib/notify";
import { mutateStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const PatchQuoteSchema = z.object({
  skuCode: z.string().trim().min(1),
  supplierId: z.string().trim().min(1),
  inStock: z.boolean().optional(),
  unitCost: z.number().finite().min(0).optional(),
  gstPct: z.number().finite().min(0).max(100).optional(),
  shippingCost: z.number().finite().min(0).optional(),
  moq: z.number().finite().int().min(1).optional(),
  leadTimeHours: z.number().finite().int().min(1).optional(),
  slaHours: z.number().finite().min(1).optional(),
});

export async function PATCH(req: NextRequest) {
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
    const parsed = PatchQuoteSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid quote update payload" },
        { status: 400 }
      );
    }

    const { skuCode, supplierId, slaHours, ...patch } = parsed.data;
    const { state, result } = await mutateStore((current) => {
      const res = toggleSupplierQuote(
        current,
        skuCode,
        supplierId,
        patch,
        slaHours
      );
      return {
        state: res.state,
        result: {
          rankedSuppliers: res.rankedSuppliers,
          alert: res.alert,
          purchaseOrder: res.purchaseOrder,
        },
      };
    });

    if (result.alert) {
      const recSupplier = result.alert.recommendedSupplierId
        ? state.suppliers.find((s) => s.id === result.alert?.recommendedSupplierId)
        : undefined;
      void sendAlertNotifications(result.alert, recSupplier, result.purchaseOrder);
    }

    return NextResponse.json({
      state,
      kpis: computeKpis(state),
      rankedSuppliers: result.rankedSuppliers,
      alert: result.alert,
      purchaseOrder: result.purchaseOrder,
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to update supplier quote" },
      { status: 500 }
    );
  }
}
