import { useEffect, useRef } from "react";
import { AppPager } from "@/components/swipe-pager";
import { VpnBanner } from "@/components/vpn-banner";
import { bindInstallEvents } from "@/lib/pwa-install";
import { refreshLiveSchedule } from "@/lib/schedule/sources";
import { applyDocumentTheme, useScheduleStore } from "@/lib/schedule/store";
import { useVpnActive } from "@/lib/vpn-status";
import { cn } from "@/lib/utils";

export function AppShell() {
  const theme = useScheduleStore((s) => s.theme);
  const layout = useScheduleStore((s) => s.layout);
  const cardSize = useScheduleStore((s) => s.cardSize);
  const vpn = useVpnActive();
  const wasVpn = useRef(false);

  useEffect(() => {
    applyDocumentTheme(theme);
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => applyDocumentTheme("system");
    media.addEventListener("change", sync);
    window.addEventListener("ggpk-theme", sync);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("ggpk-theme", sync);
    };
  }, [theme]);

  useEffect(() => {
    bindInstallEvents();
    void refreshLiveSchedule();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshLiveSchedule();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  useEffect(() => {
    if (wasVpn.current && !vpn) void refreshLiveSchedule();
    wasVpn.current = vpn;
  }, [vpn]);

  return (
    <div
      className={cn(
        "relative isolate flex h-dvh flex-col overflow-hidden bg-bg text-fg",
        layout === "horizontal" && "layout-horizontal",
        `card-size-${cardSize}`,
      )}
    >
      {vpn ? <VpnBanner /> : null}
      <div className="relative min-h-0 flex-1">
        <AppPager />
      </div>
    </div>
  );
}
