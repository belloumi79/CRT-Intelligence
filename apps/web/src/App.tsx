import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Layout } from './components/Layout'
import Home from './pages/Home'
import Section from './pages/Section'
import { About, Contact, NotFound, Services } from './pages/Static'
import Login from './pages/Login'
import { RequireAuth, RequirePermission } from './auth/RequirePermission'

const Watch = lazy(() => import('./pages/Watch'))
const Account = lazy(() => import('./pages/Account'))
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'))
const Dashboard = lazy(() => import('./pages/admin/Dashboard'))
const Categories = lazy(() => import('./pages/admin/Categories'))
const Users = lazy(() => import('./pages/admin/Users'))
const Sources = lazy(() => import('./pages/admin/Sources'))
const Documents = lazy(() => import('./pages/admin/Documents'))
const Companies = lazy(() => import('./pages/admin/Companies'))
const RegWatch = lazy(() => import('./pages/admin/RegWatch'))
const Deliveries = lazy(() => import('./pages/admin/Deliveries'))
const Assistant = lazy(() => import('./pages/Assistant'))
const Editorial = lazy(() => import('./pages/admin/Editorial'))
const PublicInnovations = lazy(() => import('./pages/PublicEditorial').then((m) => ({ default: m.Innovations })))
const PublicPublications = lazy(() => import('./pages/PublicEditorial').then((m) => ({ default: m.Publications })))
const Pipeline = lazy(() => import('./pages/admin/Pipeline'))
const CompanyDetail = lazy(() => import('./pages/admin/CompanyDetail'))
const Requests = lazy(() => import('./pages/admin/Requests'))
const Unsubscribe = lazy(() => import('./pages/Unsubscribe'))
const CompanySpace = lazy(() => import('./pages/CompanySpace'))

const SECTIONS = [
  ['actualites', 'news', 'news'],
  ['reglementation', 'regulation', 'regulation'],
  ['entreprises', 'companies', 'companies'], ['partenaires', 'partners', 'partners'],
] as const

function Loading() {
  const { t } = useTranslation()
  return <p className="p-8 text-ink-soft">{t('common.loading')}</p>
}

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="crt" element={<About />} />
          <Route path="veille" element={<Watch />} />
          {SECTIONS.map(([path, navKey, textKey]) => <Route key={path} path={path} element={<Section navKey={navKey} textKey={textKey} />} />)}
          <Route path="innovations" element={<PublicInnovations />} />
          <Route path="publications" element={<PublicPublications />} />
          <Route path="prestations" element={<Services />} />
          <Route path="contact" element={<Contact />} />
          <Route path="connexion" element={<Login />} />
          <Route path="desinscription" element={<Unsubscribe />} />
          <Route path="assistant" element={<RequireAuth><Assistant /></RequireAuth>} />
          <Route path="espace" element={<RequireAuth><CompanySpace /></RequireAuth>} />
          <Route path="compte" element={<RequireAuth><Account /></RequireAuth>} />
          <Route path="admin" element={<RequirePermission permission="admin.access"><AdminLayout /></RequirePermission>}>
            <Route index element={<Dashboard />} />
            <Route path="documents" element={<RequirePermission permission="documents.review"><Documents /></RequirePermission>} />
            <Route path="reglementaire" element={<RequirePermission permission="regwatch.read"><RegWatch /></RequirePermission>} />
            <Route path="prestations" element={<RequirePermission permission="deliveries.read"><Deliveries /></RequirePermission>} />
            <Route path="sources" element={<RequirePermission permission="sources.manage"><Sources /></RequirePermission>} />
            <Route path="redaction" element={<RequirePermission permission="editorial.write"><Editorial /></RequirePermission>} />
            <Route path="crm" element={<RequirePermission permission="crm.read"><Pipeline /></RequirePermission>} />
            <Route path="demandes" element={<RequirePermission permission="crm.read"><Requests /></RequirePermission>} />
            <Route path="entreprises/:id" element={<RequirePermission permission="crm.read"><CompanyDetail /></RequirePermission>} />
            <Route path="entreprises" element={<RequirePermission permission="crm.read"><Companies /></RequirePermission>} />
            <Route path="taxonomie" element={<RequirePermission permission="categories.manage"><Categories /></RequirePermission>} />
            <Route path="utilisateurs" element={<RequirePermission permission="users.manage"><Users /></RequirePermission>} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
