import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { useAuthStore } from '../stores/authStore'

type ConfigTab = 'general' | 'users' | 'delegations' | 'shifts' | 'defects' | 'orders'

export default function Configuration() {
  const navigate = useNavigate()
  const startImpersonation = useAuthStore(s => s.startImpersonation)
  const [tab, setTab] = useState<ConfigTab>('general')
  const [config, setConfig] = useState<Record<string, string>>({})
  const [users, setUsers] = useState<any[]>([])
  const [delegations, setDelegations] = useState<any[]>([])
  const [defectTypes, setDefectTypes] = useState<any[]>([])
  const [shifts, setShifts] = useState<any[]>([])
  const [orders, setOrders] = useState<any[]>([])
  const [stations, setStations] = useState<any[]>([])
  const [defectForm, setDefectForm] = useState({ code: '', name: '', description: '', operation_type: 'ALL' })
  const [editingDefect, setEditingDefect] = useState<any>(null)
  const [userForm, setUserForm] = useState<{ username: string; fullName: string; role: string; password: string; station_ids: string[] }>({
    username: '', fullName: '', role: 'operateur_prod', password: '', station_ids: []
  })
  const [editingUser, setEditingUser] = useState<any>(null)
  const [delegationForm, setDelegationForm] = useState({
    delegate_id: '',
    role_granted: 'chef_atelier',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    reason: ''
  })
  const [resetModal, setResetModal] = useState<{ preview: any; password: string; loading: boolean } | null>(null)
  const [orderForm, setOrderForm] = useState({ order_number: '', description: '', planned_quantity: '' })
  const [shiftForm, setShiftForm] = useState({ name: '', start_time: '06:00', end_time: '14:00' })
  const [editingShift, setEditingShift] = useState<any>(null)

  const load = () => {
    api.get('/config').then(r => setConfig(r.data))
    api.get('/auth/users').then(r => setUsers(r.data))
    api.get('/auth/delegations').then(r => setDelegations(r.data)).catch(() => {})
    api.get('/config/defect-types').then(r => setDefectTypes(r.data))
    api.get('/shifts').then(r => setShifts(r.data))
    api.get('/config/production-orders').then(r => setOrders(r.data))
    api.get('/stations').then(r => setStations(r.data))
  }
  useEffect(() => { load() }, [])

  const saveConfig = async () => {
    await api.put('/config', config)
    toast.success('Configuration enregistrée')
  }

  const saveDefect = async () => {
    try {
      if (editingDefect) {
        await api.put(`/config/defect-types/${editingDefect.id}`, { ...defectForm, active: 1 })
        toast.success('Type de défaut modifié')
      } else {
        await api.post('/config/defect-types', defectForm)
        toast.success('Type de défaut créé')
      }
      setDefectForm({ code: '', name: '', description: '', operation_type: 'BOTH' })
      setEditingDefect(null)
      load()
    } catch (err: any) { toast.error(err.response?.data?.error || 'Erreur') }
  }

  const saveUser = async () => {
    try {
      if (editingUser) {
        await api.put(`/auth/users/${editingUser.id}`, {
          fullName: userForm.fullName,
          role: userForm.role,
          active: 1,
          station_ids: userForm.station_ids,
          ...(userForm.password ? { password: userForm.password } : {})
        })
        toast.success('Utilisateur modifié')
      } else {
        await api.post('/auth/users', userForm)
        toast.success('Utilisateur créé')
      }
      setUserForm({ username: '', fullName: '', role: 'operateur_prod', password: '', station_ids: [] })
      setEditingUser(null)
      load()
    } catch (err: any) { toast.error(err.response?.data?.error || 'Erreur') }
  }

  const toggleStationScope = (stationId: string) => {
    setUserForm(f => ({
      ...f,
      station_ids: f.station_ids.includes(stationId)
        ? f.station_ids.filter(id => id !== stationId)
        : [...f.station_ids, stationId]
    }))
  }

  const saveDelegation = async () => {
    if (!delegationForm.delegate_id || !delegationForm.start_date || !delegationForm.end_date || !delegationForm.reason.trim()) {
      toast.error('Bénéficiaire, dates et motif obligatoires')
      return
    }
    try {
      await api.post('/auth/delegations', delegationForm)
      toast.success('Délégation temporaire créée')
      setDelegationForm(f => ({ ...f, delegate_id: '', reason: '' }))
      load()
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur')
    }
  }

  const revokeDelegation = async (id: string) => {
    if (!confirm('Révoquer cette délégation temporaire ?')) return
    try {
      await api.delete(`/auth/delegations/${id}`)
      toast.success('Délégation révoquée')
      load()
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur')
    }
  }

  const deleteUser = async (u: any) => {
    if (!confirm(`Supprimer définitivement le compte "${u.username}" (${u.full_name}) ?`)) return
    try {
      await api.delete(`/auth/users/${u.id}`)
      toast.success(`Compte "${u.username}" supprimé`)
      load()
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur lors de la suppression')
    }
  }

  const impersonateUser = async (u: any) => {
    try {
      const { data } = await api.post(`/auth/impersonate/${u.id}`)
      startImpersonation(data.token, data.user)
      toast.success(`Connecté au compte de ${u.full_name}`)
      navigate('/')
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Impossible d\'accéder à ce compte')
    }
  }

  const saveOrder = async () => {
    try {
      await api.post('/config/production-orders', orderForm)
      toast.success('OF créé')
      setOrderForm({ order_number: '', description: '', planned_quantity: '' })
      load()
    } catch (err: any) { toast.error(err.response?.data?.error || 'Erreur') }
  }

  const saveShift = async () => {
    try {
      if (editingShift) {
        await api.put(`/shifts/${editingShift.id}`, { ...shiftForm, active: 1 })
        toast.success('Équipe modifiée')
      } else {
        await api.post('/shifts', shiftForm)
        toast.success('Équipe créée')
      }
      setShiftForm({ name: '', start_time: '06:00', end_time: '14:00' })
      setEditingShift(null)
      load()
    } catch (err: any) { toast.error(err.response?.data?.error || 'Erreur') }
  }

  const handleLoadDemo = async () => {
    if (!confirm('Charger un jeu de données de test étiqueté [DEMO] ?')) return
    try {
      await api.post('/config/demo-data')
      toast.success('Données démo chargées')
      load()
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur lors du chargement des démos')
    }
  }

  const handleDeleteDemo = async () => {
    if (!confirm('Supprimer toutes les données étiquetées [DEMO] ?')) return
    try {
      await api.delete('/config/demo-data')
      toast.success('Données démo supprimées')
      load()
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur lors de la suppression')
    }
  }

  const handleResetWorkshop = async () => {
    try {
      const { data: preview } = await api.get('/config/reset-preview')
      setResetModal({ preview, password: '', loading: false })
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Impossible de charger l\'aperçu du RESET')
    }
  }

  const confirmResetWorkshop = async () => {
    if (!resetModal?.password) {
      toast.error('Veuillez saisir votre mot de passe administrateur')
      return
    }
    setResetModal(m => m ? { ...m, loading: true } : null)
    try {
      const { data } = await api.post('/config/reset-workshop', { password: resetModal.password })
      toast.success(`Atelier remis à zéro. Sauvegarde créée : ${data.backupFile || 'OK'}`)
      setResetModal(null)
      load()
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur lors de la remise à zéro')
      setResetModal(m => m ? { ...m, loading: false } : null)
    }
  }

  const tabs: { key: ConfigTab; label: string; icon: string }[] = [
    { key: 'general', label: 'Général', icon: '⚙️' },
    { key: 'users', label: 'Utilisateurs & Périmètres', icon: '👤' },
    { key: 'delegations', label: 'Délégations', icon: '🔁' },
    { key: 'shifts', label: 'Équipes', icon: '🕐' },
    { key: 'defects', label: 'Types défauts', icon: '🔍' },
    { key: 'orders', label: 'Ordres fab.', icon: '📄' },
  ]

  return (
    <div className="page-wrapper">
      <div className="page-header" style={{marginBottom:24}}>
        <div>
          <h1 className="page-title">⚙️ Configuration &amp; Administration</h1>
          <p className="page-subtitle">Gestion des comptes, postes, équipes, OF et paramètres système</p>
        </div>
      </div>

      {/* Reset Preview & Password Confirmation Modal */}
      {resetModal && (
        <div className="modal-overlay">
          <div className="modal-box" style={{border:"2px solid #fca5a5",maxWidth:520}}>
            <h3 className="text-lg font-bold text-red-800 mb-2">💥 Confirmation de Remise à Zéro (RESET)</h3>
            <p className="text-xs text-gray-600 mb-3">
              Une sauvegarde automatique de la base de données sera créée avant la suppression des enregistrements suivants :
            </p>
            <div className="grid grid-cols-2 gap-2 bg-red-50 border border-red-200 rounded-lg p-3 text-xs mb-4">
              <div className="flex justify-between"><span>Saisies production :</span><strong>{resetModal.preview.production_entries}</strong></div>
              <div className="flex justify-between"><span>Contrôles qualité :</span><strong>{resetModal.preview.quality_defects}</strong></div>
              <div className="flex justify-between"><span>Postes configurés :</span><strong>{resetModal.preview.stations}</strong></div>
              <div className="flex justify-between"><span>Opérateurs :</span><strong>{resetModal.preview.workers}</strong></div>
              <div className="flex justify-between"><span>Équipes :</span><strong>{resetModal.preview.shifts}</strong></div>
              <div className="flex justify-between"><span>Types de défauts :</span><strong>{resetModal.preview.defect_types}</strong></div>
              <div className="flex justify-between"><span>Ordres de fab. :</span><strong>{resetModal.preview.production_orders}</strong></div>
              <div className="flex justify-between"><span>Comptes à supprimer :</span><strong>{resetModal.preview.users_to_delete}</strong></div>
            </div>
            <label className="label text-red-900">Mot de passe Administrateur *</label>
            <input
              type="password"
              className="input border-red-300"
              placeholder="Saisissez votre mot de passe pour confirmer"
              value={resetModal.password}
              onChange={e => setResetModal(m => m ? { ...m, password: e.target.value } : null)}
              autoFocus
            />
            <div className="flex gap-3 mt-4">
              <button className="btn-secondary flex-1" disabled={resetModal.loading} onClick={() => setResetModal(null)}>Annuler</button>
              <button className="btn-danger flex-1" disabled={resetModal.loading} onClick={confirmResetWorkshop}>
                {resetModal.loading ? 'Sauvegarde & RESET...' : 'Confirmer le RESET'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 mb-6 border-b border-slate-200">
        {tabs.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${tab === t.key ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
            <span>{t.icon}</span>{t.label}
          </button>
        ))}
      </div>

      {/* General */}
      {tab === 'general' && (
        <div className="card max-w-xl">
          <h3 className="text-base font-semibold mb-4">Paramètres généraux</h3>
          <div className="space-y-4">
            {[['app_name','Nom de l\'application'],['product_name','Nom du produit'],['safety_days','Jours sans accident (Safety)']].map(([key, label]) => (
              <div key={key}>
                <label className="label">{label}</label>
                <input className="input" type={key === 'safety_days' ? 'number' : 'text'} min="0" placeholder={key === 'safety_days' ? 'ex: 0' : ''} value={config[key] || ''} onChange={e => setConfig(c => ({ ...c, [key]: e.target.value }))} />
              </div>
            ))}
          </div>
          <div className="flex gap-3 mt-6">
            <button className="btn-primary" onClick={saveConfig}>Enregistrer</button>
            <a href="/setup" className="btn-secondary">Relancer l'assistant</a>
          </div>
          <div className="mt-6 p-4 bg-slate-50 rounded-lg">
            <div className="text-xs font-semibold text-slate-500 uppercase mb-2">Paramètres actuels</div>
            {Object.entries(config).map(([k, v]) => (
              <div key={k} className="flex justify-between text-xs py-1 border-b border-slate-100 last:border-0">
                <span className="font-mono text-slate-500">{k}</span>
                <span className="text-slate-700">{v}</span>
              </div>
            ))}
          </div>

          {/* Optional Demo Data Management */}
          <div className="mt-6 p-4 border border-amber-200 bg-amber-50/50 rounded-lg">
            <div className="text-sm font-semibold text-amber-900 mb-1">Jeu de données d'essai optionnel</div>
            <p className="text-xs text-amber-700 mb-3">
              Pour évaluer immédiatement l'application sans saisie préalable, vous pouvez charger des données d'essai réalistes (atelier, postes OP7/OP9, opérateurs, défauts et saisies horaires). Toutes ces données sont distinctement étiquetées <strong>[DEMO]</strong> et peuvent être purgées à tout moment d'un simple clic.
            </p>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-sm bg-amber-600 hover:bg-amber-700 text-white" onClick={handleLoadDemo}>
                ⚡ Charger les données [DEMO]
              </button>
              <button className="btn btn-sm btn-secondary text-red-600 hover:bg-red-50 border-red-200" onClick={handleDeleteDemo}>
                🗑️ Supprimer les données [DEMO]
              </button>
            </div>
          </div>

          {/* Factory Reset: Remise à zéro complète */}
          <div className="mt-6 p-4 border border-red-300 bg-red-50/70 rounded-lg">
            <div className="flex items-center gap-2 text-sm font-bold text-red-900 mb-1">
              <span>⚠️</span>
              <span>Zone Critique – Remise à zéro complète de l'atelier</span>
            </div>
            <p className="text-xs text-red-700 mb-3">
              Efface l'intégralité des paramètres et données de production (postes, équipes, opérateurs, défauts, ordres de fabrication, historique horaire). Votre compte administrateur reste actif pour vous permettre de reconfigurer l'atelier à neuf.
            </p>
            <button className="btn btn-sm bg-red-600 hover:bg-red-700 text-white font-bold shadow" onClick={handleResetWorkshop}>
              💥 Remettre à zéro tous les paramètres de l'atelier
            </button>
          </div>
        </div>
      )}

      {/* Users */}
      {tab === 'users' && (
        <div>
          <div className="card mb-6 max-w-xl">
            <h3 className="text-base font-semibold mb-4">{editingUser ? 'Modifier' : 'Nouvel'} utilisateur</h3>
            <div className="grid grid-cols-2 gap-3">
              {!editingUser && <div><label className="label">Identifiant *</label><input className="input" value={userForm.username} onChange={e => setUserForm(f => ({ ...f, username: e.target.value }))} /></div>}
              <div><label className="label">Nom complet *</label><input className="input" value={userForm.fullName} onChange={e => setUserForm(f => ({ ...f, fullName: e.target.value }))} /></div>
              <div>
                <label className="label">Rôle & Vue dédiée (4 Rôles Configurables) *</label>
                <select className="input font-medium" value={userForm.role} onChange={e => setUserForm(f => ({ ...f, role: e.target.value }))}>
                  <optgroup label="1. Production">
                    <option value="operateur_prod">📋 1. Agent de Saisie de Données de Production</option>
                  </optgroup>
                  <optgroup label="2. Responsable d'Atelier">
                    <option value="chef_atelier">🎖️ 2. Responsable de l'Atelier (Pilotage & Traçabilité)</option>
                  </optgroup>
                  <optgroup label="3. Qualité (Dynamique selon les postes Qualité configurés)">
                    <option value="qualite">🔍 3. Contrôleur Qualité (Tous les postes Qualité)</option>
                    {stations.filter((s: any) => s.active && s.operation_type === 'QUALITE').map((s: any) => (
                      <option key={s.id} value={`qualite_${s.code}`}>🔍 Contrôleur Qualité {s.code} ({s.name})</option>
                    ))}
                    {stations.filter((s: any) => s.active && s.operation_type !== 'QUALITE').map((s: any) => (
                      <option key={s.id} value={`qualite_${s.code}`}>🔎 Contrôleur sur {s.code} ({s.name})</option>
                    ))}
                  </optgroup>
                  <optgroup label="4. Administration">
                    <option value="admin">⚙️ 4. Administrateur de l'Atelier (Paramétrage)</option>
                  </optgroup>
                </select>
              </div>
              <div><label className="label">{editingUser ? 'Nouveau mot de passe (optionnel)' : 'Mot de passe *'}</label><input type="password" className="input" value={userForm.password} onChange={e => setUserForm(f => ({ ...f, password: e.target.value }))} /></div>
              {stations.filter((s: any) => s.active).length > 0 && (
                <div className="col-span-2 mt-1">
                  <label className="label">Périmètre de postes autorisés (optionnel — vide = tous les postes du rôle)</label>
                  <div className="flex flex-wrap gap-2 p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                    {stations.filter((s: any) => s.active).map((s: any) => {
                      const checked = userForm.station_ids.includes(s.id)
                      return (
                        <label key={s.id} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer border transition-colors ${checked ? 'bg-blue-50 border-blue-400 text-blue-800' : 'bg-white border-slate-200 text-gray-600'}`}>
                          <input
                            type="checkbox"
                            className="rounded text-blue-600"
                            checked={checked}
                            onChange={() => toggleStationScope(s.id)}
                          />
                          <span>{s.code}</span>
                          <span className="text-[10px] text-slate-400">({s.operation_type || 'PROD'})</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
            <div className="flex gap-3 mt-4">
              {editingUser && <button className="btn-secondary" onClick={() => { setEditingUser(null); setUserForm({ username: '', fullName: '', role: 'operateur_prod', password: '', station_ids: [] }) }}>Annuler</button>}
              <button className="btn-primary" onClick={saveUser}>{editingUser ? 'Modifier' : 'Créer'}</button>
            </div>
          </div>
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead><tr><th className="table-th">Identifiant</th><th className="table-th">Nom</th><th className="table-th">Rôle Assigné</th><th className="table-th">Périmètre</th><th className="table-th">Statut</th><th className="table-th">Actions</th></tr></thead>
              <tbody>
                {users.map((u: any) => (
                  <tr key={u.id} className="border-t border-slate-100">
                    <td className="table-td font-mono">{u.username}</td>
                    <td className="table-td font-medium">{u.full_name}</td>
                    <td className="table-td">
                      {u.role === 'admin' && <span className="badge badge-gray font-semibold">⚙️ Administrateur</span>}
                      {u.role === 'chef_atelier' && <span className="badge badge-blue font-semibold">🎖️ Responsable Atelier</span>}
                      {(u.role === 'operateur_prod' || u.role === 'saisie_prod' || u.role === 'operateur') && <span className="badge badge-green font-semibold">📋 Agent Saisie Prod</span>}
                      {(u.role === 'qualite' || u.role.startsWith('controleur_') || u.role.startsWith('qualite_')) && (
                        <span className="badge badge-yellow font-semibold">🔍 Contrôleur Qualité ({u.role.replace('controleur_', '').replace('qualite_', '').toUpperCase()})</span>
                      )}
                    </td>
                    <td className="table-td">
                      {u.station_ids && u.station_ids.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {u.station_ids.map((sid: string) => {
                            const st = stations.find((s: any) => s.id === sid)
                            return <span key={sid} className="badge badge-blue text-[11px]">{st ? st.code : sid.slice(0, 6)}</span>
                          })}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Tous</span>
                      )}
                    </td>
                    <td className="table-td">{u.active ? <span className="badge badge-green">Actif</span> : <span className="badge badge-gray">Inactif</span>}</td>
                    <td className="table-td">
                      <div className="flex gap-2">
                        {u.active === 1 && u.role !== 'admin' && (
                          <button className="btn btn-secondary btn-sm text-amber-700 border-amber-300 hover:bg-amber-50" title="Accéder à ce compte sans mot de passe" onClick={() => impersonateUser(u)}>🔑 Accéder</button>
                        )}
                        <button className="btn btn-secondary btn-sm" title="Modifier" onClick={() => { setEditingUser(u); setUserForm({ username: u.username, fullName: u.full_name, role: u.role, password: '', station_ids: u.station_ids || [] }) }}>✏️</button>
                        <button className="btn btn-danger btn-sm" title="Supprimer le compte" onClick={() => deleteUser(u)}>🗑️</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Delegations */}
      {tab === 'delegations' && (
        <div>
          <div className="card mb-6 max-w-2xl">
            <h3 className="text-base font-semibold mb-1">Nouvelle délégation temporaire</h3>
            <p className="text-xs text-slate-500 mb-3">Permet à un remplaçant d'exercer temporairement un rôle (ex : validation Chef d'Atelier) sans modifier son compte permanent.</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Bénéficiaire *</label>
                <select className="input" value={delegationForm.delegate_id} onChange={e => setDelegationForm(f => ({ ...f, delegate_id: e.target.value }))}>
                  <option value="">— Sélectionner un utilisateur —</option>
                  {users.filter((u: any) => u.active).map((u: any) => (
                    <option key={u.id} value={u.id}>{u.full_name} ({u.username} — {u.role})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Rôle délégué *</label>
                <select className="input" value={delegationForm.role_granted} onChange={e => setDelegationForm(f => ({ ...f, role_granted: e.target.value }))}>
                  <option value="chef_atelier">🎖️ Responsable d'Atelier (Validation & Pilotage)</option>
                  <option value="qualite">🔍 Contrôleur Qualité (Tous postes)</option>
                  <option value="operateur_prod">📋 Agent Saisie Production</option>
                </select>
              </div>
              <div>
                <label className="label">Date de début *</label>
                <input type="date" className="input" value={delegationForm.start_date} onChange={e => setDelegationForm(f => ({ ...f, start_date: e.target.value }))} />
              </div>
              <div>
                <label className="label">Date de fin *</label>
                <input type="date" className="input" value={delegationForm.end_date} onChange={e => setDelegationForm(f => ({ ...f, end_date: e.target.value }))} />
              </div>
              <div className="col-span-2">
                <label className="label">Motif obligatoire *</label>
                <input className="input" placeholder="Ex : Remplacement congés Chef d'Atelier" value={delegationForm.reason} onChange={e => setDelegationForm(f => ({ ...f, reason: e.target.value }))} />
              </div>
            </div>
            <button className="btn-primary mt-4" onClick={saveDelegation}>Accorder la délégation</button>
          </div>
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="table-th">Bénéficiaire</th>
                  <th className="table-th">Rôle accordé</th>
                  <th className="table-th">Période</th>
                  <th className="table-th">Motif</th>
                  <th className="table-th">Accordée par</th>
                  <th className="table-th">Statut</th>
                  <th className="table-th">Actions</th>
                </tr>
              </thead>
              <tbody>
                {delegations.length === 0 ? (
                  <tr><td colSpan={7} className="text-center py-8 text-slate-400">Aucune délégation enregistrée</td></tr>
                ) : delegations.map((d: any) => {
                  const today = new Date().toISOString().slice(0, 10)
                  const isActiveNow = d.active === 1 && today >= d.start_date && today <= d.end_date
                  const isScheduled = d.active === 1 && today < d.start_date
                  return (
                    <tr key={d.id} className="border-t border-slate-100">
                      <td className="table-td font-medium">{d.delegate_name} <span className="text-xs text-slate-400 font-mono">({d.delegate_username})</span></td>
                      <td className="table-td"><span className="badge badge-blue">{d.role_granted}</span></td>
                      <td className="table-td whitespace-nowrap text-xs">{d.start_date} → {d.end_date}</td>
                      <td className="table-td text-xs italic text-gray-600">{d.reason}</td>
                      <td className="table-td text-xs text-slate-500">{d.delegator_name || d.delegator_username}</td>
                      <td className="table-td">
                        {d.active === 0 ? <span className="badge badge-gray">Révoquée</span> :
                         isActiveNow ? <span className="badge badge-green">Active</span> :
                         isScheduled ? <span className="badge badge-yellow">Planifiée</span> :
                         <span className="badge badge-gray">Expirée</span>}
                      </td>
                      <td className="table-td">
                        {d.active === 1 && (
                          <button className="btn btn-danger btn-sm" onClick={() => revokeDelegation(d.id)} title="Révoquer">Révoquer</button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Shifts */}
      {tab === 'shifts' && (
        <div>
          <div className="card mb-6 max-w-xl">
            <h3 className="text-base font-semibold mb-4">{editingShift ? 'Modifier' : 'Nouvelle'} équipe</h3>
            <div className="grid grid-cols-3 gap-3">
              <div><label className="label">Nom *</label><input className="input" value={shiftForm.name} onChange={e => setShiftForm(f => ({ ...f, name: e.target.value }))} /></div>
              <div><label className="label">Début</label><input type="time" className="input" value={shiftForm.start_time} onChange={e => setShiftForm(f => ({ ...f, start_time: e.target.value }))} /></div>
              <div><label className="label">Fin</label><input type="time" className="input" value={shiftForm.end_time} onChange={e => setShiftForm(f => ({ ...f, end_time: e.target.value }))} /></div>
            </div>
            <div className="flex gap-3 mt-4">
              {editingShift && <button className="btn-secondary" onClick={() => { setEditingShift(null); setShiftForm({ name: '', start_time: '06:00', end_time: '14:00' }) }}>Annuler</button>}
              <button className="btn-primary" onClick={saveShift}>{editingShift ? 'Modifier' : 'Créer'}</button>
            </div>
          </div>
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead><tr><th className="table-th">Nom</th><th className="table-th">Début</th><th className="table-th">Fin</th><th className="table-th">Actions</th></tr></thead>
              <tbody>
                {shifts.map((s: any) => (
                  <tr key={s.id} className="border-t border-slate-100">
                    <td className="table-td font-medium">{s.name}</td>
                    <td className="table-td">{s.start_time}</td>
                    <td className="table-td">{s.end_time}</td>
                    <td className="table-td"><button className="btn btn-secondary btn-sm" onClick={() => { setEditingShift(s); setShiftForm({ name: s.name, start_time: s.start_time, end_time: s.end_time }) }}>✏️</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Defect types */}
      {tab === 'defects' && (
        <div>
          <div className="card mb-6 max-w-xl">
            <h3 className="text-base font-semibold mb-4">{editingDefect ? 'Modifier' : 'Nouveau'} type de défaut</h3>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Code *</label><input className="input" placeholder="ex: FLASH" value={defectForm.code} onChange={e => setDefectForm(f => ({ ...f, code: e.target.value }))} /></div>
              <div><label className="label">Nom *</label><input className="input" value={defectForm.name} onChange={e => setDefectForm(f => ({ ...f, name: e.target.value }))} /></div>
              <div>
                <label className="label">Opération / Poste associé</label>
                <input
                  className="input font-medium"
                  list="defect-op-list"
                  placeholder="ex: OP7, OP9, OP12, ALL..."
                  value={defectForm.operation_type}
                  onChange={e => setDefectForm(f => ({ ...f, operation_type: e.target.value.toUpperCase() }))}
                />
                <datalist id="defect-op-list">
                  <option value="ALL">ALL (Applicable à tous les postes)</option>
                  {stations.filter((s: any) => s.active).map((s: any) => (
                    <option key={s.id} value={s.code}>{s.code} – {s.name}</option>
                  ))}
                </datalist>
              </div>
              <div><label className="label">Description</label><input className="input" value={defectForm.description} onChange={e => setDefectForm(f => ({ ...f, description: e.target.value }))} /></div>
            </div>
            <div className="flex gap-3 mt-4">
              {editingDefect && <button className="btn-secondary" onClick={() => { setEditingDefect(null); setDefectForm({ code: '', name: '', description: '', operation_type: 'BOTH' }) }}>Annuler</button>}
              <button className="btn-primary" onClick={saveDefect}>{editingDefect ? 'Modifier' : 'Créer'}</button>
            </div>
          </div>
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead><tr><th className="table-th">Code</th><th className="table-th">Nom</th><th className="table-th">Opération</th><th className="table-th">Statut</th><th className="table-th">Actions</th></tr></thead>
              <tbody>
                {defectTypes.map((d: any) => (
                  <tr key={d.id} className="border-t border-slate-100">
                    <td className="table-td font-mono">{d.code}</td>
                    <td className="table-td">{d.name}</td>
                    <td className="table-td"><span className={`badge ${d.operation_type === 'OP7' ? 'badge-blue' : d.operation_type === 'OP9' ? 'badge-yellow' : 'badge-gray'}`}>{d.operation_type}</span></td>
                    <td className="table-td">{d.active ? <span className="badge badge-green">Actif</span> : <span className="badge badge-gray">Inactif</span>}</td>
                    <td className="table-td"><button className="btn btn-secondary btn-sm" onClick={() => { setEditingDefect(d); setDefectForm({ code: d.code, name: d.name, description: d.description || '', operation_type: d.operation_type }) }}>✏️</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Orders */}
      {tab === 'orders' && (
        <div>
          <div className="card mb-6 max-w-xl">
            <h3 className="text-base font-semibold mb-4">Nouvel ordre de fabrication</h3>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Numéro OF *</label><input className="input" placeholder="ex: OF-2024-001" value={orderForm.order_number} onChange={e => setOrderForm(f => ({ ...f, order_number: e.target.value }))} /></div>
              <div><label className="label">Qté prévue</label><input type="number" className="input" value={orderForm.planned_quantity} onChange={e => setOrderForm(f => ({ ...f, planned_quantity: e.target.value }))} /></div>
              <div className="col-span-2"><label className="label">Description</label><input className="input" value={orderForm.description} onChange={e => setOrderForm(f => ({ ...f, description: e.target.value }))} /></div>
            </div>
            <button className="btn-primary mt-4" onClick={saveOrder}>Créer</button>
          </div>
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead><tr><th className="table-th">N° OF</th><th className="table-th">Description</th><th className="table-th">Qté prévue</th><th className="table-th">Statut</th></tr></thead>
              <tbody>
                {orders.length === 0 ? <tr><td colSpan={4} className="text-center py-8 text-slate-400">Aucun OF créé</td></tr> :
                orders.map((o: any) => (
                  <tr key={o.id} className="border-t border-slate-100">
                    <td className="table-td font-mono font-medium">{o.order_number}</td>
                    <td className="table-td">{o.description || '—'}</td>
                    <td className="table-td">{o.planned_quantity || '—'}</td>
                    <td className="table-td"><span className={`badge ${o.status === 'open' ? 'badge-green' : o.status === 'closed' ? 'badge-gray' : 'badge-red'}`}>{o.status === 'open' ? 'Ouvert' : o.status === 'closed' ? 'Fermé' : 'Annulé'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
