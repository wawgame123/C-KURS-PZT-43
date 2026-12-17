package by.ggpk.raspisanie;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CompletionService;
import java.util.concurrent.ExecutorCompletionService;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class ScheduleFetcher {
    private static final String[] CODES = {
        "AEP", "AGB", "BDA", "BSB", "PGB", "PZT", "TAR", "P_KURS", "SEEZ"
    };
    private static final String[] BASES = {
        "http://ggpk.by/Raspisanie/Files",
        "https://ggpk.by/Raspisanie/Files",
        "http://www.ggpk.by/Raspisanie/Files"
    };
    private static final String USER_AGENT =
        "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36 GGPKApp/1.0";
    private static final String[] DAY_MARKERS = {
        "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"
    };

    private ScheduleFetcher() {}

    public static String fetchAllJson() {
        JSONObject html = new JSONObject();
        ExecutorService pool = Executors.newFixedThreadPool(4);
        try {
            CompletionService<String[]> cs = new ExecutorCompletionService<>(pool);
            for (String code : CODES) {
                cs.submit(() -> new String[] { code, fetchCode(code) });
            }
            for (int i = 0; i < CODES.length; i++) {
                try {
                    String[] pair = cs.take().get();
                    if (pair[1] != null && pair[1].length() > 0) {
                        html.put(pair[0], pair[1]);
                    }
                } catch (Exception ignored) {
                }
            }
        } finally {
            pool.shutdownNow();
        }

        JSONObject root = new JSONObject();
        try {
            root.put("live", html.length() > 0);
            root.put("html", html);
        } catch (Exception ignored) {
        }
        return root.toString();
    }

    private static String fetchCode(String code) {
        for (String base : BASES) {
            String html = fetchUrl(base + "/" + code + ".html");
            if (html != null && (html.contains("<table") || html.contains("<TABLE"))) {
                return html;
            }
        }
        return null;
    }

    public static String fetchRemoteHtml(String spec) {
        if (spec == null) return null;
        String trimmed = spec.trim();
        if (!(trimmed.startsWith("http://") || trimmed.startsWith("https://"))) {
            return null;
        }
        return fetchUrl(trimmed);
    }

    private static String fetchUrl(String spec) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(spec);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(12000);
            conn.setUseCaches(false);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("User-Agent", USER_AGENT);
            conn.setRequestProperty("Accept", "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8");
            conn.setRequestProperty("Accept-Language", "ru-BY,ru;q=0.9,en;q=0.5");
            conn.setRequestProperty("Referer", "http://ggpk.by/Raspisanie/");
            int status = conn.getResponseCode();
            InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            if (stream == null || status < 200 || status >= 300) {
                return null;
            }
            byte[] bytes = readAll(stream);
            return decodeHtml(bytes);
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static String decodeHtml(byte[] bytes) {
        String asWindows = new String(bytes, windows1251());
        String asUtf8 = new String(bytes, StandardCharsets.UTF_8);
        return score(asWindows) >= score(asUtf8) ? (asWindows.isEmpty() ? asUtf8 : asWindows) : asUtf8;
    }

    private static int score(String text) {
        int value = 0;
        for (String day : DAY_MARKERS) {
            if (text.contains(day)) {
                value += 4;
                break;
            }
        }
        if (text.contains("<table") || text.contains("<TABLE")) value += 2;
        if (text.contains("Расписание") || text.contains("расписание")) value += 1;
        return value;
    }

    private static Charset windows1251() {
        try {
            return Charset.forName("windows-1251");
        } catch (Exception e) {
            try {
                return Charset.forName("CP1251");
            } catch (Exception e2) {
                return StandardCharsets.ISO_8859_1;
            }
        }
    }

    private static byte[] readAll(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) != -1) {
            out.write(buf, 0, n);
        }
        return out.toByteArray();
    }
}
