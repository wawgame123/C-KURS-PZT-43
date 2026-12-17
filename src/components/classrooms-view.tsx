import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { FieldSelect } from "@/components/field-select";
import { ScheduleStatus } from "@/components/schedule-status";
import { Badge } from "@/components/ui/badge";
import { buildClassroomOccupancy, filterClassrooms } from "@/lib/schedule/occupancy";
import { todayIso } from "@/lib/schedule/parser";
import {
  loadAllDays,
  useScheduleLoadState,
  useScheduleRevision,
} from "@/lib/schedule/sources";
import { useScheduleStore } from "@/lib/schedule/store";
import { useVpnActive } from "@/lib/vpn-status";
import { cn } from "@/lib/utils";

export function ClassroomsView() {
  const revision = useScheduleRevision();
  const loadState = useScheduleLoadState();
  const days = useMemo(() => loadAllDays(), [revision]);
  const today = todayIso();
  const defaultDay =
    days.find((day) => day.date === today)?.dayTitle ?? days[0]?.dayTitle ?? "";
  const [selectedDay, setSelectedDay] = useState(defaultDay);
  const [lessonNumber, setLessonNumber] = useState<number>(1);
  const [search, setSearch] = useState("");
  const layout = useScheduleStore((s) => s.classroomLayout);
  const setLayout = useScheduleStore((s) => s.setClassroomLayout);
  const vpn = useVpnActive();

  useEffect(() => {
    setSelectedDay((current) => {
      if (current && days.some((item) => item.dayTitle === current)) return current;
      return days.find((item) => item.date === today)?.dayTitle ?? days[0]?.dayTitle ?? "";
    });
  }, [days, today]);

  const day = days.find((item) => item.dayTitle === selectedDay) ?? days[0];
  const occupancy = useMemo(
    () => filterClassrooms(buildClassroomOccupancy(day, lessonNumber), search),
    [day, lessonNumber, search],
  );
  const free = occupancy.filter((item) => !item.occupied);
  const occupied = occupancy.filter((item) => item.occupied);
  const showAll = lessonNumber === -1;

  return (
    <div className="px-4 pt-5 sm:px-6">
      <header className="mb-5">
        <p className="text-xs font-medium tracking-[0.18em] text-muted uppercase">ГГПК</p>
        <h1 className="text-2xl font-semibold tracking-tight">Кабинеты</h1>
        <p className="mt-1 text-sm text-muted">Занятость кабинетов</p>
      </header>

      <section
        className="mb-5 rounded-[22px] bg-surface p-3 shadow-[var(--shadow-border)] sm:p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FieldSelect
            label="День"
            value={selectedDay}
            onChange={(event) => setSelectedDay(event.target.value)}
            disabled={days.length === 0}
          >
            {days.map((item) => (
              <option key={item.dayTitle} value={item.dayTitle}>
                {item.dayTitle}
              </option>
            ))}
          </FieldSelect>
          <FieldSelect
            label="Время"
            value={String(lessonNumber)}
            onChange={(event) => setLessonNumber(Number(event.target.value))}
          >
            <option value="-1">Все пары (0–5)</option>
            {[0, 1, 2, 3, 4, 5].map((number) => (
              <option key={number} value={number}>
                {number}-я пара
              </option>
            ))}
          </FieldSelect>
          <label className="block min-w-0 sm:col-span-2 lg:col-span-1">
            <span className="mb-1.5 block text-xs font-medium tracking-wide text-muted">
              Поиск кабинета
            </span>
            <span className="relative block">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <input
                className="h-11 w-full rounded-xl bg-surface-2 pr-3 pl-9 text-sm text-fg shadow-[var(--shadow-border)] outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="204 или общежитие 2"
              />
            </span>
          </label>
          <FieldSelect
            label="Вид"
            value={layout}
            onChange={(event) =>
              setLayout(event.target.value === "horizontal" ? "horizontal" : "vertical")
            }
          >
            <option value="vertical">Вертикально</option>
            <option value="horizontal">Горизонтально</option>
          </FieldSelect>
        </div>
      </section>

      {loadState === "loading" && days.length === 0 ? (
        <ScheduleStatus
          state={loadState}
          title="Загрузка"
          detail="Загружаем расписание."
        />
      ) : days.length === 0 ? (
        <ScheduleStatus
          state={loadState}
          title={vpn ? "Включён VPN" : "Нет дней"}
          detail={
            vpn
              ? "Выключите VPN и нажмите Обновить — иначе расписание с сайта колледжа не загрузится."
              : "Опубликованных дней нет. Обновите."
          }
        />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3">
            <div className="flex items-center justify-between rounded-[18px] border-l-4 border-free bg-surface px-4 py-3 shadow-[var(--shadow-border)]">
              <span className="text-sm text-muted">
                {showAll ? "Свободны все пары" : "Свободно"}
              </span>
              <strong className="text-xl tabular-nums">{free.length}</strong>
            </div>
            <div className="flex items-center justify-between rounded-[18px] border-l-4 border-busy bg-surface px-4 py-3 shadow-[var(--shadow-border)]">
              <span className="text-sm text-muted">
                {showAll ? "Есть занятия" : "Занято"}
              </span>
              <strong className="text-xl tabular-nums">{occupied.length}</strong>
            </div>
          </div>

          {occupancy.length === 0 ? (
            <div className="rounded-[22px] bg-surface px-6 py-10 text-center text-sm text-muted shadow-[var(--shadow-border)]">
              Кабинет по этому запросу не найден.
            </div>
          ) : (
            <div className="space-y-8">
              <ClassroomSection
                title="Свободные кабинеты"
                count={free.length}
                empty="Свободных кабинетов по выбранным условиям нет."
                items={free}
                showAll={showAll}
                layout={layout}
              />
              <ClassroomSection
                title="Занятые кабинеты"
                count={occupied.length}
                empty="Занятых кабинетов по выбранным условиям нет."
                items={occupied}
                showAll={showAll}
                layout={layout}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ClassroomSection({
  title,
  count,
  empty,
  items,
  showAll,
  layout,
}: {
  title: string;
  count: number;
  empty: string;
  items: ReturnType<typeof buildClassroomOccupancy>;
  showAll: boolean;
  layout: "vertical" | "horizontal";
}) {
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Badge>{count}</Badge>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <div
          className={cn(
            "grid gap-3",
            layout === "horizontal" ? "grid-cols-1" : "sm:grid-cols-2",
          )}
        >
          {items.map((room) => (
            <article
              key={room.classroom.key}
              className={cn(
                "rounded-[18px] bg-surface p-4 shadow-[var(--shadow-border)]",
                room.occupied ? "border-l-4 border-busy" : "border-l-4 border-free",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold">Кабинет {room.classroom.number}</div>
                  <div className="text-sm text-muted">{room.classroom.buildingName}</div>
                </div>
                <Badge tone={room.occupied ? "busy" : "free"}>
                  {room.occupied ? "Занят" : "Свободен"}
                </Badge>
              </div>

              {showAll ? (
                <div
                  className={cn(
                    "mt-3 grid gap-2 border-t border-border pt-3",
                    layout === "horizontal" && "md:grid-cols-6",
                  )}
                >
                  {room.lessonStatuses.map((status) => (
                    <div key={status.lessonNumber} className="min-w-0 rounded-xl bg-surface-2 p-2.5">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <strong className="text-xs">{status.lessonNumber}-я пара</strong>
                        <Badge tone={status.occupied ? "busy" : "free"}>
                          {status.occupied ? "Занят" : "Свободен"}
                        </Badge>
                      </div>
                      {status.lessons.map((lesson, index) => (
                        <div key={index} className="mt-1 text-xs text-muted">
                          <div className="font-medium text-fg">{lesson.subject}</div>
                          <div>{lesson.groupName}</div>
                          <div>{lesson.teacher}</div>
                          <div className="tabular-nums">{lesson.time}</div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              ) : room.occupied ? (
                <div className="mt-3 space-y-2 border-t border-border pt-3">
                  {room.lessons.map((lesson, index) => (
                    <div key={index} className="text-sm text-muted">
                      <div className="font-medium text-fg">{lesson.subject}</div>
                      <div>{lesson.groupName}</div>
                      <div>{lesson.teacher}</div>
                      <div className="tabular-nums">{lesson.time}</div>
                    </div>
                  ))}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
