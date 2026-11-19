import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { CompanyProvider } from './lib/company';
import { supabaseConfigured } from './lib/supabase';
import type { PermModule } from './lib/types';
import Shell from './components/Shell';
import Dashboard from './components/Dashboard';
import Employees, { MyRecord } from './components/Employees';
import Users from './components/Users';
import Companies from './modules/companies/Companies';
import PaySchedules from './modules/companies/PaySchedules';
import { LoginScreen, MissingConfigScreen, PendingScreen } from './components/AuthScreens';
import { Empty, Spinner } from './components/ui';

function Guard({ module, children }: { module: PermModule; children: React.ReactNode }) {
  const { canAny } = useAuth();
  return canAny(module, 'view') || canAny(module, 'configure') ? <>{children}</> : <Empty>No tienes acceso a este módulo.</Empty>;
}

function Gate() {
  const { loading, session, user } = useAuth();
  if (!supabaseConfigured) return <MissingConfigScreen />;
  if (loading) return <div className="min-h-screen pt-32"><Spinner /></div>;
  if (!session) return <LoginScreen />;
  if (!user) return <div className="min-h-screen pt-32"><Spinner /></div>;
  if (user.status !== 'active') return <PendingScreen />;
  return (
    <CompanyProvider>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Dashboard />} />
          <Route path="mi-expediente" element={<MyRecord />} />
          <Route path="empleados" element={<Guard module="employees"><Employees /></Guard>} />
          <Route path="empresas" element={<Guard module="companies"><Companies /></Guard>} />
          <Route path="calendarios" element={<Guard module="pay_schedules"><PaySchedules /></Guard>} />
          <Route path="usuarios" element={<Guard module="users"><Users /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </CompanyProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider><Gate /></AuthProvider>
    </BrowserRouter>
  );
}
