using System.Diagnostics;
using System.Reflection;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.Caching.Memory;

const string statusPath = "/local/status";
const string marker = "ggpk-adaptive-local";
var lan = args.Contains("--lan", StringComparer.OrdinalIgnoreCase);
var openBrowser = !args.Contains("--no-browser", StringComparer.OrdinalIgnoreCase);
var port = lan ? 7052 : 7051;
var url = $"http://localhost:{port}";

// Приложение уже запущено: не открываем вторую вкладку, а выводим на передний план существующее окно.
if (await IsRunning())
{
    if (openBrowser) await FocusRunningWindow();
    return;
}

Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    ContentRootPath = AppContext.BaseDirectory,
    Args = [],
});
builder.WebHost.ConfigureKestrel(server =>
{
    if (lan) server.ListenAnyIP(port);
    else server.ListenLocalhost(port);
});
builder.Services.AddMemoryCache();
builder.Services.AddSingleton<ScheduleFiles>();

var app = builder.Build();
app.Use(async (context, next) =>
{
    context.Response.Headers.XContentTypeOptions = "nosniff";
    await next();
});
EmbeddedSite.Use(app);
app.MapGet(statusPath, () => Results.Text(marker));
app.MapGet("/local/schedule/{file}", async (
    string file, ScheduleFiles files, CancellationToken cancellationToken) =>
{
    if (!Regex.IsMatch(file, @"\A[A-Za-z0-9_-]{1,48}\.html\z", RegexOptions.IgnoreCase))
        return Results.BadRequest();

    var code = file[..^5];
    var html = await files.LoadAsync(code, cancellationToken);
    return html is null
        ? Results.StatusCode(StatusCodes.Status503ServiceUnavailable)
        : Results.Text(html, "text/plain", Encoding.UTF8);
});

// В режиме --lan (доступ с телефона) сервер должен жить и после закрытия окна.
var window = new AppWindow(url, exitWhenClosed: !lan);
app.MapPost("/local/focus", (HttpContext context) =>
{
    if (!IPAddress.IsLoopback(context.Connection.RemoteIpAddress ?? IPAddress.None))
        return Results.StatusCode(StatusCodes.Status403Forbidden);
    window.Show(app.Lifetime);
    return Results.Ok();
});

if (openBrowser) app.Lifetime.ApplicationStarted.Register(() => window.Show(app.Lifetime));
await app.RunAsync();

async Task<bool> IsRunning()
{
    using var client = new HttpClient(new HttpClientHandler { UseProxy = false })
    {
        Timeout = TimeSpan.FromSeconds(1),
    };
    try { return await client.GetStringAsync(url + statusPath) == marker; }
    catch (HttpRequestException) { return false; }
    catch (TaskCanceledException) { return false; }
}

async Task FocusRunningWindow()
{
    // Второй запуск стартовал по клику пользователя, поэтому может передать право на фокус первому.
    NativeWindows.AllowAnyToForeground();
    using var client = new HttpClient(new HttpClientHandler { UseProxy = false })
    {
        Timeout = TimeSpan.FromSeconds(3),
    };
    try { await client.PostAsync(url + "/local/focus", null); }
    catch (HttpRequestException) { }
    catch (TaskCanceledException) { }
}

internal sealed class ScheduleFiles(IMemoryCache cache) : IDisposable
{
    private static readonly string[] Bases =
    [
        "http://ggpk.by/Raspisanie/Files",
        "https://ggpk.by/Raspisanie/Files",
        "http://www.ggpk.by/Raspisanie/Files",
    ];

    private static readonly string[] DayNames =
    [
        "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье",
    ];

    private readonly HttpClient client = new(new HttpClientHandler
    {
        AllowAutoRedirect = false,
        AutomaticDecompression = DecompressionMethods.All,
        UseCookies = false,
    })
    {
        Timeout = TimeSpan.FromSeconds(5),
        MaxResponseContentBufferSize = 2 * 1024 * 1024,
    };

