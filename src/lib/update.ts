import { toast } from "@/lib/toast";

const UPDATE_APPLIED_KEY = "mussa:update-applied";
const RELOAD_GUARD_MS = 20_000;

/* ---------------- observable state ---------------- */
let refreshing = false;
let updateAvailable = false;
let checking = false;

const updateListeners = new Set<(v: boolean) => void>();

export const isUpdateAvailable = () => updateAvailable;

export const subscribeUpdateAvailable = (cb: (v: boolean) => void) => {
  updateListeners.add(cb);
  return () => {
    updateListeners.delete(cb);
  };
};

const setUpdateAvailable = (v: boolean) => {
  if (updateAvailable === v) return;
  updateAvailable = v;
  updateListeners.forEach((l) => {
    try { l(v); } catch { /* noop */ }
  });
};

/* ---------------- HTML signature (robust) ---------------- */
const getSignature = (html: string): string => {
  // Prefer build-injected meta — most reliable.
  const meta =
    html.match(/<meta\s+name=["']app-version["']\s+content=["']([^"']+)["']/i) ||
    html.match(/<meta\s+content=["']([^"']+)["']\s+name=["']app-version["']/i);
  if (meta) return `v:${meta[1]}`;

  // Fallback: sorted Vite asset names.
  const scripts = (html.match(/\/assets\/[A-Za-z0-9_\-.]+\.js/g) || []).sort();
  if (scripts.length) return `s:${scripts.join("|")}`;

  // Last resort — still produces a stable per-build fingerprint.
  return `l:${html.length}`;
};

/* ---------------- "Update installed" toast + reload guard ---------------- */
const justReloadedForUpdate = (() => {
  if (typeof window === "undefined") return false;
  try {
    const v = sessionStorage.getItem(UPDATE_APPLIED_KEY);
    if (!v) return false;
    const t = parseInt(v, 10) || 0;
    return Date.now() - t < RELOAD_GUARD_MS;
  } catch {
    return false;
  }
})();

if (typeof window !== "undefined" && justReloadedForUpdate) {
  try { sessionStorage.removeItem(UPDATE_APPLIED_KEY); } catch {}
  window.addEventListener(
    "load",
    () => {
      setTimeout(() => toast.success("Update installed"), 500);
    },
    { once: true }
  );
}

/* ---------------- SW helpers ---------------- */
const hadController =
  typeof navigator !== "undefined" &&
  "serviceWorker" in navigator &&
  !!navigator.serviceWorker.controller;

const postToActive = (msg: unknown) => {
  try { navigator.serviceWorker?.controller?.postMessage(msg); } catch {}
};

/** Aggressively clear runtime caches so the next navigation hits the network. */
const clearRuntimeCaches = async (): Promise<void> => {
  // Ask the SW (best-effort; older SW versions may not understand this).
  postToActive({ type: "CLEAR_RUNTIME" });

  if (typeof caches === "undefined") return;
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(
          (k) =>
            k.startsWith("mussa-runtime-") ||
            k.startsWith("mussa-precache-")
        )
        .map((k) => caches.delete(k))
    );
  } catch {
    /* ignore */
  }
};

const waitForControllerChange = (ms: number): Promise<boolean> =>
  new Promise((resolve) => {
    let done = false;
    const finish = (v: boolean) => {
      if (done) return;
      done = true;
      try {
        navigator.serviceWorker.removeEventListener("controllerchange", onChange);
      } catch {}
      resolve(v);
    };
    const onChange = () => finish(true);
    try {
      navigator.serviceWorker.addEventListener("controllerchange", onChange);
    } catch {
      finish(false);
      return;
    }
    setTimeout(() => finish(false), ms);
  });

const waitForInstalled = (
  worker: ServiceWorker,
  ms = 5000
): Promise<void> =>
  new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      try {
        worker.removeEventListener("statechange", onState);
      } catch {}
      resolve();
    };
    const onState = () => {
      if (
        worker.state === "installed" ||
        worker.state === "activated" ||
        worker.state === "redundant"
      ) {
        finish();
      }
    };
    try {
      worker.addEventListener("statechange", onState);
    } catch {
      finish();
      return;
    }
    // Already terminal?
    if (
      worker.state === "installed" ||
      worker.state === "activated" ||
      worker.state === "redundant"
    ) {
      finish();
      return;
    }
    setTimeout(finish, ms);
  });

