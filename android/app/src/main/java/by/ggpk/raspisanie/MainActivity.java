package by.ggpk.raspisanie;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {
    private static final String APP_THEME_KEY = "app-theme";
    private WebView webView;
    private String appTheme = "system";
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback vpnCallback;
    private ConnectivityManager.NetworkCallback vpnTransportCallback;

    public static class NativeBridge {
        private final MainActivity activity;
        private final Context context;

        NativeBridge(MainActivity activity) {
            this.activity = activity;
            this.context = activity.getApplicationContext();
        }

        @JavascriptInterface
        public boolean isVpnActive() {
            return VpnMonitor.isActive(context);
        }

        @JavascriptInterface
        public boolean isSystemDark() {
            return SystemTheme.isDark(context);
        }

        @JavascriptInterface
        public void setAppTheme(String theme) {
            if (!"system".equals(theme) && !"light".equals(theme)
                    && !"navy".equals(theme) && !"dark".equals(theme)) return;
            activity.runOnUiThread(() -> activity.updateAppTheme(theme));
        }

        @JavascriptInterface
        public String saveAsset(String assetPath, String fileName, String mime) {
            if (!isSafeAsset(assetPath) || !isSafeName(fileName)) return "error";
            if (Build.VERSION.SDK_INT < 29
                && activity.checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE)
                    != PackageManager.PERMISSION_GRANTED) {
                activity.runOnUiThread(() -> activity.requestPermissions(
                    new String[] { android.Manifest.permission.WRITE_EXTERNAL_STORAGE },
                    41
                ));
                return "need-permission";
            }
            try {
                byte[] data = readAsset(assetPath);
                if (data == null || data.length == 0) return "error";
                if (Build.VERSION.SDK_INT >= 29) {
                    saveDownloadsModern(fileName, mime, data);
                } else {
                    saveDownloadsLegacy(fileName, data);
                }
                new Handler(Looper.getMainLooper()).post(() ->
                    Toast.makeText(context, "Сохранено в Загрузки", Toast.LENGTH_LONG).show()
                );
                return "ok";
            } catch (Exception e) {
                return "error";
            }
        }

        private byte[] readAsset(String assetPath) {
            try (InputStream in = context.getAssets().open(assetPath)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                return out.toByteArray();
            } catch (Exception e) {
                return null;
            }
        }

        private void saveDownloadsModern(String fileName, String mime, byte[] data) throws Exception {
            ContentResolver resolver = context.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
            values.put(MediaStore.Downloads.MIME_TYPE, mime);
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IllegalStateException("insert");
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new IllegalStateException("stream");
                out.write(data);
            }
            values.clear();
            values.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(uri, values, null, null);
        }

        private void saveDownloadsLegacy(String fileName, byte[] data) throws Exception {
            File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("dir");
            File outFile = new File(dir, fileName);
            try (FileOutputStream out = new FileOutputStream(outFile)) {
                out.write(data);
            }
        }

        private static boolean isSafeAsset(String path) {
            return path != null
                && path.startsWith("www/")
                && !path.contains("..")
                && path.length() < 180;
        }

        private static boolean isSafeName(String name) {
            return name != null && name.matches("[A-Za-z0-9._-]{1,80}");
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        appTheme = getPreferences(MODE_PRIVATE).getString(APP_THEME_KEY, "system");

        int port = LocalServer.ensureStarted(getApplicationContext());

        webView = new WebView(this);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " GGPKApp/1.0");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }

        webView.addJavascriptInterface(new NativeBridge(this), "GGPKNative");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String host = request.getUrl().getHost();
                if ("127.0.0.1".equals(host) || "localhost".equals(host)) {
                    return false;
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                notifyVpnState();
                notifySystemTheme();
            }
        });
        webView.setWebChromeClient(new WebChromeClient());
        setContentView(webView);
        applyChrome();
        registerVpnWatch();
        webView.loadUrl("http://127.0.0.1:" + port + "/");
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyChrome();
        notifySystemTheme();
    }

    private void updateAppTheme(String theme) {
        if (isDestroyed() || theme.equals(appTheme)) return;
        appTheme = theme;
        getPreferences(MODE_PRIVATE).edit().putString(APP_THEME_KEY, theme).apply();
        applyChrome();
    }

    private void applyChrome() {
        String resolved = "system".equals(appTheme)
                ? (SystemTheme.isDark(this) ? "dark" : "light")
                : appTheme;
        boolean light = "light".equals(resolved);
        int color = Color.parseColor(light ? "#F4F3EF"
                : "navy".equals(resolved) ? "#08111F" : "#050505");
        Window window = getWindow();
        window.setStatusBarColor(color);
        window.setNavigationBarColor(color);
        if (webView != null) webView.setBackgroundColor(color);

        View decor = window.getDecorView();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = decor.getWindowInsetsController();
            if (controller != null) {
                int bars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(light ? bars : 0, bars);
                return;
            }
        }

        int flags = decor.getSystemUiVisibility();
        int bars = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        decor.setSystemUiVisibility(light ? flags | bars : flags & ~bars);
    }

    private void registerVpnWatch() {
        connectivityManager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (connectivityManager == null) return;
        vpnCallback = newVpnCallback();
        vpnTransportCallback = newVpnCallback();
        try {
            connectivityManager.registerDefaultNetworkCallback(vpnCallback);
        } catch (Exception ignored) {
        }
        try {
            NetworkRequest request = new NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_VPN)
                .build();
            connectivityManager.registerNetworkCallback(request, vpnTransportCallback);
        } catch (Exception ignored) {
        }
    }

    private ConnectivityManager.NetworkCallback newVpnCallback() {
        return new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                notifyVpnState();
            }

            @Override
            public void onLost(Network network) {
                notifyVpnState();
            }

            @Override
            public void onCapabilitiesChanged(Network network, NetworkCapabilities capabilities) {
                notifyVpnState();
            }
        };
    }

    private void notifyVpnState() {
        if (webView == null) return;
        final boolean vpn = VpnMonitor.isActive(this);
        webView.post(() -> {
            if (webView == null) return;
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('ggpk-vpn',{detail:{vpn:" + vpn + "}}))",
                null
            );
        });
    }

    private void notifySystemTheme() {
        if (webView == null) return;
        final boolean dark = SystemTheme.isDark(this);
        webView.post(() -> {
            if (webView == null) return;
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('ggpk-theme',{detail:{dark:" + dark + "}}))",
                null
            );
        });
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (connectivityManager != null) {
            if (vpnCallback != null) {
                try {
                    connectivityManager.unregisterNetworkCallback(vpnCallback);
                } catch (Exception ignored) {
                }
            }
            if (vpnTransportCallback != null) {
                try {
                    connectivityManager.unregisterNetworkCallback(vpnTransportCallback);
                } catch (Exception ignored) {
                }
            }
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