    public async Task<string?> LoadAsync(string code, CancellationToken cancellationToken)
    {
        if (cache.TryGetValue(code, out string? saved)) return saved;

        foreach (var root in Bases)
        {
            try
            {
                using var response = await client.GetAsync($"{root}/{code}.html", cancellationToken);
                if (!response.IsSuccessStatusCode) continue;

                var bytes = await response.Content.ReadAsByteArrayAsync(cancellationToken);
                var utf8 = Encoding.UTF8.GetString(bytes);
                var windows = Encoding.GetEncoding(1251).GetString(bytes);
                var html = DayNames.Any(utf8.Contains) ? utf8 : windows;
                if (!html.Contains("<table", StringComparison.OrdinalIgnoreCase) ||
                    !DayNames.Any(html.Contains)) continue;

                cache.Set(code, html, TimeSpan.FromMinutes(3));
                return html;
            }
            catch (HttpRequestException) { }
            catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested) { }
        }

        cache.Set<string?>(code, null, TimeSpan.FromSeconds(15));
        return null;
    }

    public void Dispose() => client.Dispose();
}

/// <summary>Отдаёт сайт (wwwroot), зашитый в exe как встроенные ресурсы.</summary>
internal static class EmbeddedSite
{
    private const string Prefix = "wwwroot/";
    private static readonly Assembly Assembly = typeof(EmbeddedSite).Assembly;
    private static readonly FileExtensionContentTypeProvider Types = new();
    private static readonly Dictionary<string, string> Resources = Assembly
        .GetManifestResourceNames()
        .Where(name => name.StartsWith(Prefix, StringComparison.Ordinal) || name.StartsWith("wwwroot\\", StringComparison.Ordinal))
        .ToDictionary(name => name.Replace('\\', '/')[Prefix.Length..], name => name, StringComparer.OrdinalIgnoreCase);

    public static void Use(WebApplication app)
    {
        app.Use(async (context, next) =>
        {
            var request = context.Request;
            var isHead = HttpMethods.IsHead(request.Method);
            var path = request.Path.Value ?? "/";
            if ((!isHead && !HttpMethods.IsGet(request.Method)) || path.StartsWith("/local/", StringComparison.Ordinal))
            {
                await next();
                return;
            }

            var name = path == "/" ? "index.html" : path.TrimStart('/');
            if (!Resources.TryGetValue(name, out var resource))
            {
                // Адреса без расширения — маршруты приложения, отдаём главную страницу.
                if (Path.HasExtension(name) || !Resources.TryGetValue("index.html", out resource))
                {
                    await next();
                    return;
                }
                name = "index.html";
            }

            await using var stream = Assembly.GetManifestResourceStream(resource);
            if (stream is null)
            {
                await next();
                return;
            }

            if (!Types.TryGetContentType(name, out var contentType)) contentType = "application/octet-stream";
            context.Response.ContentType = contentType;
            context.Response.ContentLength = stream.Length;
            context.Response.Headers.CacheControl = name.StartsWith("assets/", StringComparison.OrdinalIgnoreCase)
                ? "public, max-age=31536000, immutable"
                : "no-cache";
            if (!isHead) await stream.CopyToAsync(context.Response.Body, context.RequestAborted);
        });
    }
}

/// <summary>
/// Окно приложения: отдельное окно Edge/Chrome без вкладок и адресной строки со своим профилем.
/// Закрыли окно — сервер сам выключается; повторный запуск возвращает окно на передний план.
/// Окно ищется по заголовку страницы, потому что Edge может отдать его другому процессу.
/// </summary>
internal sealed class AppWindow(string url, bool exitWhenClosed)
{
    private const string Title = "Расписание ГГПК";
    private readonly object gate = new();
    private DateTime launchedAt = DateTime.MinValue;
    private bool watching;

    public void Show(IHostApplicationLifetime lifetime)
    {
        lock (gate)
        {
            var existing = NativeWindows.Find(Title);
            if (existing != 0)
            {
                NativeWindows.Activate(existing);
                return;
            }
            // Окно ещё открывается после недавнего запуска — второе не создаём.
            if (DateTime.UtcNow - launchedAt < TimeSpan.FromSeconds(10)) return;
            launchedAt = DateTime.UtcNow;

            var browser = FindBrowser();
            if (browser is null)
            {
                // Нет Edge/Chrome — открываем в браузере по умолчанию, автовыключения нет.
                Process.Start(new ProcessStartInfo { FileName = url, UseShellExecute = true })?.Dispose();
                return;
            }

            var profile = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Raspisanie-GGPK", "browser-profile");
            var info = new ProcessStartInfo { FileName = browser, UseShellExecute = false };
            info.ArgumentList.Add($"--app={url}");
            info.ArgumentList.Add($"--user-data-dir={profile}");
            info.ArgumentList.Add("--no-first-run");
            info.ArgumentList.Add("--no-default-browser-check");
            info.ArgumentList.Add("--disable-background-mode");
            info.ArgumentList.Add("--window-size=1240,900");
            Process.Start(info)?.Dispose();

            if (exitWhenClosed && !watching)
            {
                watching = true;
                _ = Task.Run(() => WatchAsync(lifetime));
            }
        }
    }

