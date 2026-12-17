import { ShieldAlert } from "lucide-react";

export function VpnBanner() {
  return (
    <div className="shrink-0 px-3 pt-[max(0.55rem,env(safe-area-inset-top))] pb-2">
      <div className="mx-auto flex max-w-6xl gap-3 rounded-2xl bg-busy-bg px-3.5 py-3 text-sm text-fg shadow-[var(--shadow-border)]">
        <ShieldAlert className="mt-0.5 size-5 shrink-0 text-busy" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-semibold">Выключите VPN</p>
          <p className="mt-0.5 text-[13px] leading-snug text-muted">
            С включённым VPN приложение не будет корректно работать: сайт колледжа
            может не отдать расписание.
          </p>
        </div>
      </div>
    </div>
  );
}
