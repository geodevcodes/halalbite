import React from "react";
import type { Receipt } from "@/lib/receipts/receipt";

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2">
      <span>{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

/** The paper itself, on screen and in print: black on white, 80 mm wide. */
export function ReceiptPaper({ receipt }: { receipt: Receipt }) {
  const isKitchen = receipt.kind === "KITCHEN";
  const section = "py-2.5 border-b border-dashed border-neutral-400 space-y-1";
  return (
    <div
      className="receipt-paper paper w-full max-w-[320px] bg-white text-black p-5 text-[11px]"
      style={{ fontFamily: "'Courier New', Courier, monospace" }}
    >
      <div className="text-center pb-3 border-b border-dashed border-neutral-400 space-y-0.5">
        <div className="text-base font-black uppercase">
          {receipt.restaurantName}
        </div>
        {!isKitchen && receipt.address && (
          <div className="whitespace-pre-line">{receipt.address}</div>
        )}
        {!isKitchen && receipt.phone && <div>Tel: {receipt.phone}</div>}
        <div className="font-bold uppercase pt-1">{receipt.title}</div>
        {receipt.copy > 1 && (
          <div className="font-bold">COPY {receipt.copy}</div>
        )}
      </div>

      <div className={section}>
        <div className="flex justify-between font-bold text-sm">
          <span>ORDER #{receipt.orderNumber}</span>
          <span className="uppercase">{receipt.orderType}</span>
        </div>
        {receipt.tableName && <Line label="Table" value={receipt.tableName} />}
        {receipt.customerName && (
          <Line label="Customer" value={receipt.customerName} />
        )}
        {receipt.customerPhone && !isKitchen && (
          <Line label="Phone" value={receipt.customerPhone} />
        )}
        <Line label="Date" value={receipt.date} />
        <Line label="Cashier" value={receipt.cashierName} />
      </div>

      {isKitchen ? (
        <div className="py-2.5 space-y-2 text-base font-bold">
          {receipt.items.map((item, index) => (
            <div key={index}>
              {item.quantity} x {item.name}
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className={section}>
            {receipt.items.map((item, index) => (
              <div key={index}>
                <div className="font-medium">{item.name}</div>
                <Line
                  label={`${item.quantity} x ${item.unitPrice}`}
                  value={item.total}
                />
              </div>
            ))}
          </div>
          <div className={section}>
            {receipt.totals.map(([label, value]) => (
              <Line key={label} label={label} value={value} />
            ))}
            <div className="flex justify-between text-sm font-black pt-1">
              <span>TOTAL</span>
              <span>{receipt.total}</span>
            </div>
          </div>
          <div className={section}>
            {receipt.payment.map(([label, value]) => (
              <Line key={label} label={label} value={value} />
            ))}
          </div>
          {receipt.footer && (
            <div className="pt-3 text-center whitespace-pre-line">
              {receipt.footer}
            </div>
          )}
        </>
      )}
    </div>
  );
}
