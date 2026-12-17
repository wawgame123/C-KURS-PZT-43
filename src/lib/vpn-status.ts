import { useEffect, useState } from "react";
import { isNativeAndroidApp } from "@/lib/native-app";

function readBridge(): boolean | null {
  try {
    const value = window.GGPKNative?.isVpnActive?.();
    if (typeof value === "boolean") return value;
  } catch {
    /* bridge not ready */
  }
  return null;
}

function readInitialVpn(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.__GGPK?.vpn === "boolean") return window.__GGPK.vpn;
  const fromBridge = readBridge();
  return fromBridge === true;
}

export function useVpnActive() {
  const [active, setActive] = useState(readInitialVpn);

  useEffect(() => {
    let cancelled = false;

    const apply = (value: boolean) => {
      if (!cancelled) setActive(value);
    };

    const pull = async () => {
      const fromBridge = readBridge();
      if (fromBridge !== null) {
        apply(fromBridge);
        return;
      }
      if (typeof window.__GGPK?.vpn === "boolean") {
        apply(window.__GGPK.vpn);
      }
      if (!isNativeAndroidApp()) return;
      try {
        const response = await fetch("/native/vpn", { cache: "no-store" });
        if (!response.ok) return;
        const payload = (await response.json()) as { vpn?: boolean };
        apply(Boolean(payload.vpn));
      } catch {
        /* local server may still be starting */
      }
    };

    const onNative = (event: Event) => {
      const detail = (event as CustomEvent<{ vpn?: boolean }>).detail;
      if (typeof detail?.vpn === "boolean") apply(detail.vpn);
      else void pull();
    };

    void pull();
    window.addEventListener("ggpk-vpn", onNative);
    document.addEventListener("visibilitychange", pull);
    window.addEventListener("focus", pull);
    const timer = window.setInterval(pull, 2500);
    return () => {
      cancelled = true;
      window.removeEventListener("ggpk-vpn", onNative);
      document.removeEventListener("visibilitychange", pull);
      window.removeEventListener("focus", pull);
      window.clearInterval(timer);
    };
  }, []);

  return active;
}
