export interface WarehouseLocation {
  name: string; // "Yeshwanthpur Hub, Bangalore"
  area: string; // "Yeshwanthpur"
  lat: number;  // 13.0285
  lng: number;  // 77.5409
}

export interface Sku {
  code: string;
  name: string;
  category: string;
  unit: string;
  stockOnHand: number;
  reorderPoint: number;
  targetStock: number;
  sellingPrice: number; // INR per unit
  channelPrimary: string;
  defaultSlaHours: number;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  phone: string;
  email?: string;
  contactPerson?: string;
  reliabilityPct: number; // 0..100
  specialty: string;
  notes: string;
  isDemoData: boolean;
}

export interface SupplierQuote {
  id: string; // `${skuCode}::${supplierId}`
  skuCode: string;
  supplierId: string;
  inStock: boolean;
  unitCost: number;     // INR before GST
  gstPct: number;       // e.g., 12 or 18
  shippingCost: number; // INR flat per order
  moq: number;          // >= 1
  leadTimeHours: number;
  updatedAt: string;
}

export type PriorityTier = "P1" | "P2" | "P3" | "OOS";
export type PriorityColorHex = "#DC2626" | "#EA580C" | "#2563EB" | "#94A3B8";
export type PriorityColorName = "red" | "amber" | "blue" | "grey";

export interface ScoreBreakdown {
  slaScore: number;            // 0..40
  marginScore: number;         // 0..25
  distanceScore: number;       // 0..20
  reliabilityMoqScore: number; // 0..15
  totalScore: number;          // 0..100
}

export interface RankedSupplier {
  rank: number | null; // 1..N for in-stock, null for OOS
  tier: PriorityTier;
  colorHex: PriorityColorHex;
  colorName: PriorityColorName;
  label: string;
  supplier: Supplier;
  quote: SupplierQuote;
  distanceKm: number;
  estimatedDrivingMins: number;
  requestedQty: number;
  recommendedOrderQty: number; // Math.max(requestedQty, quote.moq)
  moqWasteUnits: number;
  unitLandedCost: number;
  totalLandedCost: number;
  netMarginPct: number;
  lowMarginWarning: boolean;   // netMarginPct < settings.marginWarningPct
  meetsSla: boolean;           // quote.leadTimeHours <= slaHours
  breakdown: ScoreBreakdown;
  reason: string;
}

export interface B2bFallbackLink {
  platform: "IndiaMART" | "Udaan" | "Amazon Business" | "Google Shopping";
  url: string;
  label: string;
}

export type OrderChannel =
  | "Amazon"
  | "Blinkit"
  | "Flipkart"
  | "Shopify"
  | "WhatsApp"
  | "Email"
  | "CSV"
  | "Manual"
  | "Webhook";

export type OrderStatus = "fulfilled" | "blocked_oos" | "waiting_restock";

export interface IncomingOrder {
  id: string;
  externalOrderId: string;
  channel: OrderChannel;
  skuCode: string;
  qty: number;
  slaHours: number;
  customerRef?: string;
  notes?: string;
  status: OrderStatus;
  createdAt: string;
  fulfilledAt?: string;
}

export type PoStatus = "draft" | "approved" | "sent" | "received" | "rejected";

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  skuCode: string;
  supplierId: string;
  qty: number;
  unitCost: number;
  gstPct: number;
  shippingCost: number;
  totalCost: number;
  etaHours: number;
  slaHours: number;
  tierAtCreation: PriorityTier;
  lowMarginWarning: boolean;
  netMarginPct: number;
  status: PoStatus;
  triggerReason: string;
  negotiatedNote?: string;
  whatsappScript?: string;
  callScript?: string;
  createdAt: string;
  updatedAt: string;
  receivedAt?: string;
}

export interface SupplierMessage {
  id: string;
  poId?: string;
  supplierId: string;
  skuCode: string;
  sender: "agent" | "supplier" | "system";
  channel: "chat" | "voice_sim" | "whatsapp" | "voice_live";
  text: string;
  mode?: "gemini" | "fallback";
  timestamp: string;
}

export interface CallExtraction {
  confirmed: boolean;
  unitPrice?: number;
  qty?: number;
  etaHours?: number;
  summary: string;
}

