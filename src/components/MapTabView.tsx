"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertOctagon,
  Check,
  ExternalLink,
  Loader2,
  PhoneCall,
  Power,
  Save,
  ShoppingCart,
} from "lucide-react";
import type { AppState, PurchaseOrder, RankedSupplier } from "../types/domain";
import { buildB2bFallbackLinks, rankSuppliersForSku } from "../lib/engine";

const BangaloreMap = dynamic(() => import("./BangaloreMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[500px] w-full items-center justify-center rounded-xl border border-[#E2E2E2] bg-[#EEF1F4] text-sm text-[#6B6B66] lg:h-[620px]">
      Loading map…
    </div>
  ),
});

interface MapTabViewProps {
  state: AppState;
  skuCode: string;
  slaHours: number;
  neededQty: number;
  busyAction: string | null;
  onChangeSku: (skuCode: string) => void;
  onChangeSlaHours: (slaHours: number) => void;
  onChangeNeededQty: (qty: number) => void;
  onToggleQuoteStock: (
    skuCode: string,
    supplierId: string,
    inStock: boolean,
    slaHours: number
  ) => Promise<void>;
  onSaveSupplierPhone: (supplierId: string, phone: string) => Promise<void>;
  onCreateOrApprovePo: (opts: {
    skuCode: string;
    supplierId: string;
    neededQty: number;
    slaHours: number;
    existingPo?: PurchaseOrder;
  }) => Promise<void>;
  onOpenOutreach: (opts: {
    supplierId?: string;
    skuCode?: string;
    poId?: string;
  }) => void;
}

function formatInr(val: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(val);
}

