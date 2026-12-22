"use client";

import React from "react";
import { X, Printer, CheckCircle2 } from "lucide-react";
import { ReceiptPaper } from "@/components/receipts/ReceiptPaper";
import { toMinor } from "@/lib/orders/totals";
import { useReceipt } from "@/lib/receipts/hooks";
import { printOrder, printReceipt } from "@/lib/receipts/print";
import { formatMoney, type Receipt } from "@/lib/receipts/receipt";
import { OrderSummaryRecord } from "./types";

interface ReceiptModalProps {
  order: OrderSummaryRecord | null;
  /** Stored on this terminal, not part of the demo. */
  isSaved: boolean;
  isOpen: boolean;
  onClose: () => void;
  onPrinted?: (orderId: string) => void;
}

const naira = (amount: number) => formatMoney(toMinor(amount), "NGN");

function toDemoReceipt(order: OrderSummaryRecord): Receipt {
  const totals: [string, string][] = [["Subtotal", naira(order.subtotal)]];
  if (order.discount) totals.push(["Discount", `-${naira(order.discount)}`]);
  totals.push(["VAT", naira(order.tax)]);
  return {
    kind: "RECEIPT",
    title: "Demo receipt",
    restaurantName: "HalalBite POS",
    address: "Authentic 100% Halal Dining\nVictoria Island, Lagos",
    phone: "+234 812 000 7860",
    footer:
      "*** THANK YOU FOR DINING WITH US ***\n100% Halal Certified Food • Jazakallah Khair",
    orderNumber: String(order.orderNumber),
    orderType: order.orderType,
    tableName: order.roomTable || null,
    customerName: order.customer,
    customerPhone: order.customerPhone ?? "",
    date: order.time,
    cashierName: order.waiter,
    items: order.items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      unitPrice: naira(item.unitPrice),
      total: naira(item.totalPrice),
    })),
    totals,
    total: naira(order.netAmount),
    payment: [
      ["Payment", order.paymentMethod],
      ["Status", order.status],
    ],
    copy: 1,
  };
}

export function ReceiptModal({
  order,
  isSaved,
  isOpen,
  onClose,
  onPrinted,
}: ReceiptModalProps) {
  const savedReceipt = useReceipt(isSaved && order ? order.id : null);

  if (!isOpen || !order) return null;

  const receipt = isSaved ? savedReceipt : toDemoReceipt(order);

  const handlePrint = () => {
    if (onPrinted) {
      onPrinted(order.id);
    }
    if (isSaved) void printOrder(order.id, "RECEIPT");
    else if (receipt) printReceipt({ receipt });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-[#181818] border border-[#2c2c2c] rounded-lg max-w-md w-full shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-[#282828] flex items-center justify-between bg-[#1f1f1f]">
          <div className="flex items-center gap-2">
            <Printer size={18} className="text-[#22c55e]" />
            <h3 className="text-white font-semibold text-sm">
              Print Receipt • Order #{order.orderNumber}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-white p-1 rounded hover:bg-neutral-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Thermal Receipt Paper Canvas */}
        <div className="p-6 overflow-y-auto flex justify-center bg-[#101010]">
          {receipt && <ReceiptPaper receipt={receipt} />}
        </div>

        {/* Modal Actions */}
        <div className="px-5 py-3 border-t border-[#282828] bg-[#1a1a1a] flex items-center justify-between">
          <div className="text-xs text-neutral-400 flex items-center gap-1.5">
            <CheckCircle2 size={14} className="text-[#22c55e]" />
            <span>Thermal 80mm format</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs text-neutral-300 hover:text-white rounded bg-neutral-800 hover:bg-neutral-700 transition-colors"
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
