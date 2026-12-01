import { useState, useEffect } from 'react'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { format } from 'date-fns'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  ComposedChart, Line, ReferenceLine, Cell
} from 'recharts'

export default function ChefAtelierView() {
  const [fromDate, setFromDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [toDate, setToDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [shiftFilter, setShiftFilter] = useState('')
  const [stationFilter, setStationFilter] = useState('')
  const [workerFilter, setWorkerFilter] = useState('')
  const [loading, setLoading] = useState(true)

  const [productionEntries, setProductionEntries] = useState<any[]>([])
  const [qualityEntries, setQualityEntries] = useState<any[]>([])
  const [paretoData, setParetoData] = useState<any[]>([])
  const [shifts, setShifts] = useState<any[]>([])
  const [stations, setStations] = useState<any[]>([])
  const [workers, setWorkers] = useState<any[]>([])
  const [appConfig, setAppConfig] = useState<Record<string, string>>({})

  const loadData = () => {
    setLoading(true)
    const pProd = new URLSearchParams({ from: fromDate, to: toDate })
    if (shiftFilter) pProd.append('shift_id', shiftFilter)
    if (stationFilter) pProd.append('station_id', stationFilter)
    if (workerFilter) pProd.append('worker_id', workerFilter)

    const pQual = new URLSearchParams({ from: fromDate, to: toDate })
    if (shiftFilter) pQual.append('shift_id', shiftFilter)
    if (stationFilter) pQual.append('station_id', stationFilter)
    if (workerFilter) pQual.append('worker_id', workerFilter)

    Promise.all([
      api.get(`/production?${pProd}`),
      api.get(`/quality?${pQual}`),
      api.get(`/quality/pareto?${pQual}`),
      api.get('/shifts'),
      api.get('/stations'),
      api.get('/workers'),
      api.get('/config')
    ]).then(([prodRes, qualRes, paretoRes, shRes, stRes, wRes, cfgRes]) => {
      setProductionEntries(prodRes.data)
      setQualityEntries(qualRes.data)
      setParetoData(paretoRes.data)
      setShifts(shRes.data)
      setStations(stRes.data.filter((s: any) => s.active && s.code !== 'DIST' && s.operation_type !== 'LOGISTIQUE'))
      setWorkers(wRes.data.filter((w: any) => w.active))
      setAppConfig(cfgRes.data || {})
      setLoading(false)
    }).catch(() => setLoading(false))
  }

  useEffect(() => {
    loadData()
  }, [fromDate, toDate, shiftFilter, stationFilter, workerFilter])

  // Flow tracking across all configured stations in chronological sequence
  const stationFlows = stations.map((st, i) => {
    const entries = productionEntries.filter(e => e.station_id === st.id)
    const prod = entries.reduce((s, r) => s + (r.produced_quantity || 0), 0)
    const good = entries.reduce((s, r) => s + (r.good_quantity || 0), 0)
    const rej = entries.reduce((s, r) => s + (r.rejected_quantity || 0), 0)
    const rework = entries.reduce((s, r) => s + (r.rework_quantity || 0), 0)
    const downtime = entries.reduce((s, r) => s + (r.downtime_minutes || 0), 0)
    const planned = entries.reduce((s, r) => s + (r.planned_quantity || st.hourly_target || 0), 0)
    const hours = entries.length
    const cadence = hours > 0 ? +(good / hours).toFixed(1) : 0
    const rate = prod > 0 ? +(good / prod * 100).toFixed(1) : 100
    const attainment = planned > 0 ? +(prod / planned * 100).toFixed(1) : 0
    const opScore = planned > 0
      ? +(0.5 * Math.min(100, attainment) + 0.5 * rate).toFixed(1)
      : rate
    return { ...st, stepIndex: i + 1, hours, prod, good, rej, rework, downtime, planned, cadence, rate, attainment, opScore }
  })

  // Per-Operator Overall Performance Aggregation
  const operatorMap: Record<string, any> = {}
  const opMatrixMap: Record<string, any> = {}
  productionEntries.forEach(e => {
    const wId = e.worker_id || 'unknown'
    const wName = e.worker_name || 'Inconnu'
    const st = stations.find(s => s.id === e.station_id)
    const stCode = e.station_code || st?.code || '—'
    const plannedQty = e.planned_quantity || st?.hourly_target || 0

    if (!operatorMap[wId]) {
      operatorMap[wId] = {
        worker_id: wId, worker_name: wName, stationCodes: new Set<string>(),
        hours: 0, produced: 0, good: 0, rejected: 0, rework: 0, planned: 0, downtime: 0
      }
    }
    const op = operatorMap[wId]
    op.stationCodes.add(stCode)
    op.hours += 1
    op.produced += e.produced_quantity || 0
    op.good += e.good_quantity || 0
    op.rejected += e.rejected_quantity || 0
    op.rework += e.rework_quantity || 0
    op.planned += plannedQty
    op.downtime += e.downtime_minutes || 0

    const mKey = `${wId}__${e.station_id}`
    if (!opMatrixMap[mKey]) {
      opMatrixMap[mKey] = {
        worker_id: wId, worker_name: wName, station_id: e.station_id,
        station_code: stCode, station_name: st?.name || stCode,
        hours: 0, produced: 0, good: 0, rejected: 0, rework: 0, planned: 0, downtime: 0
      }
    }
    const mx = opMatrixMap[mKey]
    mx.hours += 1
    mx.produced += e.produced_quantity || 0
    mx.good += e.good_quantity || 0
    mx.rejected += e.rejected_quantity || 0
    mx.rework += e.rework_quantity || 0
    mx.planned += plannedQty
    mx.downtime += e.downtime_minutes || 0
  })

  const operatorStats = Object.values(operatorMap).map((o: any) => {
    const cadence = o.hours > 0 ? +(o.good / o.hours).toFixed(1) : 0
    const qualityRate = o.produced > 0 ? +(o.good / o.produced * 100).toFixed(1) : 100
    const attainment = o.planned > 0 ? +(o.produced / o.planned * 100).toFixed(1) : null
    const score = attainment !== null
      ? +(0.5 * Math.min(100, attainment) + 0.5 * qualityRate).toFixed(1)
      : qualityRate
    return {
      ...o,
      stationsList: Array.from(o.stationCodes) as string[],
      cadence,
      qualityRate,
      attainment: attainment ?? 0,
      hasPlanned: attainment !== null,
      score,
    }
  }).sort((a: any, b: any) => b.score - a.score)

  const operatorOperationMatrix = Object.values(opMatrixMap).map((m: any) => {
    const cadence = m.hours > 0 ? +(m.good / m.hours).toFixed(1) : 0
    const qualityRate = m.produced > 0 ? +(m.good / m.produced * 100).toFixed(1) : 100
    const attainment = m.planned > 0 ? +(m.produced / m.planned * 100).toFixed(1) : null
    const score = attainment !== null
      ? +(0.5 * Math.min(100, attainment) + 0.5 * qualityRate).toFixed(1)
      : qualityRate
    return { ...m, cadence, qualityRate, attainment, score }
  }).sort((a: any, b: any) => a.worker_name.localeCompare(b.worker_name) || a.station_code.localeCompare(b.station_code))

  // Sequential workshop flow OP1 -> OP2 -> ... -> OP8 -> OP9 (excluding DIST logistics & RET_* rework)
  const sequentialStations = stationFlows.filter(
    s => s.code !== 'DIST' && s.operation_type !== 'LOGISTIQUE' && !s.code.startsWith('RET_')
  )
  const flowForWip = sequentialStations.length >= 2 ? sequentialStations : stationFlows

  // Inter-step WIP calculation: WIP(i -> i+1) = max(0, Bonnes(Etape i) - Produit(Etape i+1))
  const wipSteps = flowForWip.slice(0, -1).map((curr, idx) => {
    const next = flowForWip[idx + 1]
    const wip = Math.max(0, curr.good - next.prod)
    const deficit = Math.max(0, next.prod - curr.good)
    return {
      pair: `${curr.code} → ${next.code}`,
      fromCode: curr.code,
      toCode: next.code,
      fromGood: curr.good,
      toProd: next.prod,
      wip,
      deficit,
    }
  })

  const totalWIP = wipSteps.reduce((s, w) => s + w.wip, 0)

  // Hourly aggregation for hourly cadence chart
  const hourlyMap: Record<number, { hour: string; slot: number; produit: number; bonnes: number; rebuts: number; objectif: number }> = {}
  productionEntries.forEach(e => {
    const h = e.hour_slot
    if (!hourlyMap[h]) {
      hourlyMap[h] = { hour: `H${h}`, slot: h, produit: 0, bonnes: 0, rebuts: 0, objectif: 0 }
    }
    hourlyMap[h].produit += e.produced_quantity || 0
    hourlyMap[h].bonnes += e.good_quantity || 0
    hourlyMap[h].rebuts += e.rejected_quantity || 0
    hourlyMap[h].objectif += e.planned_quantity || 0
  })
  const hourlyChartData = Object.values(hourlyMap).sort((a, b) => a.slot - b.slot)

  // Overall totals
  const totalProduced = productionEntries.reduce((s, r) => s + (r.produced_quantity || 0), 0)
  const totalGood = productionEntries.reduce((s, r) => s + (r.good_quantity || 0), 0)
  const totalRejected = productionEntries.reduce((s, r) => s + (r.rejected_quantity || 0), 0)
  const totalPlanned = productionEntries.reduce((s, r) => s + (r.planned_quantity || 0), 0)
  const totalDowntime = productionEntries.reduce((s, r) => s + (r.downtime_minutes || 0), 0)
  const globalQualityRate = totalProduced > 0 ? (totalGood / totalProduced) * 100 : 0
  const planningAttainment = totalPlanned > 0 ? (totalProduced / totalPlanned) * 100 : null

  // Calculate total uninterrupted production time from configured shifts (minus declared downtime)
  const getShiftSeconds = (sh: any) => {
    if (!sh?.start_time || !sh?.end_time) return 0
    const [shH, shM] = sh.start_time.split(':').map(Number)
    const [ehH, ehM] = sh.end_time.split(':').map(Number)
    let mins = (ehH * 60 + ehM) - (shH * 60 + shM)
    if (mins <= 0) mins += 24 * 60
    return mins * 60
  }
  const activeShifts = shiftFilter
    ? shifts.filter(s => s.id === shiftFilter)
    : shifts.filter(s => s.active !== 0)
  const totalShiftSeconds = activeShifts.reduce((sum, sh) => sum + getShiftSeconds(sh), 0)
  const netProductionSeconds = Math.max(0, totalShiftSeconds - totalDowntime * 60)

  // Takt Time per operation: Temps net de production sans interruption (s) / Objectif journalier de l'opération (pcs)
  const configuredTakts = stations
    .map(s => {
      if (netProductionSeconds > 0 && s.daily_target > 0) {
        return netProductionSeconds / s.daily_target
      }
      if (s.takt_time_seconds > 0) return s.takt_time_seconds
      if (s.hourly_target > 0) return 3600 / s.hourly_target
      return 0
    })
    .filter(t => t > 0)
  const avgTaktTime = configuredTakts.length > 0
    ? configuredTakts.reduce((a, b) => a + b, 0) / configuredTakts.length
    : null

  // Cadence Gap per Operation (pcs/h): Cadence réelle - Objectif horaire
  const stationCadenceData = stationFlows
    .filter(s => s.hours > 0 || s.hourly_target > 0)
    .map(s => {
      const actualRate = s.hours > 0 ? +(s.prod / s.hours).toFixed(1) : 0
      const targetRate = s.hours > 0 && s.planned > 0
        ? +(s.planned / s.hours).toFixed(1)
        : (s.hourly_target || 0)
      const gap = +(actualRate - targetRate).toFixed(1)
      const gapPct = targetRate > 0 ? +((gap / targetRate) * 100).toFixed(1) : 0
      return {
        code: s.code,
        name: s.name,
        actualRate,
        targetRate,
        gap,
        gapPct,
      }
    })

  // Cadence Gap per Operator (pcs/h): Cadence réelle opérateur - Cadence cible
  const operatorCadenceData = operatorStats
    .filter(o => o.hours > 0)
    .map(o => {
      const actualRate = +(o.produced / o.hours).toFixed(1)
      const targetRate = o.planned > 0 ? +(o.planned / o.hours).toFixed(1) : 0
      const gap = +(actualRate - targetRate).toFixed(1)
      const gapPct = targetRate > 0 ? +((gap / targetRate) * 100).toFixed(1) : 0
      return {
        worker_name: o.worker_name,
        stations: o.stationsList.join(', '),
        actualRate,
        targetRate,
        gap,
        gapPct,
      }
    })
    .sort((a, b) => a.gap - b.gap)

  // Yamazumi Chart Data (Cycle Time breakdown in sec/piece vs Takt Time)
  const yamazumiData = stationFlows
    .filter(s => s.prod > 0)
    .map(s => {
      const totalSec = s.hours * 3600
      const downSec = s.downtime * 60
      const runSec = Math.max(0, totalSec - downSec)
      const vaRatio = s.prod > 0 ? s.good / s.prod : 1
      const nvaRatio = Math.max(0, 1 - vaRatio)
      const vaSec = +((runSec * vaRatio) / s.prod).toFixed(1)
      const nvaSec = +((runSec * nvaRatio) / s.prod).toFixed(1)
      const lossSec = +(downSec / s.prod).toFixed(1)
      const totalCycleSec = +(vaSec + nvaSec + lossSec).toFixed(1)
      const stationTakt = (netProductionSeconds > 0 && s.daily_target > 0)
        ? +(netProductionSeconds / s.daily_target).toFixed(1)
        : (s.takt_time_seconds > 0 ? s.takt_time_seconds : (s.hourly_target > 0 ? +(3600 / s.hourly_target).toFixed(1) : 0))
      const refTakt = avgTaktTime ?? (stationTakt || 0)
      const isBottleneck = refTakt > 0 && totalCycleSec > refTakt
      return {
        code: s.code,
        name: s.name,
        vaSec,
        nvaSec,
        lossSec,
        totalCycleSec,
        stationTakt,
        isBottleneck,
      }
    })

  const yamazumiBottleneck = yamazumiData.length > 0
    ? [...yamazumiData].sort((a, b) => b.totalCycleSec - a.totalCycleSec)[0]
    : null

  // Dynamic bottleneck detection across the sequential operations
  const firstStation = flowForWip[0]
  const lastStation = flowForWip[flowForWip.length - 1]
  let bottleneck = 'Ligne équilibrée'
  let bottleneckColor = 'badge-green'
  if (firstStation && lastStation && flowForWip.length > 1 && firstStation.good > 0 && lastStation.prod > 0) {
    if (firstStation.good > lastStation.prod * 1.25) {
      bottleneck = `Accumulation d'en-cours avant ${lastStation.code}`
      bottleneckColor = 'badge-red'
    } else if (lastStation.prod > firstStation.good) {
      bottleneck = `Sous-cadence amont sur ${firstStation.code}`
      bottleneckColor = 'badge-yellow'
    }
  }

  // Validate all pending entries
  const handleValidateAll = async () => {
    const drafts = productionEntries.filter(e => e.status === 'draft')
    if (drafts.length === 0) {
      toast.success('Toutes les saisies sont déjà validées')
      return
    }
    try {
      for (const d of drafts) {
        await api.post(`/production/${d.id}/validate`, { status: 'validated' })
      }
      toast.success(`${drafts.length} saisie(s) validée(s) avec succès`)
      loadData()
    } catch {
      toast.error('Erreur lors de la validation')
    }
  }

  return (
    <div className="page-wrapper space-y-5">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">📊 Cockpit Responsable d'Atelier</h1>
          <p className="page-subtitle">Supervision temps réel · KPI · Flux WIP · Performance opérateurs</p>
        </div>
        <div className="flex gap-2">
        </div>
      </div>

      {/* Filters Bar */}
      <div className="card" style={{ background: "linear-gradient(135deg,#f8fafc,#f1f5f9)" }}>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
          <div>
            <label className="label">📅 Du</label>
            <input type="date" className="input font-semibold" value={fromDate} onChange={e => setFromDate(e.target.value)} />
          </div>
          <div>
            <label className="label">📅 Au</label>
            <input type="date" className="input font-semibold" value={toDate} onChange={e => setToDate(e.target.value)} />
          </div>
          <div>
            <label className="label">🕐 Équipe (Shift)</label>
            <select className="input font-medium" value={shiftFilter} onChange={e => setShiftFilter(e.target.value)}>
              <option value="">Toutes les équipes</option>
              {shifts.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">🏭 Poste / Opération</label>
            <select className="input font-medium" value={stationFilter} onChange={e => setStationFilter(e.target.value)}>
              <option value="">Tous les postes (Atelier complet)</option>
              {stations.map(s => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">👷 Opérateur</label>
            <select className="input font-medium" value={workerFilter} onChange={e => setWorkerFilter(e.target.value)}>
              <option value="">Tous les opérateurs</option>
              {workers.map(w => <option key={w.id} value={w.id}>{w.full_name}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Sequential Production Line Flow (Ordre chronologique des opérations OP1 -> OP2 -> ... -> OP9) */}
      <div className="card border-slate-200">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-4">
          <div>
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <span>🏭</span>
              <span>Progression de la Ligne de Fabrication (Gamme Opératoire)</span>
            </h3>
            <p className="text-xs text-slate-500">Flux séquentiel des pièces produites et rendements étape par étape (OP1, OP2, OP3...)</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="badge badge-blue font-semibold">{stationFlows.length} opération{stationFlows.length > 1 ? 's' : ''} ordonnée{stationFlows.length > 1 ? 's' : ''}</span>
            <span className={`badge ${bottleneckColor} font-semibold`}>{bottleneck}</span>
            <span className="badge badge-yellow font-semibold">WIP Total : {totalWIP} pcs</span>
          </div>
        </div>

        {stationFlows.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-sm">Aucun poste configuré pour cette ligne.</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            {stationFlows.map(st => (
              <div key={st.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:shadow-md transition-all">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-black text-blue-900 text-base">{st.code}</span>
                  <span className="text-[11px] font-bold text-slate-500 bg-slate-200/70 px-1.5 py-0.5 rounded">Étape {st.stepIndex}</span>
                </div>
                <div className="font-semibold text-slate-800 text-xs truncate mb-2.5" title={st.name}>
                  {st.name}
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Produit :</span>
                    <span className="font-bold text-slate-900">{st.prod} <span className="font-normal text-[11px] text-slate-400">pcs</span></span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Bonnes :</span>
                    <span className="font-bold text-green-700">{st.good} pcs</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Rebuts :</span>
                    <span className="font-bold text-red-600">{st.rej} pcs</span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-slate-200/80">
                    <span className="text-slate-500">Conformité :</span>
                    <span className="font-bold text-blue-700">{st.rate.toFixed(1)}%</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        {/* Detailed Inter-Step WIP Breakdown */}
        {wipSteps.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <div>
                <h4 className="text-sm font-bold text-purple-950">📦 Détail des Encours (WIP) Inter-Étapes</h4>
                <p className="text-xs text-slate-500">Formule : WIP = Pièces Bonnes (Étape N) − Pièces Produites (Étape N+1)</p>
              </div>
              <div className="text-xs font-semibold text-purple-800 bg-purple-50 border border-purple-200 px-3 py-1 rounded-lg">
                Total en attente sur la ligne : <strong>{totalWIP} pièces</strong>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {wipSteps.map((w, i) => (
                <div key={i} className="p-3 rounded-lg border border-purple-200 bg-purple-50/40 text-xs">
                  <div className="flex justify-between items-center font-bold text-purple-900 mb-1">
                    <span>{w.pair}</span>
                    <span className={`px-2 py-0.5 rounded-full ${w.wip > 0 ? 'bg-purple-200 text-purple-950' : 'bg-gray-200 text-slate-700'}`}>
                      {w.wip} pcs en cours
                    </span>
                  </div>
                  <div className="text-gray-600 flex justify-between">
                    <span>Sortie {w.fromCode} : <strong>{w.fromGood}</strong></span>
                    <span>Entrée {w.toCode} : <strong>{w.toProd}</strong></span>
                  </div>
                  {w.deficit > 0 && (
                    <div className="text-amber-700 font-semibold mt-1">⚠️ Déficit amont : -{w.deficit} pcs</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* The 5 Checked Industrial Performance Pillars (MES / Lean Manufacturing) - 100% Dynamic */}
      <div className="card border-slate-200 bg-white">
        <div className="flex justify-between items-center mb-3">
          <div className="flex items-center gap-2">
            <span className="text-xl">🎯</span>
            <h3 className="font-bold text-slate-900 text-base">Piliers de Performance Industrielle Retenus</h3>
            <span className="badge badge-blue text-xs font-semibold">Grille d'Évaluation MES</span>
          </div>
          <span className="text-xs text-slate-400">{appConfig.product_name || 'Atelier configuré'}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {/* 1. Workforce Efficiency [X] */}
          <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/40 flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-xs font-bold text-blue-900">1. Workforce Efficiency</span>
                <span className="text-xs bg-blue-600 text-white font-bold px-1.5 py-0.2 rounded">✓</span>
              </div>
              <div className="text-xl font-extrabold text-blue-950">
                {productionEntries.length > 0 ? (totalGood / productionEntries.length).toFixed(0) : '0'} <span className="text-xs font-medium text-blue-700">bon/h</span>
              </div>
            </div>
            <div className="text-xs text-blue-700 mt-2 pt-1 border-t border-blue-200/60 flex justify-between">
              <span>Efficience nette</span>
              <span className="font-semibold">{totalProduced > 0 ? ((totalGood / totalProduced) * 100).toFixed(1) : '0.0'}%</span>
            </div>
          </div>

          {/* 2. Planning & Scheduling Effectiveness [X] */}
          <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/40 flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-xs font-bold text-indigo-900">2. Planning Effectiveness</span>
                <span className="text-xs bg-indigo-600 text-white font-bold px-1.5 py-0.2 rounded">✓</span>
              </div>
              <div className="text-xl font-extrabold text-indigo-950">
                {planningAttainment !== null ? `${planningAttainment.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div className="text-xs text-indigo-700 mt-2 pt-1 border-t border-indigo-200/60 flex justify-between">
              <span>Réalisé / Prévu</span>
              <span className="font-semibold">{totalProduced} / {totalPlanned}</span>
            </div>
          </div>

          {/* 3. Time to Delivery [X] */}
          <div className="p-3 rounded-xl border border-purple-200 bg-purple-50/40 flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-xs font-bold text-purple-900">3. Time to Delivery</span>
                <span className="text-xs bg-purple-600 text-white font-bold px-1.5 py-0.2 rounded">✓</span>
              </div>
              <div className="text-xl font-extrabold text-purple-950">
                {avgTaktTime !== null ? <>{avgTaktTime.toFixed(1)}s <span className="text-xs font-normal text-purple-700">takt</span></> : '—'}
              </div>
            </div>
            <div className="text-xs text-purple-700 mt-2 pt-1 border-t border-purple-200/60 flex justify-between">
              <span>Encours WIP</span>
              <span className="font-semibold">{totalWIP} en attente</span>
            </div>
          </div>

          {/* 4. Product Quality [X] */}
          <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-xs font-bold text-emerald-900">4. Product Quality</span>
                <span className="text-xs bg-emerald-600 text-white font-bold px-1.5 py-0.2 rounded">✓</span>
              </div>
              <div className="text-xl font-extrabold text-emerald-950">
                {totalProduced > 0 ? `${globalQualityRate.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div className="text-xs text-emerald-700 mt-2 pt-1 border-t border-emerald-200/60 flex justify-between">
              <span>First Pass Yield</span>
              <span className="font-semibold text-emerald-800">{totalRejected} rebuts</span>
            </div>
          </div>

          {/* 5. Safety [X] */}
          <div className="p-3 rounded-xl border border-rose-200 bg-rose-50/40 flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-xs font-bold text-rose-900">5. Safety (Sécurité)</span>
                <span className="text-xs bg-rose-600 text-white font-bold px-1.5 py-0.2 rounded">✓</span>
              </div>
              <div className="text-xl font-extrabold text-rose-950">
                {appConfig.safety_days !== undefined && appConfig.safety_days !== '' ? <>{appConfig.safety_days} <span className="text-xs font-normal text-rose-700">jours</span></> : '—'}
              </div>
            </div>
            <div className="text-xs text-rose-700 mt-2 pt-1 border-t border-rose-200/60 flex justify-between">
              <span>Arrêts déclarés</span>
              <span className="font-semibold text-rose-800">{totalDowntime} min</span>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Analytical Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Production & Quality by Operation */}
        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">📊 Production & Conformité par Étape</h3>
          <p className="text-xs text-slate-500 mb-3">Comparaison des volumes produits, pièces bonnes et rebuts sur chaque poste</p>
          {stationFlows.some(s => s.prod > 0) ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={stationFlows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="prod" name="Produit" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="good" name="Bonnes" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="rej" name="Rebuts" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée de production sur cette journée</div>
          )}
        </div>

        {/* Chart 2: Hourly Cadence vs Target */}
        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">⏱️ Cadence Horaire vs Objectif</h3>
          <p className="text-xs text-slate-500 mb-3">Suivi heure par heure des quantités produites par rapport au prévu</p>
          {hourlyChartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={hourlyChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="hour" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="produit" name="Produit" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Line type="monotone" dataKey="objectif" name="Objectif" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-slate-400 text-sm">Aucune saisie horaire enregistrée</div>
          )}
        </div>

        {/* Chart 3: Inter-Step WIP & Flow Balance */}
        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">📦 Évolution des Encours (WIP) Inter-Étapes</h3>
          <p className="text-xs text-slate-500 mb-3">Volume de pièces en attente entre chaque paire d'opérations consécutives</p>
          {wipSteps.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={wipSteps}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="pair" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="fromGood" name="Sortie Amont" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="toProd" name="Entrée Aval" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="wip" name="Encours (WIP)" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-slate-400 text-sm">Configurez au moins 2 étapes de production pour visualiser le WIP</div>
          )}
        </div>

        {/* Chart 4: Quality Defects Pareto (80/20) */}
        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">🔍 Pareto des Défauts Qualité (80/20)</h3>
          <p className="text-xs text-slate-500 mb-3">Classement des défauts déclarés par les postes qualité et courbe cumulée</p>
          {paretoData.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={paretoData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="defect_name" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar yAxisId="left" dataKey="total_rejected" name="Rejetés" fill="#ef4444" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="total_rework" name="Retouchés" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="cumulative_pct" name="Cumul %" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} />
                <ReferenceLine yAxisId="right" y={80} stroke="#6366f1" strokeDasharray="5 5" />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-slate-400 text-sm">Aucun défaut qualité déclaré sur cette période</div>
          )}
        </div>

        {/* Chart 5: Performance par Opérateur */}
        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">👷 Performance par Opérateur</h3>
          <p className="text-xs text-slate-500 mb-3">Volumes bons/rebuts, taux de qualité et score d'atteinte objectif par opérateur</p>
          {operatorStats.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={operatorStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="worker_name" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 120]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar yAxisId="left" dataKey="good" name="Pièces bonnes" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="rejected" name="Rebuts" fill="#ef4444" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="qualityRate" name="Qualité %" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} />
                <Line yAxisId="right" type="monotone" dataKey="score" name="Score Global %" stroke="#8b5cf6" strokeWidth={2.5} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée opérateur sur cette période</div>
          )}
        </div>

        {/* Chart 6: Évaluation Globale par Opération */}
        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">🏭 Évaluation Globale par Opération (Zone de Fabrication)</h3>
          <p className="text-xs text-slate-500 mb-3">Atteinte objectif (%), conformité (%) et score global par opération</p>
          {stationFlows.some(s => s.prod > 0) ? (
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={stationFlows.filter(s => s.prod > 0 || s.planned > 0)}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 120]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="attainment" name="Atteinte Obj %" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="rate" name="Conformité %" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Line type="monotone" dataKey="opScore" name="Score Opération %" stroke="#a855f7" strokeWidth={2.5} dot={{ r: 3 }} />
                <ReferenceLine y={90} stroke="#16a34a" strokeDasharray="5 5" label={{ value: 'Cible 90%', position: 'right', fontSize: 10, fill: '#16a34a' }} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-slate-400 text-sm">Aucune opération active sur cette période</div>
          )}
        </div>

        {/* Chart 7: Écart de Cadence par Opération */}
        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">⚡ Écart de Cadence par Opération (pcs/h)</h3>
          <p className="text-xs text-slate-500 mb-3">Différence entre cadence réelle et objectif horaire par poste (vert = avance, rouge = retard)</p>
          {stationCadenceData.some(s => s.actualRate > 0) ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={stationCadenceData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={v => `${v > 0 ? '+' : ''}${v}`} tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(value: any, _name: any, props: any) => [
                    `${value > 0 ? '+' : ''}${value} pcs/h (${props.payload.gapPct > 0 ? '+' : ''}${props.payload.gapPct}%) | Réel: ${props.payload.actualRate} vs Cible: ${props.payload.targetRate}`,
                    'Écart Cadence'
                  ]}
                />
                <ReferenceLine y={0} stroke="#475569" strokeWidth={1.5} />
                <Bar dataKey="gap" name="Écart (pcs/h)" radius={[4, 4, 0, 0]}>
                  {stationCadenceData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.gap >= 0 ? '#10b981' : '#ef4444'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée de cadence opération sur cette période</div>
          )}
        </div>

        {/* Chart 8: Écart de Cadence par Opérateur */}
        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">👷 Écart de Cadence par Opérateur (pcs/h)</h3>
          <p className="text-xs text-slate-500 mb-3">Écart entre la cadence réelle de chaque opérateur et la cadence cible des postes occupés</p>
          {operatorCadenceData.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={operatorCadenceData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="worker_name" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={v => `${v > 0 ? '+' : ''}${v}`} tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(value: any, _name: any, props: any) => [
                    `${value > 0 ? '+' : ''}${value} pcs/h (${props.payload.gapPct > 0 ? '+' : ''}${props.payload.gapPct}%) | Réel: ${props.payload.actualRate} vs Cible: ${props.payload.targetRate}`,
                    'Écart Opérateur'
                  ]}
                />
                <ReferenceLine y={0} stroke="#475569" strokeWidth={1.5} />
                <Bar dataKey="gap" name="Écart (pcs/h)" radius={[4, 4, 0, 0]}>
                  {operatorCadenceData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.gap >= 0 ? '#10b981' : '#ef4444'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée de cadence opérateur sur cette période</div>
          )}
        </div>

        {/* Chart 9 (Full Width): Diagramme de Yamazumi — Détection des Postes Goulots */}
        <div className="card lg:col-span-2">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-bold text-slate-900 text-sm mb-1">📊 Diagramme de Yamazumi — Équilibrage &amp; Détection des Goulots</h3>
              <p className="text-xs text-slate-500">
                Temps de cycle unitaire par poste (s/pièce) décomposé en Valeur Ajoutée, Non-Qualité et Arrêts, comparé au Takt Time
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {avgTaktTime !== null && (
                <span className="badge badge-blue">⏱ Takt Time : {avgTaktTime.toFixed(1)} s/pcs</span>
              )}
              {yamazumiBottleneck && (
                <span className={`badge ${yamazumiBottleneck.isBottleneck ? 'badge-red' : 'badge-green'}`}>
                  {yamazumiBottleneck.isBottleneck ? '🚨 Goulot détecté' : '🏁 Poste le plus chargé'} : {yamazumiBottleneck.code} ({yamazumiBottleneck.totalCycleSec}s)
                </span>
              )}
            </div>
          </div>
          {yamazumiData.length > 0 ? (
            <ResponsiveContainer width="100%" height={290}>
              <ComposedChart data={yamazumiData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={v => `${v}s`} tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(value: any, name: any) => [`${value} s/pcs`, name]}
                />
                <Legend />
                <Bar dataKey="vaSec" stackId="yamazumi" name="Temps productif VA (s)" fill="#10b981" />
                <Bar dataKey="nvaSec" stackId="yamazumi" name="Perte Non-Qualité (s)" fill="#f59e0b" />
                <Bar dataKey="lossSec" stackId="yamazumi" name="Temps d'Arrêt (s)" fill="#ef4444" radius={[4, 4, 0, 0]} />
                {avgTaktTime !== null && (
                  <ReferenceLine
                    y={+avgTaktTime.toFixed(1)}
                    stroke="#dc2626"
                    strokeDasharray="6 4"
                    strokeWidth={2}
                    label={{ value: `Takt Time (${avgTaktTime.toFixed(1)}s)`, position: 'top', fontSize: 11, fill: '#dc2626', fontWeight: 700 }}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-slate-400 text-sm">Aucune production enregistrée pour tracer le diagramme de Yamazumi</div>
          )}
        </div>
      </div>

      {/* Operator & Operation Evaluation Section */}
      <div className="space-y-6">
        {/* Global Manufacturing Area Evaluation Banner */}
        <div className="card border-indigo-200 bg-gradient-to-r from-indigo-50/60 to-blue-50/40">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-indigo-950 text-base flex items-center gap-2">
                <span>🏆</span>
                <span>Évaluation Globale de la Zone de Fabrication</span>
              </h3>
              <p className="text-xs text-indigo-700">Synthèse consolidée sur la période {fromDate === toDate ? fromDate : `${fromDate} → ${toDate}`}</p>
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              <div className="bg-white px-3 py-2 rounded-lg border border-indigo-200">
                <span className="text-slate-500 block">Opérateurs actifs</span>
                <strong className="text-base text-indigo-900">{operatorStats.length}</strong>
              </div>
              <div className="bg-white px-3 py-2 rounded-lg border border-indigo-200">
                <span className="text-slate-500 block">Opérations actives</span>
                <strong className="text-base text-indigo-900">{stationFlows.filter(s => s.prod > 0).length} / {stationFlows.length}</strong>
              </div>
              <div className="bg-white px-3 py-2 rounded-lg border border-indigo-200">
                <span className="text-slate-500 block">Cadence Atelier</span>
                <strong className="text-base text-blue-700">{productionEntries.length > 0 ? (totalGood / productionEntries.length).toFixed(1) : '0'} bon/h</strong>
              </div>
              <div className="bg-white px-3 py-2 rounded-lg border border-indigo-200">
                <span className="text-slate-500 block">Score Global Atelier</span>
                {(() => {
                  const areaScore = planningAttainment !== null
                    ? +(0.5 * Math.min(100, planningAttainment) + 0.5 * globalQualityRate).toFixed(1)
                    : +globalQualityRate.toFixed(1)
                  const cls = areaScore >= 90 ? 'text-green-700' : areaScore >= 75 ? 'text-amber-600' : 'text-red-600'
                  return <strong className={`text-base ${cls}`}>{productionEntries.length > 0 ? `${areaScore}%` : '—'}</strong>
                })()}
              </div>
            </div>
          </div>
        </div>

        {/* Table 1: Performance par Opérateur (Global) */}
        <div className="table-wrapper">
          <div className="p-4 border-b border-slate-100 flex justify-between items-center">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">👷 Évaluation Individuelle des Opérateurs</h3>
              <p className="text-xs text-slate-500">Performance consolidée de chaque opérateur sur l'ensemble des opérations réalisées</p>
            </div>
            <span className="badge badge-blue">{operatorStats.length} opérateur(s)</span>
          </div>
          {operatorStats.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-sm">Aucune donnée opérateur pour cette période.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="table-th">Opérateur</th>
                    <th className="table-th">Opérations</th>
                    <th className="table-th text-center">Heures</th>
                    <th className="table-th text-center">Produit</th>
                    <th className="table-th text-center text-green-700">Bon</th>
                    <th className="table-th text-center !text-red-600">Rebut</th>
                    <th className="table-th text-center">Cadence (bon/h)</th>
                    <th className="table-th text-center">Qualité</th>
                    <th className="table-th text-center">Atteinte Obj.</th>
                    <th className="table-th text-center">Score Global</th>
                  </tr>
                </thead>
                <tbody>
                  {operatorStats.map((op: any) => (
                    <tr key={op.worker_id} className="table-row">
                      <td className="table-td font-semibold text-slate-900">{op.worker_name}</td>
                      <td className="table-td">
                        <div className="flex flex-wrap gap-1">
                          {op.stationsList.map((sc: string) => (
                            <span key={sc} className="badge badge-gray text-[11px]">{sc}</span>
                          ))}
                        </div>
                      </td>
                      <td className="table-td text-center">{op.hours}h</td>
                      <td className="table-td text-center font-medium text-blue-700">{op.produced}</td>
                      <td className="table-td text-center font-medium text-green-700">{op.good}</td>
                      <td className="table-td text-center text-red-600">{op.rejected}</td>
                      <td className="table-td text-center font-semibold">{op.cadence}</td>
                      <td className="table-td text-center">
                        <span className={`badge ${op.qualityRate >= 95 ? 'badge-green' : op.qualityRate >= 90 ? 'badge-yellow' : 'badge-red'}`}>
                          {op.qualityRate}%
                        </span>
                      </td>
                      <td className="table-td text-center">
                        {op.hasPlanned ? (
                          <span className={`badge ${op.attainment >= 90 ? 'badge-green' : op.attainment >= 75 ? 'badge-yellow' : 'badge-red'}`}>
                            {op.attainment}%
                          </span>
                        ) : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="table-td text-center">
                        <span className={`badge font-bold ${op.score >= 90 ? 'badge-green' : op.score >= 75 ? 'badge-yellow' : 'badge-red'}`}>
                          {op.score}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Table 2: Matrice Opérateur × Opération & Évaluation par Opération */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Operator x Operation Matrix */}
          <div className="table-wrapper">
            <div className="p-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm">🔀 Détail Opérateur × Opération</h3>
              <p className="text-xs text-slate-500">Performance détaillée de chaque opérateur sur chaque poste / opération</p>
            </div>
            {operatorOperationMatrix.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-sm">Aucune donnée disponible.</div>
            ) : (
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b sticky top-0">
                    <tr>
                      <th className="table-th">Opérateur</th>
                      <th className="table-th">Opération</th>
                      <th className="table-th text-center">H</th>
                      <th className="table-th text-center">Bon</th>
                      <th className="table-th text-center">Cadence</th>
                      <th className="table-th text-center">Qualité</th>
                      <th className="table-th text-center">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {operatorOperationMatrix.map((m: any, idx: number) => (
                      <tr key={idx} className="table-row">
                        <td className="table-td font-medium">{m.worker_name}</td>
                        <td className="table-td font-semibold text-blue-800">{m.station_code}</td>
                        <td className="table-td text-center">{m.hours}h</td>
                        <td className="table-td text-center text-green-700 font-medium">{m.good}</td>
                        <td className="table-td text-center">{m.cadence}/h</td>
                        <td className="table-td text-center">{m.qualityRate}%</td>
                        <td className="table-td text-center">
                          <span className={`badge ${m.score >= 90 ? 'badge-green' : m.score >= 75 ? 'badge-yellow' : 'badge-red'}`}>
                            {m.score}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Operation Evaluation Scorecard */}
          <div className="table-wrapper">
            <div className="p-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm">🏭 Évaluation par Opération</h3>
              <p className="text-xs text-slate-500">Rendement, cadence, arrêts et score global de chaque opération</p>
            </div>
            {stationFlows.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-sm">Aucun poste configuré.</div>
            ) : (
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b sticky top-0">
                    <tr>
                      <th className="table-th">Opération</th>
                      <th className="table-th text-center">Produit</th>
                      <th className="table-th text-center">Bon</th>
                      <th className="table-th text-center">Cadence</th>
                      <th className="table-th text-center">Arrêt</th>
                      <th className="table-th text-center">Atteinte</th>
                      <th className="table-th text-center">Qualité</th>
                      <th className="table-th text-center">Éval.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stationFlows.map((st: any) => (
                      <tr key={st.id} className="table-row">
                        <td className="table-td font-semibold">{st.code} <span className="font-normal text-slate-400">({st.name})</span></td>
                        <td className="table-td text-center font-medium text-blue-700">{st.prod}</td>
                        <td className="table-td text-center text-green-700 font-medium">{st.good}</td>
                        <td className="table-td text-center">{st.cadence}/h</td>
                        <td className="table-td text-center text-slate-500">{st.downtime}m</td>
                        <td className="table-td text-center">{st.planned > 0 ? `${st.attainment}%` : '—'}</td>
                        <td className="table-td text-center">{st.prod > 0 ? `${st.rate}%` : '—'}</td>
                        <td className="table-td text-center">
                          {st.prod > 0 ? (
                            <span className={`badge ${st.opScore >= 90 ? 'badge-green' : st.opScore >= 75 ? 'badge-yellow' : 'badge-red'}`}>
                              {st.opScore}%
                            </span>
                          ) : <span className="text-slate-300">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Total Traceability Master Table */}
      <div className="card p-0 overflow-hidden shadow-sm border-slate-300">
        <div className="p-4 bg-slate-900 text-white flex justify-between items-center">
          <div>
            <span className="font-semibold text-base">Journal de Traçabilité Consolidé de l'Atelier</span>
            <span className="ml-3 text-xs bg-slate-700 px-2 py-0.5 rounded text-slate-300">
              {productionEntries.length} saisie(s) horaire(s)
            </span>
          </div>
          <span className="text-xs text-slate-400">Période : {fromDate === toDate ? fromDate : `${fromDate} → ${toDate}`}</span>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400">Chargement de la traçabilité...</div>
        ) : productionEntries.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            Aucune saisie de production enregistrée pour cette date.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-100 border-b">
                <tr>
                  <th className="table-th">Heure</th>
                  <th className="table-th">Équipe</th>
                  <th className="table-th">Poste</th>
                  <th className="table-th">Opérateur(trice)</th>
                  <th className="table-th">OF</th>
                  <th className="table-th text-center">Produit</th>
                  <th className="table-th text-center text-green-700">Bon</th>
                  <th className="table-th text-center !text-red-600">Rebut</th>
                  <th className="table-th text-center !text-amber-600">Retouche</th>
                  <th className="table-th text-center">Arrêt</th>
                  <th className="table-th">Défauts Qualité associés</th>
                  <th className="table-th">Statut</th>
                </tr>
              </thead>
              <tbody>
                {productionEntries.map((row, idx) => {
                  // Find related quality defects recorded for this hour and station
                  const relatedDefects = qualityEntries.filter(
                    q => q.hour_slot === row.hour_slot && q.station_id === row.station_id
                  )

                  return (
                    <tr key={row.id} className={`border-b hover:bg-slate-50 transition-colors ${idx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'}`}>
                      <td className="px-3 py-2.5 font-bold text-blue-700 whitespace-nowrap">H{row.hour_slot}</td>
                      <td className="px-3 py-2.5 text-slate-600">{row.shift_name}</td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">{row.station_code}</td>
                      <td className="px-3 py-2.5 text-slate-800 font-medium">{row.worker_name}</td>
                      <td className="px-3 py-2.5 text-slate-500 font-mono text-xs">{row.order_number || '—'}</td>
                      <td className="px-3 py-2.5 text-center font-bold text-blue-900">{row.produced_quantity}</td>
                      <td className="px-3 py-2.5 text-center font-bold text-green-700">{row.good_quantity}</td>
                      <td className="px-3 py-2.5 text-center font-bold text-red-700">{row.rejected_quantity}</td>
                      <td className="px-3 py-2.5 text-center font-bold text-amber-700">{row.rework_quantity}</td>
                      <td className="px-3 py-2.5 text-center text-slate-600">{row.downtime_minutes ? `${row.downtime_minutes} min` : '0'}</td>
                      <td className="px-3 py-2.5 text-xs">
                        {relatedDefects.length > 0 ? (
                          <div className="space-y-1">
                            {relatedDefects.map((d: any) => (
                              <span key={d.id} className="inline-block bg-red-50 text-red-700 border border-red-200 px-1.5 py-0.5 rounded text-xs mr-1">
                                {d.defect_type_name} ({d.rejected_quantity} rej.)
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-300 italic">Aucun défaut formel</span>
                        )}
                        {row.remarks && (
                          <div className="text-xs text-slate-500 mt-1 italic font-sans">
                            « {row.remarks} »
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span className={`badge ${row.status === 'validated' ? 'badge-green' :
                            row.status === 'locked' ? 'badge-blue' :
                              row.status === 'submitted' ? 'badge-yellow' :
                                row.status === 'needs_correction' ? 'badge-red' : 'badge-gray'
                          }`}>
                          {row.status === 'validated' ? 'Validé' :
                            row.status === 'locked' ? 'Verrouillé' :
                              row.status === 'submitted' ? 'Soumis' :
                                row.status === 'needs_correction' ? 'À corriger' : 'Brouillon'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
