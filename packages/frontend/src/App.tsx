import { Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import PortfolioDetail from './pages/PortfolioDetail';
import StockManagement from './pages/StockManagement';
import Alerts from './pages/Alerts';
import NotificationSettings from './pages/NotificationSettings';
import Profile from './pages/Profile';
import AdminPanel from './pages/admin/AdminPanel';
import UserManagement from './pages/admin/UserManagement';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import AdminRoute from './components/AdminRoute';
import PortfolioScopeGuard from './components/PortfolioScopeGuard';
import { PortfolioProvider } from './contexts/PortfolioContext';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      <Route
        element={
          <ProtectedRoute>
            <PortfolioProvider>
              <Layout />
            </PortfolioProvider>
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route
          path="/dashboard"
          element={
            <PortfolioScopeGuard>
              <Dashboard />
            </PortfolioScopeGuard>
          }
        />
        <Route
          path="/portfolios/:id"
          element={
            <PortfolioScopeGuard>
              <PortfolioDetail />
            </PortfolioScopeGuard>
          }
        />
        <Route
          path="/stocks"
          element={
            <PortfolioScopeGuard>
              <StockManagement />
            </PortfolioScopeGuard>
          }
        />
        <Route
          path="/alerts"
          element={
            <PortfolioScopeGuard>
              <Alerts />
            </PortfolioScopeGuard>
          }
        />
        <Route path="/notifications" element={<NotificationSettings />} />
        <Route path="/profile" element={<Profile />} />

        <Route
          path="/admin"
          element={
            <AdminRoute>
              <AdminPanel />
            </AdminRoute>
          }
        />
        <Route
          path="/admin/users"
          element={
            <AdminRoute>
              <UserManagement />
            </AdminRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
