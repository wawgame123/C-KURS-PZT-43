import { CalendarDays, DoorOpen, Settings, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ClassroomsView } from "@/components/classrooms-view";
import { ConflictsView } from "@/components/conflicts-view";
import { ScheduleView } from "@/components/schedule-view";
import { SettingsView } from "@/components/settings-view";
import { useScheduleStore } from "@/lib/schedule/store";
import { useHorizontalSwipe } from "@/lib/use-horizontal-swipe";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "classrooms", label: "Кабинеты", icon: DoorOpen },
  { id: "pairs", label: "Пары", icon: CalendarDays },
  { id: "settings", label: "Настройки", icon: Settings },
  { id: "conflicts", label: "Конфликты", icon: TriangleAlert },
] as const;

const BASE_TAB_COUNT = 3;
const DESKTOP_TAB_ORDER = [1, 0, 2, 3];
const LOCAL_BROWSER = import.meta.env.MODE === "local-browser";
const DESKTOP_QUERY = "(min-width: 900px) and (hover: hover) and (pointer: fine)";

function subscribeDesktop(notify: () => void) {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

function isDesktop() {
  return LOCAL_BROWSER && window.matchMedia(DESKTOP_QUERY).matches;
}

function isServerDesktop() {
  return false;
}

function clampIndex(value: number, count: number) {
  return Math.max(0, Math.min(count - 1, value));
}

export function AppPager() {
  const showConflicts = useScheduleStore((s) => s.showConflicts);
  const pageCount = showConflicts ? TABS.length : BASE_TAB_COUNT;
  const desktopOrder = DESKTOP_TAB_ORDER.filter((tab) => tab < pageCount);
  const [index, setIndex] = useState(1);
  const indexRef = useRef(index);
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktop, isServerDesktop);

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  const goTo = useCallback((next: number) => {
    const clamped = clampIndex(next, pageCount);
    setIndex(clamped);
    indexRef.current = clamped;
  }, [pageCount]);

  useEffect(() => {
    if (index >= pageCount) goTo(pageCount - 1);
  }, [index, pageCount, goTo]);

  const swipe = useHorizontalSwipe({
    enabled: !desktop,
    onCommit: (direction) => {
      goTo(indexRef.current + direction);
    },
    atEdge: (direction) => {
      const current = indexRef.current;
      return (
        (current <= 0 && direction === -1) ||
        (current >= pageCount - 1 && direction === 1)
      );
    },
  });

  const goToPage = useCallback(
    (next: number) => {
      swipe.settle();
      goTo(next);
    },
    [goTo, swipe.settle],
  );

  const pageDx = swipe.dragging ? swipe.dx : 0;
  const progress = index - pageDx / Math.max(swipe.width, 1);
  const selectPage = desktop ? goTo : goToPage;
  const shiftFor = (tab: number) =>
    desktop ? desktopOrder.indexOf(tab) - desktopOrder.indexOf(index) : tab - index;

  return (
    <>
      {desktop && <DesktopNavigation index={index} order={desktopOrder} onSelect={selectPage} />}
      <div className="schedule-workspace absolute inset-x-0 top-0 bottom-[calc(var(--app-tabbar)+env(safe-area-inset-bottom,0px))] mx-auto max-w-6xl">
        <div
          ref={swipe.frameRef}
          data-swipe-root
          className="relative h-full min-h-0 overflow-hidden overscroll-x-none touch-pan-y"
        >
          <PagePanel
            active={index === 0}
            shift={shiftFor(0)}
            dx={pageDx}
            dragging={swipe.dragging}
            vertical={desktop}
          >
            <ClassroomsView />
          </PagePanel>
          <PagePanel
            active={index === 1}
            shift={shiftFor(1)}
            dx={pageDx}
            dragging={swipe.dragging}
            vertical={desktop}
          >
            <ScheduleView />
          </PagePanel>
          <PagePanel
            active={index === 2}
            shift={shiftFor(2)}
            dx={pageDx}
            dragging={swipe.dragging}
            vertical={desktop}
          >
            <SettingsView />
          </PagePanel>
          {showConflicts && (
            <PagePanel
              active={index === 3}
              shift={shiftFor(3)}
              dx={pageDx}
              dragging={swipe.dragging}
              vertical={desktop}
            >
              <ConflictsView />
            </PagePanel>
          )}
        </div>
      </div>
      {!desktop && (
        <TabBar
          count={pageCount}
          progress={progress}
          dragging={swipe.dragging}
          onSelect={selectPage}
        />
      )}
    </>
  );
}

function DesktopNavigation({
  index,
  order,
  onSelect,
}: {
  index: number;
  order: number[];
  onSelect: (next: number) => void;
}) {
  return (
    <aside className="schedule-sidebar">
      <div className="schedule-sidebar-brand">
        <img src="/brand-mark.png" width="38" height="38" alt="" />
        <span>Расписание<br />ГГПК</span>
      </div>
      <nav aria-label="Разделы расписания">
        {order.map((tabIndex) => {
          const { id, label, icon: Icon } = TABS[tabIndex];
          return (
            <button
              key={id}
              type="button"
              aria-current={index === tabIndex ? "page" : undefined}
              onClick={() => onSelect(tabIndex)}
            >
              <Icon size={20} aria-hidden />
              {label}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

function PagePanel({
  children,
  active,
  shift,
  dx,
  dragging,
  vertical,
}: {
  children: ReactNode;
  active: boolean;
  shift: number;
  dx: number;
  dragging: boolean;
  vertical: boolean;
}) {
  return (
    <div
      className={cn(
        "absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-y-contain",
        dragging
          ? "transition-none"
          : "transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        !active && "pointer-events-none",
      )}
      style={{
        transform: vertical
          ? `translate3d(0, ${shift * 100}%, 0)`
          : `translate3d(calc(${shift * 100}% + ${dx}px), 0, 0)`,
      }}
      aria-hidden={!active}
      inert={!active}
    >
      {children}
    </div>
  );
}

function TabBar({
  count,
  progress,
  dragging,
  onSelect,
}: {
  count: number;
  progress: number;
  dragging: boolean;
  onSelect: (index: number) => void;
}) {
  const activeIndex = clampIndex(Math.round(progress), count);

  return (
    <nav
      aria-label="Разделы расписания"
      data-swipe-ignore
      className="absolute inset-x-0 bottom-0 z-50 border-t border-border/80 bg-surface"
    >
      <div className="mx-auto max-w-6xl px-2 pt-1 pb-[env(safe-area-inset-bottom,0px)]">
        <div
          className="relative grid h-12"
          style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
        >
          <div
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-y-0 left-0 px-1",
              !dragging &&
                "transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            )}
            style={{ width: `${100 / count}%`, transform: `translate3d(${progress * 100}%, 0, 0)` }}
          >
            <div className="h-full rounded-xl bg-primary/10" />
          </div>
          {TABS.slice(0, count).map((item, tabIndex) => {
            const active = tabIndex === activeIndex;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                data-swipe-ignore
                onClick={(event) => {
                  event.stopPropagation();
                  onSelect(tabIndex);
                }}
                className={cn(
                  "relative z-10 flex h-12 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium tracking-wide transition-colors duration-150",
                  active ? "text-primary" : "text-muted",
                )}
              >
                <Icon className="size-5" strokeWidth={active ? 2.2 : 1.8} />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
