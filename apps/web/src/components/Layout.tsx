import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { LogOut, ShieldCheck, Disc3 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from './BrandMark';
import { ThemeToggle } from './ThemeToggle';
import { getInitials } from '../lib/format';

interface LayoutProps {
  groupName?: string;
  children: ReactNode;
}

export function Layout({ groupName, children }: LayoutProps) {
  const { member, signOut } = useAuth();
  const isAdmin = member?.role === 'admin';

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:gap-3 sm:px-6">
          <NavLink
            to="/"
            className="rounded-lg focus-visible:outline-2 focus-visible:outline-cobalt"
          >
            <BrandMark subtitle={groupName || 'Clube Família'} />
          </NavLink>

          <div className="flex items-center gap-1.5 sm:gap-2.5">
            {isAdmin ? (
              <nav
                aria-label="Navegação principal"
                className="flex items-center rounded-xl border border-line bg-canvas p-1"
              >
                <NavLink
                  to="/"
                  end
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3 sm:text-sm ${
                      isActive
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`
                  }
                >
                  <Disc3 className="h-4 w-4" aria-hidden="true" />
                  <span>Painel</span>
                </NavLink>
                <NavLink
                  to="/admin"
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3 sm:text-sm ${
                      isActive
                        ? 'bg-pass text-white shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`
                  }
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Admin</span>
                </NavLink>
              </nav>
            ) : null}

            <ThemeToggle compact />

            {member ? (
              <div className="hidden items-center gap-2 rounded-full border border-line bg-canvas/70 py-1 pl-1.5 pr-3 sm:flex">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-pass text-xs font-bold text-white">
                  {getInitials(member.display_name)}
                </span>
                <span className="max-w-[140px] truncate text-xs font-semibold text-ink">
                  {member.display_name}
                </span>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink-muted transition-colors hover:border-ink/25 hover:text-ink sm:px-3 sm:text-sm cursor-pointer"
              title="Sair da conta"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>

      <footer className="border-t border-line/70 bg-surface/50 py-5">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-ink-muted sm:flex-row sm:px-6">
          <p>Ratify · Controle privado do plano Spotify Família</p>
          <div className="flex items-center gap-4">
            <Link
              to="/privacidade"
              className="transition-colors hover:text-ink"
            >
              Política de Privacidade
            </Link>
            <Link to="/termos" className="transition-colors hover:text-ink">
              Termos de Uso
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
