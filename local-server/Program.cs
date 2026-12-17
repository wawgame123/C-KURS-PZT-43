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

if (await IsRunning())
{
    if (openBrowser) OpenBrowser();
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

if (openBrowser) app.Lifetime.ApplicationStarted.Register(OpenBrowser);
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

void OpenBrowser()
{
    Process.Start(new ProcessStartInfo { FileName = url, UseShellExecute = true })?.Dispose();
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
