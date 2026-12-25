"use client";

import React from "react";
import { X, Printer, CheckCircle2 } from "lucide-react";
import { ReceiptPaper } from "@/components/receipts/ReceiptPaper";
import { useReceipt } from "@/lib/receipts/hooks";
import { printOrder } from "@/lib/receipts/print";
import { OrderSummaryRecord } from "./types";

interface ReceiptModalProps {
  order: OrderSummaryRecord | null;
  isOpen: boolean;
  onClose: () => void;
}

export function ReceiptModal({
  order,
  isOpen,
  onClose,
}: ReceiptModalProps) {
  const receipt = useReceipt(order?.id ?? null);

  if (!isOpen || !order) return null;

  const handlePrint = () => void printOrder(order.id, "RECEIPT");

  return (
    <div className="fixed inset-0 z-50 bg-scrim backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-card border border-line-strong rounded-lg max-w-md w-full shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-line-strong flex items-center justify-between bg-bar">
          <div className="flex items-center gap-2">
            <Printer size={18} className="text-success" />
            <h3 className="text-ink font-semibold text-sm">
              Print Receipt • Order #{order.orderNumber}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-ink p-1 rounded hover:bg-neutral-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Thermal Receipt Paper Canvas */}
        <div className="p-6 overflow-y-auto flex justify-center bg-inset light:bg-control">
          {receipt && <ReceiptPaper receipt={receipt} />}
        </div>

        {/* Modal Actions */}
        <div className="px-5 py-3 border-t border-line-strong bg-subtle flex items-center justify-between">
          <div className="text-xs text-neutral-400 flex items-center gap-1.5">
            <CheckCircle2 size={14} className="text-success" />
            <span>Thermal 80mm format</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs text-neutral-300 hover:text-ink rounded bg-neutral-800 hover:bg-neutral-700 transition-colors"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-1.5 text-xs font-semibold text-black bg-[#22c55e] hover:bg-[#16a34a] rounded flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Printer size={14} />
              <span>Print Receipt</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
