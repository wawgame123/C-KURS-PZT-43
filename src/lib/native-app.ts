export function isNativeAndroidApp() {
  if (typeof navigator === "undefined") return false;
  return /GGPKApp\/1\.0/.test(navigator.userAgent);
}

declare global {
  interface Window {
    GGPKNative?: {
      isVpnActive?: () => boolean;
      isSystemDark?: () => boolean;
      setAppTheme?: (theme: ThemeMode) => void;
      saveAsset?: (assetPath: string, fileName: string, mime: string) => string;
    };
    __GGPK?: {
      systemDark?: boolean;
      vpn?: boolean;
    };
  }
}
import type { ThemeMode } from "@/lib/schedule/types";

