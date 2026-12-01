import { useState, useEffect, useMemo } from 'react'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { format } from 'date-fns'
import { useAuthStore } from '../stores/authStore'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  ComposedChart, Line
} from 'recharts'

export default function QualityOperatorPage() {
  const { user } = useAuthStore()
  const [fromDate, setFromDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [toDate, setToDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [shiftFilter, setShiftFilter] = useState('')
  const [stationFilter, setStationFilter] = useState('')
  const [loading, setLoading] = useState(true)

  const [stations, setStations] = useState<any[]>([])
  const [workers, setWorkers] = useState<any[]>([])
  const [shifts, setShifts] = useState<any[]>([])
  const [defectTypes, setDefectTypes] = useState<any[]>([])
  const [productionEntries, setProductionEntries] = useState<any[]>([])
  const [qualityEntries, setQualityEntries] = useState<any[]>([])

  // Quick Rebut / Retouche Declaration Form state
  const [formWorkerId, setFormWorkerId] = useState('')
  const [formStationId, setFormStationId] = useState('')
  const [formShiftId, setFormShiftId] = useState('')
  const [formHour, setFormHour] = useState(new Date().getHours() || 8)
  const [formDefectId, setFormDefectId] = useState('')
  const [formInspected, setFormInspected] = useState(100)
  const [formRejected, setFormRejected] = useState(0)
  const [formRework, setFormRework] = useState(0)
  const [formRemarks, setFormRemarks] = useState('')
  const [saving, setSaving] = useState(false)

  // Chef d'atelier supervises only; only Quality Controllers declare defective pieces
  const canDeclare = useMemo(() => {
    const r = (user?.role || '').toLowerCase()
    const del = (user?.delegatedRoles || []).map(x => x.toLowerCase())
    const all = [r, ...del]
    return all.some(x =>
      x === 'qualite' || x === 'controleur' || x.startsWith('qualite_') || x.startsWith('controleur_')
    )
  }, [user])

  useEffect(() => {
    Promise.all([
      api.get('/stations'),
      api.get('/workers'),
      api.get('/shifts'),
      api.get('/config/defect-types')
    ]).then(([stRes, wRes, shRes, dRes]) => {
      const allSt = stRes.data.filter((s: any) => s.active)
      const scopes = user?.stationScopes || []
      const scopedSt = scopes.length > 0 ? allSt.filter((s: any) => scopes.includes(s.id)) : allSt
      setStations(scopedSt)
      if (scopedSt.length > 0) setFormStationId(scopedSt[0].id)

      const activeW = wRes.data.filter((w: any) => w.active)
      setWorkers(activeW)
      if (activeW.length > 0) setFormWorkerId(activeW[0].id)

      setShifts(shRes.data)
      if (shRes.data.length > 0) setFormShiftId(shRes.data[0].id)

      const activeD = dRes.data.filter((d: any) => d.active)
      setDefectTypes(activeD)
      if (activeD.length > 0) setFormDefectId(activeD[0].id)
    })
  }, [user])

  const loadData = () => {
    setLoading(true)
    const p = new URLSearchParams({ from: fromDate, to: toDate })
    if (shiftFilter) p.append('shift_id', shiftFilter)
    if (stationFilter) p.append('station_id', stationFilter)

    Promise.all([
      api.get(`/production?${p}`),
      api.get(`/quality?${p}`)
    ]).then(([prodRes, qualRes]) => {
      setProductionEntries(prodRes.data)
      setQualityEntries(qualRes.data)
      setLoading(false)
    }).catch(() => setLoading(false))
  }

  useEffect(() => {
    loadData()
  }, [fromDate, toDate, shiftFilter, stationFilter])

  // Aggregate Rebuts & Retouches per Operator
  const operatorQualityStats = useMemo(() => {
    const map: Record<string, any> = {}

    const ensureOp = (id: string, name: string) => {
      if (!map[id]) {
        map[id] = {
          worker_id: id,
          worker_name: name,
          stationCodes: new Set<string>(),
          produced: 0,
          inspected: 0,
          rejected: 0,
          rework: 0,
          prodRejected: 0,
          prodRework: 0,
        }
      }
      return map[id]
    }

    productionEntries.forEach(e => {
      if (!e.worker_id) return
      const op = ensureOp(e.worker_id, e.worker_name || 'Inconnu')
      if (e.station_code) op.stationCodes.add(e.station_code)
      op.produced += e.produced_quantity || 0
      op.prodRejected += e.rejected_quantity || 0
      op.prodRework += e.rework_quantity || 0
    })

    qualityEntries.forEach(q => {
      if (!q.worker_id) return
      const op = ensureOp(q.worker_id, q.worker_name || 'Inconnu')
      if (q.station_code) op.stationCodes.add(q.station_code)
      op.inspected += q.inspected_quantity || 0
      op.rejected += q.rejected_quantity || 0
      op.rework += q.rework_quantity || 0
    })

    return Object.values(map).map((op: any) => {
      const totalRejected = Math.max(op.rejected, op.prodRejected)
      const totalRework = Math.max(op.rework, op.prodRework)
      const baseQty = op.produced > 0 ? op.produced : op.inspected
      const good = Math.max(0, baseQty - totalRejected)
      const rejectRate = baseQty > 0 ? +((totalRejected / baseQty) * 100).toFixed(2) : 0
      const reworkRate = baseQty > 0 ? +((totalRework / baseQty) * 100).toFixed(2) : 0
      const conformRate = baseQty > 0 ? +(((baseQty - totalRejected) / baseQty) * 100).toFixed(1) : 100

      return {
        ...op,
        stationsList: Array.from(op.stationCodes) as string[],
        totalRejected,
        totalRework,
        baseQty,
        good,
        rejectRate,
        reworkRate,
        conformRate,
      }
    }).sort((a: any, b: any) => b.rejectRate - a.rejectRate || a.worker_name.localeCompare(b.worker_name))
  }, [productionEntries, qualityEntries])

  const totals = useMemo(() => {
    const base = operatorQualityStats.reduce((s, o) => s + o.baseQty, 0)
    const rej = operatorQualityStats.reduce((s, o) => s + o.totalRejected, 0)
    const rew = operatorQualityStats.reduce((s, o) => s + o.totalRework, 0)
    return {
      base,
      rej,
      rew,
      rejectRate: base > 0 ? ((rej / base) * 100).toFixed(2) : '0.00',
      reworkRate: base > 0 ? ((rew / base) * 100).toFixed(2) : '0.00',
      conformRate: base > 0 ? (((base - rej) / base) * 100).toFixed(1) : '100.0',
    }
  }, [operatorQualityStats])

  const handleDeclare = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formWorkerId || !formStationId || !formDefectId) {
      toast.error('Sélectionnez un opérateur, un poste et un type de défaut')
      return
    }
    const st = stations.find(s => s.id === formStationId)
    const opType = st?.operation_type || st?.code || 'QUALITE'
    const conforming = Math.max(0, formInspected - formRejected - formRework)

    setSaving(true)
    try {
      await api.post('/quality', {
        entry_date: toDate,
        shift_id: formShiftId || null,
        hour_slot: formHour,
        station_id: formStationId,
        worker_id: formWorkerId,
        operation_type: opType,
        defect_type_id: formDefectId,
        inspected_quantity: formInspected,
        conforming_quantity: conforming,
        rejected_quantity: formRejected,
        rework_quantity: formRework,
        remarks: formRemarks || null,
      })
      toast.success('Rebut / Retouche enregistré pour l’opérateur')
      setFormRejected(0)
      setFormRework(0)
      setFormRemarks('')
      loadData()
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur lors de la déclaration')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page-wrapper space-y-5">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">🎯 Qualité par Opérateur</h1>
          <p className="page-subtitle">Rebuts, retouches &amp; conformité par opérateur</p>
        </div>
      </div>
      {/* Filters */}
      <div className="card" style={{ background: "linear-gradient(135deg,#f8fafc,#f1f5f9)" }}>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          <div>
            <label className="label">📅 Du</label>
            <input type="date" className="input font-semibold" value={fromDate} onChange={e => setFromDate(e.target.value)} />
          </div>
          <div>
            <label className="label">📅 Au</label>
            <input type="date" className="input font-semibold" value={toDate} onChange={e => setToDate(e.target.value)} />
          </div>
          <div>
            <label className="label">🕐 Équipe</label>
            <select className="input" value={shiftFilter} onChange={e => setShiftFilter(e.target.value)}>
              <option value="">Toutes les équipes</option>
              {shifts.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">🏭 Poste</label>
            <select className="input" value={stationFilter} onChange={e => setStationFilter(e.target.value)}>
              <option value="">Tous les postes</option>
              {stations.map(s => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="kpi-card border-l-4 border-l-blue-500">
          <span className="kpi-label text-blue-700">Volume Analysé</span>
          <span className="kpi-value">{totals.base} <span style={{fontSize:14}}>pcs</span></span>
          <span className="kpi-trend text-blue-600">{operatorQualityStats.length} opérateur(s)</span>
        </div>
        <div className="kpi-card border-l-4 border-l-red-500">
          <span className="kpi-label text-red-700">Taux de Rebut Global</span>
          <span className="kpi-value text-red-600">{totals.rejectRate}%</span>
          <span className="kpi-trend text-red-600">{totals.rej} pièces rebutées</span>
        </div>
        <div className="kpi-card border-l-4 border-l-amber-500">
          <span className="kpi-label text-amber-700">Taux de Retouche Global</span>
          <span className="kpi-value text-amber-700">{totals.reworkRate}%</span>
          <span className="kpi-trend text-amber-600">{totals.rew} pièces en retouche</span>
        </div>
        <div className="kpi-card border-l-4 border-l-emerald-500">
          <span className="kpi-label text-emerald-700">Conformité Globale</span>
          <span className="kpi-value text-emerald-700">{totals.conformRate}%</span>
          <span className="kpi-trend text-emerald-600">Qualité nette opérateurs</span>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">📊 Taux de Rebut & Retouche par Opérateur (%)</h3>
          <p className="text-xs text-slate-500 mb-3">Comparaison des taux de défauts (%) pour identifier les besoins d'accompagnement</p>
          {operatorQualityStats.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={operatorQualityStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="worker_name" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar yAxisId="left" dataKey="rejectRate" name="Taux Rebut %" fill="#ef4444" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="reworkRate" name="Taux Retouche %" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="conformRate" name="Conformité %" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée sur cette période</div>
          )}
        </div>

        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">📦 Volumes Rebuts vs Retouches par Opérateur</h3>
          <p className="text-xs text-slate-500 mb-3">Nombre exact de pièces rebutées et retouchées par opérateur</p>
          {operatorQualityStats.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={operatorQualityStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="worker_name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="totalRejected" name="Rebuts (pcs)" fill="#ef4444" radius={[4, 4, 0, 0]} />
                <Bar dataKey="totalRework" name="Retouches (pcs)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée sur cette période</div>
          )}
        </div>
      </div>

      {/* Main Content: Operator Quality Table + Quick Declaration Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Table */}
        <div className={`${canDeclare ? 'lg:col-span-8' : 'lg:col-span-12'} card p-0 overflow-hidden`}>
          <div className="p-4 border-b border-slate-100 flex justify-between items-center">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">📋 Détail Qualité par Opérateur</h3>
              <p className="text-xs text-slate-500">Rebuts, retouches et taux de conformité calculés pour chaque opérateur</p>
            </div>
            <span className="badge badge-blue">{operatorQualityStats.length} opérateur(s)</span>
          </div>

          {loading ? (
            <div className="p-10 text-center text-slate-400">Chargement...</div>
          ) : operatorQualityStats.length === 0 ? (
            <div className="p-10 text-center text-slate-400">Aucune donnée qualité pour cette période.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="table-th">Opérateur</th>
                    <th className="table-th">Postes</th>
                    <th className="table-th text-center">Produit / Insp.</th>
                    <th className="table-th text-center !text-red-600">Rebuts</th>
                    <th className="table-th text-center">Taux Rebut</th>
                    <th className="table-th text-center !text-amber-600">Retouches</th>
                    <th className="table-th text-center">Taux Retouche</th>
                    <th className="table-th text-center">Conformité</th>
                  </tr>
                </thead>
                <tbody>
                  {operatorQualityStats.map((op: any) => (
                    <tr key={op.worker_id} className="table-row">
                      <td className="table-td font-semibold text-slate-900">{op.worker_name}</td>
                      <td className="table-td">
                        <div className="flex flex-wrap gap-1">
                          {op.stationsList.map((sc: string) => (
                            <span key={sc} className="badge badge-gray text-[11px]">{sc}</span>
                          ))}
                        </div>
                      </td>
                      <td className="table-td text-center font-medium text-blue-700">{op.baseQty}</td>
                      <td className="table-td text-center font-bold text-red-600">{op.totalRejected}</td>
                      <td className="table-td text-center">
                        <span className={`badge ${op.rejectRate <= 2 ? 'badge-green' : op.rejectRate <= 5 ? 'badge-yellow' : 'badge-red'}`}>
                          {op.rejectRate}%
                        </span>
                      </td>
                      <td className="table-td text-center font-bold text-amber-600">{op.totalRework}</td>
                      <td className="table-td text-center">
                        <span className={`badge ${op.reworkRate <= 3 ? 'badge-green' : op.reworkRate <= 7 ? 'badge-yellow' : 'badge-red'}`}>
                          {op.reworkRate}%
                        </span>
                      </td>
                      <td className="table-td text-center">
                        <span className={`badge font-bold ${op.conformRate >= 95 ? 'badge-green' : op.conformRate >= 90 ? 'badge-yellow' : 'badge-red'}`}>
                          {op.conformRate}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Quick Declaration Form */}
        {canDeclare && (
          <div className="lg:col-span-4 card" style={{borderTop:"4px solid #2563eb"}}>
            <h3 className="font-bold text-slate-900 text-sm mb-1">🔍 Déclarer Rebut / Retouche Opérateur</h3>
            <p className="text-xs text-slate-500 mb-3">Enregistrement pour la date du {toDate}</p>
            <form onSubmit={handleDeclare} className="space-y-3">
              <div>
                <label className="label">Opérateur *</label>
                <select className="input font-medium" value={formWorkerId} onChange={e => setFormWorkerId(e.target.value)} required>
                  {workers.map(w => <option key={w.id} value={w.id}>{w.full_name} ({w.employee_id})</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">Poste *</label>
                  <select className="input" value={formStationId} onChange={e => setFormStationId(e.target.value)} required>
                    {stations.map(s => <option key={s.id} value={s.id}>{s.code}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Heure</label>
                  <select className="input" value={formHour} onChange={e => setFormHour(+e.target.value)}>
                    {Array.from({ length: 24 }, (_, i) => i + 1).map(h => (
                      <option key={h} value={h}>H{h}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Type de défaut *</label>
                <select className="input" value={formDefectId} onChange={e => setFormDefectId(e.target.value)} required>
                  {defectTypes.map(d => <option key={d.id} value={d.id}>{d.code} – {d.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="label">Inspectées</label>
                  <input type="number" min="0" className="input text-center" value={formInspected} onChange={e => setFormInspected(+e.target.value)} />
                </div>
                <div>
                  <label className="label text-red-700">Rebuts</label>
                  <input type="number" min="0" className="input text-center border-red-300 text-red-700 font-bold" value={formRejected} onChange={e => setFormRejected(+e.target.value)} />
                </div>
                <div>
                  <label className="label text-amber-700">Retouches</label>
                  <input type="number" min="0" className="input text-center border-amber-300 text-amber-700 font-bold" value={formRework} onChange={e => setFormRework(+e.target.value)} />
                </div>
              </div>
              <div>
                <label className="label">Remarques</label>
                <input className="input" placeholder="Détail optionnel..." value={formRemarks} onChange={e => setFormRemarks(e.target.value)} />
              </div>
              <button type="submit" className="btn-primary w-full" disabled={saving}>
                {saving ? 'Enregistrement...' : 'Enregistrer Rebut / Retouche'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  )
}
