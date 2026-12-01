import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../stores/authStore'

const navGroups = [
  {
    label: 'Supervision',
    items: [
      { label: 'Cockpit Atelier', path: '/chef-atelier', icon: '📊', roles: ['chef_atelier', 'responsable_atelier', 'admin'] },
      { label: 'Rendement & Pilotage OF', path: '/rendement-atelier', icon: '🚀', roles: ['chef_atelier', 'responsable_atelier', 'admin'] },
      { label: 'Historique & Validation', path: '/production/historique', icon: '📋', roles: ['chef_atelier', 'responsable_atelier', 'admin'] },
      { label: 'Analyse Pareto', path: '/qualite/analyse', icon: '📈', roles: ['chef_atelier', 'responsable_atelier', 'admin'] },
      { label: 'Qualité / Opérateur', path: '/qualite/operateurs', icon: '🎯', roles: ['chef_atelier', 'responsable_atelier', 'qualite', 'controleur', 'admin'] },
    ]
  },
  {
    label: 'Production',
    items: [
      { label: 'Grille Saisie', path: '/production/grille', icon: '⌨️', roles: ['operateur_prod', 'saisie_prod'] },
      { label: 'Fiche Contrôle Qualité', path: '/qualite/station', icon: '🔍', roles: ['qualite', 'controleur'] },
      { label: 'Postes & Opérations', path: '/postes', icon: '🏭', roles: ['admin'] },
      { label: 'Opérateurs', path: '/operateurs', icon: '👷', roles: ['admin', 'chef_atelier', 'responsable_atelier'] },
    ]
  },
  {
    label: 'Système',
    items: [
      { label: 'Configuration', path: '/configuration', icon: '⚙️', roles: ['admin'] },
      { label: 'Journal Audit', path: '/audit', icon: '🔐', roles: ['admin'] },
      { label: 'Export Excel', path: '/export', icon: '📥', roles: ['chef_atelier', 'responsable_atelier', 'admin'] },
    ]
  }
]

