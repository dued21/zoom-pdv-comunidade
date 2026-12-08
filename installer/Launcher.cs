using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;
using System.Drawing;

internal static class Launcher
{
    private const string Name = "Zoom PDV Comunidade";
    private const string MutexName = @"Local\ZoomPDV.Comunidade";
    private const string StopName = MutexName + ".Parar";
    private const string Address = "http://127.0.0.1:5270/";

    [STAThread]
    private static int Main(string[] args)
    {
        bool silent = Array.IndexOf(args, "--quiet") >= 0;
        try
        {
            if (Array.IndexOf(args, "--stop") >= 0)
            {
                EventWaitHandle running;
                if (EventWaitHandle.TryOpenExisting(StopName, out running))
                    using (running) running.Set();
                return 0;
            }
            bool open = Array.IndexOf(args, "--server-only") < 0;
            bool lan = Array.IndexOf(args, "--lan") >= 0;
            bool first;
            using (var instance = new Mutex(true, MutexName, out first))
            {
                if (!first)
                {
                    if (open && Online()) Open();
                    return 0;
                }
                using (var stop = new EventWaitHandle(false, EventResetMode.ManualReset, StopName))
                    return Serve(open, lan, stop);
            }
        }
        catch (Exception e)
        {
            if (!silent) MessageBox.Show(e.Message, Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static int Serve(bool open, bool lan, EventWaitHandle stop)
    {
        var root = AppDomain.CurrentDomain.BaseDirectory;
        var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Name);
        Directory.CreateDirectory(data);
        if (Online()) throw new IOException("A porta 5270 já tem um servidor Zoom PDV em execução.");
        var options = new ProcessStartInfo(Path.Combine(root, "runtime", "node.exe"), "\"zoom-pdv\\server.js\"")
        {
            WorkingDirectory = root, RedirectStandardInput = true, CreateNoWindow = true, UseShellExecute = false
        };
        options.EnvironmentVariables["ZOOM_DADOS"] = Path.Combine(data, "Dados");
        options.EnvironmentVariables["ZOOM_PORTA"] = "5270";
        options.EnvironmentVariables["ZOOM_LAUNCHER"] = Process.GetCurrentProcess().MainModule.FileName;
        options.EnvironmentVariables["ZOOM_MICRO_LAN"] = lan ? "1" : "0";
        options.EnvironmentVariables["ZOOM_WHATSAPP_IA"] = "0";
        using (var child = Process.Start(options))
        {
            try
            {
                var timeout = Stopwatch.StartNew();
                while (!Online())
                {
                    if (child.HasExited || timeout.Elapsed.TotalSeconds > 12 || stop.WaitOne(250))
                        throw new IOException("O servidor não abriu na porta 5270.");
                }
                Application.EnableVisualStyles();
                using (var menu = new ContextMenuStrip())
                using (var icon = Icon.ExtractAssociatedIcon(Process.GetCurrentProcess().MainModule.FileName) ?? (Icon)SystemIcons.Application.Clone())
                using (var tray = new NotifyIcon { Icon = icon, Text = Name, Visible = true, ContextMenuStrip = menu })
                using (var timer = new System.Windows.Forms.Timer { Interval = 350 })
                {
                    menu.Items.Add("Abrir Zoom PDV", null, (sender, e) => Open());
                    menu.Items.Add("Fechar servidor", null, (sender, e) => Application.ExitThread());
                    tray.MouseDoubleClick += (sender, e) => { if (e.Button == MouseButtons.Left) Open(); };
                    timer.Tick += (sender, e) => { if (stop.WaitOne(0) || child.HasExited) Application.ExitThread(); };
                    timer.Start();
                    if (open) Open();
                    Application.Run();
                    tray.Visible = false;
                }
                return child.HasExited ? child.ExitCode : 0;
            }
            finally
            {
                if (!child.HasExited)
                {
                    child.StandardInput.Close();
                    if (!child.WaitForExit(8000)) child.Kill();
                    child.WaitForExit();
                }
            }
        }
    }

    private static void Open()
    {
        Process.Start(new ProcessStartInfo(Address) { UseShellExecute = true });
    }

    private static bool Online()
    {
        try
        {
            var req = (HttpWebRequest)WebRequest.Create(Address + "api/ping");
            req.Proxy = null;
            req.Timeout = 450;
            req.ReadWriteTimeout = 450;
            using (var res = req.GetResponse())
            using (var reader = new StreamReader(res.GetResponseStream()))
                return reader.ReadToEnd().Contains("\"app\":\"zoom-pdv\"");
        }
        catch (WebException) { return false; }
        catch (IOException) { return false; }
    }
}
