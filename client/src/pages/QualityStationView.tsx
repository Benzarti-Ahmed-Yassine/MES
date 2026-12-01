import { useState, useEffect } from 'react'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { format } from 'date-fns'
import { useAuthStore } from '../stores/authStore'
import { useParams } from 'react-router-dom'

export default function QualityStationView() {
  const { user } = useAuthStore()
  const { stationParam } = useParams<{ stationParam?: string }>()

  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [stations, setStations] = useState<any[]>([])
  const [selectedStationId, setSelectedStationId] = useState('')
  const [selectedStation, setSelectedStation] = useState<any>(null)

  const [shifts, setShifts] = useState<any[]>([])
  const [shiftId, setShiftId] = useState('')
  const [workers, setWorkers] = useState<any[]>([])
  const [workerId, setWorkerId] = useState('')
  const [orders, setOrders] = useState<any[]>([])
  const [orderId, setOrderId] = useState('')

  const [defectTypes, setDefectTypes] = useState<any[]>([])
  const [filteredDefects, setFilteredDefects] = useState<any[]>([])
  const [recentEntries, setRecentEntries] = useState<any[]>([])

  // Form row state
  const [currentHour, setCurrentHour] = useState(new Date().getHours() || 8)
  const [selectedDefectId, setSelectedDefectId] = useState('')
  const [inspected, setInspected] = useState(100)
  const [rejected, setRejected] = useState(0)
  const [rework, setRework] = useState(0)
  const [remarks, setRemarks] = useState('')
  const [saving, setSaving] = useState(false)

  const conforming = Math.max(0, inspected - rejected - rework)

  // 1. Load initial stations, shifts, workers, orders, defect types
  useEffect(() => {
    Promise.all([
      api.get('/stations'),
      api.get('/shifts'),
      api.get('/workers'),
      api.get('/config/production-orders'),
      api.get('/config/defect-types')
    ]).then(([stRes, shRes, wRes, oRes, dRes]) => {
      const allStations = stRes.data.filter((x: any) => x.active)
      const scopes = user?.stationScopes || []
      const scopedStations = scopes.length > 0
        ? allStations.filter((s: any) => scopes.includes(s.id))
        : allStations
      setStations(scopedStations)
      setShifts(shRes.data)
      if (shRes.data.length > 0) setShiftId(shRes.data[0].id)

      const activeWorkers = wRes.data.filter((x: any) => x.active)
      setWorkers(activeWorkers)
      if (activeWorkers.length > 0) setWorkerId(activeWorkers[0].id)

      setOrders(oRes.data.filter((x: any) => x.status === 'open'))
      setDefectTypes(dRes.data.filter((x: any) => x.active))

      // Determine initial station:
      // Priority 1: URL param (e.g. /qualite/OP7) within allowed stations
      // Priority 2: User role hint (e.g. controleur_op7 -> OP7, qualite_OP9 -> OP9)
      // Priority 3: First available scoped station
      let defaultStation = scopedStations[0]
      if (stationParam) {
        const found = scopedStations.find((s: any) => s.code.toLowerCase() === stationParam.toLowerCase())
        if (found) defaultStation = found
      } else if (user?.role) {
        const roleLower = user.role.toLowerCase()
        const found = scopedStations.find((s: any) => roleLower.includes(s.code.toLowerCase()))
        if (found) defaultStation = found
      }

      if (defaultStation) {
        setSelectedStationId(defaultStation.id)
        setSelectedStation(defaultStation)
      }
    })
  }, [stationParam, user])

  // 2. When selectedStationId or defectTypes changes, filter defects dynamically!
  useEffect(() => {
    if (!selectedStationId || stations.length === 0) return
    const st = stations.find((s: any) => s.id === selectedStationId)
    setSelectedStation(st)

    if (st) {
      const opCode = (st.operation_type || st.code || '').toUpperCase()
      // Defects match if their operation_type matches station operation_type, station code, or is 'ALL' / 'BOTH' / 'TOUTES'
      const matched = defectTypes.filter((d: any) => {
        const dOp = (d.operation_type || '').toUpperCase()
        return (
          dOp === opCode ||
          dOp === st.code.toUpperCase() ||
          dOp === 'ALL' ||
          dOp === 'BOTH' ||
          dOp === 'TOUTES' ||
          dOp === 'GENERAL'
        )
      })

      // If no defect is strictly matched, fallback to all active defects so the inspector is never blocked
      const finalDefects = matched.length > 0 ? matched : defectTypes
      setFilteredDefects(finalDefects)
      if (finalDefects.length > 0) {
        setSelectedDefectId(finalDefects[0].id)
      } else {
        setSelectedDefectId('')
      }
    }
  }, [selectedStationId, stations, defectTypes])

  // 3. Load history for the selected station and date
  const loadHistory = () => {
    if (!selectedStationId) return
    api.get(`/quality?from=${date}&to=${date}&station_id=${selectedStationId}`).then(res => {
      setRecentEntries(res.data)
    })
  }

  useEffect(() => {
    loadHistory()
  }, [selectedStationId, date])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedStationId) {
      toast.error('Veuillez sélectionner un poste de travail')
      return
    }
    if (!selectedDefectId) {
      toast.error('Veuillez configurer ou sélectionner un type de défaut')
      return
    }

    setSaving(true)
    try {
      const opType = selectedStation?.operation_type || selectedStation?.code || 'QUALITE'
      await api.post('/quality', {
        entry_date: date,
        shift_id: shiftId || null,
        hour_slot: currentHour,
        station_id: selectedStationId,
        worker_id: workerId || null,
        production_order_id: orderId || null,
        operation_type: opType,
        defect_type_id: selectedDefectId,
        inspected_quantity: inspected,
        conforming_quantity: conforming,
        rejected_quantity: rejected,
        rework_quantity: rework,
        remarks: remarks || null
      })
      toast.success(`Contrôle qualité enregistré pour le poste ${selectedStation?.code}`)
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

  // Day KPIs for this quality station
  const totalInspected = recentEntries.reduce((s, r) => s + (r.inspected_quantity || 0), 0)
  const totalConforming = recentEntries.reduce((s, r) => s + (r.conforming_quantity || 0), 0)
  const totalRejected = recentEntries.reduce((s, r) => s + (r.rejected_quantity || 0), 0)
  const totalRework = recentEntries.reduce((s, r) => s + (r.rework_quantity || 0), 0)
  const conformRate = totalInspected > 0 ? (totalConforming / totalInspected) * 100 : 100

  // Check if current user is restricted to a specific station (by role or single-station scope)
  const userRole = (user?.role || '').toLowerCase()
  const hasSingleScope = (user?.stationScopes?.length || 0) === 1
  const isRestrictedToStation = userRole.startsWith('controleur_') || userRole.startsWith('qualite_') || hasSingleScope

  return (
    <div className="page-wrapper space-y-5">
      {/* Title & Dynamic Station Badges */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-blue-700 text-white flex items-center justify-center font-bold text-xl shadow">
            {selectedStation?.code || 'QC'}
          </div>
          <div>
            <h1 className="page-title">
              Contrôle Qualité : {selectedStation?.name || 'Poste de Contrôle'}
            </h1>
            <p className="page-subtitle">
              Saisie et suivi des contrôles de conformité selon la configuration dynamique de l'atelier
            </p>
          </div>
        </div>

        {/* Dynamic Station Tabs (if the user has permission to view multiple quality stations) */}
        {!isRestrictedToStation && stations.length > 1 && (
          <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200">
            {stations.map(st => (
              <button
                key={st.id}
                onClick={() => setSelectedStationId(st.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  selectedStationId === st.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                }`}
              >
                {st.code} ({st.operation_type || 'Qualité'})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Mini KPIs du poste qualité sélectionné */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="kpi-card border-l-4 border-l-blue-500">
          <span className="text-xs text-blue-700 font-semibold uppercase">Total Contrôlé</span>
          <span className="text-2xl font-bold text-blue-900">{totalInspected} pcs</span>
          <span className="text-xs text-blue-600">{recentEntries.length} prélèvement(s)</span>
        </div>
        <div className="kpi-card border-l-4 border-l-emerald-500">
          <span className="text-xs text-green-700 font-semibold uppercase">Taux de Conformité</span>
          <span className="text-2xl font-bold text-green-800">{conformRate.toFixed(1)}%</span>
          <span className="text-xs text-green-600">{totalConforming} conformes</span>
        </div>
        <div className="kpi-card border-l-4 border-l-red-500">
          <span className="text-xs text-red-700 font-semibold uppercase">Rebuts Détectés</span>
          <span className="text-2xl font-bold text-red-700">{totalRejected} pcs</span>
          <span className="text-xs text-red-600">Rejet non conforme</span>
        </div>
        <div className="kpi-card border-l-4 border-l-amber-500">
          <span className="text-xs text-amber-700 font-semibold uppercase">Pièces à Retoucher</span>
          <span className="text-2xl font-bold text-amber-800">{totalRework} pcs</span>
          <span className="text-xs text-amber-600">Reprise sur poste</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Entry Panel (Left) */}
        <div className="lg:col-span-5 card border-blue-200 shadow-sm">
          <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-100">
            <span className="text-lg">🔍</span>
            <h2 className="font-semibold text-gray-800 text-base">
              Fiche de contrôle – {selectedStation?.code || 'Poste'}
            </h2>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Date de contrôle</label>
                <input type="date" className="input" value={date} onChange={e => setDate(e.target.value)} />
              </div>
              <div>
                <label className="label">Heure / Créneau</label>
                <select className="input font-medium" value={currentHour} onChange={e => setCurrentHour(+e.target.value)}>
                  {Array.from({ length: 24 }, (_, i) => i + 1).map(h => (
                    <option key={h} value={h}>H{h} ({String(h).padStart(2, '0')}:00)</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Poste contrôlé *</label>
                <select
                  className="input font-semibold"
                  value={selectedStationId}
                  onChange={e => setSelectedStationId(e.target.value)}
                  disabled={isRestrictedToStation}
                  required
                >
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
              <div className="flex justify-between items-center mb-1">
                <label className="label mb-0">Type de Défaut Spécifique *</label>
                <span className="text-xs text-slate-400">
                  {filteredDefects.length} défaut(s) configuré(s)
                </span>
              </div>
              {filteredDefects.length === 0 ? (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                  ⚠️ Aucun type de défaut associé à ce poste. Vous pouvez en ajouter dans l'onglet Configuration.
                </div>
              ) : (
                <select
                  className="input font-semibold text-blue-900 border-blue-300 bg-blue-50/20"
                  value={selectedDefectId}
                  onChange={e => setSelectedDefectId(e.target.value)}
                  required
                >
                  {filteredDefects.map(d => (
                    <option key={d.id} value={d.id}>[{d.code}] {d.name} {d.description ? `– ${d.description}` : ''}</option>
                  ))}
                </select>
              )}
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
                <label className="label text-xs text-amber-700 font-semibold">À retoucher / reprise</label>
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
              <span className="text-green-800 font-medium">Quantité conforme calculée :</span>
              <span className="text-lg font-bold text-green-900">{conforming} pcs</span>
            </div>

            <div>
              <label className="label">Remarques & Observations qualité</label>
              <input
                type="text"
                className="input text-xs"
                placeholder="Observation sur la cause de non-conformité..."
                value={remarks}
                onChange={e => setRemarks(e.target.value)}
              />
            </div>

            <button type="submit" disabled={saving || filteredDefects.length === 0} className="btn-primary w-full py-2.5 text-base shadow">
              {saving ? 'Enregistrement...' : `💾 Enregistrer le contrôle ${selectedStation?.code || ''}`}
            </button>
          </form>
        </div>

        {/* History Table (Right) */}
        <div className="lg:col-span-7 card p-0 overflow-hidden shadow-sm">
          <div className="p-4 bg-slate-900 text-white flex justify-between items-center">
            <h3 className="font-semibold text-sm">
              Journal des contrôles de la journée – {selectedStation?.name || selectedStation?.code} ({recentEntries.length})
            </h3>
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
                      Aucun contrôle enregistré pour ce poste et cette date.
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