export default function Layout() {
  const { user, impersonator, logout, stopImpersonation } = useAuthStore()
  const navigate = useNavigate()

  const handleLogout = () => { logout(); navigate('/login') }
  const handleReturnAdmin = () => { stopImpersonation(); navigate('/configuration') }

  const getEffectiveRole = () => {
    if (!user) return ''
    const r = user.role?.toLowerCase() || ''
    if (r === 'operateur') return 'operateur_prod'
    return r
  }

  const effectiveRole = getEffectiveRole()
  const activeRoles = [effectiveRole, ...(user?.delegatedRoles || []).map(r => r.toLowerCase())]

  const isItemVisible = (roles: string[]) =>
    roles.some(r => activeRoles.includes(r))

  // Dynamic quality items for station-scoped roles
  const dynamicQualityGroup = (() => {
    if (!effectiveRole.startsWith('qualite_') && !effectiveRole.startsWith('controleur_')) return null
    const stationCode = effectiveRole.replace('qualite_', '').replace('controleur_', '').toUpperCase()
    return {
      label: 'Qualité',
      items: [
        { label: `Contrôle Qualité ${stationCode}`, path: `/qualite/${stationCode}`, icon: '🔍', roles: [effectiveRole] },
        { label: 'Qualité / Opérateur', path: '/qualite/operateurs', icon: '🎯', roles: [effectiveRole] },
      ]
    }
  })()

  const groups = dynamicQualityGroup ? [dynamicQualityGroup] : navGroups

  const getRoleLabel = (role: string) => {
    const map: Record<string, string> = {
      admin: 'Administrateur',
      chef_atelier: "Responsable d'Atelier",
      responsable_atelier: "Responsable d'Atelier",
      operateur_prod: 'Agent Saisie Production',
      saisie_prod: 'Agent Saisie Production',
      operateur: 'Agent Saisie Production',
      qualite: 'Contrôleur Qualité',
      controleur: 'Contrôleur Qualité',
    }
    if (map[role]) return map[role]
    if (role.startsWith('controleur_') || role.startsWith('qualite_')) {
      const st = role.replace('controleur_', '').replace('qualite_', '').toUpperCase()
      return `Contrôle Qualité (${st})`
    }
    return role
  }

  const initials = (name?: string) =>
    (name || '?').split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)

  const avatarGradient = (role: string) => {
    if (role === 'admin') return 'linear-gradient(135deg,#4f46e5,#2563eb)'
    if (role.startsWith('chef') || role.startsWith('responsable')) return 'linear-gradient(135deg,#0891b2,#06b6d4)'
    if (role.startsWith('qualite') || role.startsWith('controleur')) return 'linear-gradient(135deg,#059669,#10b981)'
    return 'linear-gradient(135deg,#7c3aed,#a855f7)'
  }

  return (
    <div className="flex h-screen overflow-hidden bg-slate-100">
      {/* ── Sidebar ────────────────────────────── */}
      <aside
        className="flex flex-col flex-shrink-0 select-none"
        style={{ width: 230, background: '#0a0f1e', borderRight: '1px solid rgba(255,255,255,0.07)' }}
      >
        {/* Logo */}
        <div style={{ padding: '18px 16px 14px', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="flex items-center gap-3">
            <div
              style={{
                width: 36, height: 36, borderRadius: 10,
                background: 'linear-gradient(135deg,#2563eb,#1d4ed8)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 12, fontWeight: 800, color: '#fff', letterSpacing: '-0.5px',
                boxShadow: '0 4px 14px rgba(37,99,235,0.45)',
                flexShrink: 0,
              }}
            >RS</div>
            <div>
              <div style={{ color: '#fff', fontWeight: 700, fontSize: 13, lineHeight: 1.2 }}>Reglisse</div>
              <div style={{ color: 'rgba(255,255,255,0.3)', fontSize: 10, letterSpacing: '0.08em' }}>SAGEMCOM · MES</div>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto" style={{ padding: '10px 10px 0' }}>
          {groups.map(group => {
            const visibleItems = group.items.filter(item => isItemVisible(item.roles))
            if (visibleItems.length === 0) return null
            return (
              <div key={group.label}>
                <div className="nav-section-label">{group.label}</div>
                {visibleItems.map(item => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/'}
                    className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                  >
                    <span style={{ fontSize: 14, width: 18, textAlign: 'center', flexShrink: 0 }}>{item.icon}</span>
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            )
          })}
        </nav>

        {/* User card */}
        <div style={{ padding: 12, borderTop: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="flex items-center gap-2.5 mb-2.5">
            <div
              style={{
                width: 32, height: 32, borderRadius: '50%',
                background: avatarGradient(effectiveRole),
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#fff', fontSize: 11, fontWeight: 700, flexShrink: 0,
              }}
            >{initials(user?.fullName)}</div>
            <div className="min-w-0">
              <div style={{ color: '#fff', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.fullName || user?.username}
              </div>
              <div style={{ color: 'rgba(255,255,255,0.35)', fontSize: 10 }}>{getRoleLabel(effectiveRole)}</div>
              {user?.delegatedRoles && user.delegatedRoles.length > 0 && (
                <div
                  style={{
                    marginTop: 3, display: 'inline-flex', alignItems: 'center', gap: 4,
                    padding: '2px 7px', borderRadius: 999,
                    background: 'rgba(245,158,11,0.18)', color: '#fbbf24',
                    fontSize: 10, fontWeight: 700, letterSpacing: '0.03em',
                  }}
                >⟳ Délégation active</div>
              )}
            </div>
          </div>
          <button
            onClick={handleLogout}
            style={{
              width: '100%', padding: '6px 0', borderRadius: 8, cursor: 'pointer',
              background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
              color: 'rgba(255,255,255,0.45)', fontSize: 12, fontWeight: 600,
              transition: 'all 0.15s',
            }}
            onMouseEnter={e => { (e.target as HTMLElement).style.background = 'rgba(255,255,255,0.1)'; (e.target as HTMLElement).style.color = 'rgba(255,255,255,0.75)' }}
            onMouseLeave={e => { (e.target as HTMLElement).style.background = 'rgba(255,255,255,0.05)'; (e.target as HTMLElement).style.color = 'rgba(255,255,255,0.45)' }}
          >
            Déconnexion
          </button>
        </div>
      </aside>

      {/* ── Main area ──────────────────────────── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Impersonation banner */}
        {impersonator && (
          <div
            style={{
              background: 'linear-gradient(135deg,#b45309,#d97706)',
              padding: '9px 20px',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              flexShrink: 0,
              boxShadow: '0 2px 8px rgba(180,83,9,0.3)',
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 600, color: '#fff', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 14 }}>👁</span>
              Mode Accès Administrateur — Compte de{' '}
              <strong>{user?.fullName}</strong>
              <span style={{ opacity: 0.7 }}>({user?.username} · {getRoleLabel(effectiveRole)})</span>
            </span>
            <button
              onClick={handleReturnAdmin}
              style={{
                background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.3)',
                color: '#fff', borderRadius: 7, padding: '4px 14px', fontSize: 12,
                fontWeight: 600, cursor: 'pointer',
              }}
            >
              ← Retour Admin ({impersonator.user.username})
            </button>
          </div>
        )}

        {/* Page content */}
        <main className="flex-1 overflow-y-auto bg-slate-100">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
