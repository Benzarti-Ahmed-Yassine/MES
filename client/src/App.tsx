import { Routes, Route, Navigate } from 'react-router-dom'
import { useEffect } from 'react'
import { useAuthStore } from './stores/authStore'
import LoginPage from './pages/LoginPage'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import ProductionGrid from './pages/ProductionGrid'
import ProductionEntry from './pages/ProductionEntry'
import ProductionHistory from './pages/ProductionHistory'
import QualityOP7 from './pages/QualityOP7'
import QualityOP9 from './pages/QualityOP9'
import QualityStationView from './pages/QualityStationView'
import QualityOperatorPage from './pages/QualityOperatorPage'
import QualityEntry from './pages/QualityEntry'
import QualityAnalysis from './pages/QualityAnalysis'
import ChefAtelierView from './pages/ChefAtelierView'
import WorkshopYieldPage from './pages/WorkshopYieldPage'
import Workers from './pages/Workers'
import Stations from './pages/Stations'
import Configuration from './pages/Configuration'
import ExportPage from './pages/ExportPage'
import AuditPage from './pages/AuditPage'
import SetupWizard from './pages/SetupWizard'

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, token } = useAuthStore()
  if (!token) return <Navigate to="/login" replace />
  if (!user) return <div className="flex items-center justify-center h-screen text-gray-500">Chargement...</div>
  return <>{children}</>
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user } = useAuthStore()
  if (user?.role !== 'admin') return <Navigate to="/" replace />
  return <>{children}</>
}

function RequireAdminOrChef({ children }: { children: React.ReactNode }) {
  const { user } = useAuthStore()
  const r = user?.role || ''
  const del = user?.delegatedRoles || []
  if (r !== 'admin' && r !== 'chef_atelier' && r !== 'responsable_atelier' && !del.includes('chef_atelier')) {
    return <Navigate to="/" replace />
  }
  return <>{children}</>
}

function HomeRouter() {
  const { user } = useAuthStore()
  if (!user) return null

  const role = (user.role || '').toLowerCase()

  // 1. Quality controllers (specific station or general quality)
  if (role.startsWith('qualite_') || role.startsWith('controleur_')) {
    const stCode = role.replace('qualite_', '').replace('controleur_', '').toUpperCase()
    return <Navigate to={`/qualite/${stCode}`} replace />
  }
  if (role === 'qualite' || role === 'controleur') {
    return <Navigate to="/qualite/station" replace />
  }

  // 2. Production data entry agent
  if (role === 'operateur_prod' || role === 'saisie_prod' || role === 'operateur') {
    return <Navigate to="/production/grille" replace />
  }

  // 3. Workshop manager (Chef d'atelier)
  if (role === 'chef_atelier' || role === 'responsable_atelier') {
    return <Navigate to="/chef-atelier" replace />
  }

  // 4. Administrator
  return <Dashboard />
}

export default function App() {
  const { loadUser, token } = useAuthStore()

  useEffect(() => {
    if (token) loadUser()
  }, [token])

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/setup" element={<SetupWizard />} />
      <Route path="/" element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<HomeRouter />} />
        <Route path="production/grille" element={<ProductionGrid />} />
        <Route path="production/saisie" element={<ProductionEntry />} />
        <Route path="production/historique" element={<ProductionHistory />} />
        <Route path="qualite/station" element={<QualityStationView />} />
        <Route path="qualite/operateurs" element={<QualityOperatorPage />} />
        <Route path="qualite/:stationParam" element={<QualityStationView />} />
        <Route path="qualite/op7" element={<QualityOP7 />} />
        <Route path="qualite/op9" element={<QualityOP9 />} />
        <Route path="qualite/saisie" element={<QualityEntry />} />
        <Route path="qualite/analyse" element={<QualityAnalysis />} />
        <Route path="chef-atelier" element={<ChefAtelierView />} />
        <Route path="rendement-atelier" element={<RequireAdminOrChef><WorkshopYieldPage /></RequireAdminOrChef>} />
        <Route path="operateurs" element={<RequireAdminOrChef><Workers /></RequireAdminOrChef>} />
        <Route path="postes" element={<RequireAdmin><Stations /></RequireAdmin>} />
        <Route path="configuration" element={<RequireAdmin><Configuration /></RequireAdmin>} />
        <Route path="export" element={<ExportPage />} />
        <Route path="audit" element={<RequireAdmin><AuditPage /></RequireAdmin>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
