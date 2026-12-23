import { useTheme } from "next-themes";
import { Sun, Moon } from "lucide-react";
import { useEffect, useState } from "react";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div
        className="w-9 h-9 rounded-lg border border-paper-200 dark:border-studio-800 bg-white/60 dark:bg-studio-900/60"
        aria-hidden="true"
      />
    );
  }

  const isDark = resolvedTheme === "dark";

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      title={isDark ? "Switch to Archival Paper (Light)" : "Switch to Carbon Studio (Dark)"}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className="group inline-flex items-center justify-center w-9 h-9 rounded-lg border border-paper-200 dark:border-studio-800 bg-white dark:bg-studio-900 text-ink-muted dark:text-ink-darkMuted hover:text-ink dark:hover:text-ink-dark hover:border-paper-300 dark:hover:border-studio-700 shadow-studio-sm active:scale-[0.96] transition-all duration-150"
    >
      {isDark ? (
        <Sun className="w-[17px] h-[17px] text-amber-400 transition-transform duration-200 group-hover:rotate-12" />
      ) : (
        <Moon className="w-[17px] h-[17px] text-ink transition-transform duration-200 group-hover:-rotate-12" />
      )}
    </button>
  );
}