import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import Home from './pages/Home'
import Section from './pages/Section'
import { About, Contact, NotFound, Services } from './pages/Static'
import Login from './pages/Login'
import Account from './pages/Account'
import { RequireAuth, RequirePermission } from './auth/RequirePermission'
import AdminLayout from './pages/admin/AdminLayout'
import Dashboard from './pages/admin/Dashboard'
import Categories from './pages/admin/Categories'
import Users from './pages/admin/Users'

const SECTIONS = [
  ['actualites', 'news', 'news'], ['veille', 'watch', 'watch'], ['innovations', 'innovations', 'innovations'],
  ['reglementation', 'regulation', 'regulation'], ['publications', 'publications', 'publications'],
  ['entreprises', 'companies', 'companies'], ['partenaires', 'partners', 'partners'],
] as const

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="crt" element={<About />} />
        {SECTIONS.map(([path, navKey, textKey]) => <Route key={path} path={path} element={<Section navKey={navKey} textKey={textKey} />} />)}
        <Route path="prestations" element={<Services />} />
        <Route path="contact" element={<Contact />} />
        <Route path="connexion" element={<Login />} />
        <Route path="compte" element={<RequireAuth><Account /></RequireAuth>} />
        <Route path="admin" element={<RequirePermission permission="admin.access"><AdminLayout /></RequirePermission>}>
          <Route index element={<Dashboard />} />
          <Route path="taxonomie" element={<RequirePermission permission="categories.manage"><Categories /></RequirePermission>} />
          <Route path="utilisateurs" element={<RequirePermission permission="users.manage"><Users /></RequirePermission>} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
