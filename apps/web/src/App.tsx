import { lazy, Suspense } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ConfigScreen } from './components/ConfigScreen';
import { ToastProvider } from './components/ToastProvider';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { isSupabaseConfigured } from './lib/supabase';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { PendingAccessView } from './pages/PendingAccessView';
import { PrivacyPage } from './pages/PrivacyPage';
import { TermsPage } from './pages/TermsPage';

const AdminPage = lazy(() =>
  import('./pages/AdminPage').then((mod) => ({ default: mod.AdminPage })),
);

function FullscreenLoader({ label = 'Carregando...' }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 text-ink-muted">
      <Loader2 className="h-7 w-7 animate-spin text-cobalt" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

function ProtectedAppRoutes() {
  const { session, member, loading } = useAuth();

  if (loading) {
    return <FullscreenLoader label="Verificando sessão..." />;
  }

  if (!session) {
    return <LoginPage />;
  }

  if (!member) {
    return <PendingAccessView />;
  }

  const isAdmin = member.role === 'admin';

  return (
    <Routes>
      <Route path="/" element={<DashboardPage />} />
      <Route
        path="/admin"
        element={
          isAdmin ? (
            <Suspense fallback={<FullscreenLoader label="Abrindo painel Admin..." />}>
              <AdminPage />
            </Suspense>
          ) : (
            <Navigate to="/" replace />
          )
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <HashRouter>
          <Routes>
            <Route path="/privacidade" element={<PrivacyPage />} />
            <Route path="/termos" element={<TermsPage />} />
            <Route
              path="*"
              element={
                isSupabaseConfigured ? (
                  <AuthProvider>
                    <ProtectedAppRoutes />
                  </AuthProvider>
                ) : (
                  <ConfigScreen />
                )
              }
            />
          </Routes>
        </HashRouter>
      </ToastProvider>
    </ThemeProvider>
  );
}
