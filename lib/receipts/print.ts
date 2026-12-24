import type { ReactNode } from "react";
import { db, type LocalPrintJob } from "@/lib/db/pos-db";
import type { Receipt } from "./receipt";
import { startPrintJob } from "./store";

export type PrintRequest =
  | {
      receipt: Receipt;
      /** The stored order. Left out by the demo, which stores nothing. */
      job?: { id: number; orderId: string };
    }
  /** Any other paper, such as a report. It is not kept. */
  | { paper: ReactNode; receipt?: undefined; job?: undefined };

let print: ((request: PrintRequest) => void) | null = null;

/** For PrintHost, which puts the paper on the page. */
export function setPrinter(printer: typeof print) {
  print = printer;
}

export function printReceipt(request: PrintRequest) {
  print?.(request);
}

export const printPaper = (paper: ReactNode) => print?.({ paper });

/** Prints a stored order. Makes no request, so it works without internet. */
export async function printOrder(
  orderId: string,
  kind: LocalPrintJob["kind"],
): Promise<void> {
  try {
    const started = await startPrintJob(db, orderId, kind);
    if (!started) return;
    printReceipt({
      receipt: started.receipt,
      job: { id: started.jobId, orderId },
    });
  } catch (error) {
    // The order itself was stored long before this.
    console.error("The receipt could not be prepared:", error);
  }
}
