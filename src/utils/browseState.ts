import { useLayoutEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";

function useBrowseKey(name: string) {
  const { user } = useAuth();
  return `tcf:browse:v1:${user?.id ?? "guest"}:${name}`;
}

// Keep searches and reading positions local to this account and browser tab.
export function useBrowseState<T>(name: string, initial: T) {
  const key = useBrowseKey(name);
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(key);
      return raw === null ? initial : JSON.parse(raw);
    } catch { return initial; }
  });
  useLayoutEffect(() => {
    try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* Private browsing */ }
  }, [key, value]);
  return [value, setValue] as const;
}

export function useBrowseScroll(name: string, ready = true, anchor?: string) {
  const key = useBrowseKey(name + ":scroll");
  useLayoutEffect(() => {
    if (!ready) return;
    let y = 0;
    try { y = Number(sessionStorage.getItem(key)) || 0; } catch { /* Storage disabled */ }
    const target = anchor && document.getElementById(anchor);
    if (target && y < target.getBoundingClientRect().top + window.scrollY) {
      target.scrollIntoView({ block: "start" });
      y = window.scrollY;
    } else {
      window.scrollTo({ top: y, behavior: "instant" });
    }
    // Record before the next route changes the document height.
    const track = () => { y = window.scrollY; };
    const save = () => {
      try { sessionStorage.setItem(key, String(y)); } catch { /* Storage disabled */ }
    };
    window.addEventListener("scroll", track, { passive: true });
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("scroll", track);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [key, ready, anchor]);
}
