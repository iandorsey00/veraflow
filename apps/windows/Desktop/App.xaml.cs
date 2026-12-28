using System.IO;
using System.Windows;

namespace VeraFlow.Windows.Desktop;

public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        var smoke = e.Args.Length is 2 or 3 && e.Args[0] == "--smoke";
        if (e.Args.Length==0 && File.Exists(Path.Combine(AppContext.BaseDirectory,"Review","profile.json")))
        {
            try { MainWindow=new LinkedReview(); MainWindow.Show(); }
            catch { MessageBox.Show("Could not open the Review library. Close other Review windows and check the extracted package."); Shutdown(1); }
            return;
        }
        void ReportSmokeFailure(Exception error)
        {
            if (e.Args.Length == 3) File.WriteAllText(e.Args[2], error.ToString());
            else Console.Error.WriteLine(error);
        }
        try
        {
            var window = new MainWindow(smoke);
            MainWindow = window;
            if (smoke)
            {
                window.Loaded += (_, _) =>
                {
                    try
                    {
                        window.Smoke(e.Args[1], Environment.GetEnvironmentVariable("VERAFLOW_DISPATCH_INPUT"),
                            Environment.GetEnvironmentVariable("VERAFLOW_DISPATCH_OUTPUT"));
                        Shutdown(0);
                    }
                    catch (Exception error) { ReportSmokeFailure(error); Shutdown(1); }
                };
            }
            else if (e.Args.FirstOrDefault() is { } path)
                window.Loaded += (_, _) => window.OpenPath(path);
            window.Show();
        }
        catch (Exception error)
        {
            if (smoke) ReportSmokeFailure(error);
            else MessageBox.Show(error.Message, "VeraFlow", MessageBoxButton.OK, MessageBoxImage.Error);
            Shutdown(1);
        }
    }
}
