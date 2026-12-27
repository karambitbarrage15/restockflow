import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSeedState } from "../data/seed.ts";
import {
  EngineError,
  adjustStock,
  approvePo,
  buildB2bFallbackLinks,
  computeKpis,
  escalateToNextSupplier,
  fastForwardEscalationStep,
  haversineKm,
  markEscalationConfirmed,
  processOrder,
  rankSuppliersForSku,
  receiveGrn,
  rejectPo,
  runDueEscalations,
  switchPoSupplier,
  toggleSupplierQuote,
  updatePoTerms,
  updateSupplierDetails,
} from "./engine.ts";

describe("RestockFlow Seed & Core Engine", () => {
  it("seeds 16 SKUs, 8 Bangalore suppliers (Chickpet +918467846891), 128 quotes, and baseline demo alerts", () => {
    const state = createSeedState();
    assert.equal(state.isDemoData, true);
    assert.equal(state.skus.length, 16);
    assert.equal(state.suppliers.length, 8);
    assert.equal(state.quotes.length, 128);
    assert.equal(state.beforeAfterTimeline.length, 4);

    for (const sup of state.suppliers) {
      assert.equal(sup.isDemoData, true);
    }

    const chickpet = state.suppliers.find((s) => s.id === "sup-chickpet");
    assert.ok(chickpet);
    assert.equal(chickpet.phone, "+918467846891");
    assert.equal(chickpet.lat, 12.9684);
    assert.equal(chickpet.lng, 77.5772);

    const therm = state.skus.find((s) => s.code === "RF-THERM-500");
    assert.ok(therm);
    assert.equal(therm.stockOnHand, 0);

    const buyMore = state.alerts.find(
      (a) => a.type === "BUY_MORE" && a.skuCode === "RF-THERM-500" && !a.acknowledged
    );
    assert.ok(buyMore);
    const draftPo = state.purchaseOrders.find(
      (p) => p.skuCode === "RF-THERM-500" && p.status === "draft"
    );
    assert.ok(draftPo);
    assert.ok(draftPo.whatsappScript && draftPo.callScript);

    const historical = state.alerts.filter((a) => a.acknowledged);
    assert.equal(historical.length, 2);
  });

  it("computes accurate Haversine distances from Yeshwanthpur Hub", () => {
    const state = createSeedState();
    const hub = state.settings.warehouse;
    assert.equal(haversineKm(hub, hub), 0);

    const peenya = state.suppliers.find((s) => s.id === "sup-peenya")!;
    const chickpet = state.suppliers.find((s) => s.id === "sup-chickpet")!;
    const whitefield = state.suppliers.find((s) => s.id === "sup-whitefield")!;

    const dPeenya = haversineKm(hub, peenya);
    const dChickpet = haversineKm(hub, chickpet);
    const dWhitefield = haversineKm(hub, whitefield);

    assert.ok(dPeenya > 2 && dPeenya < 3, `Expected Peenya ~2.3km, got ${dPeenya}`);
    assert.ok(dChickpet > 7 && dChickpet < 9, `Expected Chickpet ~7.76km, got ${dChickpet}`);
    assert.ok(dWhitefield > 20 && dWhitefield < 26, `Expected Whitefield ~23.6km, got ${dWhitefield}`);
  });

  it("ranks Red P1 / Amber P2 / Blue P3 / Grey OOS with valid 4-part score breakdown", () => {
    const state = createSeedState();
    const ranked = rankSuppliersForSku(state, "RF-BTL-1000", 50, 48);

    assert.equal(ranked.length, 8);
    assert.equal(ranked[0].tier, "P1");
    assert.equal(ranked[0].colorHex, "#DC2626");
    assert.equal(ranked[0].colorName, "red");
    assert.equal(ranked[0].rank, 1);

    assert.equal(ranked[1].tier, "P2");
    assert.equal(ranked[1].colorHex, "#EA580C");
    assert.equal(ranked[1].colorName, "amber");
    assert.equal(ranked[1].rank, 2);

    assert.equal(ranked[2].tier, "P3");
    assert.equal(ranked[2].colorHex, "#2563EB");
    assert.equal(ranked[2].colorName, "blue");
    assert.equal(ranked[2].rank, 3);

    const oosItems = ranked.filter((r) => r.tier === "OOS");
    assert.equal(oosItems.length, 2);
    for (const oos of oosItems) {
      assert.equal(oos.rank, null);
      assert.equal(oos.colorHex, "#94A3B8");
      assert.equal(oos.colorName, "grey");
      assert.equal(oos.breakdown.totalScore, 0);
    }

    for (const item of ranked.filter((r) => r.tier !== "OOS")) {
      const b = item.breakdown;
      assert.ok(b.slaScore >= 0 && b.slaScore <= 40);
      assert.ok(b.marginScore >= 0 && b.marginScore <= 25);
      assert.ok(b.distanceScore >= 0 && b.distanceScore <= 20);
      assert.ok(b.reliabilityMoqScore >= 0 && b.reliabilityMoqScore <= 15);
      assert.ok(Math.abs(b.totalScore - (b.slaScore + b.marginScore + b.distanceScore + b.reliabilityMoqScore)) <= 0.2);
    }
  });

  it("flips RF-BTL-1000 P1 from Peenya (48h SLA) to Chickpet (6h Urgent SLA)", () => {
    const state = createSeedState();

    const normalRanked = rankSuppliersForSku(state, "RF-BTL-1000", 50, 48);
    assert.equal(normalRanked[0].supplier.id, "sup-peenya");
    assert.equal(normalRanked[0].tier, "P1");
    assert.ok(normalRanked[0].breakdown.totalScore > 90);
    assert.equal(normalRanked[1].supplier.id, "sup-kr-market");
    assert.equal(normalRanked[1].tier, "P2");

    const urgentRanked = rankSuppliersForSku(state, "RF-BTL-1000", 50, 6);
    assert.equal(urgentRanked[0].supplier.id, "sup-chickpet");
    assert.equal(urgentRanked[0].tier, "P1");
    assert.equal(urgentRanked[0].colorName, "red");
    assert.equal(urgentRanked[0].supplier.phone, "+918467846891");

    // Also verify RF-PWR-10K flips Peenya (48h) -> SP Road (6h)
    const pwrNormal = rankSuppliersForSku(state, "RF-PWR-10K", 30, 48);
    assert.equal(pwrNormal[0].supplier.id, "sup-peenya");
    const pwrUrgent = rankSuppliersForSku(state, "RF-PWR-10K", 30, 6);
    assert.equal(pwrUrgent[0].supplier.id, "sup-sp-road");
  });

  it("updates Chickpet supplier phone and contact details cleanly without mutating input state", () => {
    const initial = createSeedState();
    const { state: updated, supplier } = updateSupplierDetails(initial, "sup-chickpet", {
      phone: "+919900112233",
      contactPerson: "Ramesh K.",
      notes: "Updated local dock number",
    });

    assert.equal(supplier.phone, "+919900112233");
    assert.equal(supplier.contactPerson, "Ramesh K.");
    assert.equal(
      initial.suppliers.find((s) => s.id === "sup-chickpet")?.phone,
      "+918467846891"
    );
    assert.equal(
      updated.suppliers.find((s) => s.id === "sup-chickpet")?.phone,
      "+919900112233"
    );
  });

  it("performs Primary -> Backup failover when P1 Chickpet is toggled OOS under 6h SLA", () => {
    const s0 = createSeedState();
    const orderRes = processOrder(s0, {
      externalOrderId: "AMZ-2PM-TEST",
      channel: "Amazon",
      skuCode: "RF-BTL-1000",
      qty: 50,
      slaHours: 6,
    });

    assert.equal(orderRes.order.status, "blocked_oos");
    assert.ok(orderRes.purchaseOrder);
    assert.equal(orderRes.purchaseOrder.supplierId, "sup-chickpet");

    const failoverRes = toggleSupplierQuote(
      orderRes.state,
      "RF-BTL-1000",
      "sup-chickpet",
      { inStock: false },
      6
    );

    const newP1 = failoverRes.rankedSuppliers[0];
    assert.equal(newP1.tier, "P1");
    assert.equal(newP1.colorName, "red");
    assert.notEqual(newP1.supplier.id, "sup-chickpet");
    assert.equal(newP1.supplier.id, "sup-majestic");

    assert.ok(failoverRes.alert);
    assert.equal(failoverRes.alert.type, "SUPPLIER_FAILOVER");
    assert.equal(failoverRes.purchaseOrder?.supplierId, "sup-majestic");
  });

  it("emits PAUSE_CHANNEL and 4 Tier 3 B2B links when all suppliers are OOS", () => {
    let state = createSeedState();
    for (const sup of state.suppliers) {
      state = toggleSupplierQuote(state, "RF-PWR-10K", sup.id, { inStock: false }).state;
    }

    const dryRes = adjustStock(state, "RF-PWR-10K", 0);
    assert.equal(dryRes.purchaseOrder, null);
    assert.ok(dryRes.alert);
    assert.equal(dryRes.alert.type, "PAUSE_CHANNEL");
    assert.equal(dryRes.alert.severity, "critical");
    assert.ok(dryRes.alert.b2bFallbacks);
    assert.equal(dryRes.alert.b2bFallbacks.length, 4);
    assert.deepEqual(
      dryRes.alert.b2bFallbacks.map((l) => l.platform),
      ["IndiaMART", "Udaan", "Amazon Business", "Google Shopping"]
    );

    const sku = state.skus.find((s) => s.code === "RF-PWR-10K")!;
    const links = buildB2bFallbackLinks(sku);
    assert.ok(links[0].url.includes(encodeURIComponent(sku.name)));
  });

  it("handles MOQ rounding, <15% low margin warnings, and negotiated terms below MOQ", () => {
    const state = createSeedState();

    // Needed 10 units on RF-BTL-1000: Peenya has MOQ 50 -> waste 40
    const ranked = rankSuppliersForSku(state, "RF-BTL-1000", 10, 48);
    const peenya = ranked.find((r) => r.supplier.id === "sup-peenya")!;
    assert.equal(peenya.recommendedOrderQty, 50);
    assert.equal(peenya.moqWasteUnits, 40);

    // RF-THERM-500 with Koramangala (unitCost 340, gst 18, sellingPrice 449) -> <15% margin
    const thermRanked = rankSuppliersForSku(state, "RF-THERM-500", 60, 48);
    const kora = thermRanked.find((r) => r.supplier.id === "sup-koramangala")!;
    assert.ok(kora.netMarginPct < 15);
    assert.equal(kora.lowMarginWarning, true);

    const draftPo = state.purchaseOrders.find((p) => p.skuCode === "RF-THERM-500")!;
    const switched = switchPoSupplier(state, draftPo.id, "sup-koramangala");
    assert.equal(switched.purchaseOrder.lowMarginWarning, true);
    assert.ok(switched.purchaseOrder.netMarginPct < 15);

    // Negotiate qty below MOQ (e.g. qty = 5)
    const negotiated = updatePoTerms(switched.state, draftPo.id, {
      qty: 5,
      unitCost: 250,
      etaHours: 3,
      negotiatedNote: "Spot 5-unit trial agreed on call",
    });
    assert.equal(negotiated.purchaseOrder.qty, 5);
    assert.equal(negotiated.purchaseOrder.unitCost, 250);
    assert.equal(negotiated.purchaseOrder.etaHours, 3);
    assert.equal(
      negotiated.purchaseOrder.totalCost,
      Math.round((250 * 1.18 * 5 + switched.purchaseOrder.shippingCost) * 100) / 100
    );
    assert.equal(negotiated.purchaseOrder.lowMarginWarning, false);
  });

  it("enforces processOrder externalOrderId idempotency (duplicate: true)", () => {
    const s0 = createSeedState();
    const first = processOrder(s0, {
      externalOrderId: "WEBHOOK-IDEMP-101",
      channel: "Webhook",
      skuCode: "RF-USB-C100",
      qty: 10,
      slaHours: 24,
    });
    assert.equal(first.duplicate, false);
    assert.equal(first.order.status, "fulfilled");
    assert.equal(first.state.skus.find((s) => s.code === "RF-USB-C100")?.stockOnHand, 32);

    const second = processOrder(first.state, {
      externalOrderId: "WEBHOOK-IDEMP-101",
      channel: "Webhook",
      skuCode: "RF-USB-C100",
      qty: 10,
      slaHours: 24,
    });
    assert.equal(second.duplicate, true);
    assert.equal(second.alert, null);
    assert.equal(second.purchaseOrder, null);
    assert.equal(second.order.id, first.order.id);
    assert.equal(second.state.skus.find((s) => s.code === "RF-USB-C100")?.stockOnHand, 32);
  });

  it("executes approvePo -> receiveGrn with strict FIFO order unblocking and blocks invalid transitions", () => {
    let state = createSeedState();

    // Put RF-MUG-350 at 0 stock first
    state = adjustStock(state, "RF-MUG-350", 0).state;
    // Order 1 (earlier): qty 30 -> blocked_oos
    const o1 = processOrder(state, {
      externalOrderId: "FIFO-ORD-1",
      channel: "Amazon",
      skuCode: "RF-MUG-350",
      qty: 30,
      slaHours: 48,
    });
    state = o1.state;
    // Ensure distinct timestamp for strict FIFO test
    state.orders[0].createdAt = "2026-12-25T10:00:00.000Z";

    // Order 2 (later): qty 5 -> blocked_oos
    const o2 = processOrder(state, {
      externalOrderId: "FIFO-ORD-2",
      channel: "Blinkit",
      skuCode: "RF-MUG-350",
      qty: 5,
      slaHours: 48,
    });
    state = o2.state;
    state.orders[0].createdAt = "2026-12-25T10:05:00.000Z";

    const draftPo = state.purchaseOrders.find(
      (p) => p.skuCode === "RF-MUG-350" && p.status === "draft"
    )!;

    // Cannot receive GRN while still draft
    assert.throws(() => receiveGrn(state, draftPo.id), (err: unknown) => {
      return err instanceof EngineError && err.statusCode === 409;
    });

    // Negotiate partial delivery of 20 units first -> approve -> receiveGrn
    state = updatePoTerms(state, draftPo.id, { qty: 20 }).state;
    state = approvePo(state, draftPo.id, true).state;
    assert.equal(
      state.purchaseOrders.find((p) => p.id === draftPo.id)?.status,
      "sent"
    );

    const grnPartial = receiveGrn(state, draftPo.id);
    state = grnPartial.state;
    // Strict FIFO: earliest order needs 30 > 20 available, so NEITHER order 1 nor order 2 may unblock!
    assert.equal(grnPartial.unblockedOrders.length, 0);
    assert.equal(state.skus.find((s) => s.code === "RF-MUG-350")?.stockOnHand, 20);
    assert.equal(
      state.orders.find((o) => o.externalOrderId === "FIFO-ORD-2")?.status,
      "blocked_oos"
    );

    // Cannot reject or receive an already received PO
    assert.throws(() => rejectPo(state, draftPo.id), (err: unknown) => {
      return err instanceof EngineError && err.statusCode === 409;
    });

    // Second restock of 40 units (adjustStock creates new draft PO since previous was received)
    state = adjustStock(state, "RF-MUG-350", 20).state;
    const secondPo = state.purchaseOrders.find(
      (p) => p.skuCode === "RF-MUG-350" && p.status === "draft"
    )!;
    state = approvePo(state, secondPo.id, false).state;
    assert.equal(
      state.purchaseOrders.find((p) => p.id === secondPo.id)?.status,
      "approved"
    );

    const grnFull = receiveGrn(state, secondPo.id);
    state = grnFull.state;
    assert.equal(grnFull.unblockedOrders.length, 2);
    assert.equal(grnFull.unblockedOrders[0].externalOrderId, "FIFO-ORD-1");
    assert.equal(grnFull.unblockedOrders[1].externalOrderId, "FIFO-ORD-2");

    // Initial 20 + secondPo.qty (40) - 30 - 5 = 25 (or whatever secondPo.qty was - 35)
    const expectedRemaining = 20 + secondPo.qty - 35;
    assert.equal(
      state.skus.find((s) => s.code === "RF-MUG-350")?.stockOnHand,
      expectedRemaining
    );

    const kpis = computeKpis(state);
    assert.equal(kpis.totalSkus, 16);
    assert.equal(kpis.blockedOrdersCount, 0);
  });

  it("runs automatic escalation: text at t=0 -> 6h auto-call -> no-answer cascade P1 -> P2 -> PAUSE_CHANNEL", () => {
    let state = createSeedState();
    const zeroed = adjustStock(state, "RF-MUG-350", 0);
    state = zeroed.state;

    const esc = state.escalations.find(
      (e) => e.skuCode === "RF-MUG-350" && e.stage === "TEXT_SENT_WAITING_REPLY"
    )!;
    assert.ok(esc);
    assert.equal(esc.activeTierIndex, 0);
    assert.equal(esc.textDelayMinutes, 360);
    assert.equal(esc.nextAction, "AUTO_CALL");

    const p1Id = esc.queueSupplierIds[0];
    const p2Id = esc.queueSupplierIds[1];
    assert.ok(p1Id && p2Id && p1Id !== p2Id);

    // Before +6h, due tick should do nothing
    const beforeDue = new Date(
      new Date(esc.textSentAt).getTime() + 5 * 60 * 60 * 1000
    ).toISOString();
    const tickEarly = runDueEscalations(state, beforeDue);
    assert.equal(tickEarly.changed, false);

    // At +6h01m, due tick automatically triggers call for P1 (filter for RF-MUG-350 since seed PO also ages)
    const after6h = new Date(
      new Date(esc.textSentAt).getTime() + 361 * 60 * 1000
    ).toISOString();
    const tickCall = runDueEscalations(state, after6h);
    assert.equal(tickCall.changed, true);
    const mugCall = tickCall.callDispatches.find((d) => d.skuCode === "RF-MUG-350");
    assert.ok(mugCall);
    assert.equal(mugCall.supplierId, p1Id);
    state = tickCall.state;

    const escCalled = state.escalations.find((e) => e.id === esc.id)!;
    assert.equal(escCalled.stage, "CALL_TRIGGERED");
    assert.equal(escCalled.nextAction, "ESCALATE_NEXT");

    // No answer after call timeout -> auto-escalates to P2, sends P2 text & schedules P2 call
    const afterTimeout = new Date(
      new Date(escCalled.nextActionAt!).getTime() + 60 * 1000
    ).toISOString();
    const tickEscalate = runDueEscalations(state, afterTimeout);
    assert.equal(tickEscalate.changed, true);
    const mugNote = tickEscalate.notifications.find((n) => n.alert.skuCode === "RF-MUG-350");
    assert.ok(mugNote);
    assert.equal(mugNote.supplierId, p2Id);
    state = tickEscalate.state;

    const escP2 = state.escalations.find((e) => e.id === esc.id)!;
    assert.equal(escP2.activeTierIndex, 1);
    assert.equal(escP2.stage, "TEXT_SENT_WAITING_REPLY");
    assert.equal(escP2.nextAction, "AUTO_CALL");

    const p2Msg = state.messages.find(
      (m) => m.skuCode === "RF-MUG-350" && m.supplierId === p2Id && m.channel === "whatsapp"
    );
    assert.ok(p2Msg, "Expected auto-drafted WhatsApp message for P2 after escalation");

    // Fast-forward P2 call manually, then mark confirmed -> stops cascade
    const ffP2 = fastForwardEscalationStep(state, esc.id);
    assert.equal(ffP2.callDispatches[0].supplierId, p2Id);
    state = markEscalationConfirmed(ffP2.state, {
      escalationId: esc.id,
      detail: "P2 confirmed over phone",
    }).state;
    assert.equal(
      state.escalations.find((e) => e.id === esc.id)?.stage,
      "CONFIRMED"
    );

    // Exhausting a fresh queue reaches EXHAUSTED + PAUSE_CHANNEL
    let dryState = adjustStock(createSeedState(), "RF-BAG-TOTE", 0).state;
    let bagEsc = dryState.escalations.find((e) => e.skuCode === "RF-BAG-TOTE")!;
    for (let i = 0; i < bagEsc.queueSupplierIds.length; i += 1) {
      const step = escalateToNextSupplier(dryState, bagEsc.id, "Unanswered");
      dryState = step.state;
      bagEsc = dryState.escalations.find((e) => e.id === bagEsc.id)!;
      if (bagEsc.stage === "EXHAUSTED") {
        assert.ok(
          step.notifications.some((n) => n.alert.type === "PAUSE_CHANNEL")
        );
        break;
      }
    }
    assert.equal(bagEsc.stage, "EXHAUSTED");
  });
});
