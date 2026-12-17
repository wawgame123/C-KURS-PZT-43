import { FieldSelect } from "@/components/field-select";
import { PhoneInstallCard } from "@/components/phone-install";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useCustomSchedules } from "@/lib/schedule/custom-sources";
import {
  additionalSchedules,
  getDepartmentTitle,
  NEW_DEPARTMENT,
  OTHER_DEPARTMENT,
  resolveImportDepartment,
  visibleDepartments,
} from "@/lib/schedule/departments";
import {
  deleteCustomSchedule,
  importCustomSchedule,
  loadFullCatalog,
  useScheduleRevision,
} from "@/lib/schedule/sources";
import { applyDocumentTheme, useScheduleStore } from "@/lib/schedule/store";
import { ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";

const fieldClass =
  "h-11 w-full min-w-0 rounded-xl bg-surface-2 px-3 text-sm text-fg shadow-[var(--shadow-border)] outline-none transition-[box-shadow] duration-150 focus-visible:ring-2 focus-visible:ring-ring/40";

export function SettingsView() {
  const revision = useScheduleRevision();
  const theme = useScheduleStore((s) => s.theme);
  const layout = useScheduleStore((s) => s.layout);
  const cardSize = useScheduleStore((s) => s.cardSize);
  const defaultTargetMode = useScheduleStore((s) => s.defaultTargetMode);
  const defaultGroup = useScheduleStore((s) => s.defaultGroup);
  const defaultTeacher = useScheduleStore((s) => s.defaultTeacher);
  const showConflicts = useScheduleStore((s) => s.showConflicts);
  const setShowConflicts = useScheduleStore((s) => s.setShowConflicts);
  const setTheme = useScheduleStore((s) => s.setTheme);
  const setLayout = useScheduleStore((s) => s.setLayout);
  const setCardSize = useScheduleStore((s) => s.setCardSize);
  const setDefaultTargetMode = useScheduleStore((s) => s.setDefaultTargetMode);
  const setDefaultGroup = useScheduleStore((s) => s.setDefaultGroup);
  const setDefaultTeacher = useScheduleStore((s) => s.setDefaultTeacher);

  const catalog = useMemo(() => loadFullCatalog(), [revision]);
  const customSchedules = additionalSchedules(useCustomSchedules());
  const [openExtra, setOpenExtra] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [departmentChoice, setDepartmentChoice] = useState(OTHER_DEPARTMENT);
  const [departmentInput, setDepartmentInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const departments = [...new Set([...visibleDepartments(), OTHER_DEPARTMENT])];
  const selectedDepartment =
    departmentChoice === NEW_DEPARTMENT || departments.includes(departmentChoice)
      ? departmentChoice
      : OTHER_DEPARTMENT;

  async function onAdd() {
    const department = resolveImportDepartment(selectedDepartment, departmentInput);
    if (!department) {
      setError("Введи название своего отделения.");
      return;
    }

    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const result = await importCustomSchedule(urlInput, titleInput, department);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const groups = result.groups.length ? result.groups.join(", ") : "группы подтянулись";
      setMessage(`Добавлено: ${result.title} (${groups})`);
      setUrlInput("");
      setTitleInput("");
      setDepartmentChoice(department);
      setDepartmentInput("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-4 pt-5 sm:px-6">
      <header className="mb-5">
        <p className="text-xs font-medium tracking-[0.18em] text-muted uppercase">ГГПК</p>
        <h1 className="text-2xl font-semibold tracking-tight">Настройки</h1>
      </header>

      <div className="space-y-4 pb-6">
        {import.meta.env.MODE !== "local-browser" && <PhoneInstallCard />}

        <section className="rounded-[22px] bg-surface p-4 shadow-[var(--shadow-border)]">
          <h2 className="mb-3 text-base font-semibold">Оформление</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldSelect
              label="Тема"
              value={theme}
              onChange={(event) => {
                const value = event.target.value;
                const next =
                  value === "system" ||
                  value === "navy" ||
                  value === "dark" ||
                  value === "light"
                    ? value
                    : "system";
                setTheme(next);
                applyDocumentTheme(next);
              }}
            >
              <option value="system">Система</option>
              <option value="dark">Тёмная</option>
              <option value="navy">Тёмно-синяя</option>
              <option value="light">Светлая</option>
            </FieldSelect>
            <FieldSelect
              label="Режим отображения"
              hint="Горизонтальный вид работает только при выбранной группе."
              value={layout}
              onChange={(event) =>
                setLayout(event.target.value === "horizontal" ? "horizontal" : "vertical")
              }
            >
              <option value="vertical">Вертикально</option>
              <option value="horizontal">Горизонтально</option>
            </FieldSelect>
            <FieldSelect
              label="Размер карточек"
              value={cardSize}
              onChange={(event) => {
                const size = event.target.value;
                if (size === "min" || size === "medium" || size === "max") setCardSize(size);
              }}
            >
              <option value="max">Максимум</option>
              <option value="medium">Средний</option>
              <option value="min">Минимум</option>
            </FieldSelect>
          </div>
        </section>

        <section className="rounded-[22px] bg-surface p-4 shadow-[var(--shadow-border)]">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h2 id="conflicts-switch-label" className="text-base font-semibold">
                Конфликты в расписании
              </h2>
              <p id="conflicts-switch-hint" className="mt-0.5 text-sm text-muted">
                Показывать вкладку «Конфликты»: преподаватель сразу на двух парах или два занятия
                в одном кабинете в одно время.
              </p>
            </div>
            <Switch
              checked={showConflicts}
              onCheckedChange={setShowConflicts}
              aria-labelledby="conflicts-switch-label"
              aria-describedby="conflicts-switch-hint"
            />
          </div>
        </section>

        <section className="rounded-[22px] bg-surface p-4 shadow-[var(--shadow-border)]">
          <h2 className="mb-3 text-base font-semibold">По умолчанию</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldSelect
              label="Открывать как"
              value={defaultTargetMode}
              onChange={(event) =>
                setDefaultTargetMode(
                  event.target.value === "teacher" ? "teacher" : "student",
                )
              }
            >
              <option value="student">Учащийся</option>
              <option value="teacher">Преподаватель</option>
            </FieldSelect>
            {defaultTargetMode === "student" ? (
              <FieldSelect
                label="Группа по умолчанию"
                value={defaultGroup}
                onChange={(event) => setDefaultGroup(event.target.value)}
              >
                <option value="">Не выбрано</option>
                {catalog.groups.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </FieldSelect>
            ) : (
              <FieldSelect
                label="Преподаватель по умолчанию"
                value={defaultTeacher}
                onChange={(event) => setDefaultTeacher(event.target.value)}
              >
                <option value="">Не выбрано</option>
                {catalog.teachers.map((teacher) => (
                  <option key={teacher} value={teacher}>
                    {teacher}
                  </option>
                ))}
              </FieldSelect>
            )}
          </div>
        </section>

        <section className="rounded-[22px] bg-surface shadow-[var(--shadow-border)]">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
            onClick={() => setOpenExtra((open) => !open)}
          >
            <span>
              <span className="block text-base font-semibold">Дополнительные расписания</span>
              <span className="mt-0.5 block text-xs text-muted">
                {customSchedules.length
                  ? `Добавлено: ${customSchedules.length}`
                  : "Новая специальность с сайта колледжа"}
              </span>
            </span>
            <ChevronDown
              className={cn(
                "size-5 shrink-0 text-muted transition-transform duration-200",
                openExtra && "rotate-180",
              )}
            />
          </button>
          {openExtra ? (
            <div className="space-y-3 border-t border-black/5 px-4 pt-3 pb-4 dark:border-white/10">
              <p className="text-sm text-muted">
                Вставь ссылку на HTML-файл расписания с сайта колледжа.
                Названия групп писать не нужно — они сами возьмутся из таблицы.
              </p>
              <label className="block" data-swipe-ignore>
                <span className="mb-1.5 block text-xs font-medium tracking-wide text-muted">
                  Ссылка
                </span>
                <input
                  className={fieldClass}
                  value={urlInput}
                  onChange={(event) => setUrlInput(event.target.value)}
                  placeholder="https://ggpk.by/Raspisanie/Files/XXXX.html"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                />
              </label>
              <label className="block" data-swipe-ignore>
                <span className="mb-1.5 block text-xs font-medium tracking-wide text-muted">
                  Название направления (необязательно)
                </span>
                <input
                  className={fieldClass}
                  value={titleInput}
                  onChange={(event) => setTitleInput(event.target.value)}
                />
              </label>
              <FieldSelect
                label="Отделение"
                value={selectedDepartment}
                onChange={(event) => setDepartmentChoice(event.target.value)}
              >
                {departments.map((department) => (
                  <option key={department} value={department}>
                    {getDepartmentTitle(department)}
                  </option>
                ))}
                <option value={NEW_DEPARTMENT}>Своё отделение</option>
              </FieldSelect>
              {selectedDepartment === NEW_DEPARTMENT && (
                <label className="block" data-swipe-ignore>
                  <span className="mb-1.5 block text-xs font-medium tracking-wide text-muted">
                    Название отделения
                  </span>
                  <input
                    className={fieldClass}
                    value={departmentInput}
                    onChange={(event) => setDepartmentInput(event.target.value)}
                    maxLength={80}
                  />
                </label>
              )}
              <Button onClick={() => void onAdd()} disabled={busy || !urlInput.trim()}>
                {busy ? "Проверяю…" : "Добавить"}
              </Button>
              {error ? <p className="text-sm text-red-500">{error}</p> : null}
              {message ? <p className="text-sm text-muted">{message}</p> : null}
              {customSchedules.length > 0 ? (
                <ul className="divide-y divide-black/5 dark:divide-white/10">
                  {customSchedules.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3 py-2.5">
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-fg">{item.title}</span>
                        <span className="block text-xs text-muted">
                          {getDepartmentTitle(item.department ?? OTHER_DEPARTMENT)}
                        </span>
                        <span className="block truncate text-xs text-muted">{item.url}</span>
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void deleteCustomSchedule(item.id)}
                      >
                        Удалить
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </section>

        <Button
          variant="secondary"
          onClick={() => {
            localStorage.removeItem("ggpk-schedule-settings");
            localStorage.removeItem("ggpk-schedule-live-cache");
            sessionStorage.removeItem("ggpk-defaults-applied");
            window.location.reload();
          }}
        >
          Сбросить настройки
        </Button>
      </div>
    </div>
  );
}
