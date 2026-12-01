import { useState, useEffect } from 'react'
import api from '../lib/api'
import toast from 'react-hot-toast'

export default function Stations() {
  const [stations, setStations] = useState<any[]>([])
  const [workshops, setWorkshops] = useState<any[]>([])
  const [editing, setEditing] = useState<any>(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ workshop_id: '', code: '', name: '', description: '', operation_type: 'PRODUCTION', daily_target: '', hourly_target: '', takt_time_seconds: '', active: true })

  const load = () => {
    Promise.all([api.get('/stations'), api.get('/config/workshops')]).then(([s, w]) => {
      setStations(s.data); setWorkshops(w.data)
    })
  }
  useEffect(() => { load() }, [])

  const reset = () => { setForm({ workshop_id: '', code: '', name: '', description: '', operation_type: 'PRODUCTION', daily_target: '', hourly_target: '', takt_time_seconds: '', active: true }); setEditing(null); setShowForm(false) }

  const handleSave = async () => {
    try {
      if (editing) {
        await api.put(`/stations/${editing.id}`, form)
        toast.success('Poste modifié')
      } else {
        await api.post('/stations', form)
        toast.success('Poste créé')
      }
      reset(); load()
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur')
    }
  }

  const handleEdit = (s: any) => {
    setForm({ workshop_id: s.workshop_id || '', code: s.code, name: s.name, description: s.description || '', operation_type: s.operation_type || 'ALL', daily_target: s.daily_target || '', hourly_target: s.hourly_target || '', takt_time_seconds: s.takt_time_seconds || '', active: s.active === 1 })
    setEditing(s); setShowForm(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Désactiver ce poste ?')) return
    await api.delete(`/stations/${id}`)
    toast.success('Poste désactivé'); load()
  }

  const opBadge = (op: string) => {
    if (!op || op === 'ALL') return <span className="badge badge-gray">Général</span>
    if (op === 'PRODUCTION') return <span className="badge badge-green">Production</span>
    if (op === 'QUALITE') return <span className="badge badge-yellow">Contrôle Qualité</span>
    return <span className="badge badge-blue">{op}</span>
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="page-title">Postes de travail</h1>
        <button className="btn-primary" onClick={() => { reset(); setShowForm(true) }}>+ Nouveau poste</button>
      </div>

      {showForm && (
        <div className="card mb-6">
          <h3 className="text-lg font-semibold mb-4">{editing ? 'Modifier' : 'Nouveau'} poste</h3>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div>
              <label className="label">Atelier</label>
              <select className="input" value={form.workshop_id} onChange={e => setForm(f => ({ ...f, workshop_id: e.target.value }))}>
                <option value="">—</option>
                {workshops.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div><label className="label">Code *</label><input className="input" placeholder="ex: OP7" value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} /></div>
            <div><label className="label">Nom *</label><input className="input" placeholder="ex: Poste Injection" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></div>
            <div>
              <label className="label">Nature de l'opération *</label>
              <select
                className="input font-medium"
                value={form.operation_type}
                onChange={e => setForm(f => ({ ...f, operation_type: e.target.value }))}
              >
                <option value="PRODUCTION">Production (Saisie horaire de production)</option>
                <option value="QUALITE">Contrôle Qualité (Saisie des défauts)</option>
                <option value="ALL">Général / Polyvalent</option>
                {form.operation_type && !['PRODUCTION', 'QUALITE', 'ALL'].includes(form.operation_type) && (
                  <option value={form.operation_type}>{form.operation_type}</option>
                )}
              </select>
            </div>
            <div><label className="label">Objectif journalier (pcs)</label><input type="number" min="0" className="input" value={form.daily_target} onChange={e => setForm(f => ({ ...f, daily_target: e.target.value }))} /></div>
            <div><label className="label">Objectif horaire (pcs/h)</label><input type="number" min="0" className="input" value={form.hourly_target} onChange={e => setForm(f => ({ ...f, hourly_target: e.target.value }))} /></div>
            <div>
              <label className="label">Takt time (secondes)</label>
              <input type="number" min="0" step="0.1" className="input" placeholder="ex: 36 pour 100 pcs/h" value={form.takt_time_seconds} onChange={e => setForm(f => ({ ...f, takt_time_seconds: e.target.value }))} />
              <div className="text-xs text-slate-400 mt-1">= 3600 / objectif_horaire</div>
            </div>
            <div className="col-span-2"><label className="label">Description</label><input className="input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} /></div>
            <div className="flex items-center gap-3">
              <input type="checkbox" id="sta_active" checked={form.active} onChange={e => setForm(f => ({ ...f, active: e.target.checked }))} className="w-4 h-4" />
              <label htmlFor="sta_active" className="text-sm font-medium text-slate-700">Poste actif</label>
            </div>
          </div>
          <div className="flex gap-3">
            <button className="btn-secondary" onClick={reset}>Annuler</button>
            <button className="btn-primary" onClick={handleSave}>Enregistrer</button>
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="table-th">Code</th>
              <th className="table-th">Nom</th>
              <th className="table-th">Type</th>
              <th className="table-th">Atelier</th>
              <th className="table-th">Obj/Jour</th>
              <th className="table-th">Obj/Heure</th>
              <th className="table-th">Takt time</th>
              <th className="table-th">Statut</th>
              <th className="table-th">Actions</th>
            </tr></thead>
            <tbody>
              {stations.length === 0 ? (
                <tr><td colSpan={9} className="text-center py-10 text-slate-400">Aucun poste configuré</td></tr>
              ) : stations.map((s: any) => (
                <tr key={s.id} className="table-row">
                  <td className="table-td font-mono font-bold">{s.code}</td>
                  <td className="table-td">{s.name}</td>
                  <td className="table-td">{opBadge(s.operation_type)}</td>
                  <td className="table-td text-slate-500">{s.workshop_name || '—'}</td>
                  <td className="table-td">{s.daily_target || <span className="text-slate-300">—</span>}</td>
                  <td className="table-td">{s.hourly_target || <span className="text-slate-300">—</span>}</td>
                  <td className="table-td">{s.takt_time_seconds ? `${s.takt_time_seconds}s` : <span className="text-slate-300">—</span>}</td>
                  <td className="table-td">{s.active ? <span className="badge badge-green">Actif</span> : <span className="badge badge-gray">Inactif</span>}</td>
                  <td className="table-td">
                    <div className="flex gap-2">
                      <button className="btn btn-secondary btn-sm" onClick={() => handleEdit(s)}>✏️ Modifier</button>
                      {s.active === 1 && <button className="btn btn-danger btn-sm" onClick={() => handleDelete(s.id)}>Désactiver</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
