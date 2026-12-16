import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { validateCredentials } from './Login'
import { slugify } from './admin/Categories'

vi.mock('../lib/supabase', () => {
  const rows = [
    { id: '1', slug: 'filature', parent_id: null, name_fr: 'Filature', name_en: 'Spinning', name_ar: 'الغزل', status: 'active', sort_order: 10 },
    { id: '2', slug: 'bio', parent_id: null, name_fr: 'Fibres biosourcées', name_en: null, name_ar: null, status: 'proposed', sort_order: 20 },
  ]
  const query = { select: () => query, order: () => Promise.resolve({ data: rows, error: null }) }
  return {
    supabaseConfigured: true,
    supabase: {
      from: () => query,
      rpc: () => Promise.resolve({ data: [], error: null }),
      auth: {
        getSession: () => Promise.resolve({ data: { session: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  }
})

import App from '../App'
import { AuthProvider } from '../auth/AuthProvider'

function renderAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>)
}

describe('portail public', () => {
  it("l'accueil affiche uniquement les domaines actifs issus de la base", async () => {
    renderAt('/')
    expect(await screen.findByText('Filature')).toBeInTheDocument()
    expect(screen.queryByText('Fibres biosourcées')).not.toBeInTheDocument()
  })
  it("l'administration redirige un visiteur vers la connexion", async () => {
    renderAt('/admin')
    expect(await screen.findByRole('heading', { name: 'Se connecter' })).toBeInTheDocument()
  })
  it("le catalogue n'invente aucune prestation", async () => {
    renderAt('/prestations')
    expect(await screen.findByText(/en cours d'inventaire/)).toBeInTheDocument()
  })
  it('la veille affiche un état vide honnête sans document publié', async () => {
    renderAt('/veille')
    expect(await screen.findByText('Aucun contenu publié pour le moment.')).toBeInTheDocument()
  })
})

describe('validations', () => {
  it('contrôle e-mail et longueur du mot de passe', () => {
    expect(validateCredentials('x', 'abcdefghij', 'signup')).toBe('email')
    expect(validateCredentials('a@b.tn', 'court', 'signup')).toBe('password')
    expect(validateCredentials('a@b.tn', 'abcdefghij', 'signup')).toBeNull()
  })
  it('génère des identifiants de taxonomie propres', () => {
    expect(slugify('Économie circulaire')).toBe('economie-circulaire')
    expect(slugify('  Fibres bio-sourcées !! ')).toBe('fibres-bio-sourcees')
  })
})
