import React, { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { authApi } from './services/api';

import Sidebar from './components/layout/Sidebar';
import Navbar from './components/layout/Navbar';
import AppGuide, { shouldShowGuide } from './components/common/AppGuide';

import LoginPage from './pages/LoginPage';
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ClientsPage = lazy(() => import('./pages/ClientsPage'));
const CollaboratorsPage = lazy(() => import('./pages/CollaboratorsPage'));
const ClientDetailPage = lazy(() => import('./pages/ClientDetailPage'));
const KanbanPage = lazy(() => import('./pages/KanbanPage'));
const ConsultingPage = lazy(() => import('./pages/ConsultingPage'));
const TransportOrdersPage = lazy(() => import('./pages/TransportOrdersPage'));
const TripsPage = lazy(() => import('./pages/TripsPage'));
const FleetPage = lazy(() => import('./pages/FleetPage'));
const CustodyPage = lazy(() => import('./pages/CustodyPage'));
const RoutesStationsPage = lazy(() => import('./pages/RoutesStationsPage'));
const FinancialPage = lazy(() => import('./pages/FinancialPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const ActionLogPage = lazy(() => import('./pages/ActionLogPage'));

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuTrigger = useRef(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const userId = user?.id;
  useEffect(() => { setGuideOpen(shouldShowGuide(userId)); }, [userId]);
  function closeMobileMenu() {
    setMobileMenuOpen(false);
    menuTrigger.current?.focus();
  }
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => { setMobileMenuOpen(false); }, [location.pathname]);

  useEffect(() => {
    async function checkSession() {
      try {
        const data = await authApi.me();
        if (data && data.user) {
          setUser(data.user);
        } else {
          setUser(null);
        }
      } catch (err) {
        setUser(null);
      } finally {
        setLoading(false);
      }
    }

    checkSession();

    const handleUnauthorized = () => {
      setUser(null);
      navigate('/login');
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, [navigate]);

  const handleLoginSuccess = (authenticatedUser) => {
    setUser(authenticatedUser);
    navigate('/');
  };

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch (err) {
      console.warn('Erro ao encerrar sessão no servidor:', err);
    } finally {
      setUser(null);
      navigate('/login');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#eef2f8] flex flex-col items-center justify-center text-slate-600">
        <div className="w-12 h-12 border-4 border-blue-100 border-t-[#2563eb] rounded-full animate-spin mb-4" />
        <span className="text-sm font-bold tracking-wider uppercase text-slate-600">
          Carregando MC Logistics...
        </span>
      </div>
    );
  }

  return (
    <Routes>
      {/* Public Login Route */}
      <Route
        path="/login"
        element={
          user ? (
            <Navigate to="/" replace />
          ) : (
            <LoginPage onLoginSuccess={handleLoginSuccess} />
          )
        }
      />

      {/* Protected Routes inside High-Clarity & Immersive Shell */}
      <Route
        path="/*"
        element={
          !user ? (
            <Navigate to="/login" replace state={{ from: location }} />
          ) : (
            <div className="app-shell flex flex-col bg-[#eef2f8] overflow-hidden">
              {guideOpen && <AppGuide key={userId} userId={userId} onClose={() => setGuideOpen(false)} />}
              <Navbar
                user={user}
                onLogout={handleLogout}
                onOpenMenu={() => setMobileMenuOpen(true)}
                menuOpen={mobileMenuOpen}
                menuTrigger={menuTrigger}
              />
              <div className="flex flex-1 min-h-0 overflow-hidden relative">
                {mobileMenuOpen && (
                  <button
                    type="button"
                    aria-label="Fechar navegação"
                    onClick={closeMobileMenu}
                    className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-xs md:hidden"
                  />
                )}
                <Sidebar open={mobileMenuOpen} onClose={closeMobileMenu} onHelp={() => {
                  if (mobileMenuOpen) closeMobileMenu();
                  setGuideOpen(true);
                }} />
                <main className="app-content min-w-0 flex-1 overflow-y-auto px-4 pt-4 pb-8 md:px-9 md:pt-8 md:pb-12 text-slate-900">
                  <div className="max-w-[1360px] mx-auto">
                    <Suspense fallback={<p role="status" className="p-6 text-slate-500 font-semibold">Carregando módulo...</p>}>
                      <Routes>
                        <Route path="/" element={<DashboardPage user={user} />} />
                        <Route path="/clients" element={<ClientsPage />} />
                        <Route path="/clients/:id" element={<ClientDetailPage />} />
                        <Route path="/collaborators" element={<CollaboratorsPage userId={userId} />} />
                        <Route path="/collaborators/:id" element={<CollaboratorsPage userId={userId} />} />
                        <Route path="/crm" element={<KanbanPage />} />
                        <Route path="/consulting" element={<ConsultingPage />} />
                        <Route path="/orders" element={<TransportOrdersPage />} />
                        <Route path="/trips" element={<TripsPage />} />
                        <Route path="/fleet" element={<FleetPage />} />
                        <Route path="/custody" element={<CustodyPage />} />
                        <Route path="/routes" element={<RoutesStationsPage />} />
                        <Route path="/financial" element={<FinancialPage />} />
                        <Route path="/reports" element={<ReportsPage userId={userId} />} />
                        <Route path="/actions" element={<ActionLogPage />} />
                        <Route path="*" element={<Navigate to="/" replace />} />
                      </Routes>
                    </Suspense>
                  </div>
                </main>

              </div>
            </div>
          )
        }
      />
    </Routes>
  );
}
