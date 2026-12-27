"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ExternalLink,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PackageCheck,
  Phone,
  PhoneCall,
  PhoneOff,
  Printer,
  RotateCcw,
  Save,
  Send,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  AppState,
  CallExtraction,
  IntegrationStatus,
  KpiSummary,
  PurchaseOrder,
} from "../types/domain";
import { buildWhatsAppLink } from "../lib/notify";

interface OutreachPosViewProps {
  state: AppState;
  integrationStatus: IntegrationStatus;
  focusedSupplierId: string;
  focusedSkuCode: string;
  focusedPoId: string | null;
  busyAction: string | null;
  onChangeFocus: (opts: {
    supplierId?: string;
    skuCode?: string;
    poId?: string | null;
  }) => void;
  onSaveSupplierPhone: (supplierId: string, phone: string) => Promise<void>;
  onPoAction: (
    poId: string,
    payload:
      | { action: "approve"; sendNow?: boolean }
      | { action: "switch-supplier"; supplierId: string }
      | {
          action: "update-terms";
          qty?: number;
          unitCost?: number;
          etaHours?: number;
          negotiatedNote?: string;
        }
      | { action: "reject"; reason?: string }
      | { action: "receive" }
  ) => Promise<{ unblockedCount?: number; unblockedIds?: string[] }>;
  onStateRefresh: (nextState: AppState, nextKpis?: KpiSummary) => void;
}

