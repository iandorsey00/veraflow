using System.Windows;

namespace VeraFlow.Windows.Desktop;

public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        try
        {
            var smoke = e.Args.Length == 2 && e.Args[0] == "--smoke";
            var window = new MainWindow(smoke);
            MainWindow = window;
            if (smoke)
            {
                window.Loaded += (_, _) =>
                {
                    try { window.Smoke(e.Args[1]); Shutdown(0); }
                    catch (Exception error) { Console.Error.WriteLine(error); Shutdown(1); }
                };
            }
            else if (e.Args.FirstOrDefault() is { } path)
                window.Loaded += (_, _) => window.OpenPath(path);
            window.Show();
        }
        catch (Exception error)
        {
            if (e.Args.FirstOrDefault() == "--smoke") Console.Error.WriteLine(error);
            else MessageBox.Show(error.Message, "VeraFlow", MessageBoxButton.OK, MessageBoxImage.Error);
            Shutdown(1);
        }
    }
}
