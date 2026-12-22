"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { CheckCircle2, RotateCw, X } from "lucide-react";

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

// The open ticket on this screen lives in memory, and updating reloads the app.
const ORDER_ENTRY_PATH = "/quick-sales";

/**
 * Registers the service worker that lets the POS open without internet, and
 * offers new versions. An update is never applied without the cashier asking.
 */
export function PwaManager() {
  const pathname = usePathname();
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [isDismissed, setIsDismissed] = useState<boolean>(false);
  const [isOfflineReady, setIsOfflineReady] = useState<boolean>(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    let isActive = true;
    let registration: ServiceWorkerRegistration | null = null;

    const offerUpdate = (worker: ServiceWorker) => {
      if (!isActive) return;
      setWaitingWorker(worker);
      setIsDismissed(false);
    };

    const watchInstall = (worker: ServiceWorker) => {
      worker.addEventListener("statechange", () => {
        if (!isActive) return;
        if (worker.state === "installed" && registration?.active) {
          offerUpdate(worker);
        } else if (worker.state === "activated") {
          setWaitingWorker(null);
        }
      });
    };

    const register = async () => {
      try {
        const isFirstInstall = !navigator.serviceWorker.controller;
        registration = await navigator.serviceWorker.register("/sw.js", {
          updateViaCache: "none",
        });
        if (!isActive) return;

        if (registration.waiting) offerUpdate(registration.waiting);
        if (registration.installing) watchInstall(registration.installing);
        registration.addEventListener("updatefound", () => {
          if (registration?.installing) watchInstall(registration.installing);
        });

        if (isFirstInstall) {
          await navigator.serviceWorker.ready;
          if (!isActive) return;
          setIsOfflineReady(true);
          setTimeout(() => isActive && setIsOfflineReady(false), 6000);
        }
      } catch (error) {
        console.error("Offline support could not be set up:", error);
      }
    };

    // An update check fails harmlessly while offline; the next one retries.
    const checkForUpdate = () => {
      if (document.visibilityState === "visible") {
        registration?.update().catch(() => {});
      }
    };

    register();
    const interval = setInterval(checkForUpdate, UPDATE_CHECK_INTERVAL_MS);
    window.addEventListener("online", checkForUpdate);
    document.addEventListener("visibilitychange", checkForUpdate);
    return () => {
      isActive = false;
      clearInterval(interval);
      window.removeEventListener("online", checkForUpdate);
      document.removeEventListener("visibilitychange", checkForUpdate);
    };
  }, []);

  const applyUpdate = () => {
    if (!waitingWorker) return;
    // Only the window where the cashier accepted reloads. Others may hold an
    // open ticket and keep running until they are next opened.
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => window.location.reload(),
      { once: true },
    );
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  };

  if (waitingWorker && !isDismissed && pathname !== ORDER_ENTRY_PATH) {
    return (
      <div
        role="status"
        className="fixed bottom-10 left-4 z-40 bg-[#1c1c1c] border border-orange-500/40 text-zinc-200 px-4 py-2.5 rounded-lg shadow-xl flex items-center gap-3 text-xs font-medium"
      >
        <span>A new version of HalalBite is ready. Finish any open order first.</span>
        <button
          type="button"
          onClick={applyUpdate}
          className="px-3 py-1.5 rounded bg-orange-600 hover:bg-orange-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCw size={12} /> Update now
        </button>
        <button
          type="button"
          onClick={() => setIsDismissed(true)}
          aria-label="Update later"
          title="Update later"
          className="text-zinc-400 hover:text-white cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>
    );
  }

  if (isOfflineReady) {
    return (
      <div
        role="status"
        className="fixed bottom-10 left-4 z-40 bg-[#1c1c1c] border border-zinc-800 text-zinc-200 px-4 py-2.5 rounded-lg shadow-xl flex items-center gap-2 text-xs font-medium pointer-events-none"
      >
        <CheckCircle2 size={14} className="text-emerald-400" />
        <span>HalalBite can now open without internet.</span>
      </div>
    );
  }

  return null;
}