/* ---------------- global listeners ---------------- */
if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  // If a new SW takes over spontaneously, reload — but never right after a
  // deliberate applyUpdate, and never on first install (nothing to update to).
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return;
    if (refreshing) return;
    if (justReloadedForUpdate) return; // avoid reload loops
    refreshing = true;
    window.location.reload();
  });

  // The SW itself can detect a version change on any navigation and notify us.
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
    const data = event.data;
    if (data && data.type === "APP_UPDATED") {
      setUpdateAvailable(true);
      showUpdateToast(false);
    }
  });
}

/* ---------------- applyUpdate ---------------- */
export async function applyUpdate(): Promise<void> {
  if (refreshing) return;
  refreshing = true;

  try {
    sessionStorage.setItem(UPDATE_APPLIED_KEY, String(Date.now()));
  } catch {}

  try {
    // 1) Nuke stale runtime caches so the reload hits fresh HTML.
    await clearRuntimeCaches();

    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) {
      // 2) Ask the browser to re-fetch sw.js (in case a new SW was published).
      await reg.update().catch(() => {});

      let waiting = reg.waiting;

      // 3) If a SW is currently installing, wait for it to finish.
      if (!waiting && reg.installing) {
        await waitForInstalled(reg.installing, 5000);
        waiting = reg.waiting;
      }

      // 4) If a new SW is waiting, activate it and wait for it to take over.
      if (waiting) {
        const changed = waitForControllerChange(6000);
        waiting.postMessage({ type: "SKIP_WAITING" });
        await changed;
        // controllerchange handler bails (refreshing=true); we reload ourselves.
      }
    }
  } catch {
    /* fall through to reload */
  }

  window.location.href = `/?v=${Date.now()}`;
}

/* ---------------- checkForUpdate ---------------- */
/**
 * manual = true  → shows "up to date" / error toasts (user clicked a button).
 * manual = false → silent; only shows the "Update available" toast if found.
 * Returns true if an update is available.
 */
export async function checkForUpdate(manual = false): Promise<boolean> {
  if (checking) return updateAvailable;
  checking = true;

  try {
    // 1) Kick the SW registration to check for a new sw.js.
    let swUpdate = false;
    try {
      const reg = await navigator.serviceWorker?.getRegistration?.();
      if (reg) {
        reg.update().catch(() => {});
        if (reg.waiting || reg.installing) swUpdate = true;
      }
    } catch {}

    if (swUpdate) {
      setUpdateAvailable(true);
      showUpdateToast(manual);
      return true;
    }

    // 2) Compare HTML signature against the live HTML (primary detector when
    //    sw.js is unchanged between deploys).
    const current = getSignature(document.documentElement.outerHTML);

    const res = await fetch(`/?v=${Date.now()}`, {
      cache: "no-store",
      headers: { "X-Update-Check": "1" }, // tells SW to bypass its cache
    });

    if (!res.ok) {
      if (manual) toast.error("Could not check for updates — you may be offline");
      return false;
    }

    const latest = getSignature(await res.text());
    const found = !!(latest && current && latest !== current);

    if (found) {
      setUpdateAvailable(true);
      showUpdateToast(manual);
    } else if (manual) {
      setUpdateAvailable(false);
      toast.success("App is already up to date");
    }
    return found;
  } catch {
    if (manual) toast.error("Could not check for updates — you may be offline");
    return false;
  } finally {
    checking = false;
  }
}

const showUpdateToast = (manual: boolean) => {
  toast("New version available", {
    id: "app-update",
    duration: manual ? 8000 : 12000,
    action: { label: "Update Now", onClick: () => void applyUpdate() },
  });
};

/* ---------------- Auto-check on open / resume / focus ---------------- */
if (typeof window !== "undefined" && hadController) {
  let lastAuto = 0;
  const AUTO_CHECK_MS = 60_000;

  const autoCheck = () => {
    if (justReloadedForUpdate) return;
    const now = Date.now();
    if (now - lastAuto < AUTO_CHECK_MS) return;
    lastAuto = now;
    void checkForUpdate(false);
  };

  window.addEventListener("load", autoCheck, { once: true });
  window.addEventListener("focus", autoCheck);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") autoCheck();
  });
}
