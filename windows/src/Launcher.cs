// Clearflow launcher. install.ps1 builds it into "Clearflow.exe" with the C# compiler
// that ships in Windows. It starts the editor with the private Python in .venv
// (pythonw: no console window) and exits. Any file passed in (for example a
// double-clicked .mmd) is opened in the editor.
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Windows.Forms;

static class Launcher
{
    const string Title = "Clearflow";

    [STAThread]
    static void Main(string[] args)
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string pyw = Path.Combine(dir, @".venv\Scripts\pythonw.exe");
        string launch = Path.Combine(dir, @"app\launch.pyw");

        if (!File.Exists(launch) || !File.Exists(pyw))
        {
            MessageBox.Show("Clearflow is not set up in " + dir + ". Run \"Install Clearflow.cmd\" again.",
                Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }

        string extra = string.Concat(args.Select(a => " \"" + a.TrimEnd('\\') + "\""));
        Process.Start(new ProcessStartInfo(pyw, "\"" + launch + "\" edit" + extra)
        { WorkingDirectory = Path.Combine(dir, "app"), UseShellExecute = false });
    }
}
