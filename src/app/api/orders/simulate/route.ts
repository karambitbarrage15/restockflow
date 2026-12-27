import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  adjustStock,
  computeKpis,
  EngineError,
  processOrder,
  rankSuppliersForSku,
} from "@/lib/engine";
import { sendAlertNotifications } from "@/lib/notify";
import { mutateStore } from "@/lib/store";
import type { AlertEvent, IncomingOrder, PurchaseOrder, RankedSupplier } from "@/types/domain";

export const dynamic = "force-dynamic";

const SimulateOrderSchema = z.object({
  scenario: z.enum(["amazon-2pm", "stock-zero", "all-dry"]),
  skuCode: z.string().trim().min(1).optional(),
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
    const parsed = SimulateOrderSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid simulation request" },
        { status: 400 }
      );
    }

    const { scenario, skuCode: overrideSku } = parsed.data;
    const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const externalOrderId = `SIM-${scenario}-${uniqueSuffix}`;

    const { state, result } = await mutateStore((current) => {
      if (scenario === "amazon-2pm") {
        const skuCode = overrideSku ?? "RF-BTL-1000";
        const processed = processOrder(current, {
          externalOrderId,
          channel: "Amazon",
          skuCode,
          qty: 50,
          slaHours: 6,
          customerRef: "2:00 PM Amazon Urgent Batch",
          notes: "Simulated 2:00 PM urgent Amazon order (6h SLA)",
        });
        const rankedSuppliers = rankSuppliersForSku(
          processed.state,
          skuCode,
          50,
          6
        );
        return {
          state: processed.state,
          result: {
            alert: processed.alert,
            purchaseOrder: processed.purchaseOrder,
            order: processed.order as IncomingOrder | null,
            rankedSuppliers,
          },
        };
      }

      if (scenario === "stock-zero") {
        const skuCode = overrideSku ?? "RF-MUG-350";
        const adjusted = adjustStock(current, skuCode, 0);
        const sku = adjusted.state.skus.find((s) => s.code === skuCode)!;
        const rankedSuppliers = rankSuppliersForSku(
          adjusted.state,
          skuCode,
          Math.max(1, sku.targetStock),
          sku.defaultSlaHours
        );
        return {
          state: adjusted.state,
          result: {
            alert: adjusted.alert,
            purchaseOrder: adjusted.purchaseOrder,
            order: null as IncomingOrder | null,
            rankedSuppliers,
          },
        };
      }

      // scenario === "all-dry"
      const skuCode = overrideSku ?? "RF-PWR-10K";
      const cloned = structuredClone(current);
      const sku = cloned.skus.find((s) => s.code === skuCode);
      if (!sku) {
        throw new EngineError(`SKU not found: ${skuCode}`, 404);
      }

      const now = new Date().toISOString();
      for (const q of cloned.quotes) {
        if (q.skuCode === skuCode) {
          q.inStock = false;
          q.updatedAt = now;
        }
      }
      // Close any existing draft PO for this SKU since all suppliers are dry
      for (const po of cloned.purchaseOrders) {
        if (po.skuCode === skuCode && po.status === "draft") {
          po.status = "rejected";
          po.negotiatedNote = "All Bangalore suppliers reported out of stock";
          po.updatedAt = now;
        }
      }

      const adjusted = adjustStock(cloned, skuCode, 0);
      const rankedSuppliers = rankSuppliersForSku(
        adjusted.state,
        skuCode,
        Math.max(1, sku.targetStock),
        sku.defaultSlaHours
      );

      return {
        state: adjusted.state,
        result: {
          alert: adjusted.alert as AlertEvent | null,
          purchaseOrder: adjusted.purchaseOrder as PurchaseOrder | null,
          order: null as IncomingOrder | null,
          rankedSuppliers: rankedSuppliers as RankedSupplier[],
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
      ...(result.order ? { order: result.order } : {}),
      rankedSuppliers: result.rankedSuppliers,
      notificationStatus,
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to simulate order scenario" },
      { status: 500 }
    );
  }
}
