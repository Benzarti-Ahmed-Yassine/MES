import { useState, useEffect } from 'react'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { format, subDays } from 'date-fns'
import { useAuthStore } from '../stores/authStore'

// ─── Status badge ───────────────────────────────────────────────────────────
const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft:            { label: 'Brouillon',    cls: 'badge-gray'   },
  submitted:        { label: 'Soumis',       cls: 'badge-yellow' },
  needs_correction: { label: 'À corriger',   cls: 'badge-red'    },
  validated:        { label: 'Validé',       cls: 'badge-green'  },
  locked:           { label: 'Verrouillé',  cls: 'badge-blue'   },
}
function StatusBadge({ status }: { status: string }) {
  const m = STATUS_META[status] ?? { label: status, cls: 'badge-gray' }
  return <span className={`badge ${m.cls}`}>{m.label}</span>
}

export default function ProductionHistory() {
  const user = useAuthStore(s => s.user)
  const isChef  = user?.role === 'chef_atelier' || user?.delegatedRoles?.includes('chef_atelier')
  const isAdmin  = user?.role === 'admin'

  const [entries, setEntries] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [statusFilter, setStatusFilter] = useState<string>('submitted') // default: queue to validate
  const [filters, setFilters] = useState({
    from: format(subDays(new Date(), 7), 'yyyy-MM-dd'),
    to: format(new Date(), 'yyyy-MM-dd'),
    station_id: '', worker_id: '', shift_id: ''
  })
  const [stations, setStations] = useState<any[]>([])
  const [workers,  setWorkers]  = useState<any[]>([])
  const [shifts,   setShifts]   = useState<any[]>([])

  // Edit modal
  const [editing, setEditing] = useState<any>(null)

  // Rejection reason modal
  const [rejectModal, setRejectModal] = useState<{ id: string } | null>(null)
  const [rejectReason, setRejectReason] = useState('')

  useEffect(() => {
    Promise.all([api.get('/stations'), api.get('/workers'), api.get('/shifts')]).then(([s, w, sh]) => {
      setStations(s.data); setWorkers(w.data); setShifts(sh.data)
    })
  }, [])

  const load = () => {
    setLoading(true)
    const p = new URLSearchParams()
    Object.entries(filters).forEach(([k, v]) => v && p.append(k, v))
    if (statusFilter) p.append('status', statusFilter)
    api.get(`/production?${p}`).then(r => { setEntries(r.data); setLoading(false) }).catch(() => setLoading(false))
  }

  useEffect(() => { load() }, [filters, statusFilter])

  // ── Actions ───────────────────────────────────────────────────────────────

  const handleValidate = async (id: string, status: 'validated' | 'locked') => {
    try {
      await api.post(`/production/${id}/validate`, { status })
      toast.success(status === 'locked' ? 'Entrée verrouillée' : 'Entrée validée ✔')
      load()
    } catch (err: any) {
      const msg = err.response?.data?.error || 'Erreur'
      if (msg.includes('SOD') || msg.includes('propre')) {
        toast.error('⚠️ Séparation des tâches : vous ne pouvez pas valider votre propre saisie.')
      } else {
        toast.error(msg)
      }
    }
  }

  const openReject = (id: string) => { setRejectModal({ id }); setRejectReason('') }

  const confirmReject = async () => {
    if (!rejectReason.trim()) { toast.error('Le motif de rejet est obligatoire'); return }
    try {
      await api.post(`/production/${rejectModal!.id}/validate`, { status: 'needs_correction', reason: rejectReason.trim() })
      toast.success('Renvoyé en correction')
      setRejectModal(null)
      load()
    } catch (err: any) { toast.error(err.response?.data?.error || 'Erreur') }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer cette entrée définitivement ?')) return
    try {
      await api.delete(`/production/${id}`)
      toast.success('Entrée supprimée')
      load()
    } catch (err: any) { toast.error(err.response?.data?.error || 'Erreur') }
  }

  const handleSaveEdit = async () => {
    try {
      await api.put(`/production/${editing.id}`, editing)
      toast.success('Modifié avec succès')
      setEditing(null)
      load()
    } catch (err: any) { toast.error(err.response?.data?.error || 'Erreur') }
  }

  // ── Status filter buttons ─────────────────────────────────────────────────
  const statusOptions = [
    { value: '', label: 'Tous' },
    { value: 'draft', label: 'Brouillon' },
    { value: 'submitted', label: 'En attente ⏳' },
    { value: 'needs_correction', label: 'À corriger 🔴' },
    { value: 'validated', label: 'Validés ✔' },
    { value: 'locked', label: 'Verrouillés 🔒' },
  ]

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Historique de production</h1>

      {/* Status queue bar (for chef / admin) */}
      {(isChef || isAdmin) && (
        <div className="flex gap-2 mb-5 flex-wrap">
          {statusOptions.map(o => (
            <button
              key={o.value}
              onClick={() => setStatusFilter(o.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${statusFilter === o.value ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-300 hover:border-blue-400'}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="card mb-6">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div><label className="label">Du</label><input type="date" className="input" value={filters.from} onChange={e => setFilters(f => ({ ...f, from: e.target.value }))} /></div>
          <div><label className="label">Au</label><input type="date" className="input" value={filters.to} onChange={e => setFilters(f => ({ ...f, to: e.target.value }))} /></div>
          <div>
            <label className="label">Poste</label>
            <select className="input" value={filters.station_id} onChange={e => setFilters(f => ({ ...f, station_id: e.target.value }))}>
              <option value="">Tous</option>
              {stations.map((s: any) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Équipe</label>
            <select className="input" value={filters.shift_id} onChange={e => setFilters(f => ({ ...f, shift_id: e.target.value }))}>
              <option value="">Toutes</option>
              {shifts.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Opérateur</label>
            <select className="input" value={filters.worker_id} onChange={e => setFilters(f => ({ ...f, worker_id: e.target.value }))}>
              <option value="">Tous</option>
              {workers.map((w: any) => <option key={w.id} value={w.id}>{w.full_name}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Edit modal */}
      {editing && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-lg shadow-2xl">
            <h3 className="text-lg font-semibold mb-1">Modifier la saisie</h3>
            <p className="text-xs text-amber-600 mb-4">⚠️ Cette modification sera journalisée dans l'audit.</p>
            <div className="grid grid-cols-2 gap-3">
              {([['produced_quantity','Qté produite'],['good_quantity','Qté bonne'],['rejected_quantity','Qté rejetée'],['rework_quantity','Retouches'],['downtime_minutes','Arrêt (min)'],['planned_quantity','Qté prévue']] as [string,string][]).map(([k, l]) => (
                <div key={k}>
                  <label className="label">{l}</label>
                  <input type="number" min="0" className="input" value={editing[k] || 0} onChange={e => setEditing((x: any) => ({ ...x, [k]: +e.target.value }))} />
                </div>
              ))}
              <div className="col-span-2">
                <label className="label">Remarques</label>
                <textarea className="input resize-none" rows={2} value={editing.remarks || ''} onChange={e => setEditing((x: any) => ({ ...x, remarks: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-3 mt-4">
              <button className="btn-secondary flex-1" onClick={() => setEditing(null)}>Annuler</button>
              <button className="btn-primary flex-1" onClick={handleSaveEdit}>Enregistrer</button>
            </div>
          </div>
        </div>
      )}

      {/* Reject reason modal */}
      {rejectModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md shadow-2xl">
            <h3 className="text-lg font-semibold mb-2 text-red-700">🔴 Renvoyer en correction</h3>
            <p className="text-sm text-gray-600 mb-3">Indiquez le motif obligatoire qui sera affiché à l'agent de saisie :</p>
            <textarea
              className="input resize-none w-full"
              rows={3}
              placeholder="Ex : Quantité produite incohérente avec la cadence de l'heure…"
              value={rejectReason}
              onChange={e => setRejectReason(e.target.value)}
              autoFocus
            />
            <div className="flex gap-3 mt-4">
              <button className="btn-secondary flex-1" onClick={() => setRejectModal(null)}>Annuler</button>
              <button className="btn-danger flex-1" onClick={confirmReject}>Confirmer le rejet</button>
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="text-center py-10 text-slate-400">Chargement...</div>
      ) : entries.length === 0 ? (
        <div className="text-center py-16 text-slate-400">
          {statusFilter === 'submitted' ? '✅ Aucune saisie en attente de validation' : 'Aucune entrée pour cette période'}
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {['Date','H','Équipe','Poste','Opérateur','OF','Prévu','Produit','Bon','Rejeté','Retouché','Statut / Motif','Actions'].map(h => (
                    <th key={h} className="table-th">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {entries.map((e: any, i) => (
                  <tr
                    key={e.id}
                    className={`border-t border-slate-100 hover:bg-slate-50 ${
                      e.status === 'needs_correction' ? 'bg-red-50' :
                      e.status === 'submitted' ? 'bg-yellow-50' :
                      i % 2 === 1 ? 'bg-slate-50/50' : ''
                    }`}
                  >
                    <td className="table-td whitespace-nowrap">{e.entry_date}</td>
                    <td className="table-td">H{e.hour_slot}</td>
                    <td className="table-td">{e.shift_name}</td>
                    <td className="table-td font-medium">{e.station_code}</td>
                    <td className="table-td">{e.worker_name}</td>
                    <td className="table-td text-slate-400">{e.order_number || '—'}</td>
                    <td className="table-td">{e.planned_quantity ?? '—'}</td>
                    <td className="table-td font-medium text-blue-700">{e.produced_quantity}</td>
                    <td className="table-td text-green-600">{e.good_quantity}</td>
                    <td className="table-td text-red-600">{e.rejected_quantity}</td>
                    <td className="table-td text-yellow-600">{e.rework_quantity}</td>
                    <td className="table-td max-w-xs">
                      <StatusBadge status={e.status} />
                      {e.rejection_reason && (
                        <p className="text-xs text-red-600 mt-1 italic">↩ {e.rejection_reason}</p>
                      )}
                      {e.validated_by && e.status === 'validated' && (
                        <p className="text-xs text-slate-400 mt-1">par {e.validated_by}</p>
                      )}
                    </td>
                    <td className="table-td">
                      <div className="flex gap-1 flex-wrap">
                        {/* Edit: chef/admin on non-locked entries */}
                        {(isChef || isAdmin) && e.status !== 'locked' && (
                          <button className="btn btn-secondary btn-sm py-1 px-2" onClick={() => setEditing(e)} title="Modifier">✏️</button>
                        )}
                        {/* Validate: submitted only, SoD enforced server-side */}
                        {(isChef || isAdmin) && e.status === 'submitted' && (
                          <button className="btn btn-secondary btn-sm py-1 px-2 text-green-700 border-green-300" onClick={() => handleValidate(e.id, 'validated')} title="Valider">✔ Valider</button>
                        )}
                        {/* Send back to correction */}
                        {(isChef || isAdmin) && (e.status === 'submitted' || e.status === 'validated') && (
                          <button className="btn btn-secondary btn-sm py-1 px-2 text-orange-700 border-orange-300" onClick={() => openReject(e.id)} title="Renvoyer en correction">↩</button>
                        )}
                        {/* Lock validated */}
                        {(isChef || isAdmin) && e.status === 'validated' && (
                          <button className="btn btn-secondary btn-sm py-1 px-2 text-blue-700 border-blue-300" onClick={() => handleValidate(e.id, 'locked')} title="Verrouiller">🔒</button>
                        )}
                        {/* Delete: draft/needs_correction only */}
                        {(isChef || isAdmin) && (e.status === 'draft' || e.status === 'needs_correction') && (
                          <button className="btn btn-danger btn-sm py-1 px-2" onClick={() => handleDelete(e.id)} title="Supprimer">🗑</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="p-3 text-xs text-slate-400 border-t">{entries.length} entrée(s) affichée(s)</div>
        </div>
      )}
    </div>
  )
}
