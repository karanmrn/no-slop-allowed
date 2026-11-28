using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading.Tasks;
using System.Windows.Forms;

internal sealed class Launcher : Form
{
    private static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    private static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Cut36");
    private readonly TextBox key = new TextBox();
    private readonly Label status = new Label();
    private readonly Button start = new Button();
    private Process server;
    private Process browser;

    private Launcher()
    {
        Text = "Cut36";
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
        LabelAt("Turn a product brief into a finished film.", 27, 79, 450, 28);
        LabelAt("fal API key", 28, 127, 450, 23);
        key.SetBounds(28, 153, 450, 27);
        key.UseSystemPasswordChar = true;
        key.AccessibleName = "fal API key";
        Controls.Add(key);
        status.SetBounds(28, 187, 450, 48);
        status.ForeColor = Color.FromArgb(192, 196, 186);
        status.Text = String.IsNullOrEmpty(Environment.GetEnvironmentVariable("FAL_KEY"))
            ? "Enter your key to generate. You can also explore the studio first."
            : "Your environment key is ready. Enter a different key only to override it.";
        Controls.Add(status);
        start.Text = "Open studio";
        start.FlatStyle = FlatStyle.Flat;
        start.FlatAppearance.BorderSize = 0;
        start.BackColor = Color.FromArgb(217, 244, 128);
        start.ForeColor = Color.FromArgb(23, 28, 21);
        start.SetBounds(28, 244, 163, 43);
        start.Click += async delegate { await LaunchStudio(); };
        Controls.Add(start);
        AcceptButton = start;
        FormClosing += delegate { StopServer(); };
    }

    private Label LabelAt(string text, int x, int y, int width, int height)
    {
        Label label = new Label();
        label.Text = text;
        label.SetBounds(x, y, width, height);
        Controls.Add(label);
        return label;
    }

    private static Process StartServer(string secret)
    {
        var info = new ProcessStartInfo(Path.Combine(Root, "runtime", "python.exe"), "-u \"" + Path.Combine(Root, "host.py") + "\"");
        info.WorkingDirectory = Root;
        info.UseShellExecute = false;
        info.CreateNoWindow = true;
        info.RedirectStandardOutput = true;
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
        start.Enabled = false;
        status.Text = "Opening your local studio...";
        try
        {
            server = StartServer(key.Text);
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
                status.Text = "Studio is running. Closing Cut36 ends this session.";
                WindowState = FormWindowState.Minimized;
                await Task.Run(() => browser.WaitForExit());
                if (!IsDisposed) Close();
            }
            else
            {
                Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
                status.Text = "Studio is open in your default browser. Keep this window open while making films.";
            }
        }
        catch (Exception e)
        {
            StopServer();
            status.Text = e.Message;
            start.Enabled = true;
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
                MessageBox.Show("Cut36 is already open. Select its studio window from the taskbar.", "Cut36");
                return 0;
            }
            Application.Run(new Launcher());
        }
        return 0;
    }
}
