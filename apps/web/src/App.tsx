import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ConfigScreen } from './components/ConfigScreen';
import { AuthProvider, useAuth } from './context/AuthContext';
import { isSupabaseConfigured } from './lib/supabase';
import { AdminPage } from './pages/AdminPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { PendingAccessView } from './pages/PendingAccessView';

function AppRoutes() {
  const { session, member, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 text-ink-muted">
        <Loader2 className="h-7 w-7 animate-spin text-cobalt" />
        <p className="text-sm font-medium">Verificando sessão...</p>
      </div>
    );
  }

  if (!session) {
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }

  if (!member) {
    return (
      <Routes>
        <Route path="*" element={<PendingAccessView />} />
      </Routes>
    );
  }

  const isAdmin = member.role === 'admin';

  return (
    <Routes>
      <Route path="/" element={<DashboardPage />} />
      <Route
        path="/admin"
        element={isAdmin ? <AdminPage /> : <Navigate to="/" replace />}
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  if (!isSupabaseConfigured) {
    return <ConfigScreen />;
  }

  return (
    <HashRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </HashRouter>
  );
}
