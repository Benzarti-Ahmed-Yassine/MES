import { useState, useEffect } from 'react'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { useAuthStore } from '../stores/authStore'

export default function Workers() {
  const user = useAuthStore(s => s.user)
  const isAdmin = user?.role === 'admin'

  const [workers, setWorkers] = useState<any[]>([])
  const [stations, setStations] = useState<any[]>([])
  const [editing, setEditing] = useState<any>(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ employee_id: '', full_name: '', notes: '', active: true, station_ids: [] as string[] })

  const load = () => {
    Promise.all([api.get('/workers'), api.get('/stations')]).then(([w, s]) => {
      setWorkers(w.data); setStations(s.data.filter((x: any) => x.active))
    })
  }

  useEffect(() => { load() }, [])

  const reset = () => { setForm({ employee_id: '', full_name: '', notes: '', active: true, station_ids: [] }); setEditing(null); setShowForm(false) }

  const handleSave = async () => {
    try {
      if (editing) {
        const payload = isAdmin
          ? { ...form, active: form.active ? 1 : 0 }
          : { station_ids: form.station_ids }
        await api.put(`/workers/${editing.id}`, payload)
        toast.success(isAdmin ? 'Opérateur modifié' : 'Positions rectifiées avec succès')
      } else {
        await api.post('/workers', form)
        toast.success('Opérateur créé')
      }
      reset(); load()
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur')
    }
  }

  const handleEdit = (w: any) => {
    setForm({ employee_id: w.employee_id, full_name: w.full_name, notes: w.notes || '', active: w.active === 1, station_ids: w.stations?.map((s: any) => s.id) || [] })
    setEditing(w); setShowForm(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Désactiver cet opérateur ?')) return
    await api.delete(`/workers/${id}`)
    toast.success('Opérateur désactivé'); load()
  }

  const toggleStation = (sid: string) => {
    setForm(f => ({ ...f, station_ids: f.station_ids.includes(sid) ? f.station_ids.filter(x => x !== sid) : [...f.station_ids, sid] }))
  }

  return (
    <div className="page-wrapper">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="page-title">
            {isAdmin ? 'Opérateurs (Coordonnées & Postes)' : 'Rectification des Positions Opérateurs'}
          </h1>
          <p className="page-subtitle">
            {isAdmin
              ? 'Seul l’administrateur crée et gère les coordonnées des opérateurs.'
              : 'Le Chef d’Atelier peut rectifier l’affectation des postes/positions des opérateurs.'}
          </p>
        </div>
        {isAdmin && (
          <button className="btn-primary" onClick={() => { reset(); setShowForm(true) }}>+ Nouvel opérateur</button>
        )}
      </div>

      {/* Form */}
      {showForm && (
        <div className="card mb-6">
          <h3 className="text-lg font-semibold mb-4">
            {editing
              ? (isAdmin ? 'Modifier opérateur' : `Rectifier les postes – ${editing.full_name} (${editing.employee_id})`)
              : 'Nouvel opérateur'}
          </h3>
          {isAdmin && (
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div><label className="label">Matricule *</label><input className="input" value={form.employee_id} onChange={e => setForm(f => ({ ...f, employee_id: e.target.value }))} /></div>
              <div><label className="label">Nom complet *</label><input className="input" value={form.full_name} onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))} /></div>
              <div><label className="label">Notes / Coordonnées</label><input className="input" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></div>
              <div className="flex items-center gap-3 pt-5">
                <input type="checkbox" id="active" checked={form.active} onChange={e => setForm(f => ({ ...f, active: e.target.checked }))} className="w-4 h-4" />
                <label htmlFor="active" className="text-sm font-medium text-slate-700">Actif</label>
              </div>
            </div>
          )}
          <div className="mb-4">
            <label className="label">Postes / Positions assignés</label>
            <div className="flex flex-wrap gap-2">
              {stations.map((s: any) => (
                <button key={s.id} type="button" onClick={() => toggleStation(s.id)} className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${form.station_ids.includes(s.id) ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-gray-300 hover:border-blue-400'}`}>
                  {s.code} – {s.name}
                </button>
              ))}
              {stations.length === 0 && <span className="text-slate-400 text-sm">Aucun poste configuré</span>}
            </div>
          </div>
          <div className="flex gap-3">
            <button className="btn-secondary" onClick={reset}>Annuler</button>
            <button className="btn-primary" onClick={handleSave}>
              {isAdmin ? 'Enregistrer' : 'Valider la rectification'}
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="table-th">Matricule</th>
              <th className="table-th">Nom complet</th>
              <th className="table-th">Postes assignés</th>
              <th className="table-th">Notes / Coordonnées</th>
              <th className="table-th">Statut</th>
              <th className="table-th">Actions</th>
            </tr></thead>
            <tbody>
              {workers.length === 0 ? (
                <tr><td colSpan={6} className="text-center py-10 text-slate-400">Aucun opérateur configuré</td></tr>
              ) : workers.map((w: any) => (
                <tr key={w.id} className="table-row">
                  <td className="table-td font-mono font-medium">{w.employee_id}</td>
                  <td className="table-td font-medium">{w.full_name}</td>
                  <td className="table-td">
                    <div className="flex flex-wrap gap-1">
                      {w.stations?.length > 0 ? w.stations.map((s: any, i: number) => (
                        <span key={i} className={`badge ${s.isPrimary ? 'badge-blue' : 'badge-gray'}`}>{s.code}</span>
                      )) : <span className="text-slate-300">—</span>}
                    </div>
                  </td>
                  <td className="table-td text-slate-500">{w.notes || '—'}</td>
                  <td className="table-td">{w.active ? <span className="badge badge-green">Actif</span> : <span className="badge badge-gray">Inactif</span>}</td>
                  <td className="table-td">
                    <div className="flex gap-2">
                      <button className="btn btn-secondary btn-sm" onClick={() => handleEdit(w)}>
                        {isAdmin ? '✏️ Modifier' : '🔀 Rectifier postes'}
                      </button>
                      {isAdmin && w.active === 1 && <button className="btn btn-danger btn-sm" onClick={() => handleDelete(w.id)}>Désactiver</button>}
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