export interface CallRecord {
  id: string;
  poId?: string;
  supplierId: string;
  skuCode: string;
  provider: "simulator" | "callkaro" | "bolna" | "retell" | "webhook";
  status: "completed" | "dispatched" | "failed";
  phone: string;
  durationSeconds: number;
  transcript: Array<{ speaker: "agent" | "supplier"; text: string; timestamp: string }>;
  extraction?: CallExtraction;
  externalCallId?: string;
  createdAt: string;
}

export type AlertSeverity = "critical" | "warning" | "info" | "success";
export type AlertType =
  | "BUY_MORE"
  | "PAUSE_CHANNEL"
  | "SUPPLIER_FAILOVER"
  | "PO_APPROVED"
  | "GRN_RECEIVED"
  | "ORDER_FULFILLED"
  | "ORDER_UNBLOCKED"
  | "VOICE_CONFIRMED"
  | "LOW_MARGIN";

export interface AlertEvent {
  id: string;
  type: AlertType;
  severity: AlertSeverity;
  skuCode?: string;
  poId?: string;
  orderId?: string;
  title: string;
  message: string;
  recommendedSupplierId?: string;
  b2bFallbacks?: B2bFallbackLink[];
  acknowledged: boolean;
  createdAt: string;
}

export type EscalationStage =
  | "TEXT_SENT_WAITING_REPLY"
  | "CALL_TRIGGERED"
  | "CONFIRMED"
  | "EXHAUSTED";

export interface EscalationEvent {
  id: string;
  at: string;
  tierNumber: number;
  supplierId: string;
  supplierName: string;
  type:
    | "TEXT_SENT"
    | "CALL_SCHEDULED"
    | "CALL_TRIGGERED"
    | "CALL_FAILED"
    | "SUPPLIER_CONFIRMED"
    | "NO_ANSWER_ESCALATED"
    | "SUPPLIER_REJECTED"
    | "EXHAUSTED";
  detail: string;
}

export interface EscalationRun {
  id: string;
  skuCode: string;
  poId?: string;
  slaHours: number;
  queueSupplierIds: string[];
  activeTierIndex: number;
  stage: EscalationStage;
  textDelayMinutes: number;
  callTimeoutMinutes: number;
  fallbackDelayMinutes: number;
  textSentAt: string;
  nextAction: "AUTO_CALL" | "ESCALATE_NEXT" | null;
  nextActionAt?: string;
  lastCallId?: string;
  lastCallProvider?: string;
  events: EscalationEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  warehouse: WarehouseLocation;
  marginWarningPct: number;        // 15
  urgentSlaThresholdHours: number; // 6
  defaultSlaHours: number;         // 48
  textWaitHours?: number;          // 6h wait after text before P1 auto-call
  fallbackWaitHours?: number;      // 2h wait after P2/P3 text before auto-call
  callTimeoutMinutes?: number;     // 5m wait after dialing before cascading
}

export interface BeforeAfterStep {
  step: string;
  beforeManual: string;
  afterRestockFlow: string;
  timeSaved: string;
}

export interface AppState {
  version: number;
  isDemoData: boolean;
  settings: AppSettings;
  skus: Sku[];
  suppliers: Supplier[];
  quotes: SupplierQuote[];
  orders: IncomingOrder[];
  purchaseOrders: PurchaseOrder[];
  messages: SupplierMessage[];
  calls: CallRecord[];
  alerts: AlertEvent[];
  escalations: EscalationRun[];
  beforeAfterTimeline: BeforeAfterStep[];
  lastUpdatedAt: string;
}

export interface IntegrationStatus {
  aiMode: "gemini" | "fallback";
  mapProvider: "osm-leaflet-free";
  voiceMode: "simulator" | "callkaro" | "bolna" | "retell" | "webhook";
  telegramEnabled: boolean;
  discordEnabled: boolean;
}

export interface KpiSummary {
  totalSkus: number;
  oosSkusCount: number;
  lowStockSkusCount: number;
  activeBuyMoreAlerts: number;
  blockedOrdersCount: number;
  openPosCount: number;
  pendingGrnValueInr: number;
}
