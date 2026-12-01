import { useState, useEffect, useMemo } from 'react'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { format } from 'date-fns'

interface CellEntry {
  id?: string
  produced_quantity: number
  planned_quantity: number
  existing_rejected: number
  existing_rework: number
  status: string
  rejection_reason?: string
  dirty?: boolean
}

export default function ProductionGrid() {
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [shiftId, setShiftId] = useState('')
  const [stationId, setStationId] = useState('')
  const [orderId, setOrderId] = useState('')
  const [onlyAssignedWorkers, setOnlyAssignedWorkers] = useState(true)

  const [stations, setStations] = useState<any[]>([])
  const [workers, setWorkers] = useState<any[]>([])
  const [shifts, setShifts] = useState<any[]>([])
  const [orders, setOrders] = useState<any[]>([])

  // Matrix state keyed by `${workerId}__${hourSlot}`
  const [cells, setCells] = useState<Record<string, CellEntry>>({})
  const [myHistory, setMyHistory] = useState<any[]>([])
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      api.get('/stations'),
      api.get('/workers'),
      api.get('/shifts'),
      api.get('/config/production-orders')
    ]).then(([s, w, sh, o]) => {
      const activeStations = s.data.filter((x: any) => x.active && x.code !== 'DIST' && x.operation_type !== 'LOGISTIQUE')
      const activeWorkers = w.data.filter((x: any) => x.active)
      setStations(activeStations)
      setWorkers(activeWorkers)
      setShifts(sh.data)
      setOrders(o.data.filter((x: any) => x.status === 'open'))

      if (activeStations.length > 0) setStationId(activeStations[0].id)
      if (sh.data.length > 0) setShiftId(sh.data[0].id)
    })
  }, [])

  // Build 8 hour columns from the selected shift
  const hourColumns = useMemo(() => {
    const selectedShift = shifts.find(s => s.id === shiftId)
    let startH = 6
    if (selectedShift?.start_time) {
      startH = parseInt(selectedShift.start_time.split(':')[0], 10)
      if (isNaN(startH)) startH = 6
    }
    return Array.from({ length: 8 }, (_, i) => {
      const h = (startH + i) % 24
      const nextH = (h + 1) % 24
      return {
        slot: h,
        shortLabel: `${String(h).padStart(2, '0')}h`,
        label: `${String(h).padStart(2, '0')}:00 - ${String(nextH).padStart(2, '0')}:00`
      }
    })
  }, [shifts, shiftId])

  // Operators to display as rows for the selected station
  const displayedWorkers = useMemo(() => {
    if (!onlyAssignedWorkers || !stationId) return workers
    const assigned = workers.filter(w =>
      Array.isArray(w.stations) && w.stations.some((st: any) => st.id === stationId)
    )
    return assigned.length > 0 ? assigned : workers
  }, [workers, stationId, onlyAssignedWorkers])

  const selectedStation = stations.find(s => s.id === stationId)
  const defaultHourlyTarget = selectedStation?.hourly_target || 100

  // Load existing production entries for (date, stationId, shiftId)
  const loadGridData = () => {
    if (!date || !shiftId || !stationId) return
    setLoading(true)
    Promise.all([
      api.get(`/production?from=${date}&to=${date}&station_id=${stationId}&shift_id=${shiftId}`),
      api.get(`/production?from=${date}&to=${date}`)
    ]).then(([gridRes, histRes]) => {
      const nextCells: Record<string, CellEntry> = {}
      gridRes.data.forEach((e: any) => {
        const key = `${e.worker_id}__${e.hour_slot}`
        nextCells[key] = {
          id: e.id,
          produced_quantity: e.produced_quantity || 0,
          planned_quantity: e.planned_quantity || defaultHourlyTarget,
          existing_rejected: e.rejected_quantity || 0,
          existing_rework: e.rework_quantity || 0,
          status: e.status || 'draft',
          rejection_reason: e.rejection_reason || '',
          dirty: false,
        }
      })
      setCells(nextCells)
      setMyHistory(histRes.data)
      setDirty(false)
      setLoading(false)
    }).catch(() => setLoading(false))
  }

  useEffect(() => {
    loadGridData()
  }, [date, shiftId, stationId])

  const handleCellChange = (workerId: string, hourSlot: number, val: string) => {
    const qty = Math.max(0, parseInt(val, 10) || 0)
    const key = `${workerId}__${hourSlot}`
    setDirty(true)
    setCells(prev => {
      const existing = prev[key]
      return {
        ...prev,
        [key]: {
          id: existing?.id,
          produced_quantity: qty,
          planned_quantity: existing?.planned_quantity || defaultHourlyTarget,
          existing_rejected: existing?.existing_rejected || 0,
          existing_rework: existing?.existing_rework || 0,
          status: existing?.status || 'draft',
          rejection_reason: existing?.rejection_reason || '',
          dirty: true,
        }
      }
    })
  }

  // Totals calculation
  const hourTotals = useMemo(() => {
    const map: Record<number, number> = {}
    hourColumns.forEach(h => { map[h.slot] = 0 })
    displayedWorkers.forEach(w => {
      hourColumns.forEach(h => {
        const c = cells[`${w.id}__${h.slot}`]
        if (c) map[h.slot] += c.produced_quantity || 0
      })
    })
    return map
  }, [cells, displayedWorkers, hourColumns])

  const totalProduced = Object.values(hourTotals).reduce((a, b) => a + b, 0)
  const filledCellsCount = Object.values(cells).filter(c => c.produced_quantity > 0).length

  const renderStatusBadge = (status?: string, reason?: string) => {
    if (status === 'locked') return <span className="badge badge-gray">🔒 Verrouillé</span>
    if (status === 'validated') return <span className="badge badge-green">✅ Validé</span>
    if (status === 'submitted') return <span className="badge badge-blue">📤 Soumis</span>
    if (status === 'needs_correction') return (
      <span className="badge badge-red" title={reason || 'Correction demandée'}>↩️ À corriger</span>
    )
    return <span className="badge badge-yellow">📝 Brouillon</span>
  }

  const handleSaveAll = async (submit = false) => {
    if (!stationId || !shiftId) {
      toast.error('Sélectionnez un poste et une équipe')
      return
    }

    if (submit && !confirm('Soumettre ces saisies au Chef d’Atelier ? Une fois soumises, vous ne pourrez plus les modifier tant qu’elles ne sont pas renvoyées en correction.')) {
      return
    }

    const entriesToSave: any[] = []
    displayedWorkers.forEach(w => {
      hourColumns.forEach(h => {
        const c = cells[`${w.id}__${h.slot}`]
        if (!c) return
        if (['submitted', 'validated', 'locked'].includes(c.status)) return
        if (c.produced_quantity > 0 || c.id || c.dirty) {
          entriesToSave.push({
            id: c.id,
            entry_date: date,
            shift_id: shiftId,
            hour_slot: h.slot,
            station_id: stationId,
            worker_id: w.id,
            production_order_id: orderId || null,
            planned_quantity: c.planned_quantity || defaultHourlyTarget,
            produced_quantity: c.produced_quantity,
            good_quantity: Math.max(0, c.produced_quantity - (c.existing_rejected || 0)),
            rejected_quantity: c.existing_rejected || 0,
            rework_quantity: c.existing_rework || 0,
            downtime_minutes: 0,
            remarks: null
          })
        }
      })
    })

    if (entriesToSave.length === 0) {
      toast.error('Aucune quantité modifiable à enregistrer')
      return
    }

    setSaving(true)
    try {
      const res = await api.post('/production/batch', { entries: entriesToSave, submit })
      setDirty(false)
      setLastSavedAt(new Date().toLocaleTimeString('fr-FR'))
      toast.success(
        submit
          ? `📤 ${res.data.count} saisie(s) soumise(s) au Chef d’Atelier`
          : `💾 ${res.data.count} saisie(s) enregistrées en brouillon`
      )
      loadGridData()
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur lors de l’enregistrement')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page-wrapper space-y-5">
      {/* Header */}
      <div className="page-header">
        <div>
          <div>
              <h1 className="page-title">⌨️ Grille Saisie Production</h1>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="page-subtitle">Opérateurs × Heures · sans rebut/retouche</span>
                <span>•</span>
                <span className="font-semibold text-blue-700">{filledCellsCount} créneau(x) saisi(s)</span>
                <span>•</span>
                {dirty ? (
                  <span className="text-amber-600 font-semibold">● Modifications non enregistrées</span>
                ) : lastSavedAt ? (
                  <span className="text-green-600 font-semibold">✓ Synchronisé à {lastSavedAt}</span>
                ) : (
                  <span className="text-slate-400">✓ Synchronisé</span>
                )}
              </div>
          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-secondary" onClick={() => handleSaveAll(false)} disabled={saving}>
            {saving ? '⏳ …' : '💾 Brouillon'}
          </button>
          <button className="btn btn-primary" onClick={() => handleSaveAll(true)} disabled={saving}>
            {saving ? '⏳ …' : '📤 Soumettre au Chef'}
          </button>
        </div>
      </div>

      {/* Selectors Bar */}
      <div className="card" style={{ background: "linear-gradient(135deg,#f8fafc,#f1f5f9)" }}>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          <div>
            <label className="label">🏭 1. Poste / Opération *</label>
            <select className="input font-medium" value={stationId} onChange={e => setStationId(e.target.value)}>
              {stations.map(s => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">🕐 2. Équipe (Shift) *</label>
            <select className="input font-medium" value={shiftId} onChange={e => setShiftId(e.target.value)}>
              {shifts.map(s => <option key={s.id} value={s.id}>{s.name} ({s.start_time} - {s.end_time})</option>)}
            </select>
          </div>
          <div>
            <label className="label">📅 3. Date de travail</label>
            <input type="date" className="input font-medium" value={date} onChange={e => setDate(e.target.value)} />
          </div>
          <div>
            <label className="label">📦 4. Ordre de Fab. (OF)</label>
            <select className="input" value={orderId} onChange={e => setOrderId(e.target.value)}>
              <option value="">— Aucun (Lot standard) —</option>
              {orders.map(o => <option key={o.id} value={o.id}>{o.order_number}</option>)}
            </select>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              className="rounded text-blue-600"
              checked={onlyAssignedWorkers}
              onChange={e => setOnlyAssignedWorkers(e.target.checked)}
            />
            <span>Afficher en priorité les opérateurs affectés à ce poste</span>
          </label>
          <span className="font-semibold text-blue-800">
            Total poste saisi : <strong>{totalProduced} pièces</strong> • Objectif horaire : <strong>{defaultHourlyTarget} pcs/h</strong>
          </span>
        </div>
      </div>

      {/* Operators × Hours Matrix Table */}
      <div className="table-wrapper">
        {loading ? (
          <div className="p-12 text-center text-slate-400">Chargement de la grille...</div>
        ) : displayedWorkers.length === 0 ? (
          <div className="p-12 text-center text-slate-400">Aucun opérateur actif configuré.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-900 text-white">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold sticky left-0 bg-slate-800 z-10 min-w-[190px]">
                    👷 Opérateur
                  </th>
                  {hourColumns.map(h => (
                    <th key={h.slot} className="px-2 py-3 text-center font-semibold min-w-[90px]" title={h.label}>
                      <div>H{h.slot}</div>
                      <div className="text-[10px] font-normal text-slate-300">{h.shortLabel}</div>
                    </th>
                  ))}
                  <th className="px-3 py-3 text-center font-semibold bg-slate-900 min-w-[90px]">Total</th>
                  <th className="px-3 py-3 text-center font-semibold bg-slate-900 min-w-[85px]">Atteinte</th>
                </tr>
              </thead>
              <tbody>
                {displayedWorkers.map((w, idx) => {
                  let workerTotal = 0
                  let workerPlanned = 0
                  let hasRejection = false

                  hourColumns.forEach(h => {
                    const c = cells[`${w.id}__${h.slot}`]
                    if (c) {
                      workerTotal += c.produced_quantity || 0
                      if (c.produced_quantity > 0) workerPlanned += c.planned_quantity || defaultHourlyTarget
                      if (c.status === 'needs_correction') hasRejection = true
                    }
                  })
                  const att = workerPlanned > 0 ? Math.round((workerTotal / workerPlanned) * 100) : null

                  return (
                    <tr
                      key={w.id}
                      className={`border-b border-slate-200 transition-colors ${
                        hasRejection ? 'bg-red-50/60' : idx % 2 === 1 ? 'bg-slate-50/60' : 'bg-white'
                      } hover:bg-blue-50/30`}
                    >
                      <td className="px-4 py-2.5 sticky left-0 bg-inherit z-10 border-r border-slate-200">
                        <div className="font-semibold text-slate-900">{w.full_name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{w.employee_id}</div>
                      </td>

                      {hourColumns.map(h => {
                        const key = `${w.id}__${h.slot}`
                        const cell = cells[key]
                        const status = cell?.status || 'draft'
                        const isLocked = ['submitted', 'validated', 'locked'].includes(status)
                        const needsFix = status === 'needs_correction'
                        const val = cell?.produced_quantity ?? 0

                        return (
                          <td key={h.slot} className="px-1.5 py-2 text-center">
                            <div className="relative">
                              <input
                                type="number"
                                min="0"
                                disabled={isLocked}
                                title={needsFix ? `À corriger : ${cell?.rejection_reason || ''}` : isLocked ? `Statut : ${status}` : h.label}
                                className={`w-20 text-center font-bold rounded-lg border px-1.5 py-1.5 text-sm transition-colors ${
                                  isLocked
                                    ? 'bg-slate-100 text-slate-500 border-slate-200 cursor-not-allowed'
                                    : needsFix
                                    ? 'bg-red-50 border-red-400 text-red-800 focus:ring-red-400'
                                    : val > 0
                                    ? 'bg-blue-50/70 border-blue-300 text-blue-900 focus:border-blue-500'
                                    : 'bg-white border-slate-300 text-slate-700 focus:border-blue-500'
                                }`}
                                value={val}
                                onChange={e => handleCellChange(w.id, h.slot, e.target.value)}
                              />
                              {status !== 'draft' && (
                                <span
                                  className="block text-[10px] mt-0.5 leading-none"
                                  title={cell?.rejection_reason || status}
                                >
                                  {status === 'validated' ? '✅' : status === 'locked' ? '🔒' : status === 'submitted' ? '📤' : '↩️'}
                                </span>
                              )}
                            </div>
                          </td>
                        )
                      })}

                      <td className="px-3 py-2 text-center font-extrabold text-blue-900 bg-slate-50/80 border-l border-slate-200">
                        {workerTotal}
                      </td>
                      <td className="px-3 py-2 text-center bg-slate-50/80">
                        {att !== null ? (
                          <span className={`badge ${att >= 90 ? 'badge-green' : att >= 75 ? 'badge-yellow' : 'badge-red'}`}>
                            {att}%
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-800">
                <tr>
                  <td className="px-4 py-3 sticky left-0 bg-slate-100 z-10">Total par heure</td>
                  {hourColumns.map(h => (
                    <td key={h.slot} className="px-2 py-3 text-center text-blue-900">
                      {hourTotals[h.slot] || 0}
                    </td>
                  ))}
                  <td className="px-3 py-3 text-center text-blue-950 bg-blue-100/70 border-l border-slate-300">
                    {totalProduced}
                  </td>
                  <td className="px-3 py-3 text-center text-xs text-slate-500">pcs</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Personal Day History (without Rebut/Retouche) */}
      <div className="table-wrapper">
        <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
          <div>
            <h3 className="font-semibold text-slate-800">📜 Historique des saisies du jour ({date})</h3>
            <p className="text-xs text-slate-500">Suivi des quantités produites enregistrées et de leur statut de validation</p>
          </div>
          <span className="text-xs font-medium text-slate-500">{myHistory.length} saisie(s)</span>
        </div>
        {myHistory.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Aucune saisie enregistrée pour aujourd'hui.</div>
        ) : (
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 border-b sticky top-0">
                <tr>
                  <th className="table-th">Poste</th>
                  <th className="table-th">Heure</th>
                  <th className="table-th">Opérateur</th>
                  <th className="table-th text-center">Produit</th>
                  <th className="table-th">Statut</th>
                </tr>
              </thead>
              <tbody>
                {myHistory.map((h: any) => (
                  <tr key={h.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="table-td font-semibold">{h.station_code}</td>
                    <td className="table-td">H{h.hour_slot}</td>
                    <td className="table-td">{h.worker_name}</td>
                    <td className="table-td text-center font-bold text-blue-700">{h.produced_quantity}</td>
                    <td className="table-td">
                      {renderStatusBadge(h.status, h.rejection_reason)}
                      {h.status === 'needs_correction' && h.rejection_reason && (
                        <span className="ml-2 text-red-600 italic">({h.rejection_reason})</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
