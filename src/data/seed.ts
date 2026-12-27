import type {
  AlertEvent,
  AppSettings,
  AppState,
  BeforeAfterStep,
  EscalationRun,
  IncomingOrder,
  PurchaseOrder,
  Sku,
  Supplier,
  SupplierMessage,
  SupplierQuote,
} from "../types/domain.ts";

const SEED_TS = "2026-12-25T09:30:00.000Z";

export const DEFAULT_SETTINGS: AppSettings = {
  warehouse: {
    name: "Yeshwanthpur Hub, Bangalore",
    area: "Yeshwanthpur",
    lat: 13.0285,
    lng: 77.5409,
  },
  marginWarningPct: 15,
  urgentSlaThresholdHours: 6,
  defaultSlaHours: 48,
  textWaitHours: 6,
  fallbackWaitHours: 2,
  callTimeoutMinutes: 5,
};

export const SEED_SUPPLIERS: Supplier[] = [
  {
    id: "sup-chickpet",
    name: "Chickpet Wholesale Hub",
    area: "Chickpet, Bangalore",
    lat: 12.9684,
    lng: 77.5772,
    phone: "+918467846891",
    email: "dispatch@chickpetwholesale.demo.in",
    contactPerson: "Ramesh Agarwal",
    reliabilityPct: 94,
    specialty: "Local spot pickup, 2-3h dispatch, low MOQ",
    notes: "Demo Data: Priority-1 urgent same-day Bangalore city pickup hub.",
    isDemoData: true,
  },
  {
    id: "sup-sp-road",
    name: "SP Road Utility Traders",
    area: "SP Road, Bangalore",
    lat: 12.9634,
    lng: 77.5836,
    phone: "+919845011202",
    email: "orders@sproadtraders.demo.in",
    contactPerson: "Karthik Rao",
    reliabilityPct: 91,
    specialty: "Electronics, cables, power banks (3-4h)",
    notes: "Demo Data: Fast central Bangalore electronics & accessories wholesaler.",
    isDemoData: true,
  },
  {
    id: "sup-kr-market",
    name: "KR Market Bulk Depot",
    area: "KR Market, Bangalore",
    lat: 12.9632,
    lng: 77.5762,
    phone: "+919845011203",
    email: "sales@krmarketdepot.demo.in",
    contactPerson: "Suresh Gowda",
    reliabilityPct: 88,
    specialty: "Home & kitchen goods, low unit rate (4-6h)",
    notes: "Demo Data: Competitive wholesale pricing on kitchenware & drinkware.",
    isDemoData: true,
  },
  {
    id: "sup-peenya",
    name: "Peenya Industrial Supply",
    area: "Peenya, Bangalore",
    lat: 13.0285,
    lng: 77.5197,
    phone: "+919845011204",
    email: "b2b@peenyasupply.demo.in",
    contactPerson: "Meenakshi Nair",
    reliabilityPct: 96,
    specialty: "Primary factory wholesale, lowest cost, higher MOQ (12-24h)",
    notes: "Demo Data: Closest bulk factory depot to Yeshwanthpur Hub.",
    isDemoData: true,
  },
  {
    id: "sup-majestic",
    name: "Majestic Express Distributors",
    area: "Majestic, Bangalore",
    lat: 12.9767,
    lng: 77.5713,
    phone: "+919845011205",
    email: "desk@majesticexpress.demo.in",
    contactPerson: "Farhan Pasha",
    reliabilityPct: 92,
    specialty: "Travel gear, pouches & fast city courier (4h)",
    notes: "Demo Data: Reliable 4-hour intra-city courier dispatch.",
    isDemoData: true,
  },
  {
    id: "sup-koramangala",
    name: "Koramangala Spot Stockist",
    area: "Koramangala, Bangalore",
    lat: 12.9352,
    lng: 77.6245,
    phone: "+919845011206",
    email: "spot@koramangalastock.demo.in",
    contactPerson: "Vikram Shetty",
    reliabilityPct: 93,
    specialty: "Higher-cost emergency same-day backup (2h)",
    notes: "Demo Data: High-availability emergency buffer stock at premium spot pricing.",
    isDemoData: true,
  },
  {
    id: "sup-whitefield",
    name: "Whitefield Regional Depot",
    area: "Whitefield, Bangalore",
    lat: 12.9698,
    lng: 77.75,
    phone: "+919845011207",
    email: "dispatch@whitefielddepot.demo.in",
    contactPerson: "Ananya Deshmukh",
    reliabilityPct: 90,
    specialty: "Outer east hub, bulk stock (18-36h)",
    notes: "Demo Data: East Bangalore secondary bulk warehouse.",
    isDemoData: true,
  },
  {
    id: "sup-ecity",
    name: "Electronic City Trade Hub",
    area: "Electronic City, Bangalore",
    lat: 12.8456,
    lng: 77.6603,
    phone: "+919845011208",
    email: "trade@ecityhub.demo.in",
    contactPerson: "Prashanth Kulkarni",
    reliabilityPct: 89,
    specialty: "South outer alternate bulk depot (24h)",
    notes: "Demo Data: South Bangalore outer trade hub.",
    isDemoData: true,
  },
];

