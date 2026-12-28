using Microsoft.Win32;
using System.Windows;
using System.Windows.Media;

namespace VeraFlow.Windows.Desktop;

internal static class FilePalette
{
    internal static void Apply(ResourceDictionary resources, bool? darkOverride = null)
    {
        bool dark = darkOverride ?? (Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) is 0);
        void Put(string key, string light, string night, Brush contrast) =>
            resources[key] = SystemParameters.HighContrast ? contrast : new SolidColorBrush((Color)ColorConverter.ConvertFromString(dark ? night : light));
        Put("CanvasTone", "#FFFFFF", "#1C1C1E", SystemColors.WindowBrush);
        Put("Side", "#F4F5F8", "#242528", SystemColors.WindowBrush);
        Put("Surface", "#FFFFFF", "#27282B", SystemColors.WindowBrush);
        Put("Ink", "#191B20", "#F6F7FB", SystemColors.WindowTextBrush);
        Put("Muted", "#626977", "#B5B9C3", SystemColors.WindowTextBrush);
        Put("Blue", "#0768D9", "#69B2FF", SystemColors.HotTrackBrush);
        Put("Tint", "#E6F1FF", "#213954", SystemColors.WindowBrush);
        Put("Line", "#DFE3E9", "#41434A", SystemColors.WindowTextBrush);
        Put("Green", "#167442", "#60D89D", SystemColors.WindowTextBrush);
    }
}
