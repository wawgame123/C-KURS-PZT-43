import { Button } from "@/components/ui/button";
import { isNativeAndroidApp } from "@/lib/native-app";
import { Download } from "lucide-react";
import { useEffect, useState } from "react";

const APK_HREF = "/ggpk-schedule.apk";
const APK_NAME = "Raspisanie-GGPK.apk";
const APK_MIME = "application/vnd.android.package-archive";

async function saveFile(href: string, name: string, mime: string) {
  const response = await fetch(href, { cache: "no-store" });
  if (!response.ok) throw new Error("file missing");
  const blob = new Blob([await response.arrayBuffer()], { type: mime });
  const file = new File([blob], name, { type: mime });
  const share = navigator.share?.bind(navigator);
  const canShare = navigator.canShare?.({ files: [file] }) ?? false;
  if (share && canShare) {
    try {
      await share({ files: [file], title: name });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      throw error;
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

export function PhoneInstallCard() {
  const [nativeApp, setNativeApp] = useState(false);
  const [download, setDownload] = useState<"idle" | "busy" | "saved" | "error">("idle");

  useEffect(() => {
    setNativeApp(isNativeAndroidApp());
  }, []);

  if (nativeApp) return null;

  const onDownloadApk = async () => {
    setDownload("busy");
    try {
      await saveFile(APK_HREF, APK_NAME, APK_MIME);
      setDownload("saved");
    } catch {
      setDownload("error");
    }
  };

  return (
    <section
      data-swipe-ignore
      className="rounded-[22px] bg-surface p-4 shadow-[var(--shadow-border)]"
    >
      <h2 className="mb-2 text-base font-semibold">Приложение для Android</h2>
      <p className="text-sm text-muted">
        Скачайте APK и установите на телефон. Расписание загружается с сайта колледжа прямо с устройства.
      </p>
      <Button
        type="button"
        className="mt-4 w-full"
        disabled={download === "busy"}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => void onDownloadApk()}
      >
        <Download className="size-4" aria-hidden="true" />
        {download === "busy" ? "Скачивание…" : "Скачать APK"}
      </Button>
      {download === "error" ? (
        <p className="mt-3 text-xs text-busy">
          Не удалось скачать файл. Нажмите ещё раз.
        </p>
      ) : download === "saved" ? (
        <p className="mt-3 text-xs text-subtle">
          Файл сохранён в папку «Загрузки».
        </p>
      ) : (
        <p className="mt-3 text-xs text-subtle">
          Если APK сохранится как ZIP — переименуйте его в{" "}
          <span className="text-fg">Raspisanie-GGPK.apk</span> и откройте. В
          настройках телефона разрешите установку из этого источника.
        </p>
      )}
    </section>
  );
}