export const SEED_SKUS: Sku[] = [
  {
    code: "RF-BTL-1000",
    name: "Insulated Steel Water Bottle 1L",
    category: "Drinkware",
    unit: "pcs",
    stockOnHand: 12,
    reorderPoint: 25,
    targetStock: 80,
    sellingPrice: 499,
    channelPrimary: "Amazon",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-MUG-350",
    name: "Ceramic Travel Coffee Mug 350ml",
    category: "Drinkware",
    unit: "pcs",
    stockOnHand: 8,
    reorderPoint: 20,
    targetStock: 60,
    sellingPrice: 349,
    channelPrimary: "Blinkit",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-PWR-10K",
    name: "10000mAh Compact Power Bank",
    category: "Electronics Accessories",
    unit: "pcs",
    stockOnHand: 6,
    reorderPoint: 15,
    targetStock: 45,
    sellingPrice: 999,
    channelPrimary: "Flipkart",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-USB-C100",
    name: "Braided USB-C Fast Cable 1.5m",
    category: "Electronics Accessories",
    unit: "pcs",
    stockOnHand: 42,
    reorderPoint: 30,
    targetStock: 100,
    sellingPrice: 249,
    channelPrimary: "Amazon",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-LUNCH-3C",
    name: "3-Compartment Steel Lunch Box",
    category: "Home & Kitchen",
    unit: "pcs",
    stockOnHand: 18,
    reorderPoint: 20,
    targetStock: 60,
    sellingPrice: 549,
    channelPrimary: "Shopify",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-JAR-SET6",
    name: "Airtight Glass Pantry Jar Set (6pc)",
    category: "Home & Kitchen",
    unit: "sets",
    stockOnHand: 28,
    reorderPoint: 15,
    targetStock: 50,
    sellingPrice: 699,
    channelPrimary: "Amazon",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-POUCH-TRV",
    name: "Waterproof Travel Organizer Pouch",
    category: "Travel & Storage",
    unit: "pcs",
    stockOnHand: 35,
    reorderPoint: 20,
    targetStock: 80,
    sellingPrice: 399,
    channelPrimary: "Flipkart",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-LAMP-DSK",
    name: "Rechargeable LED Desk Lamp",
    category: "Electronics Accessories",
    unit: "pcs",
    stockOnHand: 14,
    reorderPoint: 15,
    targetStock: 45,
    sellingPrice: 649,
    channelPrimary: "Amazon",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-MAT-YOGA",
    name: "Non-Slip TPE Exercise Mat 6mm",
    category: "Personal Care",
    unit: "pcs",
    stockOnHand: 22,
    reorderPoint: 15,
    targetStock: 50,
    sellingPrice: 799,
    channelPrimary: "Shopify",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-THERM-500",
    name: "Vacuum Flask Tumbler 500ml",
    category: "Drinkware",
    unit: "pcs",
    stockOnHand: 0,
    reorderPoint: 20,
    targetStock: 60,
    sellingPrice: 449,
    channelPrimary: "Blinkit",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-STND-LPT",
    name: "Foldable Aluminum Laptop Stand",
    category: "Electronics Accessories",
    unit: "pcs",
    stockOnHand: 19,
    reorderPoint: 12,
    targetStock: 40,
    sellingPrice: 899,
    channelPrimary: "Amazon",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-SOAP-DSP",
    name: "Automatic Foaming Soap Dispenser",
    category: "Personal Care",
    unit: "pcs",
    stockOnHand: 25,
    reorderPoint: 15,
    targetStock: 50,
    sellingPrice: 599,
    channelPrimary: "Flipkart",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-BAG-TOTE",
    name: "Heavy Canvas Everyday Tote Bag",
    category: "Travel & Storage",
    unit: "pcs",
    stockOnHand: 54,
    reorderPoint: 25,
    targetStock: 80,
    sellingPrice: 299,
    channelPrimary: "Shopify",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-CHOP-BRD",
    name: "Bamboo Kitchen Chopping Board",
    category: "Home & Kitchen",
    unit: "pcs",
    stockOnHand: 31,
    reorderPoint: 15,
    targetStock: 50,
    sellingPrice: 379,
    channelPrimary: "Blinkit",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-EXT-4SOC",
    name: "Surge-Protected 4-Socket Extension Strip",
    category: "Electronics Accessories",
    unit: "pcs",
    stockOnHand: 27,
    reorderPoint: 18,
    targetStock: 60,
    sellingPrice: 499,
    channelPrimary: "Amazon",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
  {
    code: "RF-UMB-FOLD",
    name: "Windproof Compact Folding Umbrella",
    category: "Travel & Storage",
    unit: "pcs",
    stockOnHand: 16,
    reorderPoint: 20,
    targetStock: 60,
    sellingPrice: 399,
    channelPrimary: "Blinkit",
    defaultSlaHours: 48,
    updatedAt: SEED_TS,
  },
];

interface QuoteTemplate {
  inStock: boolean;
  unitCost: number;
  gstPct: number;
  shippingCost: number;
  moq: number;
  leadTimeHours: number;
}

function makeQuote(skuCode: string, supplierId: string, q: QuoteTemplate): SupplierQuote {
  return {
    id: `${skuCode}::${supplierId}`,
    skuCode,
    supplierId,
    inStock: q.inStock,
    unitCost: q.unitCost,
    gstPct: q.gstPct,
    shippingCost: q.shippingCost,
    moq: q.moq,
    leadTimeHours: q.leadTimeHours,
    updatedAt: SEED_TS,
  };
}

function buildGenericQuotesForSku(
  sku: Sku,
  overrides: Partial<Record<string, QuoteTemplate>> = {}
): SupplierQuote[] {
  const baseCost = Math.round(sku.sellingPrice * 0.45);
  const gstPct = sku.category === "Electronics Accessories" ? 18 : 12;

  const defaults: Record<string, QuoteTemplate> = {
    "sup-peenya": {
      inStock: true,
      unitCost: Math.round(baseCost * 0.92),
      gstPct,
      shippingCost: 300,
      moq: 25,
      leadTimeHours: 18,
    },
    "sup-kr-market": {
      inStock: true,
      unitCost: Math.round(baseCost * 1.02),
      gstPct,
      shippingCost: 200,
      moq: 20,
      leadTimeHours: 6,
    },
    "sup-chickpet": {
      inStock: true,
      unitCost: Math.round(baseCost * 1.16),
      gstPct,
      shippingCost: 150,
      moq: 10,
      leadTimeHours: 2,
    },
    "sup-majestic": {
      inStock: true,
      unitCost: Math.round(baseCost * 1.14),
      gstPct,
      shippingCost: 180,
      moq: 15,
      leadTimeHours: 4,
    },
    "sup-sp-road": {
      inStock: sku.category === "Electronics Accessories",
      unitCost: Math.round(baseCost * 1.08),
      gstPct,
      shippingCost: 160,
      moq: 10,
      leadTimeHours: 3,
    },
    "sup-koramangala": {
      inStock: true,
      unitCost: Math.round(baseCost * 1.26),
      gstPct,
      shippingCost: 220,
      moq: 10,
      leadTimeHours: 2,
    },
    "sup-whitefield": {
      inStock: true,
      unitCost: Math.round(baseCost * 0.98),
      gstPct,
      shippingCost: 420,
      moq: 40,
      leadTimeHours: 24,
    },
    "sup-ecity": {
      inStock: true,
      unitCost: Math.round(baseCost * 1.0),
      gstPct,
      shippingCost: 440,
      moq: 40,
      leadTimeHours: 24,
    },
  };

  return SEED_SUPPLIERS.map((sup) => {
    const tpl = overrides[sup.id] ?? defaults[sup.id];
    return makeQuote(sku.code, sup.id, tpl);
  });
}

const CALIBRATED_QUOTES: Record<string, Partial<Record<string, QuoteTemplate>>> = {
  "RF-BTL-1000": {
    "sup-peenya": { inStock: true, unitCost: 215, gstPct: 18, shippingCost: 300, moq: 50, leadTimeHours: 18 },
    "sup-kr-market": { inStock: true, unitCost: 245, gstPct: 18, shippingCost: 200, moq: 30, leadTimeHours: 6 },
    "sup-chickpet": { inStock: true, unitCost: 305, gstPct: 18, shippingCost: 150, moq: 15, leadTimeHours: 2 },
    "sup-majestic": { inStock: true, unitCost: 295, gstPct: 18, shippingCost: 180, moq: 20, leadTimeHours: 4 },
    "sup-koramangala": { inStock: true, unitCost: 318, gstPct: 18, shippingCost: 220, moq: 10, leadTimeHours: 2 },
    "sup-whitefield": { inStock: true, unitCost: 225, gstPct: 18, shippingCost: 450, moq: 60, leadTimeHours: 24 },
    "sup-ecity": { inStock: false, unitCost: 230, gstPct: 18, shippingCost: 450, moq: 60, leadTimeHours: 24 },
    "sup-sp-road": { inStock: false, unitCost: 315, gstPct: 18, shippingCost: 180, moq: 20, leadTimeHours: 4 },
  },
  "RF-MUG-350": {
    "sup-peenya": { inStock: true, unitCost: 148, gstPct: 12, shippingCost: 280, moq: 40, leadTimeHours: 18 },
    "sup-kr-market": { inStock: true, unitCost: 165, gstPct: 12, shippingCost: 180, moq: 25, leadTimeHours: 5 },
    "sup-chickpet": { inStock: true, unitCost: 195, gstPct: 12, shippingCost: 140, moq: 12, leadTimeHours: 2 },
    "sup-majestic": { inStock: true, unitCost: 188, gstPct: 12, shippingCost: 170, moq: 15, leadTimeHours: 4 },
    "sup-koramangala": { inStock: true, unitCost: 215, gstPct: 12, shippingCost: 200, moq: 10, leadTimeHours: 2 },
    "sup-whitefield": { inStock: true, unitCost: 155, gstPct: 12, shippingCost: 380, moq: 50, leadTimeHours: 24 },
    "sup-ecity": { inStock: false, unitCost: 160, gstPct: 12, shippingCost: 400, moq: 50, leadTimeHours: 24 },
    "sup-sp-road": { inStock: false, unitCost: 205, gstPct: 12, shippingCost: 180, moq: 15, leadTimeHours: 4 },
  },
  "RF-PWR-10K": {
    "sup-sp-road": { inStock: true, unitCost: 595, gstPct: 18, shippingCost: 150, moq: 10, leadTimeHours: 3 },
    "sup-peenya": { inStock: true, unitCost: 520, gstPct: 18, shippingCost: 320, moq: 25, leadTimeHours: 16 },
    "sup-chickpet": { inStock: true, unitCost: 650, gstPct: 18, shippingCost: 180, moq: 12, leadTimeHours: 5 },
    "sup-majestic": { inStock: true, unitCost: 640, gstPct: 18, shippingCost: 190, moq: 15, leadTimeHours: 5 },
    "sup-kr-market": { inStock: false, unitCost: 620, gstPct: 18, shippingCost: 220, moq: 20, leadTimeHours: 6 },
    "sup-koramangala": { inStock: true, unitCost: 685, gstPct: 18, shippingCost: 220, moq: 8, leadTimeHours: 3 },
    "sup-whitefield": { inStock: true, unitCost: 545, gstPct: 18, shippingCost: 420, moq: 30, leadTimeHours: 24 },
    "sup-ecity": { inStock: true, unitCost: 555, gstPct: 18, shippingCost: 400, moq: 30, leadTimeHours: 22 },
  },
  "RF-THERM-500": {
    "sup-peenya": { inStock: true, unitCost: 195, gstPct: 18, shippingCost: 280, moq: 40, leadTimeHours: 18 },
    "sup-kr-market": { inStock: true, unitCost: 220, gstPct: 18, shippingCost: 190, moq: 25, leadTimeHours: 6 },
    "sup-chickpet": { inStock: true, unitCost: 265, gstPct: 18, shippingCost: 150, moq: 15, leadTimeHours: 2 },
    "sup-majestic": { inStock: true, unitCost: 258, gstPct: 18, shippingCost: 180, moq: 20, leadTimeHours: 4 },
    "sup-koramangala": { inStock: true, unitCost: 340, gstPct: 18, shippingCost: 220, moq: 10, leadTimeHours: 2 },
    "sup-whitefield": { inStock: true, unitCost: 208, gstPct: 18, shippingCost: 420, moq: 50, leadTimeHours: 24 },
    "sup-ecity": { inStock: false, unitCost: 212, gstPct: 18, shippingCost: 420, moq: 50, leadTimeHours: 24 },
    "sup-sp-road": { inStock: false, unitCost: 270, gstPct: 18, shippingCost: 180, moq: 15, leadTimeHours: 4 },
  },
};

export const SEED_BEFORE_AFTER_TIMELINE: BeforeAfterStep[] = [
  {
    step: "1. Stock-out detection & order triage",
    beforeManual: "Checked Amazon/Blinkit sheets manually at 4 PM (~45 mins)",
    afterRestockFlow: "Real-time webhook & order intake blocks shortfall immediately (< 1 sec)",
    timeSaved: "45 mins",
  },
  {
    step: "2. Bangalore supplier selection & landed margin math",
    beforeManual: "Called 4-5 Chickpet/Peenya vendors, calculated GST & MOQ in Excel (~65 mins)",
    afterRestockFlow: "4-part SLA/Margin/Distance/Reliability ranking plots P1-P3 on map (< 2 sec)",
    timeSaved: "65 mins",
  },
  {
    step: "3. Supplier outreach & rate confirmation",
    beforeManual: "Phone tag on WhatsApp/calls for availability & pickup ETA (~75 mins)",
    afterRestockFlow: "AI Voice Call / Chat / WhatsApp script confirms price, qty & ETA (< 30 sec)",
    timeSaved: "74 mins",
  },
  {
    step: "4. PO approval, GRN & blocked order release",
    beforeManual: "Typed manual PO PDF and forgot waiting orders after delivery (~25 mins)",
    afterRestockFlow: "1-click PO approval, GRN stock-in & strict FIFO order unblocking (< 5 sec)",
    timeSaved: "25 mins",
  },
];

export function createSeedState(): AppState {
  const quotes: SupplierQuote[] = SEED_SKUS.flatMap((sku) =>
    buildGenericQuotesForSku(sku, CALIBRATED_QUOTES[sku.code] ?? {})
  );

  // Seed 1 active draft PO + 1 BUY_MORE alert for RF-THERM-500 (0 stock)
  // P1 under 48h SLA for RF-THERM-500 is sup-peenya (qty 60, unitCost 195, gst 18, shipping 280)
  const thermQty = 60;
  const thermUnitCost = 195;
  const thermGst = 18;
  const thermShipping = 280;
  const thermTotalCost = Math.round((thermUnitCost * (1 + thermGst / 100) * thermQty + thermShipping) * 100) / 100;
  const thermUnitLanded = Math.round((thermUnitCost * (1 + thermGst / 100) + thermShipping / thermQty) * 100) / 100;
  const thermMarginPct = Math.round(((449 - thermUnitLanded) / 449) * 10000) / 100;

  const initialPo: PurchaseOrder = {
    id: "po-seed-therm-500",
    poNumber: "PO-1001",
    skuCode: "RF-THERM-500",
    supplierId: "sup-peenya",
    qty: thermQty,
    unitCost: thermUnitCost,
    gstPct: thermGst,
    shippingCost: thermShipping,
    totalCost: thermTotalCost,
    etaHours: 18,
    slaHours: 48,
    tierAtCreation: "P1",
    lowMarginWarning: thermMarginPct < DEFAULT_SETTINGS.marginWarningPct,
    netMarginPct: thermMarginPct,
    status: "draft",
    triggerReason: "Demo Data: Initial 0-stock alert for Vacuum Flask Tumbler 500ml (RF-THERM-500)",
    whatsappScript:
      "Hi Peenya Industrial Supply team, RestockFlow here for Yeshwanthpur Hub, Bangalore. Urgent PO-1001: 60 pcs Vacuum Flask Tumbler 500ml (RF-THERM-500) @ Rs 195 + 18% GST (Total Rs 14086 incl. Rs 280 freight). Need dispatch within 18h (48h SLA). Please confirm availability and ETA.",
    callScript:
      "Hello Meenakshi Nair at Peenya Industrial Supply, this is RestockFlow calling for Yeshwanthpur Hub, Bangalore. We have draft PO-1001 for 60 pcs of Vacuum Flask Tumbler 500ml (RF-THERM-500) at Rs 195 per unit plus 18% GST and Rs 280 shipping, total Rs 14086. Can you confirm stock and delivery within 18 hours?",
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  };

  const baselineOrders: IncomingOrder[] = [
    {
      id: "ord-seed-1",
      externalOrderId: "AMZ-DEMO-901",
      channel: "Amazon",
      skuCode: "RF-USB-C100",
      qty: 12,
      slaHours: 48,
      customerRef: "Demo Data: Bengaluru Prime Batch #901",
      status: "fulfilled",
      createdAt: "2026-12-25T07:15:00.000Z",
      fulfilledAt: "2026-12-25T07:15:05.000Z",
    },
  ];

  const initialAlerts: AlertEvent[] = [
    {
      id: "alt-seed-buy-more",
      type: "BUY_MORE",
      severity: "critical",
      skuCode: "RF-THERM-500",
      poId: initialPo.id,
      title: "BUY MORE: RF-THERM-500 at 0 Stock",
      message:
        "Demo Data: Vacuum Flask Tumbler 500ml (RF-THERM-500) is at 0 stock (reorder point 20). Draft PO-1001 prepared for Peenya Industrial Supply (P1 Red, 18h ETA, 60 pcs).",
      recommendedSupplierId: "sup-peenya",
      acknowledged: false,
      createdAt: SEED_TS,
    },
    {
      id: "alt-seed-grn-hist",
      type: "GRN_RECEIVED",
      severity: "success",
      skuCode: "RF-BAG-TOTE",
      title: "GRN Received: RF-BAG-TOTE (+30 pcs)",
      message:
        "Demo Data: Historical baseline GRN check-in completed at Yeshwanthpur Hub (+30 pcs Heavy Canvas Everyday Tote Bag).",
      acknowledged: true,
      createdAt: "2026-12-25T08:05:00.000Z",
    },
    {
      id: "alt-seed-ord-hist",
      type: "ORDER_FULFILLED",
      severity: "info",
      skuCode: "RF-USB-C100",
      orderId: "ord-seed-1",
      title: "Order Fulfilled: AMZ-DEMO-901",
      message:
        "Demo Data: Baseline Amazon batch order AMZ-DEMO-901 (12 pcs Braided USB-C Fast Cable 1.5m) fulfilled from Yeshwanthpur stock.",
      acknowledged: true,
      createdAt: "2026-12-25T07:15:05.000Z",
    },
  ];

  const initialMessages: SupplierMessage[] = initialPo.whatsappScript
    ? [
        {
          id: "msg-seed-po-1001",
          poId: initialPo.id,
          supplierId: initialPo.supplierId,
          skuCode: initialPo.skuCode,
          sender: "agent",
          channel: "whatsapp",
          text: initialPo.whatsappScript,
          timestamp: SEED_TS,
        },
      ]
    : [];

  const liveSeedNow = new Date();
  const liveSeedIso = liveSeedNow.toISOString();
  const callDueSeed = new Date(
    liveSeedNow.getTime() + 6 * 60 * 60 * 1000
  ).toISOString();

  const initialEscalations: EscalationRun[] = [
    {
      id: "esc-seed-therm-500",
      skuCode: "RF-THERM-500",
      poId: initialPo.id,
      slaHours: 48,
      queueSupplierIds: [
        "sup-peenya",
        "sup-chickpet",
        "sup-majestic",
        "sup-sp-road",
        "sup-kr-market",
        "sup-whitefield",
        "sup-koramangala",
        "sup-ecity",
      ],
      activeTierIndex: 0,
      stage: "TEXT_SENT_WAITING_REPLY",
      textDelayMinutes: 360,
      callTimeoutMinutes: 5,
      fallbackDelayMinutes: 120,
      textSentAt: liveSeedIso,
      nextAction: "AUTO_CALL",
      nextActionAt: callDueSeed,
      events: [
        {
          id: "ev-seed-1",
          at: liveSeedIso,
          tierNumber: 1,
          supplierId: "sup-peenya",
          supplierName: "Peenya Industrial Supply",
          type: "TEXT_SENT",
          detail: "Initial restock text drafted for PO-1001 (60 pcs RF-THERM-500 @ Rs 195).",
        },
        {
          id: "ev-seed-2",
          at: liveSeedIso,
          tierNumber: 1,
          supplierId: "sup-peenya",
          supplierName: "Peenya Industrial Supply",
          type: "CALL_SCHEDULED",
          detail: "Auto-call scheduled in 6h if no supplier reply before P2 failover.",
        },
      ],
      createdAt: liveSeedIso,
      updatedAt: liveSeedIso,
    },
  ];

  return {
    version: 1,
    isDemoData: true,
    settings: structuredClone(DEFAULT_SETTINGS),
    skus: structuredClone(SEED_SKUS),
    suppliers: structuredClone(SEED_SUPPLIERS),
    quotes,
    orders: baselineOrders,
    purchaseOrders: [initialPo],
    messages: initialMessages,
    calls: [],
    alerts: initialAlerts,
    escalations: initialEscalations,
    beforeAfterTimeline: structuredClone(SEED_BEFORE_AFTER_TIMELINE),
    lastUpdatedAt: SEED_TS,
  };
}
