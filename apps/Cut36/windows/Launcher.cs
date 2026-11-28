using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

internal sealed class Launcher : Form
{
    private static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    private static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Cut36");
    private readonly TextBox key = new TextBox();
    private readonly Label status = new Label();
    private readonly Button start = new Button();
    private static readonly string KeyPath = Path.Combine(Data, "fal-key.dpapi");
    private readonly NotifyIcon tray = new NotifyIcon();
    private readonly EventWaitHandle settingsEvent;
    private readonly RegisteredWaitHandle settingsWait;
    private bool settingsRequested;
    private Process server;
    private Process browser;

    private Launcher(bool showSettings)
    {
        Text = "Cut36 · Settings";
        settingsRequested = showSettings;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        ClientSize = new Size(506, 320);
        MinimumSize = MaximumSize = Size;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(25, 27, 25);
        ForeColor = Color.WhiteSmoke;
        Font = new Font("Segoe UI", 10);
        Label heading = LabelAt("Cut36", 24, 20, 420, 48);
        heading.Font = new Font("Segoe UI", 29, FontStyle.Bold);
        LabelAt("Connect your account to generate films.", 27, 79, 450, 28);
        LabelAt("fal API key", 28, 127, 450, 23);
        key.SetBounds(28, 153, 450, 27);
        key.UseSystemPasswordChar = true;
        key.AccessibleName = "fal API key";
        Controls.Add(key);
        status.SetBounds(28, 187, 450, 48);
        status.ForeColor = Color.FromArgb(192, 196, 186);
        status.Text = "Your key is encrypted for this Windows account.";
        Controls.Add(status);
        start.Text = "Save API key";
        start.FlatStyle = FlatStyle.Flat;
        start.FlatAppearance.BorderSize = 0;
        start.BackColor = Color.FromArgb(217, 244, 128);
        start.ForeColor = Color.FromArgb(23, 28, 21);
        start.SetBounds(28, 244, 163, 43);
        start.Click += delegate { SaveKey(); };
        Controls.Add(start);
        var forget = new Button();
        forget.Text = "Forget saved key";
        forget.FlatStyle = FlatStyle.Flat;
        forget.SetBounds(207, 244, 148, 43);
        forget.Click += delegate {
            try {
                File.Delete(KeyPath);
                if (server != null && !server.HasExited) { server.StandardInput.WriteLine(""); server.StandardInput.Flush(); }
                key.Clear();
                status.Text = "The saved key has been removed from this PC.";
            } catch (IOException e) { status.Text = e.Message; }
        };
        Controls.Add(forget);
        AcceptButton = start;
        var menu = new ContextMenuStrip();
        menu.Items.Add("API key settings", null, delegate { ShowSettings(); });
        menu.Items.Add("Open films folder", null, delegate {
            var folder = Path.Combine(Data, "Films");
            Directory.CreateDirectory(folder);
            Process.Start("explorer.exe", "\"" + folder + "\"");
        });
        menu.Items.Add("Quit Cut36", null, delegate { ExitStudio(); });
        tray.Icon = Icon;
        tray.Text = "Cut36 studio";
        tray.ContextMenuStrip = menu;
        tray.DoubleClick += delegate { ShowSettings(); };
        tray.Visible = true;
        settingsEvent = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Cut36-Film-Studio-Settings");
        settingsWait = ThreadPool.RegisterWaitForSingleObject(settingsEvent,
            delegate { if (IsHandleCreated && !IsDisposed) BeginInvoke(new Action(ShowSettings)); }, null, -1, false);
        WindowState = FormWindowState.Minimized;
        ShowInTaskbar = false;
        Shown += async delegate {
            Hide();
            await LaunchStudio();
        };
        FormClosing += delegate(object sender, FormClosingEventArgs e) {
            if (tray.Visible && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); }
            else { StopServer(); }
        };
        FormClosed += delegate { settingsWait.Unregister(null); settingsEvent.Dispose(); tray.Dispose(); };
    }

    private Label LabelAt(string text, int x, int y, int width, int height)
    {
        Label label = new Label();
        label.Text = text;
        label.SetBounds(x, y, width, height);
        Controls.Add(label);
        return label;
    }

    private static string StoredKey()
    {
        if (!File.Exists(KeyPath)) return Environment.GetEnvironmentVariable("FAL_KEY");
        try { return Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(KeyPath), null, DataProtectionScope.CurrentUser)); }
        catch (CryptographicException) { return Environment.GetEnvironmentVariable("FAL_KEY"); }
        catch (IOException) { return Environment.GetEnvironmentVariable("FAL_KEY"); }
    }

    private void ShowSettings()
    {
        Show();
        ShowInTaskbar = true;
        WindowState = FormWindowState.Normal;
        Activate();
        key.Focus();
    }

    private void SaveKey()
    {
        string value = key.Text.Trim();
        if (value.Length == 0) { status.Text = "Enter your fal API key."; return; }
        try
        {
            Directory.CreateDirectory(Data);
            byte[] protectedBytes = ProtectedData.Protect(Encoding.UTF8.GetBytes(value), null, DataProtectionScope.CurrentUser);
            File.WriteAllBytes(KeyPath, protectedBytes);
            if (server != null && !server.HasExited) { server.StandardInput.WriteLine(value); server.StandardInput.Flush(); }
            key.Clear();
            status.Text = "Saved. Your next studio render will use this key.";
            Hide();
        }
        catch (Exception e) { status.Text = "Could not save your key. " + e.Message; }
    }

    private void ExitStudio()
    {
        tray.Visible = false;
        Close();
    }

    private static Process StartServer(string secret)
    {
        var info = new ProcessStartInfo(Path.Combine(Root, "runtime", "python.exe"), "-u \"" + Path.Combine(Root, "host.py") + "\"");
        info.WorkingDirectory = Root;
        info.UseShellExecute = false;
        info.CreateNoWindow = true;
        info.RedirectStandardOutput = true;
        info.RedirectStandardInput = true;
        info.EnvironmentVariables["PYTHONIOENCODING"] = "utf-8";
        if (!String.IsNullOrWhiteSpace(secret)) info.EnvironmentVariables["FAL_KEY"] = secret.Trim();
        return Process.Start(info);
    }

    private static async Task<Uri> Ready(Process process)
    {
        Task<string> address = process.StandardOutput.ReadLineAsync();
        if (await Task.WhenAny(address, Task.Delay(20000)) != address)
            throw new InvalidOperationException("The studio did not start in time.");
        Uri uri;
        if (!Uri.TryCreate(await address, UriKind.Absolute, out uri) ||
            uri.Scheme != "http" || uri.Host != "127.0.0.1" || uri.Port <= 0)
            throw new InvalidOperationException("The local studio could not start. Reinstall Cut36 and try again.");
        return uri;
    }

    private static async void DrainOutput(StreamReader output)
    {
        try { while (await output.ReadLineAsync() != null) { } }
        catch (IOException) { }
        catch (ObjectDisposedException) { }
    }

    private async Task LaunchStudio()
    {
        try
        {
            server = StartServer(StoredKey());
            key.Clear();
            Uri uri = await Ready(server);
            DrainOutput(server.StandardOutput);
            string edge = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe");
            if (!File.Exists(edge)) edge = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe");
            if (File.Exists(edge))
            {
                string profile = Path.Combine(Data, "StudioWindow");
                var info = new ProcessStartInfo(edge, "--no-first-run --app=\"" + uri + "\" --user-data-dir=\"" + profile + "\"");
                info.UseShellExecute = false;
                info.EnvironmentVariables.Remove("FAL_KEY");
                browser = Process.Start(info);
                if (settingsRequested) ShowSettings();
                else if (String.IsNullOrEmpty(StoredKey()))
                    tray.ShowBalloonTip(4500, "Cut36", "Play the sample now. Add your fal key from Cut36 settings in Start.", ToolTipIcon.Info);
                await Task.Run(() => browser.WaitForExit());
                if (!IsDisposed) ExitStudio();
            }
            else
            {
                Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
                if (settingsRequested) ShowSettings();
            }
        }
        catch (Exception e)
        {
            StopServer();
            status.Text = e.Message;
            ShowSettings();
        }
    }

    private static void EndTree(Process process)
    {
        try
        {
            if (process == null || process.HasExited) return;
            var info = new ProcessStartInfo("taskkill.exe", "/T /F /PID " + process.Id);
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            using (var kill = Process.Start(info)) { kill.WaitForExit(5000); }
        }
        catch (InvalidOperationException) { }
    }

    private void StopServer() { EndTree(server); EndTree(browser); }

    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Length == 2 && args[0] == "--verify-install")
        {
            Process host = null;
            try
            {
                host = StartServer(null);
                Uri address = Ready(host).GetAwaiter().GetResult();
                using (var client = new WebClient())
                {
                    client.Proxy = null;
                    string html = client.DownloadString(address);
                    if (html.IndexOf("Cut36", StringComparison.OrdinalIgnoreCase) < 0) return 3;
                    File.WriteAllText(args[1], "Cut36 studio HTTP 200 at " + address);
                }
                return 0;
            }
            catch { return 2; }
            finally { EndTree(host); }
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool first;
        using (var mutex = new System.Threading.Mutex(true, @"Local\Cut36-Film-Studio-Launch", out first))
        {
            if (!first)
            {
                try {
                    using (var open = EventWaitHandle.OpenExisting(@"Local\Cut36-Film-Studio-Settings")) { open.Set(); }
                } catch (WaitHandleCannotBeOpenedException) { }

                return 0;
            }
            Application.Run(new Launcher(args.Length != 0 && args[0] == "--settings"));
        }
        return 0;
    }
}
