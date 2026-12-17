import { CalendarRange } from "lucide-react";
import { Button } from "@/components/ui/button";
import { refreshLiveSchedule, type ScheduleLoadState } from "@/lib/schedule/sources";

export function ScheduleStatus({
  state,
  title,
  detail,
}: {
  state: ScheduleLoadState;
  title: string;
  detail: string;
}) {
  return (
    <div className="flex flex-col items-center rounded-[22px] bg-surface px-6 py-16 text-center shadow-[var(--shadow-border)]">
      <CalendarRange className="mb-3 size-8 text-muted" />
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 max-w-sm text-sm text-muted">{detail}</p>
      {state !== "loading" ? (
        <Button className="mt-5" onClick={() => void refreshLiveSchedule()}>
          Обновить
        </Button>
      ) : null}
    </div>
  );
}