export default function MapTabView({
  state,
  skuCode,
  slaHours,
  neededQty,
  busyAction,
  onChangeSku,
  onChangeSlaHours,
  onChangeNeededQty,
  onToggleQuoteStock,
  onSaveSupplierPhone,
  onCreateOrApprovePo,
  onOpenOutreach,
}: MapTabViewProps) {
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(
    null
  );
  const [phoneDrafts, setPhoneDrafts] = useState<Record<string, string>>({});
  const [savedPhoneId, setSavedPhoneId] = useState<string | null>(null);
  const [qtyDraft, setQtyDraft] = useState<string | null>(null);

  const selectedSku =
    state.skus.find((s) => s.code === skuCode) ?? state.skus[0];

  const rankedSuppliers: RankedSupplier[] = useMemo(() => {
    if (!selectedSku) return [];
    return rankSuppliersForSku(state, selectedSku.code, neededQty, slaHours);
  }, [state, selectedSku, neededQty, slaHours]);

  const effectiveSelectedId = useMemo(() => {
    if (
      selectedSupplierId &&
      rankedSuppliers.some((r) => r.supplier.id === selectedSupplierId)
    ) {
      return selectedSupplierId;
    }
    return rankedSuppliers[0]?.supplier.id ?? null;
  }, [selectedSupplierId, rankedSuppliers]);

  const allDry =
    rankedSuppliers.length > 0 &&
    rankedSuppliers.every((r) => r.tier === "OOS");

  const b2bFallbacks = useMemo(
    () => (selectedSku ? buildB2bFallbackLinks(selectedSku) : []),
    [selectedSku]
  );

  const activePo = state.purchaseOrders.find(
    (po) =>
      po.skuCode === selectedSku?.code &&
      (po.status === "draft" ||
        po.status === "approved" ||
        po.status === "sent")
  );

  const handleSavePhone = async (supplierId: string, currentPhone: string) => {
    const nextPhone = (phoneDrafts[supplierId] ?? currentPhone).trim();
    if (!nextPhone) return;
    await onSaveSupplierPhone(supplierId, nextPhone);
    setPhoneDrafts((prev) => {
      const copy = { ...prev };
      delete copy[supplierId];
      return copy;
    });
    setSavedPhoneId(supplierId);
    setTimeout(() => {
      setSavedPhoneId((prev) => (prev === supplierId ? null : prev));
    }, 2000);
  };

  if (!selectedSku) return null;

  return (
    <div className="space-y-5">
      {/* Compact Heading + Inline Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-[-0.03em] text-[#1C1C1A]">
            Bangalore Supply Map
          </h1>
          <p className="mt-1 text-sm text-[#6B6B66] tabular-nums">
            On hand: <strong className="font-medium text-[#1C1C1A]">{selectedSku.stockOnHand} {selectedSku.unit}</strong> · Selling at ₹{selectedSku.sellingPrice} · Distance from {state.settings.warehouse.area}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <div className="min-w-[230px]">
            <label
              htmlFor="map-sku-select"
              className="block text-[11px] font-medium text-[#6B6B66]"
            >
              Product
            </label>
            <select
              id="map-sku-select"
              value={selectedSku.code}
              onChange={(e) => {
                const nextCode = e.target.value;
                const nextSku = state.skus.find((s) => s.code === nextCode);
                setQtyDraft(null);
                setSelectedSupplierId(null);
                onChangeSku(nextCode);
                if (nextSku) {
                  onChangeNeededQty(
                    Math.max(1, nextSku.targetStock - nextSku.stockOnHand)
                  );
                }
              }}
              className="mt-1 w-full rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-3 py-2 text-[13px] font-medium text-[#1C1C1A]"
            >
              {state.skus.map((sku) => (
                <option key={sku.code} value={sku.code}>
                  {sku.name} ({sku.stockOnHand})
                </option>
              ))}
            </select>
          </div>

          <div className="w-24">
            <label
              htmlFor="map-needed-qty"
              className="block text-[11px] font-medium text-[#6B6B66]"
            >
              Qty
            </label>
            <input
              id="map-needed-qty"
              type="number"
              min={1}
              max={10000}
              value={qtyDraft ?? String(neededQty)}
              onChange={(e) => {
                const raw = e.target.value;
                setQtyDraft(raw);
                const val = Number(raw);
                if (raw.trim() !== "" && Number.isFinite(val) && val >= 1) {
                  onChangeNeededQty(Math.round(val));
                }
              }}
              onBlur={() => {
                const val = Number(qtyDraft ?? neededQty);
                onChangeNeededQty(
                  Number.isFinite(val) && val >= 1
                    ? Math.min(10000, Math.round(val))
                    : 1
                );
                setQtyDraft(null);
              }}
              className="mt-1 w-full rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-3 py-2 text-[13px] font-medium text-[#1C1C1A] tabular-nums"
            />
          </div>

          <div>
            <span className="block text-[11px] font-medium text-[#6B6B66]">
              Deadline
            </span>
            <div className="mt-1 flex rounded-xl border border-[#E2E2E2] bg-[#E8E8E3] p-0.5">
              <button
                type="button"
                onClick={() => onChangeSlaHours(6)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                  slaHours <= 6
                    ? "bg-[#DC2626] text-white"
                    : "text-[#6B6B66] hover:text-[#1C1C1A]"
                }`}
              >
                Urgent 6h
              </button>
              <button
                type="button"
                onClick={() => onChangeSlaHours(48)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                  slaHours > 6
                    ? "bg-[#1C1C1A] text-white"
                    : "text-[#6B6B66] hover:text-[#1C1C1A]"
                }`}
              >
                Normal 48h
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* All Suppliers Dry Notice */}
      {allDry && (
        <div className="flex flex-col gap-3 rounded-full border border-[#FECACA] bg-[#FEF2F2] px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
            <div className="text-[13px]">
              <strong className="font-semibold text-[#991B1B]">
                All 8 local hubs out of stock.
              </strong>{" "}
              <span className="text-[#7F1D1D]">
                Pause {selectedSku.channelPrimary} and source externally:
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {b2bFallbacks.map((link) => (
              <a
                key={link.platform}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-[#FCA5A5] bg-white px-2.5 py-1 text-xs font-medium text-[#991B1B] hover:bg-[#FEE2F2]"
              >
                {link.platform}
                <ExternalLink className="h-3 w-3" />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Dominant Map + Clean Ranked List */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <BangaloreMap
            warehouse={state.settings.warehouse}
            rankedSuppliers={rankedSuppliers}
            selectedSupplierId={effectiveSelectedId}
            onSelectSupplier={(id) => setSelectedSupplierId(id)}
          />
        </div>

        <aside className="flex flex-col overflow-hidden rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] lg:col-span-4 lg:max-h-[620px]">
          <div className="flex items-center justify-between border-b border-[#E2E2E2] px-4 py-3">
            <h2 className="text-[13px] font-semibold text-[#1C1C1A]">
              Priority ranking
            </h2>
            {activePo && (
              <span className="text-xs font-medium text-[#6B6B66] tabular-nums">
                {activePo.poNumber} · {activePo.status}
              </span>
            )}
          </div>

          <div className="divide-y divide-[#E8E8E3] overflow-y-auto">
            {rankedSuppliers.map((item) => {
              const isSelected = item.supplier.id === effectiveSelectedId;
              const isOos = item.tier === "OOS";
              const phoneVal =
                phoneDrafts[item.supplier.id] ?? item.supplier.phone;
              const isPhoneDirty =
                phoneDrafts[item.supplier.id] !== undefined &&
                phoneDrafts[item.supplier.id].trim() !== item.supplier.phone;

              return (
                <div
                  key={item.supplier.id}
                  onClick={() => setSelectedSupplierId(item.supplier.id)}
                  className={`cursor-pointer px-4 py-3.5 transition-colors ${
                    isSelected ? "bg-[#F6F6F4]" : "bg-white hover:bg-[#F6F6F4]"
                  }`}
                >
                  {/* Compact Summary Row */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white tabular-nums"
                        style={{ backgroundColor: item.colorHex }}
                      >
                        {item.rank !== null ? item.rank : "×"}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-[#1C1C1A]">
                          {item.supplier.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#6B6B66] tabular-nums">
                          <span>{item.distanceKm} km</span>
                          <span>·</span>
                          <span
                            className={
                              isOos
                                ? "text-[#73736E]"
                                : item.meetsSla
                                ? "text-[#0F6E57]"
                                : "text-[#DC2626]"
                            }
                          >
                            {isOos ? "Out of stock" : `${item.quote.leadTimeHours}h ETA`}
                          </span>
                          {!isOos && (
                            <>
                              <span>·</span>
                              <span>{formatInr(item.unitLandedCost)}/u</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right tabular-nums">
                      <div className="text-[13px] font-semibold text-[#1C1C1A]">
                        {isOos ? "—" : item.breakdown.totalScore}
                      </div>
                      {!isOos && (
                        <div
                          className={`text-[11px] ${
                            item.lowMarginWarning
                              ? "font-medium text-[#B45309]"
                              : "text-[#6B6B66]"
                          }`}
                        >
                          {item.netMarginPct}% margin
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Expanded Details only for selected supplier */}
                  {isSelected && (
                    <div
                      className="mt-3.5 space-y-3 border-t border-[#E2E2E2] pt-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!isOos && (
                        <div className="grid grid-cols-4 gap-2 text-[11px] tabular-nums">
                          {[
                            ["SLA", item.breakdown.slaScore, 40],
                            ["Margin", item.breakdown.marginScore, 25],
                            ["Dist", item.breakdown.distanceScore, 20],
                            ["Rel", item.breakdown.reliabilityMoqScore, 15],
                          ].map(([label, score, max]) => (
                            <div key={String(label)}>
                              <div className="flex justify-between text-[#6B6B66]">
                                <span>{label}</span>
                                <span className="font-medium text-[#1C1C1A]">
                                  {score}
                                </span>
                              </div>
                              <div className="mt-1 h-1 overflow-hidden rounded-full bg-[#E2E2E2]">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.min(100, (Number(score) / Number(max)) * 100)}%`,
                                    backgroundColor: item.colorHex,
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {!isOos && (
                        <div className="text-xs text-[#6B6B66] tabular-nums">
                          MOQ {item.quote.moq} {selectedSku.unit}
                          {item.moqWasteUnits > 0
                            ? ` (+${item.moqWasteUnits} buffer)`
                            : ""}{" "}
                          · Total {formatInr(item.totalLandedCost)} · Reliability{" "}
                          {item.supplier.reliabilityPct}%
                        </div>
                      )}

                      {/* Editable phone */}
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          aria-label={`Phone for ${item.supplier.name}`}
                          value={phoneVal}
                          onChange={(e) =>
                            setPhoneDrafts((prev) => ({
                              ...prev,
                              [item.supplier.id]: e.target.value,
                            }))
                          }
                          className="min-w-0 flex-1 rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2.5 py-1.5 text-xs font-medium text-[#1C1C1A] tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={
                            busyAction !== null ||
                            (!isPhoneDirty && savedPhoneId !== item.supplier.id)
                          }
                          onClick={() =>
                            handleSavePhone(
                              item.supplier.id,
                              item.supplier.phone
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2.5 py-1.5 text-xs font-medium text-[#1C1C1A] hover:bg-[#E8E8E3] disabled:opacity-40"
                        >
                          {savedPhoneId === item.supplier.id ? (
                            <Check className="h-3.5 w-3.5 text-[#0F6E57]" />
                          ) : (
                            <Save className="h-3.5 w-3.5" />
                          )}
                          {savedPhoneId === item.supplier.id ? "Saved" : "Save"}
                        </button>
                      </div>

                      {/* Clean Action Row */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!isOos && (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              onCreateOrApprovePo({
                                skuCode: selectedSku.code,
                                supplierId: item.supplier.id,
                                neededQty: item.recommendedOrderQty,
                                slaHours,
                                existingPo: activePo,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1C1A] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#0F6E57] disabled:opacity-50"
                          >
                            {busyAction === "map-po" ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <ShoppingCart className="h-3 w-3" />
                            )}
                            {activePo
                              ? activePo.status === "sent"
                                ? `View ${activePo.poNumber}`
                                : activePo.supplierId === item.supplier.id
                                ? `Approve ${activePo.poNumber}`
                                : `Switch & Approve`
                              : "Draft PO"}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            onOpenOutreach({
                              supplierId: item.supplier.id,
                              skuCode: selectedSku.code,
                              poId: activePo?.id,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)] px-2.5 py-1.5 text-xs font-medium text-[#1C1C1A] hover:bg-[#E8E8E3]"
                        >
                          <PhoneCall className="h-3 w-3 text-[#6B6B66]" />
                          Call / Chat
                        </button>

                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            onToggleQuoteStock(
                              selectedSku.code,
                              item.supplier.id,
                              !item.quote.inStock,
                              slaHours
                            )
                          }
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${
                            isOos
                              ? "border-[#1C1C1A] bg-[#C4F041] text-[#1C1C1A]"
                              : "border-[#1C1C1A] bg-white text-[#6B6B66] hover:text-[#1C1C1A]"
                          }`}
                        >
                          <Power className="h-3 w-3" />
                          {isOos ? "Mark in stock" : "Mark OOS"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
