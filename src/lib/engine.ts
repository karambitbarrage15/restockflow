import type {
  AlertEvent,
  AppState,
  B2bFallbackLink,
  EscalationEvent,
  EscalationRun,
  IncomingOrder,
  KpiSummary,
  OrderChannel,
  PriorityColorHex,
  PriorityColorName,
  PriorityTier,
  PurchaseOrder,
  RankedSupplier,
  ScoreBreakdown,
  Sku,
  Supplier,
  SupplierQuote,
  WarehouseLocation,
} from "../types/domain.ts";

export class EngineError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "EngineError";
    this.statusCode = statusCode;
  }
}

export interface ProcessOrderInput {
  externalOrderId?: string;
  channel: OrderChannel;
  skuCode: string;
  qty: number;
  slaHours?: number;
  customerRef?: string;
  notes?: string;
}

export interface AdjustStockResult {
  state: AppState;
  sku: Sku;
  alert: AlertEvent | null;
  purchaseOrder: PurchaseOrder | null;
}

export interface ProcessOrderResult {
  state: AppState;
  order: IncomingOrder;
  duplicate: boolean;
  alert: AlertEvent | null;
  purchaseOrder: PurchaseOrder | null;
}

export interface ToggleSupplierQuoteResult {
  state: AppState;
  quote: SupplierQuote;
  rankedSuppliers: RankedSupplier[];
  alert: AlertEvent | null;
  purchaseOrder: PurchaseOrder | null;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function nextPoNumber(state: AppState): string {
  let maxNum = 1000;
  for (const po of state.purchaseOrders) {
    const match = /^PO-(\d+)$/.exec(po.poNumber);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `PO-${maxNum + 1}`;
}

function computePoFinancials(
  unitCost: number,
  gstPct: number,
  shippingCost: number,
  qty: number,
  sellingPrice: number,
  marginWarningPct: number
): {
  totalCost: number;
  unitLandedCost: number;
  netMarginPct: number;
  lowMarginWarning: boolean;
} {
  const safeQty = Math.max(1, qty);
  const totalCost = round2(unitCost * (1 + gstPct / 100) * safeQty + shippingCost);
  const unitLandedCost = round2(unitCost * (1 + gstPct / 100) + shippingCost / safeQty);
  const netMarginPct =
    sellingPrice > 0
      ? round2(((sellingPrice - unitLandedCost) / sellingPrice) * 100)
      : 0;
  const lowMarginWarning = netMarginPct < marginWarningPct;
  return { totalCost, unitLandedCost, netMarginPct, lowMarginWarning };
}

export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return round2(R * c);
}

export function buildB2bFallbackLinks(sku: Sku): B2bFallbackLink[] {
  const q = encodeURIComponent(sku.name);
  return [
    {
      platform: "IndiaMART",
      url: `https://dir.indiamart.com/search.mp?ss=${q}`,
      label: `Search "${sku.name}" on IndiaMART`,
    },
    {
      platform: "Udaan",
      url: `https://udaan.com/search?q=${q}`,
      label: `Search "${sku.name}" on Udaan`,
    },
    {
      platform: "Amazon Business",
      url: `https://www.amazon.in/s?k=${q}`,
      label: `Search "${sku.name}" on Amazon Business`,
    },
    {
      platform: "Google Shopping",
      url: `https://www.google.com/search?tbm=shop&q=${q}`,
      label: `Search "${sku.name}" on Google Shopping`,
    },
  ];
}

export function buildBaselinePoScripts(
  po: Pick<
    PurchaseOrder,
    "poNumber" | "qty" | "unitCost" | "gstPct" | "shippingCost" | "totalCost" | "etaHours" | "slaHours"
  >,
  sku: Sku,
  supplier: Supplier,
  warehouse: WarehouseLocation
): { whatsappScript: string; callScript: string } {
  const contact = supplier.contactPerson || supplier.name;
  const whatsappScript =
    `Hi ${supplier.name} team, RestockFlow here for ${warehouse.name}. ` +
    `${po.poNumber}: ${po.qty} ${sku.unit} ${sku.name} (${sku.code}) ` +
    `@ Rs ${po.unitCost} + ${po.gstPct}% GST (Total Rs ${po.totalCost} incl. Rs ${po.shippingCost} freight). ` +
    `Need dispatch within ${po.etaHours}h (${po.slaHours}h SLA). Please confirm availability and ETA.`;

  const callScript =
    `Hello ${contact} at ${supplier.name}, this is RestockFlow calling for ${warehouse.name}. ` +
    `We have ${po.poNumber} for ${po.qty} ${sku.unit} of ${sku.name} (${sku.code}) ` +
    `at Rs ${po.unitCost} per unit plus ${po.gstPct}% GST and Rs ${po.shippingCost} shipping, ` +
    `total Rs ${po.totalCost}. Can you confirm stock and delivery within ${po.etaHours} hours?`;

  return { whatsappScript, callScript };
}

function addMinutesIso(iso: string, minutes: number): string {
  const baseMs = new Date(iso).getTime();
  const safeBase = Number.isFinite(baseMs) ? baseMs : Date.now();
  return new Date(safeBase + Math.max(0, minutes) * 60 * 1000).toISOString();
}

function makeEscEvent(
  tierNumber: number,
  supplierId: string,
  supplierName: string,
  type: EscalationEvent["type"],
  detail: string,
  at: string
): EscalationEvent {
  return {
    id: makeId("ev"),
    at,
    tierNumber,
    supplierId,
    supplierName,
    type,
    detail,
  };
}

function ensureEscalationsArray(state: AppState): void {
  if (!Array.isArray(state.escalations)) {
    state.escalations = [];
  }
}

function resolveEscalationsInternal(
  state: AppState,
  opts: { escalationId?: string; skuCode?: string; poId?: string },
  detail: string,
  now: string
): void {
  ensureEscalationsArray(state);
  for (const esc of state.escalations) {
    const active =
      esc.stage === "TEXT_SENT_WAITING_REPLY" || esc.stage === "CALL_TRIGGERED";
    if (!active) continue;
    const matchById = opts.escalationId && esc.id === opts.escalationId;
    const matchByPo = opts.poId && esc.poId === opts.poId;
    const matchBySku = !opts.escalationId && !opts.poId && opts.skuCode && esc.skuCode === opts.skuCode;
    if (matchById || matchByPo || matchBySku) {
      const supId = esc.queueSupplierIds[esc.activeTierIndex] ?? "";
      const supName =
        state.suppliers.find((s) => s.id === supId)?.name ?? supId;
      esc.stage = "CONFIRMED";
      esc.nextAction = null;
      delete esc.nextActionAt;
      esc.updatedAt = now;
      esc.events.push(
        makeEscEvent(
          esc.activeTierIndex + 1,
          supId,
          supName,
          "SUPPLIER_CONFIRMED",
          detail,
          now
        )
      );
    }
  }
}

function queueAutoDraftMessage(
  state: AppState,
  po: PurchaseOrder | null,
  now: string
): void {
  if (!po?.whatsappScript) return;
  const alreadyExists = state.messages.some(
    (m) =>
      m.poId === po.id &&
      m.supplierId === po.supplierId &&
      m.skuCode === po.skuCode &&
      m.channel === "whatsapp" &&
      m.text === po.whatsappScript
  );
  if (alreadyExists) return;
  state.messages.push({
    id: makeId("msg"),
    poId: po.id,
    supplierId: po.supplierId,
    skuCode: po.skuCode,
    sender: "agent",
    channel: "whatsapp",
    text: po.whatsappScript,
    timestamp: now,
  });
}

export function rankSuppliersForSku(
  state: AppState,
  skuCode: string,
  neededQty: number,
  slaHours: number
): RankedSupplier[] {
  const sku = state.skus.find((s) => s.code === skuCode);
  if (!sku) {
    throw new EngineError(`SKU not found: ${skuCode}`, 404);
  }

  const effectiveNeededQty = Math.max(1, Math.round(neededQty));
  const effectiveSla = Math.max(1, slaHours);
  const supplierById = new Map(state.suppliers.map((s) => [s.id, s]));

  interface IntermediateItem {
    supplier: Supplier;
    quote: SupplierQuote;
    distanceKm: number;
    estimatedDrivingMins: number;
    recommendedOrderQty: number;
    moqWasteUnits: number;
    unitLandedCost: number;
    totalLandedCost: number;
    netMarginPct: number;
    lowMarginWarning: boolean;
    meetsSla: boolean;
  }

  const matchingQuotes = state.quotes.filter((q) => q.skuCode === skuCode);
  const items: IntermediateItem[] = [];

  for (const quote of matchingQuotes) {
    const supplier = supplierById.get(quote.supplierId);
    if (!supplier) continue;

    const distanceKm = haversineKm(state.settings.warehouse, supplier);
    const estimatedDrivingMins = Math.max(10, Math.round((distanceKm / 22) * 60));
    const recommendedOrderQty = Math.max(effectiveNeededQty, Math.max(1, quote.moq));
    const moqWasteUnits = recommendedOrderQty - effectiveNeededQty;
    const unitLandedCost = round2(
      quote.unitCost * (1 + quote.gstPct / 100) + quote.shippingCost / recommendedOrderQty
    );
    const totalLandedCost = round2(unitLandedCost * recommendedOrderQty);
    const netMarginPct =
      sku.sellingPrice > 0
        ? round2(((sku.sellingPrice - unitLandedCost) / sku.sellingPrice) * 100)
        : 0;
    const lowMarginWarning = netMarginPct < state.settings.marginWarningPct;
    const meetsSla = quote.leadTimeHours <= effectiveSla;

    items.push({
      supplier,
      quote,
      distanceKm,
      estimatedDrivingMins,
      recommendedOrderQty,
      moqWasteUnits,
      unitLandedCost,
      totalLandedCost,
      netMarginPct,
      lowMarginWarning,
      meetsSla,
    });
  }

  const inStockItems = items.filter((item) => item.quote.inStock);
  const oosItems = items.filter((item) => !item.quote.inStock);

  const minInStockLandedCost =
    inStockItems.length > 0
      ? Math.min(...inStockItems.map((x) => x.unitLandedCost))
      : 0;

  interface ScoredInStock extends IntermediateItem {
    breakdown: ScoreBreakdown;
  }

  const scoredInStock: ScoredInStock[] = inStockItems.map((item) => {
    const slaScore = item.meetsSla
      ? round1(clamp(26 + 14 * (1 - item.quote.leadTimeHours / effectiveSla), 26, 40))
      : round1(
          Math.max(
            0,
            14 *
              (1 -
                (item.quote.leadTimeHours - effectiveSla) /
                  Math.max(effectiveSla * 2, 1))
          )
        );

    const marginHealth = clamp((item.netMarginPct / 45) * 15, 0, 15);
    const costComp =
      minInStockLandedCost > 0 && item.unitLandedCost > 0
        ? clamp((minInStockLandedCost / item.unitLandedCost) * 10, 0, 10)
        : 0;
    const marginScore = round1(marginHealth + costComp);

    const distanceScore = round1(20 * Math.max(0, 1 - item.distanceKm / 30));

    const reliabilityPts = (item.supplier.reliabilityPct / 100) * 10;
    const moqFitPts = (effectiveNeededQty / item.recommendedOrderQty) * 5;
    const reliabilityMoqScore = round1(reliabilityPts + moqFitPts);

    const totalScore = round1(
      slaScore + marginScore + distanceScore + reliabilityMoqScore
    );

    return {
      ...item,
      breakdown: {
        slaScore,
        marginScore,
        distanceScore,
        reliabilityMoqScore,
        totalScore,
      },
    };
  });

  scoredInStock.sort((a, b) => {
    if (b.breakdown.totalScore !== a.breakdown.totalScore) {
      return b.breakdown.totalScore - a.breakdown.totalScore;
    }
    if (a.meetsSla !== b.meetsSla) {
      return a.meetsSla ? -1 : 1;
    }
    if (a.quote.leadTimeHours !== b.quote.leadTimeHours) {
      return a.quote.leadTimeHours - b.quote.leadTimeHours;
    }
    if (a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    return a.supplier.id.localeCompare(b.supplier.id);
  });

  const rankedInStock: RankedSupplier[] = scoredInStock.map((item, idx) => {
    let tier: PriorityTier;
    let colorHex: PriorityColorHex;
    let colorName: PriorityColorName;
    let label: string;

    if (idx === 0) {
      tier = "P1";
      colorHex = "#DC2626";
      colorName = "red";
      label = "Priority 1 (Buy First)";
    } else if (idx === 1) {
      tier = "P2";
      colorHex = "#EA580C";
      colorName = "amber";
      label = "Priority 2 (Backup)";
    } else {
      tier = "P3";
      colorHex = "#2563EB";
      colorName = "blue";
      label = "Priority 3 (Alternate)";
    }

    const slaTag = item.meetsSla
      ? `meets ${effectiveSla}h SLA (${item.quote.leadTimeHours}h)`
      : `misses ${effectiveSla}h SLA (${item.quote.leadTimeHours}h)`;
    const moqTag =
      item.moqWasteUnits > 0 ? `, MOQ +${item.moqWasteUnits} buffer` : "";
    const marginTag = item.lowMarginWarning ? ", LOW MARGIN" : "";
    const reason = `${label}: score ${item.breakdown.totalScore}, ${slaTag}, ${item.distanceKm} km, margin ${item.netMarginPct}%${moqTag}${marginTag}`;

    return {
      rank: idx + 1,
      tier,
      colorHex,
      colorName,
      label,
      supplier: structuredClone(item.supplier),
      quote: structuredClone(item.quote),
      distanceKm: item.distanceKm,
      estimatedDrivingMins: item.estimatedDrivingMins,
      requestedQty: effectiveNeededQty,
      recommendedOrderQty: item.recommendedOrderQty,
      moqWasteUnits: item.moqWasteUnits,
      unitLandedCost: item.unitLandedCost,
      totalLandedCost: item.totalLandedCost,
      netMarginPct: item.netMarginPct,
      lowMarginWarning: item.lowMarginWarning,
      meetsSla: item.meetsSla,
      breakdown: item.breakdown,
      reason,
    };
  });

  oosItems.sort((a, b) => {
    if (a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    return a.supplier.id.localeCompare(b.supplier.id);
  });

  const rankedOos: RankedSupplier[] = oosItems.map((item) => ({
    rank: null,
    tier: "OOS",
    colorHex: "#94A3B8",
    colorName: "grey",
    label: "Out of Stock",
    supplier: structuredClone(item.supplier),
    quote: structuredClone(item.quote),
    distanceKm: item.distanceKm,
    estimatedDrivingMins: item.estimatedDrivingMins,
    requestedQty: effectiveNeededQty,
    recommendedOrderQty: item.recommendedOrderQty,
    moqWasteUnits: item.moqWasteUnits,
    unitLandedCost: item.unitLandedCost,
    totalLandedCost: item.totalLandedCost,
    netMarginPct: item.netMarginPct,
    lowMarginWarning: item.lowMarginWarning,
    meetsSla: item.meetsSla,
    breakdown: {
      slaScore: 0,
      marginScore: 0,
      distanceScore: 0,
      reliabilityMoqScore: 0,
      totalScore: 0,
    },
    reason: `Out of Stock at ${item.supplier.name} (${item.distanceKm} km)`,
  }));

  return [...rankedInStock, ...rankedOos];
}

function createDraftPoFromRanked(
  state: AppState,
  sku: Sku,
  p1: RankedSupplier,
  slaHours: number,
  triggerReason: string,
  now: string
): PurchaseOrder {
  const poQty = p1.recommendedOrderQty;
  const financials = computePoFinancials(
    p1.quote.unitCost,
    p1.quote.gstPct,
    p1.quote.shippingCost,
    poQty,
    sku.sellingPrice,
    state.settings.marginWarningPct
  );

  const poNumber = nextPoNumber(state);
  const scripts = buildBaselinePoScripts(
    {
      poNumber,
      qty: poQty,
      unitCost: p1.quote.unitCost,
      gstPct: p1.quote.gstPct,
      shippingCost: p1.quote.shippingCost,
      totalCost: financials.totalCost,
      etaHours: p1.quote.leadTimeHours,
      slaHours,
    },
    sku,
    p1.supplier,
    state.settings.warehouse
  );

  return {
    id: makeId("po"),
    poNumber,
    skuCode: sku.code,
    supplierId: p1.supplier.id,
    qty: poQty,
    unitCost: p1.quote.unitCost,
    gstPct: p1.quote.gstPct,
    shippingCost: p1.quote.shippingCost,
    totalCost: financials.totalCost,
    etaHours: p1.quote.leadTimeHours,
    slaHours,
    tierAtCreation: p1.tier,
    lowMarginWarning: financials.lowMarginWarning,
    netMarginPct: financials.netMarginPct,
    status: "draft",
    triggerReason,
    whatsappScript: scripts.whatsappScript,
    callScript: scripts.callScript,
    createdAt: now,
    updatedAt: now,
  };
}

function applyRankedToDraftPo(
  state: AppState,
  po: PurchaseOrder,
  sku: Sku,
  ranked: RankedSupplier,
  slaHours: number,
  requestedQty: number,
  now: string
): void {
  const poQty = Math.max(requestedQty, Math.max(1, ranked.quote.moq));
  const financials = computePoFinancials(
    ranked.quote.unitCost,
    ranked.quote.gstPct,
    ranked.quote.shippingCost,
    poQty,
    sku.sellingPrice,
    state.settings.marginWarningPct
  );

  po.supplierId = ranked.supplier.id;
  po.qty = poQty;
  po.unitCost = ranked.quote.unitCost;
  po.gstPct = ranked.quote.gstPct;
  po.shippingCost = ranked.quote.shippingCost;
  po.totalCost = financials.totalCost;
  po.etaHours = ranked.quote.leadTimeHours;
  po.slaHours = slaHours;
  po.tierAtCreation = ranked.tier;
  po.lowMarginWarning = financials.lowMarginWarning;
  po.netMarginPct = financials.netMarginPct;
  po.updatedAt = now;

  const scripts = buildBaselinePoScripts(po, sku, ranked.supplier, state.settings.warehouse);
  po.whatsappScript = scripts.whatsappScript;
  po.callScript = scripts.callScript;
}

function triggerRestockForSku(
  state: AppState,
  sku: Sku,
  neededQty: number,
  slaHours: number,
  triggerReason: string,
  orderId: string | undefined,
  now: string
): { alert: AlertEvent; purchaseOrder: PurchaseOrder | null } {
  const ranked = rankSuppliersForSku(state, sku.code, neededQty, slaHours);
  const inStock = ranked.filter((r) => r.tier !== "OOS");

  if (inStock.length === 0) {
    const fallbacks = buildB2bFallbackLinks(sku);
    const alert: AlertEvent = {
      id: makeId("alt"),
      type: "PAUSE_CHANNEL",
      severity: "critical",
      skuCode: sku.code,
      orderId,
      title: `PAUSE CHANNEL: All Suppliers OOS for ${sku.code}`,
      message: `All 8 Bangalore suppliers are out of stock for ${sku.name} (${sku.code}). Pause ${sku.channelPrimary} listings and source via Tier 3 B2B fallbacks.`,
      b2bFallbacks: fallbacks,
      acknowledged: false,
      createdAt: now,
    };
    state.alerts.unshift(alert);
    ensureEscalationsArray(state);
    for (const esc of state.escalations) {
      if (
        esc.skuCode === sku.code &&
        (esc.stage === "TEXT_SENT_WAITING_REPLY" || esc.stage === "CALL_TRIGGERED")
      ) {
        esc.stage = "EXHAUSTED";
        esc.nextAction = null;
        delete esc.nextActionAt;
        esc.updatedAt = now;
        esc.events.push(
          makeEscEvent(
            esc.activeTierIndex + 1,
            "",
            "All Bangalore Hubs",
            "EXHAUSTED",
            "All 8 suppliers out of stock — channel pause & Tier 3 links issued.",
            now
          )
        );
      }
    }
    return { alert, purchaseOrder: null };
  }

  const p1 = inStock[0];
  const activeDraft = state.purchaseOrders.find(
    (po) => po.skuCode === sku.code && po.status === "draft"
  );
  const activeCommitted = state.purchaseOrders.find(
    (po) =>
      po.skuCode === sku.code &&
      (po.status === "approved" || po.status === "sent")
  );

  let resultingPo: PurchaseOrder | null = null;

  if (activeDraft) {
    const tighterSla = slaHours < activeDraft.slaHours;
    const largerQty = neededQty > activeDraft.qty;
    if (tighterSla || largerQty) {
      const targetSla = Math.min(slaHours, activeDraft.slaHours);
      const targetQty = Math.max(neededQty, activeDraft.qty);
      const reranked = rankSuppliersForSku(state, sku.code, targetQty, targetSla);
      const nextP1 = reranked.find((r) => r.tier !== "OOS") ?? p1;
      applyRankedToDraftPo(state, activeDraft, sku, nextP1, targetSla, targetQty, now);
      activeDraft.triggerReason = triggerReason;
    }
    resultingPo = activeDraft;
  } else if (!activeCommitted) {
    resultingPo = createDraftPoFromRanked(state, sku, p1, slaHours, triggerReason, now);
    state.purchaseOrders.unshift(resultingPo);
  }

  const activeSupplierId =
    resultingPo?.supplierId ?? activeCommitted?.supplierId ?? p1.supplier.id;
  const activeSupplier =
    state.suppliers.find((s) => s.id === activeSupplierId) ?? p1.supplier;
  const activeEtaHours =
    resultingPo?.etaHours ?? activeCommitted?.etaHours ?? p1.quote.leadTimeHours;
  const activeQty =
    resultingPo?.qty ?? activeCommitted?.qty ?? p1.recommendedOrderQty;
  const lowMarginNote =
    (resultingPo?.lowMarginWarning ?? activeCommitted?.lowMarginWarning ?? p1.lowMarginWarning)
      ? ` [Low Margin Warning: ${resultingPo?.netMarginPct ?? activeCommitted?.netMarginPct ?? p1.netMarginPct}% < ${state.settings.marginWarningPct}%]`
      : "";

  const alert: AlertEvent = {
    id: makeId("alt"),
    type: "BUY_MORE",
    severity: sku.stockOnHand === 0 || slaHours <= state.settings.urgentSlaThresholdHours ? "critical" : "warning",
    skuCode: sku.code,
    poId: resultingPo?.id ?? activeCommitted?.id,
    orderId,
    title: `BUY MORE: ${sku.code} (${sku.stockOnHand} on hand)`,
    message: `${triggerReason}. Recommended P1: ${activeSupplier.name} (${activeEtaHours}h ETA, qty ${activeQty}).${lowMarginNote}`,
    recommendedSupplierId: activeSupplier.id,
    acknowledged: false,
    createdAt: now,
  };
  state.alerts.unshift(alert);
  queueAutoDraftMessage(state, resultingPo, now);

  // Start or refresh P1 -> P2 -> P3 Escalation & Scheduled Auto-Call sequence
  ensureEscalationsArray(state);
  const textWaitHours = Math.max(0.05, state.settings.textWaitHours ?? 6);
  const fallbackWaitHours = Math.max(0.05, state.settings.fallbackWaitHours ?? 2);
  const callTimeoutMinutes = Math.max(1, state.settings.callTimeoutMinutes ?? 5);
  const textDelayMinutes = Math.round(textWaitHours * 60);
  const fallbackDelayMinutes = Math.round(fallbackWaitHours * 60);
  const targetPoId = resultingPo?.id ?? activeCommitted?.id;

  const existingActive = state.escalations.find(
    (e) =>
      e.skuCode === sku.code &&
      (e.stage === "TEXT_SENT_WAITING_REPLY" || e.stage === "CALL_TRIGGERED")
  );
  const rankedIds = inStock.map((r) => r.supplier.id);
  const activeIdx = Math.max(0, rankedIds.indexOf(activeSupplier.id));

  if (!existingActive) {
    const callAt = addMinutesIso(now, textDelayMinutes);
    const esc: EscalationRun = {
      id: makeId("esc"),
      skuCode: sku.code,
      ...(targetPoId ? { poId: targetPoId } : {}),
      slaHours,
      queueSupplierIds: rankedIds,
      activeTierIndex: activeIdx,
      stage: "TEXT_SENT_WAITING_REPLY",
      textDelayMinutes,
      callTimeoutMinutes,
      fallbackDelayMinutes,
      textSentAt: now,
      nextAction: "AUTO_CALL",
      nextActionAt: callAt,
      events: [
        makeEscEvent(
          activeIdx + 1,
          activeSupplier.id,
          activeSupplier.name,
          "TEXT_SENT",
          `Outreach text initiated for ${sku.code} (${activeQty} ${sku.unit}) to ${activeSupplier.name}.`,
          now
        ),
        makeEscEvent(
          activeIdx + 1,
          activeSupplier.id,
          activeSupplier.name,
          "CALL_SCHEDULED",
          `Auto-call scheduled in ${textWaitHours}h if ${activeSupplier.name} does not reply.`,
          now
        ),
      ],
      createdAt: now,
      updatedAt: now,
    };
    state.escalations.unshift(esc);
  } else {
    existingActive.queueSupplierIds = rankedIds;
    existingActive.slaHours = Math.min(existingActive.slaHours, slaHours);
    if (targetPoId) existingActive.poId = targetPoId;
    existingActive.updatedAt = now;
  }

  return { alert, purchaseOrder: resultingPo };
}

export function adjustStock(
  state: AppState,
  skuCode: string,
  newStockOnHand: number,
  newReorderPoint?: number
): AdjustStockResult {
  const nextState = structuredClone(state);
  const sku = nextState.skus.find((s) => s.code === skuCode);
  if (!sku) {
    throw new EngineError(`SKU not found: ${skuCode}`, 404);
  }

  const now = new Date().toISOString();
  sku.stockOnHand = Math.max(0, Math.round(newStockOnHand));
  if (newReorderPoint !== undefined) {
    sku.reorderPoint = Math.max(0, Math.round(newReorderPoint));
  }
  sku.updatedAt = now;
  nextState.lastUpdatedAt = now;

  if (sku.stockOnHand === 0 || sku.stockOnHand <= sku.reorderPoint) {
    const neededQty = Math.max(1, sku.targetStock - sku.stockOnHand);
    const reason =
      sku.stockOnHand === 0
        ? `${sku.name} (${sku.code}) hit 0 stock`
        : `${sku.name} (${sku.code}) dropped to ${sku.stockOnHand} (<= reorder point ${sku.reorderPoint})`;
    const { alert, purchaseOrder } = triggerRestockForSku(
      nextState,
      sku,
      neededQty,
      sku.defaultSlaHours,
      reason,
      undefined,
      now
    );
    return {
      state: nextState,
      sku,
      alert,
      purchaseOrder,
    };
  }

  return {
    state: nextState,
    sku,
    alert: null,
    purchaseOrder: null,
  };
}

export function processOrder(
  state: AppState,
  input: ProcessOrderInput
): ProcessOrderResult {
  const extId = input.externalOrderId?.trim();
  if (extId) {
    const existing = state.orders.find((o) => o.externalOrderId === extId);
    if (existing) {
      return {
        state,
        order: existing,
        duplicate: true,
        alert: null,
        purchaseOrder: null,
      };
    }
  }

  const qty = Math.round(input.qty);
  if (!Number.isFinite(qty) || qty < 1) {
    throw new EngineError("Order quantity must be >= 1", 400);
  }

  const nextState = structuredClone(state);
  const sku = nextState.skus.find((s) => s.code === input.skuCode);
  if (!sku) {
    throw new EngineError(`SKU not found: ${input.skuCode}`, 404);
  }

  const now = new Date().toISOString();
  const slaHours = Math.max(1, Math.round(input.slaHours ?? sku.defaultSlaHours));
  const externalOrderId = extId || makeId("ORD");

  if (sku.stockOnHand >= qty) {
    sku.stockOnHand -= qty;
    sku.updatedAt = now;

    const order: IncomingOrder = {
      id: makeId("ord"),
      externalOrderId,
      channel: input.channel,
      skuCode: sku.code,
      qty,
      slaHours,
      customerRef: input.customerRef,
      notes: input.notes,
      status: "fulfilled",
      createdAt: now,
      fulfilledAt: now,
    };
    nextState.orders.unshift(order);
    nextState.lastUpdatedAt = now;

    let alert: AlertEvent | null = null;
    let purchaseOrder: PurchaseOrder | null = null;

    if (sku.stockOnHand <= sku.reorderPoint) {
      const neededQty = Math.max(1, sku.targetStock - sku.stockOnHand);
      const restock = triggerRestockForSku(
        nextState,
        sku,
        neededQty,
        sku.defaultSlaHours,
        `Order ${externalOrderId} (${input.channel}) fulfilled; stock dropped to ${sku.stockOnHand} (<= reorder point ${sku.reorderPoint})`,
        order.id,
        now
      );
      alert = restock.alert;
      purchaseOrder = restock.purchaseOrder;
    }

    return {
      state: nextState,
      order,
      duplicate: false,
      alert,
      purchaseOrder,
    };
  }

  // Insufficient stock: keep stock unchanged, create blocked_oos order
  const order: IncomingOrder = {
    id: makeId("ord"),
    externalOrderId,
    channel: input.channel,
    skuCode: sku.code,
    qty,
    slaHours,
    customerRef: input.customerRef,
    notes: input.notes,
    status: "blocked_oos",
    createdAt: now,
  };
  nextState.orders.unshift(order);
  nextState.lastUpdatedAt = now;

  const shortfall = Math.max(
    1,
    qty - sku.stockOnHand,
    sku.targetStock - sku.stockOnHand
  );
  const restock = triggerRestockForSku(
    nextState,
    sku,
    shortfall,
    slaHours,
    `${input.channel} order ${externalOrderId} blocked (${qty} requested, ${sku.stockOnHand} available, ${slaHours}h SLA)`,
    order.id,
    now
  );

  return {
    state: nextState,
    order,
    duplicate: false,
    alert: restock.alert,
    purchaseOrder: restock.purchaseOrder,
  };
}

export function toggleSupplierQuote(
  state: AppState,
  skuCode: string,
  supplierId: string,
  patch: Partial<
    Pick<
      SupplierQuote,
      "inStock" | "unitCost" | "gstPct" | "shippingCost" | "moq" | "leadTimeHours"
    >
  >,
  slaHours?: number
): ToggleSupplierQuoteResult {
  const nextState = structuredClone(state);
  const sku = nextState.skus.find((s) => s.code === skuCode);
  if (!sku) {
    throw new EngineError(`SKU not found: ${skuCode}`, 404);
  }
  const quote = nextState.quotes.find(
    (q) => q.skuCode === skuCode && q.supplierId === supplierId
  );
  if (!quote) {
    throw new EngineError(
      `Quote not found for SKU ${skuCode} and supplier ${supplierId}`,
      404
    );
  }

  const now = new Date().toISOString();
  if (patch.inStock !== undefined) quote.inStock = patch.inStock;
  if (patch.unitCost !== undefined) quote.unitCost = Math.max(0, patch.unitCost);
  if (patch.gstPct !== undefined) quote.gstPct = Math.max(0, patch.gstPct);
  if (patch.shippingCost !== undefined) quote.shippingCost = Math.max(0, patch.shippingCost);
  if (patch.moq !== undefined) quote.moq = Math.max(1, Math.round(patch.moq));
  if (patch.leadTimeHours !== undefined) {
    quote.leadTimeHours = Math.max(1, Math.round(patch.leadTimeHours));
  }
  quote.updatedAt = now;
  nextState.lastUpdatedAt = now;

  const draftPo = nextState.purchaseOrders.find(
    (po) => po.skuCode === skuCode && po.status === "draft"
  );
  const rankSla = slaHours ?? draftPo?.slaHours ?? sku.defaultSlaHours;
  const rankQty = draftPo?.qty ?? Math.max(1, sku.targetStock - sku.stockOnHand);

  const rankedSuppliers = rankSuppliersForSku(nextState, skuCode, rankQty, rankSla);
  let alert: AlertEvent | null = null;
  const purchaseOrder: PurchaseOrder | null = draftPo ?? null;

  if (draftPo) {
    const assignedQuote = nextState.quotes.find(
      (q) => q.skuCode === skuCode && q.supplierId === draftPo.supplierId
    );
    if (assignedQuote && !assignedQuote.inStock) {
      const nextP1 = rankedSuppliers.find((r) => r.tier !== "OOS");
      if (!nextP1) {
        alert = {
          id: makeId("alt"),
          type: "PAUSE_CHANNEL",
          severity: "critical",
          skuCode: sku.code,
          poId: draftPo.id,
          title: `PAUSE CHANNEL: All Suppliers OOS for ${sku.code}`,
          message: `All suppliers are now out of stock for ${sku.name} (${sku.code}). Pause ${sku.channelPrimary} listings and use Tier 3 B2B fallbacks.`,
          b2bFallbacks: buildB2bFallbackLinks(sku),
          acknowledged: false,
          createdAt: now,
        };
        nextState.alerts.unshift(alert);
        queueAutoDraftMessage(nextState, draftPo, now);
      } else {
        const oldSupplier = nextState.suppliers.find((s) => s.id === draftPo.supplierId);
        applyRankedToDraftPo(
          nextState,
          draftPo,
          sku,
          nextP1,
          rankSla,
          draftPo.qty,
          now
        );
        alert = {
          id: makeId("alt"),
          type: "SUPPLIER_FAILOVER",
          severity: "warning",
          skuCode: sku.code,
          poId: draftPo.id,
          title: `Supplier Failover: ${draftPo.poNumber} switched to ${nextP1.supplier.name}`,
          message: `${oldSupplier?.name ?? draftPo.supplierId} went out of stock for ${sku.code}. Auto-switched ${draftPo.poNumber} to P1 backup ${nextP1.supplier.name} (${nextP1.quote.leadTimeHours}h ETA).`,
          recommendedSupplierId: nextP1.supplier.id,
          acknowledged: false,
          createdAt: now,
        };
        nextState.alerts.unshift(alert);
        queueAutoDraftMessage(nextState, draftPo, now);
      }
    } else if (draftPo.supplierId === supplierId) {
      const updatedRanked = rankedSuppliers.find((r) => r.supplier.id === supplierId);
      if (updatedRanked && updatedRanked.tier !== "OOS") {
        applyRankedToDraftPo(
          nextState,
          draftPo,
          sku,
          updatedRanked,
          rankSla,
          draftPo.qty,
          now
        );
      }
    }
  }

  return {
    state: nextState,
    quote,
    rankedSuppliers,
    alert,
    purchaseOrder,
  };
}

export function updateSupplierDetails(
  state: AppState,
  supplierId: string,
  patch: Partial<Pick<Supplier, "phone" | "name" | "contactPerson" | "email" | "notes">>
): { state: AppState; supplier: Supplier } {
  const nextState = structuredClone(state);
  const supplier = nextState.suppliers.find((s) => s.id === supplierId);
  if (!supplier) {
    throw new EngineError(`Supplier not found: ${supplierId}`, 404);
  }

  if (patch.phone !== undefined) {
    const trimmed = patch.phone.trim();
    if (!trimmed) {
      throw new EngineError("Supplier phone cannot be empty", 400);
    }
    supplier.phone = trimmed;
  }
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    if (!trimmed) {
      throw new EngineError("Supplier name cannot be empty", 400);
    }
    supplier.name = trimmed;
  }
  if (patch.contactPerson !== undefined) {
    supplier.contactPerson = patch.contactPerson.trim() || undefined;
  }
  if (patch.email !== undefined) {
    supplier.email = patch.email.trim() || undefined;
  }
  if (patch.notes !== undefined) {
    supplier.notes = patch.notes;
  }

  nextState.lastUpdatedAt = new Date().toISOString();
  return { state: nextState, supplier };
}

export function switchPoSupplier(
  state: AppState,
  poId: string,
  newSupplierId: string
): { state: AppState; purchaseOrder: PurchaseOrder } {
  const nextState = structuredClone(state);
  const po = nextState.purchaseOrders.find((p) => p.id === poId);
  if (!po) {
    throw new EngineError(`Purchase order not found: ${poId}`, 404);
  }
  if (po.status !== "draft" && po.status !== "approved") {
    throw new EngineError(
      `Cannot switch supplier when PO status is "${po.status}"`,
      409
    );
  }

  const sku = nextState.skus.find((s) => s.code === po.skuCode);
  if (!sku) {
    throw new EngineError(`SKU not found: ${po.skuCode}`, 404);
  }

  const quote = nextState.quotes.find(
    (q) => q.skuCode === po.skuCode && q.supplierId === newSupplierId
  );
  if (!quote) {
    throw new EngineError(
      `Supplier quote not found for ${po.skuCode} / ${newSupplierId}`,
      404
    );
  }
  if (!quote.inStock) {
    throw new EngineError(
      `Cannot switch PO to out-of-stock supplier ${newSupplierId}`,
      409
    );
  }

  const ranked = rankSuppliersForSku(nextState, po.skuCode, po.qty, po.slaHours);
  const targetRanked = ranked.find((r) => r.supplier.id === newSupplierId);
  if (!targetRanked) {
    throw new EngineError(`Supplier not found: ${newSupplierId}`, 404);
  }

  const now = new Date().toISOString();
  applyRankedToDraftPo(nextState, po, sku, targetRanked, po.slaHours, po.qty, now);
  queueAutoDraftMessage(nextState, po, now);
  nextState.lastUpdatedAt = now;

  return { state: nextState, purchaseOrder: po };
}

export function updatePoTerms(
  state: AppState,
  poId: string,
  patch: { qty?: number; unitCost?: number; etaHours?: number; negotiatedNote?: string }
): { state: AppState; purchaseOrder: PurchaseOrder } {
  const nextState = structuredClone(state);
  const po = nextState.purchaseOrders.find((p) => p.id === poId);
  if (!po) {
    throw new EngineError(`Purchase order not found: ${poId}`, 404);
  }
  if (po.status !== "draft" && po.status !== "approved") {
    throw new EngineError(
      `Cannot update terms when PO status is "${po.status}"`,
      409
    );
  }

  const sku = nextState.skus.find((s) => s.code === po.skuCode);
  if (!sku) {
    throw new EngineError(`SKU not found: ${po.skuCode}`, 404);
  }
  const supplier = nextState.suppliers.find((s) => s.id === po.supplierId);
  if (!supplier) {
    throw new EngineError(`Supplier not found: ${po.supplierId}`, 404);
  }

  if (patch.qty !== undefined) {
    const nextQty = Math.round(patch.qty);
    if (!Number.isFinite(nextQty) || nextQty < 1) {
      throw new EngineError("PO quantity must be >= 1", 400);
    }
    po.qty = nextQty;
  }
  if (patch.unitCost !== undefined) {
    if (!Number.isFinite(patch.unitCost) || patch.unitCost < 0) {
      throw new EngineError("Unit cost must be >= 0", 400);
    }
    po.unitCost = round2(patch.unitCost);
  }
  if (patch.etaHours !== undefined) {
    const nextEta = Math.round(patch.etaHours);
    if (!Number.isFinite(nextEta) || nextEta < 1) {
      throw new EngineError("ETA hours must be >= 1", 400);
    }
    po.etaHours = nextEta;
  }
  if (patch.negotiatedNote !== undefined) {
    po.negotiatedNote = patch.negotiatedNote;
  }

  const financials = computePoFinancials(
    po.unitCost,
    po.gstPct,
    po.shippingCost,
    po.qty,
    sku.sellingPrice,
    nextState.settings.marginWarningPct
  );
  po.totalCost = financials.totalCost;
  po.netMarginPct = financials.netMarginPct;
  po.lowMarginWarning = financials.lowMarginWarning;

  const scripts = buildBaselinePoScripts(po, sku, supplier, nextState.settings.warehouse);
  po.whatsappScript = scripts.whatsappScript;
  po.callScript = scripts.callScript;

  const now = new Date().toISOString();
  po.updatedAt = now;
  nextState.lastUpdatedAt = now;

  return { state: nextState, purchaseOrder: po };
}

export function approvePo(
  state: AppState,
  poId: string,
  sendNow = true
): { state: AppState; purchaseOrder: PurchaseOrder; alert: AlertEvent } {
  const nextState = structuredClone(state);
  const po = nextState.purchaseOrders.find((p) => p.id === poId);
  if (!po) {
    throw new EngineError(`Purchase order not found: ${poId}`, 404);
  }

  if (po.status === "received" || po.status === "rejected" || po.status === "sent") {
    throw new EngineError(
      `Cannot approve PO ${po.poNumber} from status "${po.status}"`,
      409
    );
  }
  if (po.status === "approved" && !sendNow) {
    throw new EngineError(`PO ${po.poNumber} is already approved`, 409);
  }

  const now = new Date().toISOString();
  po.status = sendNow ? "sent" : "approved";
  po.updatedAt = now;

  const supplier = nextState.suppliers.find((s) => s.id === po.supplierId);
  const alert: AlertEvent = {
    id: makeId("alt"),
    type: "PO_APPROVED",
    severity: "info",
    skuCode: po.skuCode,
    poId: po.id,
    title: `${po.poNumber} ${sendNow ? "Approved & Sent" : "Approved"}`,
    message: `${po.poNumber} for ${po.qty} units of ${po.skuCode} (${supplier?.name ?? po.supplierId}, Rs ${po.totalCost}) marked as ${po.status}.`,
    recommendedSupplierId: po.supplierId,
    acknowledged: true,
    createdAt: now,
  };
  nextState.alerts.unshift(alert);
  resolveEscalationsInternal(
    nextState,
    { poId: po.id, skuCode: po.skuCode },
    `${po.poNumber} approved & dispatched to ${supplier?.name ?? po.supplierId}.`,
    now
  );
  nextState.lastUpdatedAt = now;

  return { state: nextState, purchaseOrder: po, alert };
}

export function rejectPo(
  state: AppState,
  poId: string,
  reason?: string
): { state: AppState; purchaseOrder: PurchaseOrder; alert: AlertEvent } {
  const nextState = structuredClone(state);
  const po = nextState.purchaseOrders.find((p) => p.id === poId);
  if (!po) {
    throw new EngineError(`Purchase order not found: ${poId}`, 404);
  }
  if (po.status === "received" || po.status === "rejected") {
    throw new EngineError(
      `Cannot reject PO ${po.poNumber} from status "${po.status}"`,
      409
    );
  }
  if (po.status !== "draft" && po.status !== "approved") {
    throw new EngineError(
      `Cannot reject PO ${po.poNumber} from status "${po.status}"`,
      409
    );
  }

  const now = new Date().toISOString();
  po.status = "rejected";
  if (reason?.trim()) {
    po.negotiatedNote = reason.trim();
  }
  po.updatedAt = now;

  const alert: AlertEvent = {
    id: makeId("alt"),
    type: "PO_APPROVED",
    severity: "info",
    skuCode: po.skuCode,
    poId: po.id,
    title: `${po.poNumber} Rejected`,
    message: `${po.poNumber} for ${po.skuCode} was rejected.${reason ? ` Reason: ${reason}` : ""}`,
    acknowledged: true,
    createdAt: now,
  };
  nextState.alerts.unshift(alert);
  nextState.lastUpdatedAt = now;

  return { state: nextState, purchaseOrder: po, alert };
}

export function receiveGrn(
  state: AppState,
  poId: string
): {
  state: AppState;
  purchaseOrder: PurchaseOrder;
  unblockedOrders: IncomingOrder[];
  alert: AlertEvent;
} {
  const nextState = structuredClone(state);
  const po = nextState.purchaseOrders.find((p) => p.id === poId);
  if (!po) {
    throw new EngineError(`Purchase order not found: ${poId}`, 404);
  }
  if (po.status !== "approved" && po.status !== "sent") {
    throw new EngineError(
      `Cannot receive GRN for PO ${po.poNumber} with status "${po.status}"`,
      409
    );
  }

  const sku = nextState.skus.find((s) => s.code === po.skuCode);
  if (!sku) {
    throw new EngineError(`SKU not found: ${po.skuCode}`, 404);
  }

  const now = new Date().toISOString();
  po.status = "received";
  po.receivedAt = now;
  po.updatedAt = now;

  sku.stockOnHand += po.qty;
  sku.updatedAt = now;

  const grnAlert: AlertEvent = {
    id: makeId("alt"),
    type: "GRN_RECEIVED",
    severity: "success",
    skuCode: sku.code,
    poId: po.id,
    title: `GRN Received: ${po.poNumber} (+${po.qty} ${sku.unit})`,
    message: `Received ${po.qty} ${sku.unit} of ${sku.name} (${sku.code}) into Yeshwanthpur Hub. Stock is now ${sku.stockOnHand}.`,
    acknowledged: true,
    createdAt: now,
  };
  nextState.alerts.unshift(grnAlert);

  // Strict FIFO Order Unblocking
  const waitingOrders = nextState.orders
    .filter(
      (o) =>
        o.skuCode === po.skuCode &&
        (o.status === "blocked_oos" || o.status === "waiting_restock")
    )
    .sort((a, b) => {
      const cmp = a.createdAt.localeCompare(b.createdAt);
      return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
    });

  const unblockedOrders: IncomingOrder[] = [];
  for (const order of waitingOrders) {
    if (order.qty > sku.stockOnHand) {
      break;
    }
    sku.stockOnHand -= order.qty;
    sku.updatedAt = now;
    order.status = "fulfilled";
    order.fulfilledAt = now;
    unblockedOrders.push(order);

    const unblockedAlert: AlertEvent = {
      id: makeId("alt"),
      type: "ORDER_UNBLOCKED",
      severity: "success",
      skuCode: sku.code,
      poId: po.id,
      orderId: order.id,
      title: `Order Unblocked: ${order.externalOrderId}`,
      message: `${order.channel} order ${order.externalOrderId} (${order.qty} ${sku.unit} ${sku.code}) unblocked and fulfilled via ${po.poNumber} GRN.`,
      acknowledged: true,
      createdAt: now,
    };
    nextState.alerts.unshift(unblockedAlert);
  }

  const remainingBlocked = nextState.orders.some(
    (o) =>
      o.skuCode === po.skuCode &&
      (o.status === "blocked_oos" || o.status === "waiting_restock")
  );
  if (sku.stockOnHand > sku.reorderPoint && !remainingBlocked) {
    for (const alt of nextState.alerts) {
      if (
        alt.skuCode === po.skuCode &&
        (alt.type === "BUY_MORE" || alt.type === "PAUSE_CHANNEL")
      ) {
        alt.acknowledged = true;
      }
    }
  }

  nextState.lastUpdatedAt = now;

  return {
    state: nextState,
    purchaseOrder: po,
    unblockedOrders,
    alert: grnAlert,
  };
}

export function computeKpis(state: AppState): KpiSummary {
  const totalSkus = state.skus.length;
  const oosSkusCount = state.skus.filter((s) => s.stockOnHand === 0).length;
  const lowStockSkusCount = state.skus.filter(
    (s) => s.stockOnHand > 0 && s.stockOnHand <= s.reorderPoint
  ).length;
  const activeBuyMoreAlerts = state.alerts.filter(
    (a) =>
      !a.acknowledged && (a.type === "BUY_MORE" || a.type === "PAUSE_CHANNEL")
  ).length;
  const blockedOrdersCount = state.orders.filter(
    (o) => o.status === "blocked_oos" || o.status === "waiting_restock"
  ).length;
  const openPos = state.purchaseOrders.filter(
    (po) => po.status === "draft" || po.status === "approved" || po.status === "sent"
  );
  const openPosCount = openPos.length;
  const pendingGrnValueInr = round2(
    openPos.reduce((sum, po) => sum + po.totalCost, 0)
  );

  return {
    totalSkus,
    oosSkusCount,
    lowStockSkusCount,
    activeBuyMoreAlerts,
    blockedOrdersCount,
    openPosCount,
    pendingGrnValueInr,
  };
}

export interface EscalationCallDispatch {
  escalationId: string;
  skuCode: string;
  poId?: string;
  supplierId: string;
  script: string;
  quoteUnitCost?: number;
}

export interface EscalationNotifyPayload {
  alert: AlertEvent;
  supplierId?: string;
  poId?: string;
}

export interface EscalationStepResult {
  state: AppState;
  changed: boolean;
  callDispatches: EscalationCallDispatch[];
  notifications: EscalationNotifyPayload[];
  touchedEscalationIds: string[];
}

function advanceEscalationInternal(
  state: AppState,
  esc: EscalationRun,
  requestedStep: "AUTO_CALL" | "ESCALATE_NEXT",
  reason: string | undefined,
  now: string
): {
  callDispatch?: EscalationCallDispatch;
  notification?: EscalationNotifyPayload;
} {
  const sku = state.skus.find((s) => s.code === esc.skuCode);
  if (!sku) {
    esc.stage = "EXHAUSTED";
    esc.nextAction = null;
    delete esc.nextActionAt;
    esc.updatedAt = now;
    return {};
  }

  const po = esc.poId
    ? state.purchaseOrders.find((p) => p.id === esc.poId) ?? null
    : null;
  const currentSupId = esc.queueSupplierIds[esc.activeTierIndex] ?? "";
  const currentSupplier = state.suppliers.find((s) => s.id === currentSupId);

  if (requestedStep === "AUTO_CALL") {
    const targetSupplier = currentSupplier;
    if (!targetSupplier) {
      return advanceEscalationInternal(state, esc, "ESCALATE_NEXT", "Supplier missing", now);
    }
    const quote = state.quotes.find(
      (q) => q.skuCode === sku.code && q.supplierId === targetSupplier.id
    );
    const contact = targetSupplier.contactPerson || targetSupplier.name;
    const neededQty = po?.qty ?? Math.max(1, sku.targetStock - sku.stockOnHand);
    const script =
      po?.callScript ??
      `Hello ${contact} at ${targetSupplier.name}, this is RestockFlow calling for ${state.settings.warehouse.name}. Checking urgent stock for ${neededQty} ${sku.unit} of ${sku.name} (${sku.code}). Can you confirm rate and dispatch ETA?`;

    esc.stage = "CALL_TRIGGERED";
    esc.lastCallId = undefined;
    esc.nextAction = "ESCALATE_NEXT";
    esc.nextActionAt = addMinutesIso(now, esc.callTimeoutMinutes);
    esc.updatedAt = now;
    esc.events.push(
      makeEscEvent(
        esc.activeTierIndex + 1,
        targetSupplier.id,
        targetSupplier.name,
        "CALL_TRIGGERED",
        `Scheduled wait elapsed with no reply — auto-calling ${targetSupplier.name} (${targetSupplier.phone}); backup failover in ${esc.callTimeoutMinutes}m if unanswered.`,
        now
      )
    );

    return {
      callDispatch: {
        escalationId: esc.id,
        skuCode: sku.code,
        ...(po ? { poId: po.id } : {}),
        supplierId: targetSupplier.id,
        script,
        ...(quote ? { quoteUnitCost: quote.unitCost } : {}),
      },
    };
  }

  // requestedStep === "ESCALATE_NEXT"
  const poQty = po?.qty ?? Math.max(1, sku.targetStock - sku.stockOnHand);
  const ranked = rankSuppliersForSku(state, sku.code, poQty, esc.slaHours);

  let nextIdx = -1;
  let nextRanked: RankedSupplier | undefined;
  for (let i = esc.activeTierIndex + 1; i < esc.queueSupplierIds.length; i += 1) {
    const candidateId = esc.queueSupplierIds[i];
    const match = ranked.find(
      (r) => r.supplier.id === candidateId && r.tier !== "OOS"
    );
    if (match) {
      nextIdx = i;
      nextRanked = match;
      break;
    }
  }

  if (!nextRanked || nextIdx < 0) {
    const fallbacks = buildB2bFallbackLinks(sku);
    esc.stage = "EXHAUSTED";
    esc.nextAction = null;
    delete esc.nextActionAt;
    esc.updatedAt = now;
    esc.events.push(
      makeEscEvent(
        esc.activeTierIndex + 1,
        currentSupId,
        currentSupplier?.name ?? currentSupId,
        "EXHAUSTED",
        reason ?? "All prioritized Bangalore hubs unresponsive or out of stock. Tier 3 B2B fallbacks surfaced.",
        now
      )
    );

    const alert: AlertEvent = {
      id: makeId("alt"),
      type: "PAUSE_CHANNEL",
      severity: "critical",
      skuCode: sku.code,
      ...(po ? { poId: po.id } : {}),
      title: `PAUSE CHANNEL: Escalation exhausted for ${sku.code}`,
      message: `No confirmation from P1–P${esc.queueSupplierIds.length} for ${sku.name} (${sku.code}). Pause ${sku.channelPrimary} listings and source via Tier 3 B2B fallbacks.`,
      b2bFallbacks: fallbacks,
      acknowledged: false,
      createdAt: now,
    };
    state.alerts.unshift(alert);
    return { notification: { alert, poId: po?.id } };
  }

  const prevName = currentSupplier?.name ?? currentSupId;
  const nextSup = nextRanked.supplier;
  const nextTier = nextIdx + 1;

  if (po && (po.status === "draft" || po.status === "approved")) {
    applyRankedToDraftPo(state, po, sku, nextRanked, esc.slaHours, po.qty, now);
    po.negotiatedNote = reason ?? `Escalated from ${prevName} (unanswered)`;
    queueAutoDraftMessage(state, po, now);
  } else {
    state.messages.push({
      id: makeId("msg"),
      ...(po ? { poId: po.id } : {}),
      supplierId: nextSup.id,
      skuCode: sku.code,
      sender: "agent",
      channel: "whatsapp",
      text: `Hi ${nextSup.name} team, RestockFlow here for ${state.settings.warehouse.name}. Urgent need: ${poQty} ${sku.unit} ${sku.name} (${sku.code}) @ Rs ${nextRanked.quote.unitCost} + ${nextRanked.quote.gstPct}% GST. Please confirm stock & pickup ETA (${nextRanked.quote.leadTimeHours}h).`,
      timestamp: now,
    });
  }

  esc.events.push(
    makeEscEvent(
      esc.activeTierIndex + 1,
      currentSupId,
      prevName,
      "NO_ANSWER_ESCALATED",
      reason ?? `${prevName} did not answer/confirm — escalating to P${nextTier} (${nextSup.name}).`,
      now
    )
  );

  esc.activeTierIndex = nextIdx;
  esc.stage = "TEXT_SENT_WAITING_REPLY";
  esc.textSentAt = now;
  esc.nextAction = "AUTO_CALL";
  esc.nextActionAt = addMinutesIso(now, esc.fallbackDelayMinutes);
  esc.updatedAt = now;

  const fallbackHoursLabel =
    esc.fallbackDelayMinutes >= 60
      ? `${Math.round((esc.fallbackDelayMinutes / 60) * 10) / 10}h`
      : `${esc.fallbackDelayMinutes}m`;

  esc.events.push(
    makeEscEvent(
      nextTier,
      nextSup.id,
      nextSup.name,
      "TEXT_SENT",
      `Outreach text sent to P${nextTier} ${nextSup.name} (${nextSup.phone}).`,
      now
    ),
    makeEscEvent(
      nextTier,
      nextSup.id,
      nextSup.name,
      "CALL_SCHEDULED",
      `Follow-up auto-call scheduled in ${fallbackHoursLabel} if P${nextTier} does not reply.`,
      now
    )
  );

  const alert: AlertEvent = {
    id: makeId("alt"),
    type: "SUPPLIER_FAILOVER",
    severity: "warning",
    skuCode: sku.code,
    ...(po ? { poId: po.id } : {}),
    title: `Escalated to P${nextTier}: ${nextSup.name} (${sku.code})`,
    message: `${prevName} did not respond. Auto-sent outreach text to P${nextTier} ${nextSup.name} (${nextRanked.quote.leadTimeHours}h ETA, Rs ${nextRanked.quote.unitCost}/u) and scheduled follow-up call in ${fallbackHoursLabel}.`,
    recommendedSupplierId: nextSup.id,
    acknowledged: false,
    createdAt: now,
  };
  state.alerts.unshift(alert);

  return {
    notification: {
      alert,
      supplierId: nextSup.id,
      poId: po?.id,
    },
  };
}

export function runDueEscalations(
  state: AppState,
  nowIso = new Date().toISOString()
): EscalationStepResult {
  const nextState = structuredClone(state);
  ensureEscalationsArray(nextState);

  const nowMs = new Date(nowIso).getTime();
  const callDispatches: EscalationCallDispatch[] = [];
  const notifications: EscalationNotifyPayload[] = [];
  const touchedEscalationIds: string[] = [];

  for (const esc of nextState.escalations) {
    if (
      (esc.stage !== "TEXT_SENT_WAITING_REPLY" && esc.stage !== "CALL_TRIGGERED") ||
      !esc.nextAction ||
      !esc.nextActionAt
    ) {
      continue;
    }
    const dueMs = new Date(esc.nextActionAt).getTime();
    if (!Number.isFinite(dueMs) || dueMs > nowMs) {
      continue;
    }

    const res = advanceEscalationInternal(nextState, esc, esc.nextAction, undefined, nowIso);
    touchedEscalationIds.push(esc.id);
    if (res.callDispatch) callDispatches.push(res.callDispatch);
    if (res.notification) notifications.push(res.notification);
  }

  if (touchedEscalationIds.length > 0) {
    nextState.lastUpdatedAt = nowIso;
  }

  return {
    state: nextState,
    changed: touchedEscalationIds.length > 0,
    callDispatches,
    notifications,
    touchedEscalationIds,
  };
}

export function fastForwardEscalationStep(
  state: AppState,
  escalationId: string,
  nowIso = new Date().toISOString()
): EscalationStepResult {
  const nextState = structuredClone(state);
  ensureEscalationsArray(nextState);

  const esc = nextState.escalations.find((e) => e.id === escalationId);
  if (!esc) {
    throw new EngineError(`Escalation not found: ${escalationId}`, 404);
  }
  if (esc.stage !== "TEXT_SENT_WAITING_REPLY" && esc.stage !== "CALL_TRIGGERED") {
    throw new EngineError(`Escalation ${escalationId} is already "${esc.stage}"`, 409);
  }

  const action =
    esc.nextAction ??
    (esc.stage === "TEXT_SENT_WAITING_REPLY" ? "AUTO_CALL" : "ESCALATE_NEXT");

  const res = advanceEscalationInternal(nextState, esc, action, undefined, nowIso);
  nextState.lastUpdatedAt = nowIso;

  return {
    state: nextState,
    changed: true,
    callDispatches: res.callDispatch ? [res.callDispatch] : [],
    notifications: res.notification ? [res.notification] : [],
    touchedEscalationIds: [esc.id],
  };
}

export function escalateToNextSupplier(
  state: AppState,
  escalationId: string,
  reason?: string,
  nowIso = new Date().toISOString()
): EscalationStepResult {
  const nextState = structuredClone(state);
  ensureEscalationsArray(nextState);

  const esc = nextState.escalations.find((e) => e.id === escalationId);
  if (!esc) {
    throw new EngineError(`Escalation not found: ${escalationId}`, 404);
  }
  if (esc.stage !== "TEXT_SENT_WAITING_REPLY" && esc.stage !== "CALL_TRIGGERED") {
    throw new EngineError(`Escalation ${escalationId} is already "${esc.stage}"`, 409);
  }

  const res = advanceEscalationInternal(
    nextState,
    esc,
    "ESCALATE_NEXT",
    reason?.trim() || "Supplier unresponsive / rejected — manually advanced failover",
    nowIso
  );
  nextState.lastUpdatedAt = nowIso;

  return {
    state: nextState,
    changed: true,
    callDispatches: res.callDispatch ? [res.callDispatch] : [],
    notifications: res.notification ? [res.notification] : [],
    touchedEscalationIds: [esc.id],
  };
}

export function markEscalationConfirmed(
  state: AppState,
  opts: { escalationId?: string; skuCode?: string; poId?: string; detail: string; nowIso?: string }
): { state: AppState } {
  const nextState = structuredClone(state);
  const now = opts.nowIso ?? new Date().toISOString();
  resolveEscalationsInternal(nextState, opts, opts.detail, now);
  nextState.lastUpdatedAt = now;
  return { state: nextState };
}

export function recordEscalationCallOutcome(
  state: AppState,
  escalationId: string,
  outcome: {
    dispatched: boolean;
    provider: "simulator" | "callkaro" | "bolna" | "retell" | "webhook";
    externalCallId?: string;
    message: string;
    phone: string;
    script: string;
    supplierId: string;
    skuCode: string;
    poId?: string;
    nowIso?: string;
  }
): { state: AppState } {
  const nextState = structuredClone(state);
  ensureEscalationsArray(nextState);
  const now = outcome.nowIso ?? new Date().toISOString();
  const esc = nextState.escalations.find((e) => e.id === escalationId);
  const supplier = nextState.suppliers.find((s) => s.id === outcome.supplierId);

  if (esc) {
    esc.lastCallProvider = outcome.provider;
    if (outcome.externalCallId) {
      esc.lastCallId = outcome.externalCallId;
    }
    esc.updatedAt = now;
    esc.events.push(
      makeEscEvent(
        esc.activeTierIndex + 1,
        outcome.supplierId,
        supplier?.name ?? outcome.supplierId,
        outcome.dispatched ? "CALL_TRIGGERED" : "CALL_FAILED",
        outcome.message,
        now
      )
    );
  }

  nextState.calls.unshift({
    id: makeId("call"),
    ...(outcome.poId ? { poId: outcome.poId } : {}),
    supplierId: outcome.supplierId,
    skuCode: outcome.skuCode,
    provider: outcome.provider,
    status: outcome.dispatched ? "dispatched" : "failed",
    phone: outcome.phone,
    durationSeconds: 0,
    transcript: [{ speaker: "agent", text: outcome.script, timestamp: now }],
    ...(outcome.externalCallId ? { externalCallId: outcome.externalCallId } : {}),
    createdAt: now,
  });

  nextState.messages.push({
    id: makeId("msg"),
    ...(outcome.poId ? { poId: outcome.poId } : {}),
    supplierId: outcome.supplierId,
    skuCode: outcome.skuCode,
    sender: "system",
    channel: "voice_live",
    text: outcome.message,
    timestamp: now,
  });

  nextState.lastUpdatedAt = now;
  return { state: nextState };
}
