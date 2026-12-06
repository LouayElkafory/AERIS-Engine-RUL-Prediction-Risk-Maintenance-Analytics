import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { AppShell } from './components/AppShell'

const CostComparisonPage = lazy(() => import('./pages/CostComparisonPage').then((module) => ({ default: module.CostComparisonPage })))
const EngineDetailsPage = lazy(() => import('./pages/EngineDetailsPage').then((module) => ({ default: module.EngineDetailsPage })))
const FleetPage = lazy(() => import('./pages/FleetPage').then((module) => ({ default: module.FleetPage })))
const ModelPerformancePage = lazy(() => import('./pages/ModelPerformancePage').then((module) => ({ default: module.ModelPerformancePage })))
const YourFileAnalysisPage = lazy(() => import('./pages/YourFileAnalysisPage').then((module) => ({ default: module.YourFileAnalysisPage })))

function PageLoading() {
  return <div className="page-loading" role="status"><span className="spinner" />Loading dashboard page…</div>
}

function NotFoundPage() {
  return <div className="not-found"><span className="eyebrow">404</span><h1>Page not found</h1><p>The requested dashboard page does not exist.</p><a className="button button--primary" href="/fleet">Return to Fleet Overview</a></div>
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<Navigate to="/fleet" replace />} />
        <Route path="/fleet" element={<Suspense fallback={<PageLoading />}><FleetPage /></Suspense>} />
        <Route path="/engines/:engineId" element={<Suspense fallback={<PageLoading />}><EngineDetailsPage /></Suspense>} />
        <Route path="/engines" element={<Suspense fallback={<PageLoading />}><EngineDetailsPage /></Suspense>} />
        <Route path="/costs" element={<Suspense fallback={<PageLoading />}><CostComparisonPage /></Suspense>} />
        <Route path="/model" element={<Suspense fallback={<PageLoading />}><ModelPerformancePage /></Suspense>} />
        <Route path="/your-file" element={<Suspense fallback={<PageLoading />}><YourFileAnalysisPage /></Suspense>} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}