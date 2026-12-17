import { createRoot } from "react-dom/client";
import { AppShell } from "@/components/app-shell";
import { applyDocumentTheme, useScheduleStore } from "@/lib/schedule/store";
import "../src/styles.css";
import "./desktop.css";

applyDocumentTheme(useScheduleStore.getState().theme);
createRoot(document.getElementById("app")!).render(<AppShell />);
