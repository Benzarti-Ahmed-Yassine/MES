import { useState, useEffect } from 'react'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { format } from 'date-fns'

interface QualityRow {
  hour_slot: number
  defect_type_id: string
  inspected_quantity: number
  conforming_quantity: number
  rejected_quantity: number
  rework_quantity: number
  remarks: string
}

export default function QualityOP7() {
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [stationId, setStationId] = useState('')
  const [shiftId, setShiftId] = useState('')
  const [workerId, setWorkerId] = useState('')
  const [orderId, setOrderId] = useState('')

  const [stations, setStations] = useState<any[]>([])
  const [workers, setWorkers] = useState<any[]>([])
  const [shifts, setShifts] = useState<any[]>([])
  const [orders, setOrders] = useState<any[]>([])
  const [defectTypes, setDefectTypes] = useState<any[]>([])
  const [recentEntries, setRecentEntries] = useState<any[]>([])

  // Form row state
  const [currentHour, setCurrentHour] = useState(new Date().getHours() || 8)
  const [selectedDefect, setSelectedDefect] = useState('')
  const [inspected, setInspected] = useState(100)
  const [rejected, setRejected] = useState(0)
  const [rework, setRework] = useState(0)
  const [remarks, setRemarks] = useState('')
  const [saving, setSaving] = useState(false)

  const conforming = Math.max(0, inspected - rejected - rework)

  useEffect(() => {
    Promise.all([
      api.get('/stations'),
      api.get('/workers'),
      api.get('/shifts'),
      api.get('/config/production-orders'),
      api.get('/config/defect-types')
    ]).then(([s, w, sh, o, d]) => {
      // Filter OP7 stations
      const op7Stations = s.data.filter((x: any) => x.active && (x.operation_type === 'OP7' || x.code.includes('OP7')))
      setStations(op7Stations.length > 0 ? op7Stations : s.data.filter((x: any) => x.active))
      if (op7Stations.length > 0) setStationId(op7Stations[0].id)
      else if (s.data.length > 0) setStationId(s.data[0].id)

      setWorkers(w.data.filter((x: any) => x.active))
      if (w.data.length > 0) setWorkerId(w.data[0].id)

      setShifts(sh.data)
      if (sh.data.length > 0) setShiftId(sh.data[0].id)

      setOrders(o.data.filter((x: any) => x.status === 'open'))

      // Filter defects applicable to OP7
      const op7Defects = d.data.filter((x: any) => x.active && (x.operation_type === 'OP7' || x.operation_type === 'BOTH'))
      setDefectTypes(op7Defects)
      if (op7Defects.length > 0) setSelectedDefect(op7Defects[0].id)
    })
    loadHistory()
  }, [])

  const loadHistory = () => {
    api.get(`/quality?operation_type=OP7&from=${date}&to=${date}`).then(res => {
      setRecentEntries(res.data)
    })
  }

  useEffect(() => {
    loadHistory()
  }, [date])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stationId || !selectedDefect) {
      toast.error('Poste et type de défaut requis')
      return
    }

    setSaving(true)
    try {
      await api.post('/quality', {
        entry_date: date,
        shift_id: shiftId || null,
        hour_slot: currentHour,
        station_id: stationId,
        worker_id: workerId || null,
        production_order_id: orderId || null,
        operation_type: 'OP7',
        defect_type_id: selectedDefect,
        inspected_quantity: inspected,
        conforming_quantity: conforming,
        rejected_quantity: rejected,
        rework_quantity: rework,
        remarks: remarks || null
      })
      toast.success('Contrôle OP7 enregistré avec succès')
      setRejected(0)
      setRework(0)
      setRemarks('')
      loadHistory()
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur lors de la sauvegarde')
    } finally {
      setSaving(false)
    }
  }

  // Calculate day stats for OP7
  const totalInspected = recentEntries.reduce((s, r) => s + (r.inspected_quantity || 0), 0)
  const totalConforming = recentEntries.reduce((s, r) => s + (r.conforming_quantity || 0), 0)
  const totalRejected = recentEntries.reduce((s, r) => s + (r.rejected_quantity || 0), 0)
  const totalRework = recentEntries.reduce((s, r) => s + (r.rework_quantity || 0), 0)
  const conformRate = totalInspected > 0 ? (totalConforming / totalInspected) * 100 : 100

  return (
    <div className="page-wrapper space-y-5">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-blue-700 text-white flex items-center justify-center font-bold text-xl shadow">
            OP7
          </div>
          <div>
            <h1 className="page-title">Poste Qualité OP7 – Injection Plastique</h1>
            <p className="page-subtitle">Contrôle géométrique, bavures, retassures et aspect des coques injectées Wi-Fi 7</p>
          </div>
        </div>
        <span className="badge badge-blue text-sm px-3 py-1">Étape Amont (Moulage / Injection)</span>
      </div>

      {/* Mini KPIs OP7 du jour */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="kpi-card border-l-4 border-l-blue-500">
          <span className="text-xs text-blue-700 font-semibold uppercase">Total Contrôlé OP7</span>
          <span className="text-2xl font-bold text-blue-900">{totalInspected} pcs</span>
          <span className="text-xs text-blue-600">{recentEntries.length} prélèvement(s)</span>
        </div>
        <div className="kpi-card border-l-4 border-l-emerald-500">
          <span className="text-xs text-green-700 font-semibold uppercase">Taux de Conformité</span>
          <span className="text-2xl font-bold text-green-800">{conformRate.toFixed(1)}%</span>
          <span className="text-xs text-green-600">{totalConforming} conformes</span>
        </div>
        <div className="kpi-card border-l-4 border-l-red-500">
          <span className="text-xs text-red-700 font-semibold uppercase">Rebuts Injection</span>
          <span className="text-2xl font-bold text-red-700">{totalRejected} pcs</span>
          <span className="text-xs text-red-600">Rebut matière direct</span>
        </div>
        <div className="kpi-card border-l-4 border-l-amber-500">
          <span className="text-xs text-amber-700 font-semibold uppercase">Retouches Bavures</span>
          <span className="text-2xl font-bold text-amber-800">{totalRework} pcs</span>
          <span className="text-xs text-amber-600">Ébavurage manuel</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Entry Panel (Left) */}
        <div className="lg:col-span-5 card border-blue-200 shadow-sm">
          <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-100">
            <span className="text-lg">🎯</span>
            <h2 className="font-semibold text-gray-800 text-base">Enregistrer un contrôle OP7</h2>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Date</label>
                <input type="date" className="input" value={date} onChange={e => setDate(e.target.value)} />
              </div>
              <div>
                <label className="label">Heure / Créneau</label>
                <select className="input font-medium" value={currentHour} onChange={e => setCurrentHour(+e.target.value)}>
                  {Array.from({ length: 24 }, (_, i) => i + 1).map(h => (
                    <option key={h} value={h}>H{h} ({String(h).padStart(2,'0')}:00)</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Poste d'injection *</label>
                <select className="input" value={stationId} onChange={e => setStationId(e.target.value)} required>
                  {stations.map(s => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Opératrice contrôle</label>
                <select className="input" value={workerId} onChange={e => setWorkerId(e.target.value)}>
                  {workers.map(w => <option key={w.id} value={w.id}>{w.full_name}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="label">Type de Défaut Injection Spécifique *</label>
              <select
                className="input font-semibold text-blue-900 border-blue-300 bg-blue-50/20"
                value={selectedDefect}
                onChange={e => setSelectedDefect(e.target.value)}
                required
              >
                {defectTypes.map(d => (
                  <option key={d.id} value={d.id}>[{d.code}] {d.name}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div>
                <label className="label text-xs">Échantillon inspecté</label>
                <input
                  type="number"
                  min="1"
                  className="input font-bold text-center"
                  value={inspected}
                  onChange={e => setInspected(+e.target.value || 0)}
                  required
                />
              </div>
              <div>
                <label className="label text-xs text-red-700 font-semibold">Rebuts / Rejetés</label>
                <input
                  type="number"
                  min="0"
                  className="input font-bold text-center text-red-700 border-red-300"
                  value={rejected}
                  onChange={e => setRejected(+e.target.value || 0)}
                />
              </div>
              <div>
                <label className="label text-xs text-amber-700 font-semibold">À ébavurer / Retouche</label>
                <input
                  type="number"
                  min="0"
                  className="input font-bold text-center text-amber-700 border-amber-300"
                  value={rework}
                  onChange={e => setRework(+e.target.value || 0)}
                />
              </div>
            </div>

            <div className="p-2.5 bg-green-50 border border-green-200 rounded-lg flex justify-between items-center text-sm">
              <span className="text-green-800 font-medium">Pièces conformes calculées :</span>
              <span className="text-lg font-bold text-green-900">{conforming} pcs</span>
            </div>

            <div>
              <label className="label">Remarques injection (moule, température, matière)</label>
              <input
                type="text"
                className="input text-xs"
                placeholder="Ex: Température matière trop haute, bavure plan de joint"
                value={remarks}
                onChange={e => setRemarks(e.target.value)}
              />
            </div>

            <button type="submit" disabled={saving} className="btn-primary w-full py-2.5 text-base shadow">
              {saving ? 'Enregistrement...' : '💾 Valider le contrôle OP7'}
            </button>
          </form>
        </div>

        {/* History Table (Right) */}
        <div className="lg:col-span-7 card p-0 overflow-hidden shadow-sm">
          <div className="p-4 bg-slate-900 text-white flex justify-between items-center">
            <h3 className="font-semibold text-sm">Tableau des contrôles OP7 de la journée ({recentEntries.length})</h3>
            <span className="text-xs text-slate-400">Date : {date}</span>
          </div>

          <div className="overflow-x-auto max-h-[500px]">
            <table className="w-full text-sm">
              <thead className="bg-slate-100 border-b">
                <tr>
                  <th className="table-th">Heure</th>
                  <th className="table-th">Défaut Détecté</th>
                  <th className="table-th text-center">Inspectés</th>
                  <th className="table-th text-center text-green-700">Conformes</th>
                  <th className="table-th text-center !text-red-600">Rejetés</th>
                  <th className="table-th text-center !text-amber-600">Retouches</th>
                  <th className="table-th">Remarques</th>
                </tr>
              </thead>
              <tbody>
                {recentEntries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400">
                      Aucun contrôle OP7 saisi pour cette journée. Utilisez le formulaire à gauche pour enregistrer un prélèvement.
                    </td>
                  </tr>
                ) : (
                  recentEntries.map((e, idx) => (
                    <tr key={e.id} className={`border-b hover:bg-blue-50/30 ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                      <td className="px-3 py-2 font-bold text-blue-700">H{e.hour_slot || '—'}</td>
                      <td className="px-3 py-2 font-medium text-slate-800">
                        <span className="badge badge-blue mr-1.5">{e.defect_type_code}</span>
                        {e.defect_type_name}
                      </td>
                      <td className="px-3 py-2 text-center font-medium">{e.inspected_quantity}</td>
                      <td className="px-3 py-2 text-center font-bold text-green-700">{e.conforming_quantity}</td>
                      <td className="px-3 py-2 text-center font-bold text-red-700">{e.rejected_quantity}</td>
                      <td className="px-3 py-2 text-center font-bold text-amber-700">{e.rework_quantity}</td>
                      <td className="px-3 py-2 text-xs text-slate-500">{e.remarks || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
