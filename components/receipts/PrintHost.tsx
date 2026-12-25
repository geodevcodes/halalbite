"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import { db } from "@/lib/db/pos-db";
import {
  printOrder,
  setPrinter,
  type PrintRequest,
} from "@/lib/receipts/print";
import { setPrintStatus } from "@/lib/receipts/store";
import { ReceiptPaper } from "./ReceiptPaper";

const NOTICE_MS = 15_000;

type ReceiptRequest = Extract<PrintRequest, { receipt: object }>;

/**
 * Prints one paper at a time through the browser, so it works with every
 * printer installed on the computer. While printing, globals.css hides the app
 * and shows only the paper.
 */
export function PrintHost() {
  const [request, setRequest] = useState<PrintRequest | null>(null);
  const [notice, setNotice] = useState<{
    request: ReceiptRequest;
    hasFailed: boolean;
  } | null>(null);
  const printed = useRef<PrintRequest | null>(null);

  useEffect(() => {
    setPrinter(setRequest);
    return () => setPrinter(null);
  }, []);

  useEffect(() => {
    if (!request || printed.current === request) return;
    printed.current = request;
    const { body } = document;
    const finish = (status: "SENT" | "FAILED") => {
      window.removeEventListener("afterprint", handleAfterPrint);
      delete body.dataset.printing;
      setRequest(null);
      if (!request.job) return;
      setNotice({ request, hasFailed: status === "FAILED" });
      saveStatus(request, status);
    };
    // Also fires when the print dialog is cancelled, hence the question below.
    const handleAfterPrint = () => finish("SENT");
    window.addEventListener("afterprint", handleAfterPrint);
    body.dataset.printing = "receipt";
    try {
      window.print();
    } catch (error) {
      console.error("Printing did not start:", error);
      finish("FAILED");
    }
  }, [request]);

  useEffect(() => {
    if (!notice || notice.hasFailed) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <>
      {request &&
        createPortal(
          <div className="print-area">
            {request.receipt ? (
              <ReceiptPaper receipt={request.receipt} />
            ) : (
              request.paper
            )}
          </div>,
          document.body,
        )}
      {notice && (
        <PrintNotice
          {...notice}
          onAnswer={(didPrint) => {
            saveStatus(notice.request, didPrint ? "PRINTED" : "FAILED");
            setNotice(didPrint ? null : { ...notice, hasFailed: true });
          }}
          onClose={() => setNotice(null)}
        />
      )}
    </>
  );
}

function saveStatus({ job }: PrintRequest, status: "SENT" | "PRINTED" | "FAILED") {
  if (!job) return;
  setPrintStatus(db, job.id, status).catch((error) =>
    console.error("The print status could not be saved:", error),
  );
}

function PrintNotice({
  request: { receipt, job },
  hasFailed,
  onAnswer,
  onClose,
}: {
  request: ReceiptRequest;
  hasFailed: boolean;
  onAnswer: (didPrint: boolean) => void;
  onClose: () => void;
}) {
  const paper = receipt.kind === "KITCHEN" ? "kitchen order" : "receipt";
  const button =
    "px-3 py-1.5 rounded font-bold cursor-pointer whitespace-nowrap";
  return (
    <div
      role="status"
      aria-label="Printing"
      className={`fixed bottom-10 left-1/2 -translate-x-1/2 z-[60] bg-raised border px-4 py-2.5 rounded-lg shadow-xl flex items-center gap-3 text-xs font-medium text-zinc-200 ${
        hasFailed ? "border-amber-500/50" : "border-zinc-700"
      }`}
    >
      <Printer size={14} className={hasFailed ? "text-amber-300" : ""} />
      {hasFailed ? (
        <>
          <span>
            Order #{receipt.orderNumber} is saved. Check the printer, then try
            again.
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              if (job) void printOrder(job.orderId, receipt.kind);
            }}
            className={`${button} bg-orange-600 hover:bg-orange-700 text-white`}
          >
            Print again
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Print later"
            title="Print later from Order Summary"
            className="text-zinc-400 hover:text-ink cursor-pointer"
          >
            <X size={14} />
          </button>
        </>
      ) : (
        <>
          <span>
            Did the {paper} for order #{receipt.orderNumber} print?
          </span>
          <button
            type="button"
            onClick={() => onAnswer(true)}
            className={`${button} bg-zinc-800 hover:bg-zinc-700`}
          >
            It printed
          </button>
          <button
            type="button"
            onClick={() => onAnswer(false)}
            className={`${button} bg-zinc-800 hover:bg-zinc-700`}
          >
            It did not
          </button>
        </>
      )}
    </div>
  );
}
