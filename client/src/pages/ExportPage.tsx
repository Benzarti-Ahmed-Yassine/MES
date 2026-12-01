import { useState, useEffect } from 'react'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { format, subDays } from 'date-fns'

export default function ExportPage() {
  const [filters, setFilters] = useState({
    from: format(subDays(new Date(), 30), 'yyyy-MM-dd'),
    to: format(new Date(), 'yyyy-MM-dd'),
    station_id: '',
    worker_id: '',
    shift_id: ''
  })
  const [stations, setStations] = useState<any[]>([])
  const [workers, setWorkers] = useState<any[]>([])
  const [shifts, setShifts] = useState<any[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    Promise.all([api.get('/stations'), api.get('/workers'), api.get('/shifts')]).then(([s, w, sh]) => {
      setStations(s.data); setWorkers(w.data); setShifts(sh.data)
    })
  }, [])

  const handleExport = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      Object.entries(filters).forEach(([k, v]) => v && params.append(k, v))
      const response = await api.get(`/export?${params}`, { responseType: 'blob' })
      const url = window.URL.createObjectURL(new Blob([response.data]))
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', `livebox-rapport-${new Date().toISOString().split('T')[0]}.xlsx`)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
      toast.success('Export Excel généré avec succès')
    } catch (err) {
      toast.error('Erreur lors de l\'export')
    } finally {
      setLoading(false)
    }
  }

  const sheets = [
    { icon: '📋', name: '1. Saisies Horaires', desc: 'Toutes les entrées de production horaires avec détail complet' },
    { icon: '📊', name: '2. Production Journalière', desc: 'Totaux par opérateur, poste et journée' },
    { icon: '🏭', name: '3. Production par Poste', desc: 'Synthèse par poste de travail sur la période' },
    { icon: '🔍', name: '4. Défauts OP7', desc: 'Enregistrements qualité de l\'opération 7 (injection)' },
    { icon: '🔎', name: '5. Défauts OP9', desc: 'Enregistrements qualité de l\'opération 9 (assemblage)' },
    { icon: '📈', name: '6. Pareto Défauts', desc: 'Analyse Pareto de tous les types de défauts' },
    { icon: '🎯', name: '7. KPIs', desc: 'Indicateurs clés calculés sur la période sélectionnée' },
    { icon: '⚙️', name: '8. Configuration', desc: 'Paramètres et dictionnaire de données' },
  ]

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Export Excel</h1>
      <p className="text-slate-500 text-sm mb-6">Générez un rapport Excel structuré avec filtres, formules et mise en forme professionnelle.</p>

      {/* Filters */}
      <div className="card mb-6">
        <h3 className="text-base font-semibold mb-4">Paramètres du rapport</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <div><label className="label">Du</label><input type="date" className="input" value={filters.from} onChange={e => setFilters(f => ({ ...f, from: e.target.value }))} /></div>
          <div><label className="label">Au</label><input type="date" className="input" value={filters.to} onChange={e => setFilters(f => ({ ...f, to: e.target.value }))} /></div>
          <div>
            <label className="label">Poste (optionnel)</label>
            <select className="input" value={filters.station_id} onChange={e => setFilters(f => ({ ...f, station_id: e.target.value }))}>
              <option value="">Tous les postes</option>
              {stations.map((s: any) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Équipe (optionnel)</label>
            <select className="input" value={filters.shift_id} onChange={e => setFilters(f => ({ ...f, shift_id: e.target.value }))}>
              <option value="">Toutes</option>
              {shifts.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Opérateur (optionnel)</label>
            <select className="input" value={filters.worker_id} onChange={e => setFilters(f => ({ ...f, worker_id: e.target.value }))}>
              <option value="">Tous</option>
              {workers.map((w: any) => <option key={w.id} value={w.id}>{w.full_name}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Sheets preview */}
      <div className="card mb-6">
        <h3 className="text-base font-semibold mb-4">Feuilles incluses dans le rapport</h3>
        <div className="space-y-2">
          {sheets.map(s => (
            <div key={s.name} className="flex items-start gap-3 p-3 bg-slate-50 rounded-lg">
              <span className="text-xl">{s.icon}</span>
              <div>
                <div className="text-sm font-medium text-gray-800">{s.name}</div>
                <div className="text-xs text-slate-500">{s.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="alert-info mb-4">
        <strong>ℹ️ Note :</strong> Le rapport export uniquement les données réelles enregistrées dans la base. Aucune donnée fictive n'est générée.
        Les indicateurs non disponibles sont clairement marqués «N/D» dans la feuille KPIs.
      </div>

      <button className="btn-primary w-full text-base py-3" onClick={handleExport} disabled={loading}>
        {loading ? '⏳ Génération en cours...' : '📥 Générer et télécharger le rapport Excel'}
      </button>
    </div>
  )
}
