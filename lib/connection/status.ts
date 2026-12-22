const CHECK_TIMEOUT_MS = 5_000;

/** "unknown" until the first answer. */
export type ServerState = "unknown" | "reachable" | "unreachable";

let state: ServerState = "unknown";
let current: Promise<void> | null = null;
const listeners = new Set<(state: ServerState, before: ServerState) => void>();

function change(next: ServerState) {
  if (next === state) return;
  const before = state;
  state = next;
  listeners.forEach((listener) => listener(next, before));
}

export const getServerState = () => state;

export function subscribeToServer(
  listener: (state: ServerState, before: ServerState) => void,
) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Runs when the server answers again after it could not be reached. */
export const onReconnected = (listener: () => void) =>
  subscribeToServer((next, before) => {
    if (next === "reachable" && before === "unreachable") listener();
  });

/** The server answered a request. */
export const noteAnswer = () => change("reachable");

/**
 * Asks the server whether it can receive sales. The browser's own "online"
 * only means that there is a network, not that the server can be reached.
 */
export function checkServer(): Promise<void> {
  current ??= isServerReady()
    .then((isReady) => change(isReady ? "reachable" : "unreachable"))
    .finally(() => {
      current = null;
    });
  return current;
}

async function isServerReady(): Promise<boolean> {
  try {
    const response = await fetch("/api/v1/health/ready", {
      cache: "no-store",
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    // A Wi-Fi login page answers too, but not with this.
    return response.ok && (await response.json()).status === "ready";
  } catch {
    return false;
  }
}
