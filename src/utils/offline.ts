import { useSyncExternalStore } from "react";

type InstallPrompt = Event & { prompt: () => Promise<unknown> };
let install: InstallPrompt | null = null;
let status: "unavailable" | "preparing" | "ready" | "update" | "failed" = "unavailable";
const listeners = new Set<() => void>();
function emit() { for (const listener of listeners) listener(); }
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  status = "preparing";
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    install = event as InstallPrompt;
    emit();
  });
  window.addEventListener("appinstalled", () => { install = null; emit(); });
  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      const check = () => {
        status = reg.waiting && reg.active ? "update" : reg.active ? "ready" : reg.installing ? "preparing" : "failed";
        emit();
      };
      const watch = () => { reg.installing?.addEventListener("statechange", check); check(); };
      reg.addEventListener("updatefound", watch);
      watch();
      navigator.serviceWorker.ready.then(check);
    } catch {
      status = "failed";
      emit();
    }
  };
  void register();
  window.addEventListener("online", () => { if (status === "failed") void register(); });
}

export function useOfflineStatus() {
  return {
    status: useSyncExternalStore(subscribe, () => status),
    canInstall: useSyncExternalStore(subscribe, () => Boolean(install)),
    prompt: async () => {
      const event = install;
      install = null;
      emit();
      await event?.prompt();
    },
  };
}

function subscribeNetwork(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}
export function useOnline() {
  return useSyncExternalStore(subscribeNetwork, () => navigator.onLine);
}