interface TranscriptLine {
  speaker: "agent" | "supplier";
  text: string;
  timestamp: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult:
    | ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function formatInr(val: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(val);
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatTs(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function extractCallTermsFromTranscript(
  lines: TranscriptLine[],
  defaultPrice: number,
  defaultQty: number,
  defaultEta: number
): CallExtraction {
  const supplierTurns = lines
    .filter((l) => l.speaker === "supplier")
    .map((l) => l.text.trim())
    .filter(Boolean);

  if (supplierTurns.length === 0) {
    return {
      confirmed: false,
      summary: "No supplier response recorded yet.",
    };
  }

  // Decide confirmation vs rejection from the LATEST supplier turn so recovery works
  const latestTurn = supplierTurns[supplierTurns.length - 1];
  const latestLower = latestTurn.toLowerCase();
  const rejected =
    /\b(out of stock|no stock|unavailable|cannot|can't|dry|not available|unable|sold out)\b/.test(
      latestLower
    ) || (/\bno\b/.test(latestLower) && !/\bno problem\b/.test(latestLower));

  const confirmed =
    !rejected &&
    /\b(yes|confirm|confirmed|ready|available|can do|ok|okay|done|dispatch|will send|sure|fine)\b/.test(
      latestLower
    );

  const searchTerms = (text: string) => {
    const priceMatch =
      /(?:rs\.?|inr|₹|@|rate|price)\s*(\d+(?:\.\d{1,2})?)/i.exec(text) ??
      /(\d+(?:\.\d{1,2})?)\s*(?:rs|inr|per unit|\/unit)/i.exec(text);
    const qtyMatch = /(\d+)\s*(?:pcs|pieces|units|sets|nos|qty)/i.exec(text);
    const etaMatch = /(\d+)\s*(?:h|hr|hrs|hour|hours)\b/i.exec(text);

    return {
      unitPrice:
        priceMatch && Number.isFinite(Number(priceMatch[1])) && Number(priceMatch[1]) > 0
          ? Number(priceMatch[1])
          : undefined,
      qty:
        qtyMatch && Number.isFinite(Number(qtyMatch[1])) && Number(qtyMatch[1]) >= 1
          ? Math.round(Number(qtyMatch[1]))
          : undefined,
      etaHours:
        etaMatch && Number.isFinite(Number(etaMatch[1])) && Number(etaMatch[1]) >= 1
          ? Math.round(Number(etaMatch[1]))
          : undefined,
    };
  };

  // Search newest supplier turns first so latest negotiated price/qty/ETA wins
  let unitPrice: number | undefined;
  let qty: number | undefined;
  let etaHours: number | undefined;
  for (let i = supplierTurns.length - 1; i >= 0; i -= 1) {
    const found = searchTerms(supplierTurns[i]);
    if (unitPrice === undefined && found.unitPrice !== undefined)
      unitPrice = found.unitPrice;
    if (qty === undefined && found.qty !== undefined) qty = found.qty;
    if (etaHours === undefined && found.etaHours !== undefined)
      etaHours = found.etaHours;
  }

  const finalPrice = unitPrice ?? defaultPrice;
  const finalQty = qty ?? defaultQty;
  const finalEta = etaHours ?? defaultEta;

  return {
    confirmed,
    unitPrice: confirmed ? finalPrice : undefined,
    qty: confirmed ? finalQty : undefined,
    etaHours: confirmed ? finalEta : undefined,
    summary: rejected
      ? `Supplier unavailable: "${latestTurn}"`
      : confirmed
      ? `Confirmed ${finalQty} units @ ₹${finalPrice}, ${finalEta}h ETA.`
      : `Unclear reply: "${latestTurn}" — confirm before approving PO.`,
  };
}

const CHAT_QUICK_PROMPTS = [
  "Can you confirm stock availability right now?",
  "Can you confirm exact pickup ETA?",
  "Best wholesale rate excl. GST for this qty?",
  "Can you do a 4% discount for immediate PO?",
  "Urgent: can you dispatch via Porter in 2 hrs?",
  "Can you send partial qty today?",
];

export default function OutreachPosView({
  state,
  integrationStatus,
  focusedSupplierId,
  focusedSkuCode,
  focusedPoId,
  busyAction,
  onChangeFocus,
  onSaveSupplierPhone,
  onPoAction,
  onStateRefresh,
}: OutreachPosViewProps) {
  const supplier =
    state.suppliers.find((s) => s.id === focusedSupplierId) ??
    state.suppliers[0];
  const sku =
    state.skus.find((s) => s.code === focusedSkuCode) ?? state.skus[0];
  // Only link a PO that actually matches BOTH the selected SKU and supplier (prevents mismatched phone/script)
  const activePo =
    (focusedPoId
      ? state.purchaseOrders.find(
          (p) =>
            p.id === focusedPoId &&
            p.skuCode === sku?.code &&
            p.supplierId === supplier?.id
        )
      : undefined) ??
    state.purchaseOrders.find(
      (p) =>
        p.skuCode === sku?.code &&
        p.supplierId === supplier?.id &&
        p.status !== "rejected"
    );

  const quote = state.quotes.find(
    (q) => q.skuCode === sku?.code && q.supplierId === supplier?.id
  );

  // Clean pane switch: Chat vs Voice Call
  const [channelMode, setChannelMode] = useState<"chat" | "voice">("chat");

  // Phone editor
  const [phoneDrafts, setPhoneDrafts] = useState<Record<string, string>>({});
  const [phoneSavedId, setPhoneSavedId] = useState<string | null>(null);

  // Chat state
  const [chatInput, setChatInput] = useState("");
  const [chatApplyToPo, setChatApplyToPo] = useState(true);
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatMode, setChatMode] = useState<"gemini" | "fallback">(
    integrationStatus.aiMode
  );
  const [lastChatExtraction, setLastChatExtraction] =
    useState<CallExtraction | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Voice Simulator state
  const [callActive, setCallActive] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [callTranscript, setCallTranscript] = useState<TranscriptLine[]>([]);
  const [supplierReplyInput, setSupplierReplyInput] = useState("");
  const [micListening, setMicListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<{
    kind: "info" | "error" | "success";
    text: string;
  } | null>(null);
  const [savingCall, setSavingCall] = useState(false);
  const [triggeringLiveCall, setTriggeringLiveCall] = useState(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const callScrollRef = useRef<HTMLDivElement | null>(null);
  const speakTimerRef = useRef<number | null>(null);
  const speakSafetyRef = useRef<number | null>(null);

  // PO & Audit state
  const [poQtyDrafts, setPoQtyDrafts] = useState<Record<string, string>>({});
  const [grnBanner, setGrnBanner] = useState<string | null>(null);
  const [printablePoId, setPrintablePoId] = useState<string | null>(null);
  const [auditTab, setAuditTab] = useState<"alerts" | "calls">("alerts");

  // Reset transient chat/call state cleanly via event handler instead of effect
  const resetTransientForFocus = () => {
    setLastChatExtraction(null);
    setChatError(null);
    setVoiceNotice(null);
    if (!callActive) {
      setCallTranscript([]);
      setCallSeconds(0);
    }
  };

  const threadMessages = useMemo(() => {
    if (!supplier) return [];
    return state.messages.filter(
      (m) => m.supplierId === supplier.id && (!sku || m.skuCode === sku.code)
    );
  }, [state.messages, supplier, sku]);

  // Auto-scroll chat & voice transcript
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [threadMessages.length, chatSending]);

  useEffect(() => {
    if (callScrollRef.current) {
      callScrollRef.current.scrollTop = callScrollRef.current.scrollHeight;
    }
  }, [callTranscript.length]);

  // Call timer
  useEffect(() => {
    if (!callActive) return;
    const timer = setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [callActive]);

  // Close printable PO on Escape
  useEffect(() => {
    if (!printablePoId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPrintablePoId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [printablePoId]);

  // Preload browser speech voices & clean up audio/mic on unmount
  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
      const handleVoices = () => window.speechSynthesis.getVoices();
      window.speechSynthesis.addEventListener?.("voiceschanged", handleVoices);
      return () => {
        window.speechSynthesis.removeEventListener?.(
          "voiceschanged",
          handleVoices
        );
        if (speakTimerRef.current) window.clearTimeout(speakTimerRef.current);
        if (speakSafetyRef.current) window.clearTimeout(speakSafetyRef.current);
        window.speechSynthesis.cancel();
        if (recognitionRef.current) {
          try {
            recognitionRef.current.stop();
          } catch {
            // ignore
          }
        }
      };
    }
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const defaultScript = useMemo(() => {
    if (!supplier || !sku) return "";
    const contact = supplier.contactPerson || supplier.name;
    if (activePo) {
      return `Hi ${contact}, calling from RestockFlow for Yeshwanthpur Hub. For ${activePo.poNumber}, we need ${activePo.qty} ${sku.unit} of ${sku.name} at Rs ${activePo.unitCost}, total Rs ${Math.round(activePo.totalCost)} with GST. Can you dispatch in ${activePo.etaHours} hours?`;
    }
    const qty = Math.max(1, sku.targetStock - sku.stockOnHand);
    const price = quote?.unitCost ?? Math.round(sku.sellingPrice * 0.5);
    const eta = quote?.leadTimeHours ?? 4;
    return `Hi ${contact}, calling from RestockFlow for Yeshwanthpur Hub. We need ${qty} ${sku.unit} of ${sku.name} around Rs ${price} per unit. Can you confirm stock and ${eta}-hour dispatch?`;
  }, [activePo, supplier, sku, quote]);

  const liveExtraction = useMemo(() => {
    return extractCallTermsFromTranscript(
      callTranscript,
      activePo?.unitCost ?? quote?.unitCost ?? 250,
      activePo?.qty ??
        (sku ? Math.max(1, sku.targetStock - sku.stockOnHand) : 25),
      activePo?.etaHours ?? quote?.leadTimeHours ?? 4
    );
  }, [callTranscript, activePo, quote, sku]);

  if (!supplier || !sku) return null;

  const phoneVal = phoneDrafts[supplier.id] ?? supplier.phone;
  const isPhoneDirty =
    phoneDrafts[supplier.id] !== undefined &&
    phoneDrafts[supplier.id].trim() !== supplier.phone;

  const handleSavePhone = async () => {
    const trimmed = phoneVal.trim();
    if (!trimmed) return;
    await onSaveSupplierPhone(supplier.id, trimmed);
    setPhoneDrafts((prev) => {
      const next = { ...prev };
      delete next[supplier.id];
      return next;
    });
    setPhoneSavedId(supplier.id);
    setTimeout(() => {
      setPhoneSavedId((prev) => (prev === supplier.id ? null : prev));
    }, 2000);
  };

  const sendChatText = async (text: string) => {
    const clean = text.trim();
    if (!clean || chatSending) return;
    setChatSending(true);
    setChatError(null);
    setChatInput("");
    try {
      const res = await fetch("/api/outreach/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: supplier.id,
          skuCode: sku.code,
          poId: activePo?.id,
          message: clean,
          slaHours: activePo?.slaHours ?? sku.defaultSlaHours,
          applyExtractionToPo: chatApplyToPo && Boolean(activePo),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send message");
      setChatMode(data.mode);
      setLastChatExtraction(data.extraction);
      onStateRefresh(data.state, data.kpis);
    } catch (err) {
      setChatInput(clean);
      setChatError(
        err instanceof Error ? err.message : "Could not send chat message."
      );
    } finally {
      setChatSending(false);
    }
  };

  const clearSpeakTimers = () => {
    if (speakTimerRef.current) {
      window.clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    if (speakSafetyRef.current) {
      window.clearTimeout(speakSafetyRef.current);
      speakSafetyRef.current = null;
    }
  };

  const stopSpeaking = () => {
    if (typeof window !== "undefined") {
      clearSpeakTimers();
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    }
    setIsSpeaking(false);
  };

  const speakText = (text: string) => {
    if (muted || typeof window === "undefined") return;
    if (!("speechSynthesis" in window)) {
      setVoiceNotice({
        kind: "info",
        text: "Your browser doesn't support Speech Synthesis — transcript is still live below.",
      });
      return;
    }

    clearSpeakTimers();
    const synth = window.speechSynthesis;
    try {
      synth.cancel();
      if (synth.paused) synth.resume();
    } catch {
      // ignore
    }

    // Small delay after cancel() avoids Chrome silently dropping the utterance & onend
    speakTimerRef.current = window.setTimeout(() => {
      try {
        const voices = synth.getVoices();
        const preferred =
          voices.find((v) => v.lang.toLowerCase() === "en-in") ??
          voices.find((v) => v.lang.toLowerCase().startsWith("en")) ??
          voices[0];

        const utter = new SpeechSynthesisUtterance(text);
        if (preferred) utter.voice = preferred;
        utter.lang = preferred?.lang || "en-IN";
        utter.rate = 1.02;
        utter.pitch = 1.0;

        utter.onstart = () => setIsSpeaking(true);
        utter.onend = () => {
          clearSpeakTimers();
          setIsSpeaking(false);
        };
        utter.onerror = () => {
          clearSpeakTimers();
          setIsSpeaking(false);
        };

        // Safety net: clear "Speaking…" even if Chrome never fires onend
        const estMs = Math.min(14000, Math.max(3500, text.split(/\s+/).length * 460));
        speakSafetyRef.current = window.setTimeout(() => {
          setIsSpeaking(false);
        }, estMs);

        setIsSpeaking(true);
        synth.speak(utter);
        if (synth.paused) synth.resume();
      } catch {
        clearSpeakTimers();
        setIsSpeaking(false);
      }
    }, 60);
  };

  const handleStartVoiceSimulator = () => {
    const nowIso = new Date().toISOString();
    setCallActive(true);
    setCallSeconds(0);
    setVoiceNotice({
      kind: "info",
      text: "Browser simulator running — use your mic, click a reply below, or type as the supplier.",
    });
    setCallTranscript([
      {
        speaker: "agent",
        text: defaultScript,
        timestamp: nowIso,
      },
    ]);
    speakText(defaultScript);
  };

  const handleAddSupplierReply = (replyText: string) => {
    const clean = replyText.trim();
    if (!clean) return;
    const nowIso = new Date().toISOString();

    const withSupplier: TranscriptLine[] = [
      ...callTranscript,
      { speaker: "supplier", text: clean, timestamp: nowIso },
    ];

    const extracted = extractCallTermsFromTranscript(
      withSupplier,
      activePo?.unitCost ?? quote?.unitCost ?? 250,
      activePo?.qty ?? Math.max(1, sku.targetStock - sku.stockOnHand),
      activePo?.etaHours ?? quote?.leadTimeHours ?? 4
    );

    // Two-way AI follow-up response spoken aloud
    const followUp = extracted.confirmed
      ? `Got it, thank you. Confirming ${extracted.qty} ${sku.unit} of ${sku.code} at Rs ${extracted.unitPrice} per unit for ${extracted.etaHours}-hour dispatch to Yeshwanthpur Hub. Sending the PO on WhatsApp now.`
      : /\b(out of stock|no stock|unavailable|cannot|can't|dry|sold out)\b/i.test(
          clean
        )
      ? `Understood, thanks for letting us know right away. I will switch this PO to our backup Bangalore hub now.`
      : `Thanks. Could you please confirm exact quantity, rate per unit, and whether you can dispatch within ${
          activePo?.slaHours ?? quote?.leadTimeHours ?? 4
        } hours?`;

    setCallTranscript([
      ...withSupplier,
      { speaker: "agent", text: followUp, timestamp: new Date().toISOString() },
    ]);
    setSupplierReplyInput("");
    speakText(followUp);
  };

  const handleToggleMic = () => {
    if (typeof window === "undefined") return;
    if (micListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setMicListening(false);
      return;
    }

    // Cancel TTS first so laptop mic never captures AI's own voice
    stopSpeaking();

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceNotice({
        kind: "error",
        text: "Mic recognition isn't supported in this browser — use Chrome/Edge, or tap a reply below.",
      });
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = "en-IN";
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          handleAddSupplierReply(transcript);
        }
      };
      rec.onerror = (ev) => {
        setMicListening(false);
        setVoiceNotice({
          kind: "error",
          text:
            ev.error === "not-allowed"
              ? "Microphone permission denied — allow mic access or tap a quick reply below."
              : "Could not hear audio clearly — try again or type a reply.",
        });
      };
      rec.onend = () => {
        setMicListening(false);
      };
      recognitionRef.current = rec;
      setMicListening(true);
      rec.start();
    } catch {
      setMicListening(false);
      setVoiceNotice({
        kind: "error",
        text: "Unable to start microphone — use quick replies or text input.",
      });
    }
  };

  const handleEndAndSaveCall = async () => {
    stopSpeaking();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setMicListening(false);
    setCallActive(false);
    setSavingCall(true);

    try {
      const res = await fetch("/api/outreach/voice-call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-simulator",
          supplierId: supplier.id,
          skuCode: sku.code,
          poId: activePo?.id,
          phoneOverride: phoneVal.trim(),
          durationSeconds: Math.max(1, callSeconds),
          transcript: callTranscript,
          extraction: liveExtraction,
          applyToPo: Boolean(activePo && liveExtraction.confirmed),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save call");
      onStateRefresh(data.state, data.kpis);
      setVoiceNotice({
        kind: liveExtraction.confirmed ? "success" : "info",
        text: `Call logged (${formatTimer(Math.max(1, callSeconds))}) — ${
          liveExtraction.summary
        }`,
      });
    } catch (err) {
      setVoiceNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Error saving call",
      });
    } finally {
      setSavingCall(false);
    }
  };

  const handleTriggerProductionVoice = async () => {
    setTriggeringLiveCall(true);
    setVoiceNotice(null);
    try {
      const res = await fetch("/api/outreach/voice-call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "trigger",
          supplierId: supplier.id,
          skuCode: sku.code,
          poId: activePo?.id,
          phoneOverride: phoneVal.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Voice dispatch failed");
      if (data.state) onStateRefresh(data.state, data.kpis);
      setVoiceNotice({
        kind: data.dispatched ? "success" : "error",
        text: data.dispatched
          ? data.message
          : data.mode === "simulator"
          ? `No live calling key in .env.local yet — add VOICE_PROVIDER (callkaro, bolna, retell, or webhook) to ring ${phoneVal}. Use the browser simulator right now.`
          : data.message,
      });
    } catch (err) {
      setVoiceNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Voice dispatch failed",
      });
    } finally {
      setTriggeringLiveCall(false);
    }
  };

  const handleGrnReceive = async (po: PurchaseOrder) => {
    setGrnBanner(null);
    const res = await onPoAction(po.id, { action: "receive" });
    if (res.unblockedCount && res.unblockedCount > 0) {
      setGrnBanner(
        `${po.poNumber} received (+${po.qty} units) — unblocked ${res.unblockedIds?.join(", ")}.`
      );
    } else {
      setGrnBanner(`${po.poNumber} received (+${po.qty} units added to stock).`);
    }
  };

  const printablePo = printablePoId
    ? state.purchaseOrders.find((p) => p.id === printablePoId) ?? null
    : null;
  const printableSku = printablePo
    ? state.skus.find((s) => s.code === printablePo.skuCode) ?? null
    : null;
  const printableSupplier = printablePo
    ? state.suppliers.find((s) => s.id === printablePo.supplierId) ?? null
    : null;

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-[-0.03em] text-[#1C1C1A]">
            Outreach &amp; Purchase Orders
          </h1>
          <p className="mt-1 text-sm text-[#6B6B66]">
            Message or call suppliers, approve restock POs, and receive stock (GRN) to unblock waiting orders.
          </p>
        </div>

        {grnBanner && (
          <div className="flex items-center justify-between rounded-full border border-[#1C1C1A] bg-[#C4F041] px-4 py-2.5 text-xs font-medium text-[#1C1C1A]">
            <span className="flex items-center gap-2">
              <PackageCheck className="h-4 w-4" />
              {grnBanner}
            </span>
            <button type="button" onClick={() => setGrnBanner(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Balanced 2-Column Workspace: Left = Outreach, Right = PO Queue */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* LEFT: Supplier Outreach (Segmented Chat | Voice Call) */}
          <section className="flex flex-col overflow-hidden rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] lg:col-span-6">
            {/* Supplier / SKU / Phone Controls */}
            <div className="space-y-3 border-b border-[#E2E2E2] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex rounded-xl border border-[#E2E2E2] bg-[#E8E8E3] p-0.5">
                  <button
                    type="button"
                    onClick={() => setChannelMode("chat")}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                      channelMode === "chat"
                        ? "bg-white text-[#1C1C1A] shadow-xs"
                        : "text-[#6B6B66] hover:text-[#1C1C1A]"
                    }`}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Message
                  </button>
                  <button
                    type="button"
                    onClick={() => setChannelMode("voice")}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                      channelMode === "voice"
                        ? "bg-white text-[#1C1C1A] shadow-xs"
                        : "text-[#6B6B66] hover:text-[#1C1C1A]"
                    }`}
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    Voice call
                  </button>
                </div>

                <a
                  href={buildWhatsAppLink(
                    phoneVal,
                    activePo?.whatsappScript ?? defaultScript
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0F6E57] hover:underline"
                >
                  Open WhatsApp
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  aria-label="Supplier"
                  value={supplier.id}
                  onChange={(e) => {
                    resetTransientForFocus();
                    onChangeFocus({ supplierId: e.target.value, poId: null });
                  }}
                  className="rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2.5 py-1.5 text-xs font-medium text-[#1C1C1A]"
                >
                  {state.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="SKU"
                  value={sku.code}
                  onChange={(e) => {
                    resetTransientForFocus();
                    onChangeFocus({ skuCode: e.target.value, poId: null });
                  }}
                  className="rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2.5 py-1.5 text-xs font-medium text-[#1C1C1A]"
                >
                  {state.skus.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} · {s.name}
                    </option>
                  ))}
                </select>

                <div className="flex gap-1">
                  <input
                    type="text"
                    aria-label="Supplier phone"
                    value={phoneVal}
                    onChange={(e) =>
                      setPhoneDrafts((prev) => ({
                        ...prev,
                        [supplier.id]: e.target.value,
                      }))
                    }
                    className="min-w-0 flex-1 rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2.5 py-1.5 text-xs font-medium text-[#1C1C1A] tabular-nums"
                  />
                  <button
                    type="button"
                    aria-label="Save phone"
                    disabled={
                      busyAction !== null ||
                      (!isPhoneDirty && phoneSavedId !== supplier.id)
                    }
                    onClick={handleSavePhone}
                    className="inline-flex items-center justify-center rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2 text-[#1C1C1A] hover:bg-[#E8E8E3] disabled:opacity-40"
                  >
                    {phoneSavedId === supplier.id ? (
                      <Check className="h-3.5 w-3.5 text-[#0F6E57]" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B6B66] tabular-nums">
                <span>
                  {quote?.inStock
                    ? `₹${quote.unitCost} + ${quote.gstPct}% GST · MOQ ${quote.moq} · ${quote.leadTimeHours}h ETA`
                    : "Currently out of stock"}
                </span>
                {activePo && (
                  <>
                    <span>·</span>
                    <span className="font-medium text-[#1C1C1A]">
                      {activePo.poNumber} ({activePo.qty} {sku.unit} @ ₹
                      {activePo.unitCost})
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* MESSAGE MODE */}
            {channelMode === "chat" ? (
              <div className="flex flex-1 flex-col">
                <div
                  ref={chatScrollRef}
                  className="h-[310px] space-y-3 overflow-y-auto bg-[#F6F6F4] p-4"
                >
                  {threadMessages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center text-center">
                      <MessageSquare className="h-5 w-5 text-[#73736E]" />
                      <p className="mt-2 text-xs font-medium text-[#1C1C1A]">
                        Start negotiating with {supplier.name}
                      </p>
                      <p className="mt-1 text-xs text-[#6B6B66]">
                        Pick a quick prompt below or type your own message.
                      </p>
                    </div>
                  ) : (
                    threadMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          msg.sender === "agent"
                            ? "items-end"
                            : msg.sender === "system"
                            ? "items-center"
                            : "items-start"
                        }`}
                      >
                        {msg.sender === "system" ? (
                          <div className="rounded-full bg-[#E2E2E2]/70 px-3 py-1 text-[11px] text-[#6B6B66]">
                            {msg.text}
                          </div>
                        ) : (
                          <div
                            className={`max-w-[85%] rounded-full px-3.5 py-2 text-[13px] leading-relaxed ${
                              msg.sender === "agent"
                                ? "rounded-xl bg-[#1C1C1A] text-white"
                                : "rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] text-[#1C1C1A]"
                            }`}
                          >
                            {msg.text}
                          </div>
                        )}
                        {msg.sender !== "system" && (
                          <span className="mt-1 text-[10px] text-[#73736E] tabular-nums">
                            {msg.sender === "agent"
                              ? msg.channel === "whatsapp"
                                ? "Auto-drafted · WhatsApp"
                                : "You"
                              : supplier.contactPerson || supplier.name}{" "}
                            · {formatTs(msg.timestamp)}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                  {chatSending && (
                    <div className="flex items-start">
                      <div className="rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-3.5 py-2 text-xs text-[#6B6B66]">
                        Typing reply…
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 border-t border-[#E2E2E2] p-4">
                  {lastChatExtraction && (
                    <div className="rounded-full border border-[#E2E2E2] bg-[#F6F6F4] px-3 py-2 text-xs text-[#1C1C1A] tabular-nums">
                      <span
                        className={`mr-2 inline-block h-2 w-2 rounded-full ${
                          lastChatExtraction.confirmed
                            ? "bg-[#0F6E57]"
                            : "bg-[#D97706]"
                        }`}
                      />
                      {lastChatExtraction.summary}
                    </div>
                  )}

                  {chatError && (
                    <div className="rounded-full border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                      {chatError}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {CHAT_QUICK_PROMPTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={chatSending}
                        onClick={() => sendChatText(q)}
                        className="rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2.5 py-1 text-[11px] text-[#1C1C1A] hover:bg-[#E8E8E3] disabled:opacity-50"
                      >
                        {q}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendChatText(chatInput);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={`Message ${supplier.name}…`}
                      className="min-w-0 flex-1 rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-3 py-2 text-[13px] text-[#1C1C1A] placeholder:text-[#73736E]"
                    />
                    <button
                      type="submit"
                      disabled={chatSending || !chatInput.trim()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1C1A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0F6E57] disabled:opacity-40"
                    >
                      {chatSending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Send
                    </button>
                  </form>

                  <div className="flex items-center justify-between text-[11px] text-[#6B6B66]">
                    {activePo ? (
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={chatApplyToPo}
                          onChange={(e) => setChatApplyToPo(e.target.checked)}
                          className="rounded border-[#C5C5C5]"
                        />
                        Auto-update {activePo.poNumber} when confirmed
                      </label>
                    ) : (
                      <span />
                    )}
                    <span>
                      {chatMode === "gemini" ? "Gemini live" : "Local simulator"}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              /* VOICE CALL MODE (Real 2-way browser speech simulator + outbound hook) */
              <div className="flex flex-1 flex-col">
                <div className="flex items-center justify-between bg-[#1C1C1A] px-4 py-3 text-white">
                  <div className="flex items-center gap-3">
                    <div className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
                      {callActive && isSpeaking && (
                        <span className="rf-voice-pulse absolute inset-0 rounded-full bg-white/30" />
                      )}
                      <PhoneCall className="relative h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-[13px] font-semibold">
                        {supplier.contactPerson || supplier.name}
                      </div>
                      <div className="text-[11px] text-white/70 tabular-nums">
                        {phoneVal} ·{" "}
                        {callActive
                          ? isSpeaking
                            ? "Speaking…"
                            : micListening
                            ? "Listening…"
                            : `Connected ${formatTimer(callSeconds)}`
                          : "Ready to simulate"}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={muted ? "Unmute voice" : "Mute voice"}
                      onClick={() => {
                        if (!muted) stopSpeaking();
                        setMuted((m) => !m);
                      }}
                      className="rounded-xl p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
                    >
                      {muted ? (
                        <VolumeX className="h-4 w-4" />
                      ) : (
                        <Volume2 className="h-4 w-4" />
                      )}
                    </button>
                    {!callActive && (
                      <button
                        type="button"
                        aria-label="Replay script"
                        onClick={() => speakText(defaultScript)}
                        className="rounded-xl p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Transcript */}
                <div
                  ref={callScrollRef}
                  className="h-[220px] space-y-2.5 overflow-y-auto bg-[#F6F6F4] p-4"
                >
                  {callTranscript.length === 0 ? (
                    <div className="text-xs leading-relaxed text-[#6B6B66]">
                      <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#1C1C1A]">
                        Agent introduction &amp; order brief
                      </div>
                      <p className="mt-1.5 text-[#1C1C1A]">
                        “{defaultScript}”
                      </p>
                      <p className="mt-2 font-mono text-[10px] text-[#6B6B66]">
                        On a real CallKaro call, the agent introduces itself and states this exact SKU, qty, rate, and ETA before asking questions.
                      </p>
                    </div>
                  ) : (
                    callTranscript.map((line, idx) => (
                      <div key={idx} className="text-[13px] leading-relaxed">
                        <span
                          className={`mr-1.5 text-xs font-semibold ${
                            line.speaker === "agent"
                              ? "text-[#1C1C1A]"
                              : "text-[#0F6E57]"
                          }`}
                        >
                          {line.speaker === "agent" ? "AI Agent:" : "Supplier:"}
                        </span>
                        <span className="text-[#1C1C1A]">{line.text}</span>
                      </div>
                    ))
                  )}
                </div>

                {/* Controls */}
                <div className="space-y-3 border-t border-[#E2E2E2] p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {integrationStatus.voiceMode !== "simulator" && (
                      <button
                        type="button"
                        disabled={triggeringLiveCall}
                        onClick={handleTriggerProductionVoice}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1C1A] px-4 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#F6F6F4] transition-colors hover:bg-[#0F6E57] disabled:opacity-50"
                      >
                        {triggeringLiveCall ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <PhoneCall className="h-3.5 w-3.5" />
                        )}
                        Call {phoneVal} ({integrationStatus.voiceMode})
                      </button>
                    )}

                    {!callActive ? (
                      <button
                        type="button"
                        disabled={savingCall}
                        onClick={handleStartVoiceSimulator}
                        className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                          integrationStatus.voiceMode !== "simulator"
                            ? "border border-[#1C1C1A] bg-white text-[#1C1C1A] hover:bg-[#E8E8E3]"
                            : "bg-[#DC2626] text-white hover:bg-[#B91C1C]"
                        }`}
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        Start voice call demo
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleToggleMic}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium ${
                            micListening
                              ? "border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]"
                              : "border-[#1C1C1A] bg-white text-[#1C1C1A] hover:bg-[#E8E8E3]"
                          }`}
                        >
                          {micListening ? (
                            <>
                              <MicOff className="h-3.5 w-3.5" />
                              Stop mic
                            </>
                          ) : (
                            <>
                              <Mic className="h-3.5 w-3.5" />
                              Speak reply
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={savingCall}
                          onClick={handleEndAndSaveCall}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1C1A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0F6E57] disabled:opacity-50"
                        >
                          {savingCall ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <PhoneOff className="h-3.5 w-3.5" />
                          )}
                          End &amp; save
                        </button>
                      </>
                    )}
                  </div>

                  {/* Simulated supplier replies */}
                  {callActive && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          `Yes, confirmed ${activePo?.qty ?? 50} pcs at Rs ${quote?.unitCost ?? 305} in 2 hrs`,
                          "Confirmed, ready for pickup in 2 hours",
                          "Sorry, out of stock today",
                        ].map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => handleAddSupplierReply(chip)}
                            className="rounded-full border border-[#E2E2E2] bg-[#F6F6F4] px-2.5 py-1 text-[11px] text-[#1C1C1A] hover:bg-[#E8E8E3]"
                          >
                            “{chip}”
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={supplierReplyInput}
                          onChange={(e) => setSupplierReplyInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddSupplierReply(supplierReplyInput);
                            }
                          }}
                          placeholder="Or type what the supplier says…"
                          className="min-w-0 flex-1 rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={!supplierReplyInput.trim()}
                          onClick={() =>
                            handleAddSupplierReply(supplierReplyInput)
                          }
                          className="rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-3 py-1.5 text-xs font-medium text-[#1C1C1A] hover:bg-[#E8E8E3] disabled:opacity-40"
                        >
                          Reply
                        </button>
                      </div>
                    </div>
                  )}

                  {callTranscript.length > 0 && (
                    <div className="rounded-full bg-[#E8E8E3] px-3 py-2 text-xs text-[#1C1C1A] tabular-nums">
                      <strong>Summary:</strong> {liveExtraction.summary}
                    </div>
                  )}

                  {voiceNotice && (
                    <div
                      className={`rounded-full border px-3 py-2 text-xs ${
                        voiceNotice.kind === "error"
                          ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                          : voiceNotice.kind === "success"
                          ? "border-[#1C1C1A] bg-[#C4F041] text-[#1C1C1A]"
                          : "border-[#E2E2E2] bg-[#F6F6F4] text-[#6B6B66]"
                      }`}
                    >
                      {voiceNotice.text}
                    </div>
                  )}

                  {/* Voice provider status */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E2E2] pt-2.5 text-[11px] text-[#6B6B66]">
                    <span>
                      {integrationStatus.voiceMode === "simulator"
                        ? "Real cellular dial requires CallKaro/Bolna/Retell key in .env.local."
                        : `Real calling ready via ${integrationStatus.voiceMode} — edit the phone number above to dial any supplier or your own phone.`}
                    </span>
                    {integrationStatus.voiceMode === "simulator" && (
                      <button
                        type="button"
                        disabled={triggeringLiveCall}
                        onClick={handleTriggerProductionVoice}
                        className="inline-flex items-center gap-1 font-medium text-[#1C1C1A] underline underline-offset-2 disabled:opacity-50"
                      >
                        {triggeringLiveCall && (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                        Test live hook
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* RIGHT: Purchase Orders & GRN Queue */}
          <section className="overflow-hidden rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] lg:col-span-6">
            <div className="flex items-center justify-between border-b border-[#E2E2E2] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[#1C1C1A]">
                Purchase orders
                <span className="ml-2 font-normal text-[#6B6B66] tabular-nums">
                  {state.purchaseOrders.length}
                </span>
              </h2>
              <span className="text-xs text-[#6B6B66]">
                Receive GRN to auto-unblock orders
              </span>
            </div>

            <div className="max-h-[540px] divide-y divide-[#E8E8E3] overflow-y-auto">
              {state.purchaseOrders.length === 0 ? (
                <p className="p-8 text-center text-xs text-[#6B6B66]">
                  No purchase orders yet.
                </p>
              ) : (
                state.purchaseOrders.map((po) => {
                  const poSku = state.skus.find((s) => s.code === po.skuCode);
                  const poSup = state.suppliers.find(
                    (s) => s.id === po.supplierId
                  );
                  const isEditable =
                    po.status === "draft" || po.status === "approved";
                  const isReceivable =
                    po.status === "approved" || po.status === "sent";
                  const qtyVal = poQtyDrafts[po.id] ?? String(po.qty);
                  const parsedQty = Number(qtyVal);
                  const isQtyDirty =
                    poQtyDrafts[po.id] !== undefined &&
                    Number.isFinite(parsedQty) &&
                    Math.round(parsedQty) >= 1 &&
                    Math.round(parsedQty) !== po.qty;

                  const inStockSuppliersForSku = state.suppliers.filter((sup) =>
                    state.quotes.some(
                      (q) =>
                        q.skuCode === po.skuCode &&
                        q.supplierId === sup.id &&
                        q.inStock
                    )
                  );

                  const statusDot =
                    po.status === "received"
                      ? "bg-[#0F6E57]"
                      : po.status === "sent" || po.status === "approved"
                      ? "bg-[#2563EB]"
                      : po.status === "rejected"
                      ? "bg-[#73736E]"
                      : "bg-[#D97706]";

                  return (
                    <div key={po.id} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-semibold text-[#1C1C1A]">
                              {po.poNumber}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs font-medium capitalize text-[#6B6B66]">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${statusDot}`}
                              />
                              {po.status}
                            </span>
                            {po.lowMarginWarning && (
                              <span className="text-xs font-medium text-[#B45309] tabular-nums">
                                Low margin ({po.netMarginPct}%)
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-[#6B6B66]">
                            {poSku?.name ?? po.skuCode}
                          </div>
                        </div>

                        <div className="shrink-0 text-right tabular-nums">
                          <div className="text-sm font-semibold text-[#1C1C1A]">
                            {formatInr(po.totalCost)}
                          </div>
                          <div className="text-[11px] text-[#6B6B66]">
                            {po.etaHours}h ETA · {po.netMarginPct}% margin
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {isEditable ? (
                          <select
                            aria-label={`Supplier for ${po.poNumber}`}
                            value={po.supplierId}
                            disabled={busyAction !== null}
                            onChange={(e) =>
                              onPoAction(po.id, {
                                action: "switch-supplier",
                                supplierId: e.target.value,
                              })
                            }
                            className="rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2 py-1 text-xs font-medium text-[#1C1C1A]"
                          >
                            {poSup &&
                              !inStockSuppliersForSku.some(
                                (s) => s.id === po.supplierId
                              ) && (
                                <option value={po.supplierId} disabled>
                                  {poSup.name} (OOS)
                                </option>
                              )}
                            {inStockSuppliersForSku.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-medium text-[#1C1C1A]">
                            {poSup?.name ?? po.supplierId}
                          </span>
                        )}

                        {isEditable ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              aria-label={`Qty for ${po.poNumber}`}
                              value={qtyVal}
                              onChange={(e) =>
                                setPoQtyDrafts((prev) => ({
                                  ...prev,
                                  [po.id]: e.target.value,
                                }))
                              }
                              className="w-16 rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2 py-1 text-xs font-medium tabular-nums"
                            />
                            {isQtyDirty && (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  onPoAction(po.id, {
                                    action: "update-terms",
                                    qty: Math.round(parsedQty),
                                  }).then(() =>
                                    setPoQtyDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[po.id];
                                      return next;
                                    })
                                  )
                                }
                                className="rounded-full bg-[#1C1C1A] px-2 py-1 text-[11px] font-medium text-white"
                              >
                                Save
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#6B6B66] tabular-nums">
                            {po.qty} {poSku?.unit ?? "pcs"}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isEditable && (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              onPoAction(po.id, {
                                action: "approve",
                                sendNow: true,
                              })
                            }
                            className="rounded-full bg-[#1C1C1A] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#0F6E57] disabled:opacity-50"
                          >
                            Approve &amp; send
                          </button>
                        )}
                        {isReceivable && (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleGrnReceive(po)}
                            className="rounded-full bg-[#0F6E57] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#047857] disabled:opacity-50"
                          >
                            Mark received (GRN)
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPrintablePoId(po.id)}
                          className="inline-flex items-center gap-1 rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2.5 py-1.5 text-xs font-medium text-[#1C1C1A] hover:bg-[#E8E8E3]"
                        >
                          <Printer className="h-3 w-3" />
                          Print
                        </button>
                        {poSup && (
                          <a
                            href={buildWhatsAppLink(
                              poSup.phone,
                              po.whatsappScript ||
                                `PO ${po.poNumber}: ${po.qty} pcs ${po.skuCode}`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-medium text-[#0F6E57] hover:underline"
                          >
                            WhatsApp
                          </a>
                        )}
                        {isEditable && (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              onPoAction(po.id, {
                                action: "reject",
                                reason: "Rejected from PO queue",
                              })
                            }
                            className="ml-auto text-xs font-medium text-[#6B6B66] hover:text-[#DC2626]"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* Clean Bottom Audit Log */}
        <section className="overflow-hidden rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)]">
          <div className="flex items-center justify-between border-b border-[#E2E2E2] px-5 py-3">
            <h2 className="text-sm font-semibold text-[#1C1C1A]">Activity log</h2>
            <div className="flex rounded-xl border border-[#E2E2E2] bg-[#E8E8E3] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setAuditTab("alerts")}
                className={`rounded-full px-2.5 py-1 font-medium tabular-nums ${
                  auditTab === "alerts"
                    ? "bg-white text-[#1C1C1A] shadow-xs"
                    : "text-[#6B6B66]"
                }`}
              >
                Events ({state.alerts.length})
              </button>
              <button
                type="button"
                onClick={() => setAuditTab("calls")}
                className={`rounded-full px-2.5 py-1 font-medium tabular-nums ${
                  auditTab === "calls"
                    ? "bg-white text-[#1C1C1A] shadow-xs"
                    : "text-[#6B6B66]"
                }`}
              >
                Calls ({state.calls.length})
              </button>
            </div>
          </div>

          {auditTab === "alerts" ? (
            <div className="max-h-64 divide-y divide-[#E8E8E3] overflow-y-auto">
              {state.alerts.map((evt) => (
                <div
                  key={evt.id}
                  className="flex flex-col gap-0.5 px-5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[#1C1C1A]">
                      {evt.title}
                    </span>
                    <span className="ml-2 text-[#6B6B66]">{evt.message}</span>
                  </div>
                  <span className="shrink-0 tabular-nums text-[#73736E]">
                    {formatTs(evt.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="max-h-64 divide-y divide-[#E8E8E3] overflow-y-auto">
              {state.calls.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#6B6B66]">
                  No calls recorded yet. Run the Voice call demo above and click “End &amp; save”.
                </p>
              ) : (
                state.calls.map((call) => {
                  const sup = state.suppliers.find(
                    (s) => s.id === call.supplierId
                  );
                  return (
                    <div key={call.id} className="space-y-1 px-5 py-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#1C1C1A]">
                          <Phone className="h-3 w-3 text-[#6B6B66]" />
                          {sup?.name ?? call.supplierId} ({call.phone}) ·{" "}
                          {formatTimer(call.durationSeconds)}
                        </span>
                        <span className="tabular-nums text-[#73736E]">
                          {formatTs(call.createdAt)}
                        </span>
                      </div>
                      {call.extraction && (
                        <p className="text-[#6B6B66]">
                          {call.extraction.summary}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>
      </div>

      {/* Printable PO Modal */}
      {printablePo && (
        <dialog
          open
          aria-label={`Printable PO ${printablePo.poNumber}`}
          className="print-po-portal fixed inset-0 z-50 m-0 flex h-full w-full items-center justify-center bg-[#1C1C1A]/40 p-4 backdrop-blur-[2px]"
        >
          <div className="print-po-sheet max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] p-6 text-[#1C1C1A] shadow-xl">
            <div className="no-print mb-5 flex items-center justify-between border-b border-[#E2E2E2] pb-3">
              <span className="text-xs font-medium text-[#6B6B66]">
                Print preview
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1C1A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0F6E57]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintablePoId(null)}
                  className="rounded-full border border-[#E2E2E2] px-2.5 py-1.5 text-xs font-medium text-[#1C1C1A] hover:bg-[#E8E8E3]"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="space-y-5 text-xs">
              <div className="flex items-start justify-between border-b border-[#E2E2E2] pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-[#1C1C1A]">
                    Purchase Order · {printablePo.poNumber}
                  </h2>
                  <p className="mt-1 text-[#6B6B66]">
                    RestockFlow Operations · {state.settings.warehouse.name}
                  </p>
                </div>
                <div className="text-right tabular-nums text-[#6B6B66]">
                  <div className="font-semibold uppercase text-[#1C1C1A]">
                    {printablePo.status}
                  </div>
                  <div className="mt-1">
                    ETA {printablePo.etaHours}h (SLA {printablePo.slaHours}h)
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 rounded-xl bg-[#F6F6F4] p-4">
                <div>
                  <div className="text-[11px] font-medium text-[#6B6B66]">
                    Vendor
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[#1C1C1A]">
                    {printableSupplier?.name ?? printablePo.supplierId}
                  </div>
                  <div className="text-[#6B6B66]">{printableSupplier?.area}</div>
                  <div className="tabular-nums text-[#6B6B66]">
                    {printableSupplier?.phone}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-[#6B6B66]">
                    Ship to
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[#1C1C1A]">
                    {state.settings.warehouse.name}
                  </div>
                  <div className="text-[#6B6B66]">
                    {state.settings.warehouse.area}, Bengaluru
                  </div>
                </div>
              </div>

              <table className="w-full border-collapse border border-[#E2E2E2] text-left">
                <thead>
                  <tr className="bg-[#F6F6F4] text-[#6B6B66]">
                    <th className="border-b border-[#E2E2E2] px-3 py-2 font-medium">
                      SKU
                    </th>
                    <th className="border-b border-[#E2E2E2] px-3 py-2 font-medium">
                      Item
                    </th>
                    <th className="border-b border-[#E2E2E2] px-3 py-2 text-right font-medium">
                      Qty
                    </th>
                    <th className="border-b border-[#E2E2E2] px-3 py-2 text-right font-medium">
                      Rate
                    </th>
                    <th className="border-b border-[#E2E2E2] px-3 py-2 text-right font-medium">
                      GST
                    </th>
                    <th className="border-b border-[#E2E2E2] px-3 py-2 text-right font-medium">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="px-3 py-3 font-mono">
                      {printablePo.skuCode}
                    </td>
                    <td className="px-3 py-3">
                      {printableSku?.name ?? printablePo.skuCode}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {printablePo.qty} {printableSku?.unit ?? "pcs"}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      ₹{printablePo.unitCost}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {printablePo.gstPct}%
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">
                      {formatInr(printablePo.totalCost)}
                    </td>
                  </tr>
                </tbody>
              </table>

              <p className="text-[#6B6B66]">
                {printablePo.triggerReason}
                {printablePo.negotiatedNote
                  ? ` · ${printablePo.negotiatedNote}`
                  : ""}
              </p>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
