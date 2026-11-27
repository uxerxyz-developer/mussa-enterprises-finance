/** SSR-safe Service Worker registration (production published app only). */
import { checkForUpdate } from "./update";
import { APP_VERSION } from "./version";

function isPreviewHost(): boolean {
  const h = window.location.hostname.toLowerCase();
  const label = h.split(".")[0] ?? "";
  if (/\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(h) && (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label) || /^project--.+-dev$/.test(label))) return true;
  return /(^|\.)lovableproject(-dev)?\.com$/.test(h) || /(^|\.)beta\.lovable\.dev$/.test(h);
}

async function unregisterAll() {
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.filter((r) => r.active?.scriptURL.endsWith("/sw.js")).map((r) => r.unregister()));
  } catch { /* ignore */ }
}

/** How often to silently check while the app stays open. */
const CHECK_INTERVAL_MS = 20 * 60 * 1000; // 20 minutes
/** Debounce: ignore triggers that fire within this window (focus + visibility often do). */
const MIN_GAP_MS = 30 * 1000;

export function registerServiceWorker() {
  if (typeof window === "undefined") return;
  if (!("serviceWorker" in navigator)) return;
  let inIframe = false;
  try { inIframe = window.self !== window.top; } catch { inIframe = true; }
  const off = new URLSearchParams(window.location.search).get("sw") === "off";
  if (!import.meta.env.PROD || inIframe || isPreviewHost() || off) { void unregisterAll(); return; }

  let lastCheck = 0;

  /** Silent check: refetch sw.js + compare app signatures (toast only if newer). */
  const runUpdateCheck = async (reg: ServiceWorkerRegistration | null) => {
    const now = Date.now();
    if (now - lastCheck < MIN_GAP_MS) return;
    lastCheck = now;
    try { await reg?.update(); } catch { /* offline, ignore */ }
    void checkForUpdate(false);
  };

  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register(`/sw.js?v=${APP_VERSION}`, { scope: "/" });

      // New SW found → check app signature immediately for a faster toast.
      // NOTE: we do NOT auto-SKIP_WAITING here; the user decides via "Update Now".
      // (applyUpdate() in update.ts sends SKIP_WAITING on user click.)
      reg.addEventListener("updatefound", () => {
        void checkForUpdate(false);
      });

      // 1) Check on launch.
      void runUpdateCheck(reg);

      // 2) Check periodically while the app stays open.
      setInterval(() => void runUpdateCheck(reg), CHECK_INTERVAL_MS);

      // 3) Check when the user returns to the app (mobile resume).
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") void runUpdateCheck(reg);
      });

      // 4) Check on window focus (covers browsers where visibilitychange is flaky).
      window.addEventListener("focus", () => void runUpdateCheck(reg));

      // Note: the `controllerchange` reload logic lives in update.ts, guarded by
      // `refreshing` + `hadController` so it fires at most once and never on
      // first install. Keeping it in one place avoids double-reload races.
    } catch (err) {
      console.warn("[SW] registration failed:", err);
    }
  };

  if (document.readyState === "complete") void register();
  else window.addEventListener("load", () => void register(), { once: true });
}