    /// <summary>Ждёт появления окна, а когда оно исчезнет (с запасом на перезагрузку страницы) — выключает сервер.</summary>
    private async Task WatchAsync(IHostApplicationLifetime lifetime)
    {
        var token = lifetime.ApplicationStopping;
        try
        {
            var deadline = DateTime.UtcNow.AddSeconds(60);
            while (NativeWindows.Find(Title) == 0)
            {
                if (DateTime.UtcNow > deadline) { watching = false; return; }
                await Task.Delay(500, token);
            }

            var missing = 0;
            while (missing < 4)
            {
                await Task.Delay(500, token);
                missing = NativeWindows.Find(Title) == 0 ? missing + 1 : 0;
            }
            lifetime.StopApplication();
        }
        catch (OperationCanceledException) { }
    }

    private static string? FindBrowser()
    {
        string[] roots =
        [
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        ];
        string[] relative =
        [
            @"Microsoft\Edge\Application\msedge.exe",
            @"Google\Chrome\Application\chrome.exe",
        ];
        return relative.SelectMany(path => roots.Select(root => Path.Combine(root, path)))
            .FirstOrDefault(File.Exists);
    }
}

internal static class NativeWindows
{
    private delegate bool EnumWindowsProc(nint hwnd, nint lParam);

    [System.Runtime.InteropServices.DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc callback, nint lParam);
    [System.Runtime.InteropServices.DllImport("user32.dll")] private static extern bool IsWindowVisible(nint hwnd);
    [System.Runtime.InteropServices.DllImport("user32.dll")] private static extern bool IsIconic(nint hwnd);
    [System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] private static extern int GetWindowText(nint hwnd, System.Text.StringBuilder text, int max);
    [System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] private static extern int GetClassName(nint hwnd, System.Text.StringBuilder text, int max);
    [System.Runtime.InteropServices.DllImport("user32.dll")] private static extern bool ShowWindow(nint hwnd, int command);
    [System.Runtime.InteropServices.DllImport("user32.dll")] private static extern bool SetForegroundWindow(nint hwnd);
    [System.Runtime.InteropServices.DllImport("user32.dll")] private static extern bool AllowSetForegroundWindow(int processId);
    [System.Runtime.InteropServices.DllImport("user32.dll")] private static extern void keybd_event(byte key, byte scan, uint flags, nuint extra);

    public static void AllowAnyToForeground() => AllowSetForegroundWindow(-1);

    /// <summary>Окно браузера (Chrome_WidgetWin) с заданным заголовком или 0.</summary>
    public static nint Find(string title)
    {
        nint found = 0;
        var text = new System.Text.StringBuilder(256);
        var cls = new System.Text.StringBuilder(64);
        EnumWindows((hwnd, _) =>
        {
            if (!IsWindowVisible(hwnd)) return true;
            text.Clear();
            GetWindowText(hwnd, text, text.Capacity);
            if (text.ToString() != title) return true;
            cls.Clear();
            GetClassName(hwnd, cls, cls.Capacity);
            if (!cls.ToString().StartsWith("Chrome_WidgetWin", StringComparison.Ordinal)) return true;
            found = hwnd;
            return false;
        }, 0);
        return found;
    }

    /// <summary>Разворачивает окно и выводит его на передний план.</summary>
    public static void Activate(nint hwnd)
    {
        if (IsIconic(hwnd)) ShowWindow(hwnd, 9); // SW_RESTORE
        // Нажатие Alt снимает ограничение Windows на «кражу» фокуса.
        keybd_event(0x12, 0, 0, 0);
        keybd_event(0x12, 0, 2, 0);
        SetForegroundWindow(hwnd);
    }
}
