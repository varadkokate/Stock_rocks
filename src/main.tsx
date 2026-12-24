import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import './index.css'
import { AuthProvider, useAuth } from './context/AuthContext'
import { AppProvider } from './context/AppContext'
import AppShell from './layouts/AppShell'
import { ErrorBoundary } from './components/ErrorBoundary'
import Overview from './pages/Overview'
import UploadStrategy from './pages/UploadStrategy'
import MyStrategies from './pages/MyStrategies'
import StockScreener from './pages/StockScreener'
import StockAnalysis from './pages/StockAnalysis'
import Backtesting from './pages/Backtesting'
import PerformanceAnalytics from './pages/PerformanceAnalytics'
import TradeHistory from './pages/TradeHistory'
import Reports from './pages/Reports'
import Settings from './pages/Settings'
import PaperTrading from './pages/PaperTrading'
import { AuthPage, ResetPassword, SetupRequired } from './pages/Auth'

function Gate() {
  const a = useAuth()
  if (!a.configured) return <SetupRequired />
  if (a.loading) return <div className="flex min-h-screen items-center justify-center text-sm text-mute">Loading…</div>
  if (a.recovery) return <ResetPassword />
  if (!a.session) return <AuthPage />
  // After signing in, open the user's own strategies; the Overview page still shows sample figures.
  if (!window.location.hash) window.history.replaceState(null, '', '#/strategies')
  return (
    <AppProvider key={a.session.user.id}>
      <HashRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<Overview />} />
            <Route path="upload" element={<UploadStrategy />} />
            <Route path="strategies" element={<MyStrategies />} />
            <Route path="stocks" element={<StockScreener />} />
            <Route path="analysis" element={<StockAnalysis />} />
            <Route path="backtest" element={<Backtesting />} />
            <Route path="paper-trading" element={<PaperTrading />} />
            <Route path="analytics" element={<PerformanceAnalytics />} />
            <Route path="trades" element={<TradeHistory />} />
            <Route path="reports" element={<Reports />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/strategies" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </AppProvider>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><AuthProvider><Gate /></AuthProvider></ErrorBoundary></React.StrictMode>)
