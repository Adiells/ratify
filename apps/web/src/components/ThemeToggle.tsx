import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleProps {
  compact?: boolean;
}

export function ThemeToggle({ compact = false }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
      title={isDark ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-semibold text-ink-muted transition-colors hover:border-ink/25 hover:text-ink cursor-pointer ${
        compact ? 'h-9 w-9 p-0' : 'px-3 py-2 sm:text-sm'
      }`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-analog" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 text-cobalt" aria-hidden="true" />
      )}
      {!compact ? (
        <span className="hidden md:inline">{isDark ? 'Claro' : 'Escuro'}</span>
      ) : null}
    </button>
  );
}
