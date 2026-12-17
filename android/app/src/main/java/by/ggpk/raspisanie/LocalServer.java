package by.ggpk.raspisanie;

import android.content.Context;
import android.content.res.AssetManager;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class LocalServer extends Thread {
    private static final int DEFAULT_PORT = 18765;
    private static LocalServer instance;

    private final AssetManager assets;
    private final Context appContext;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private ServerSocket serverSocket;
    private volatile int port;
    private volatile boolean running = true;

    private LocalServer(Context context, int preferredPort) {
        this.assets = context.getAssets();
        this.appContext = context.getApplicationContext();
        this.port = preferredPort;
        setName("ggpk-local-http");
        setDaemon(true);
    }

    public static synchronized int ensureStarted(Context context) {
        if (instance == null || !instance.isAlive()) {
            instance = new LocalServer(context.getApplicationContext(), DEFAULT_PORT);
            instance.start();
            instance.awaitReady();
        }
        return instance.port;
    }

    public int getPort() {
        return port;
    }

    private void awaitReady() {
        long deadline = System.currentTimeMillis() + 5000;
        while (serverSocket == null && isAlive() && System.currentTimeMillis() < deadline) {
            try {
                Thread.sleep(20);
            } catch (InterruptedException e) {
                break;
            }
        }
    }

    @Override
    public void run() {
        int tryPort = port;
        for (int i = 0; i < 12; i++) {
            try {
                ServerSocket socket = new ServerSocket();
                socket.setReuseAddress(true);
                socket.bind(new InetSocketAddress("127.0.0.1", tryPort));
                serverSocket = socket;
                port = socket.getLocalPort();
                break;
            } catch (IOException e) {
                tryPort++;
            }
        }
        if (serverSocket == null) {
            return;
        }
        while (running) {
            try {
                Socket client = serverSocket.accept();
                pool.execute(() -> handle(client));
            } catch (IOException e) {
                if (!running) break;
            }
        }
    }

    private void handle(Socket socket) {
        try {
            socket.setSoTimeout(25000);
            InputStream in = socket.getInputStream();
            OutputStream out = socket.getOutputStream();
            String headerText = readHeaders(in);
            if (headerText.isEmpty()) {
                return;
            }
            String firstLine = headerText.split("\r\n", 2)[0];
            String[] parts = firstLine.split(" ");
            if (parts.length < 2) {
                writeResponse(out, 400, "text/plain; charset=utf-8", "Bad Request".getBytes(StandardCharsets.UTF_8), true);
                return;
            }
            String method = parts[0].toUpperCase(Locale.US);
            String uri = parts[1];
            String path = uri.split("\\?", 2)[0];

            if ("/native/schedule".equals(path)) {
                byte[] body = ScheduleFetcher.fetchAllJson().getBytes(StandardCharsets.UTF_8);
                writeResponse(out, 200, "application/json; charset=utf-8", body, true);
                return;
            }

            if ("/native/schedule-url".equals(path)) {
                String url = queryValue(uri, "url");
                String html = ScheduleFetcher.fetchRemoteHtml(url);
                JSONObject root = new JSONObject();
                try {
                    boolean ok = html != null && html.length() > 0;
                    root.put("ok", ok);
                    if (ok) root.put("html", html);
                } catch (Exception ignored) {
                }
                writeResponse(
                    out,
                    200,
                    "application/json; charset=utf-8",
                    root.toString().getBytes(StandardCharsets.UTF_8),
                    true
                );
                return;
            }

            if ("/native/vpn".equals(path)) {
                boolean vpn = VpnMonitor.isActive(appContext);
                byte[] body = ("{\"vpn\":" + vpn + "}").getBytes(StandardCharsets.UTF_8);
                writeResponse(out, 200, "application/json; charset=utf-8", body, true);
                return;
            }

            String assetPath = toAssetPath(path);
            if (assetPath == null) {
                writeResponse(out, 400, "text/plain; charset=utf-8", "Bad path".getBytes(StandardCharsets.UTF_8), true);
                return;
            }

            byte[] body = readAsset(assetPath);
            if (body == null) {
                boolean hasExt = assetPath.lastIndexOf('.') > assetPath.lastIndexOf('/');
                if (!hasExt) {
                    body = readAsset("www/index.html");
                    assetPath = "www/index.html";
                }
            }
            if (body == null) {
                writeResponse(out, 404, "text/plain; charset=utf-8", "Not Found".getBytes(StandardCharsets.UTF_8), true);
                return;
            }
            if (assetPath.endsWith("index.html")) {
                body = injectNativeState(body);
            }
            if ("HEAD".equals(method)) {
                writeResponse(out, 200, mimeFor(assetPath), new byte[0], false);
                return;
            }
            writeResponse(out, 200, mimeFor(assetPath), body, false);
        } catch (Exception ignored) {
        } finally {
            try {
                socket.close();
            } catch (IOException ignored) {
            }
        }
    }

    private static String readHeaders(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int state = 0;
        int b;
        while ((b = in.read()) != -1) {
            buf.write(b);
            if (buf.size() > 65536) break;
            if (b == '\r' && (state == 0 || state == 2)) {
                state++;
            } else if (b == '\n' && (state == 1 || state == 3)) {
                state++;
                if (state == 4) break;
            } else {
                state = 0;
            }
        }
        return buf.toString("ISO-8859-1");
    }

    private static String toAssetPath(String raw) {
        try {
            String path = URLDecoder.decode(raw, "UTF-8");
            if (path.isEmpty() || "/".equals(path)) return "www/index.html";
            path = path.replace('\\', '/');
            while (path.contains("//")) path = path.replace("//", "/");
            if (!path.startsWith("/")) path = "/" + path;
            if (path.contains("..")) return null;
            return "www" + path;
        } catch (Exception e) {
            return null;
        }
    }

    private byte[] injectNativeState(byte[] body) {
        try {
            String html = new String(body, StandardCharsets.UTF_8);
            String flag =
                "<script>window.__GGPK={systemDark:"
                    + SystemTheme.isDark(appContext)
                    + ",vpn:"
                    + VpnMonitor.isActive(appContext)
                    + "};</script>";
            if (html.contains("window.__GGPK")) {
                html = html.replaceFirst(
                    "<script>window\\.__GGPK=\\{[^}]*\\};</script>",
                    flag
                );
            } else if (html.contains("<head>")) {
                html = html.replaceFirst("<head>", "<head>" + flag);
            } else {
                html = flag + html;
            }
            return html.getBytes(StandardCharsets.UTF_8);
        } catch (Exception e) {
            return body;
        }
    }

    private byte[] readAsset(String path) {
        try (InputStream in = assets.open(path)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        } catch (IOException e) {
            return null;
        }
    }

    private static String queryValue(String uri, String key) {
        int q = uri.indexOf('?');
        if (q < 0) return "";
        String query = uri.substring(q + 1);
        for (String part : query.split("&")) {
            String[] kv = part.split("=", 2);
            if (kv.length == 0) continue;
            try {
                String name = URLDecoder.decode(kv[0], "UTF-8");
                if (!key.equals(name)) continue;
                return kv.length > 1 ? URLDecoder.decode(kv[1], "UTF-8") : "";
            } catch (Exception ignored) {
            }
        }
        return "";
    }

    private static String mimeFor(String path) {
        String lower = path.toLowerCase(Locale.US);
        if (lower.endsWith(".html")) return "text/html; charset=utf-8";
        if (lower.endsWith(".js")) return "text/javascript; charset=utf-8";
        if (lower.endsWith(".css")) return "text/css; charset=utf-8";
        if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json; charset=utf-8";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".apk")) return "application/vnd.android.package-archive";
        if (lower.endsWith(".zip")) return "application/zip";
        return "application/octet-stream";
    }

    private static void writeResponse(
        OutputStream out,
        int status,
        String contentType,
        byte[] body,
        boolean noStore
    ) throws IOException {
        String reason = status == 200 ? "OK" : status == 404 ? "Not Found" : "Error";
        StringBuilder header = new StringBuilder();
        header.append("HTTP/1.1 ").append(status).append(" ").append(reason).append("\r\n");
        header.append("Content-Type: ").append(contentType).append("\r\n");
        header.append("Content-Length: ").append(body.length).append("\r\n");
        header.append("Connection: close\r\n");
        if (noStore) {
            header.append("Cache-Control: no-store\r\n");
        } else {
            header.append("Cache-Control: public, max-age=120\r\n");
        }
        header.append("\r\n");
        out.write(header.toString().getBytes(StandardCharsets.US_ASCII));
        if (body.length > 0) {
            out.write(body);
        }
        out.flush();
    }
}
