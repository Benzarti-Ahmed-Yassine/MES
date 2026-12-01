import { useState, useEffect, useMemo } from 'react'
import api from '../lib/api'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  ComposedChart, Line, ReferenceLine, Cell, LabelList
} from 'recharts'

export default function WorkshopYieldPage() {
  const [orders, setOrders] = useState<any[]>([])
  const [selectedOrderId, setSelectedOrderId] = useState('')
  const [remainingDays, setRemainingDays] = useState(18)
  const [loading, setLoading] = useState(true)

  const [production, setProduction] = useState<any[]>([])
  const [quality, setQuality] = useState<any[]>([])
  const [stations, setStations] = useState<any[]>([])
  const [workers, setWorkers] = useState<any[]>([])
  const [config, setConfig] = useState<Record<string, string>>({})

  useEffect(() => {
    setLoading(true)
    Promise.all([
      api.get('/config/production-orders'),
      api.get('/production?from=2026-01-01&to=2026-12-31'),
      api.get('/quality?from=2026-01-01&to=2026-12-31'),
      api.get('/stations'),
      api.get('/workers'),
      api.get('/config')
    ]).then(([oRes, pRes, qRes, sRes, wRes, cRes]) => {
      setOrders(oRes.data)
      const openOf = oRes.data.find((o: any) => o.status === 'open') || oRes.data[0]
      if (openOf) setSelectedOrderId(openOf.id)
      setProduction(pRes.data)
      setQuality(qRes.data)
      setStations(sRes.data.filter((s: any) => s.active))
      setWorkers(wRes.data.filter((w: any) => w.active))
      setConfig(cRes.data || {})
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [])

  const taktTarget = parseFloat(config.takt_time_seconds || '7.65') || 7.65
  const dailyWorkshopTarget = parseInt(config.daily_target || '4000', 10) || 4000
  const selectedOrder = orders.find(o => o.id === selectedOrderId)
  const ofPlannedQty = selectedOrder?.planned_quantity || dailyWorkshopTarget * 24

  // Filter production entries for selected OF (or all if none)
  const ofEntries = useMemo(() => {
    if (!selectedOrderId) return production
    const matching = production.filter(p => p.production_order_id === selectedOrderId)
    return matching.length > 0 ? matching : production
  }, [production, selectedOrderId])

  // 1. Operator Real vs Theoretical Comparison
  const operatorComparison = useMemo(() => {
    const map: Record<string, any> = {}
    ofEntries.forEach(e => {
      const id = e.worker_id || 'unknown'
      if (!map[id]) {
        map[id] = {
          worker_id: id,
          name: e.worker_name || 'Inconnu',
          reel: 0,
          theorique: 0,
          good: 0,
          rework: 0,
          days: new Set<string>(),
        }
      }
      map[id].reel += e.produced_quantity || 0
      map[id].theorique += e.planned_quantity || 0
      map[id].good += e.good_quantity || 0
      map[id].rework += e.rework_quantity || 0
      if (e.entry_date) map[id].days.add(e.entry_date)
    })

    return Object.values(map).map((o: any) => {
      const rendement = o.theorique > 0 ? +((o.reel / o.theorique) * 100).toFixed(1) : 0
      const ecart = o.reel - o.theorique
      return {
        ...o,
        daysCount: o.days.size,
        rendement,
        ecart,
      }
    }).sort((a: any, b: any) => b.rendement - a.rendement)
  }, [ofEntries])

  // 2. Station Evolution vs Objective & Takt Time Check (7.65s)
  const stationStats = useMemo(() => {
    return stations
      .filter(s => s.code !== 'DIST')
      .map(s => {
        const entries = ofEntries.filter(e => e.station_id === s.id)
        const prod = entries.reduce((sum, r) => sum + (r.produced_quantity || 0), 0)
        const planned = entries.reduce((sum, r) => sum + (r.planned_quantity || s.daily_target || 0), 0)
        const good = entries.reduce((sum, r) => sum + (r.good_quantity || 0), 0)
        const rework = entries.reduce((sum, r) => sum + (r.rework_quantity || 0), 0)

        const isLineStation = /^OP\d+$/i.test(s.code)

        // Balanced Yamazumi staffing for OP1-OP9 (fallback to primary workers in DB)
        const BALANCED_EFFECTIF: Record<string, number> = {
          OP1: 3,
          OP2: 3,
          OP3: 6,
          OP4: 2,
          OP5: 1,
          OP6: 3,
          OP7: 3,
          OP8: 2,
          OP9: 2,
        }
        const primaryCount = workers.filter(w =>
          Array.isArray(w.stations) && w.stations.some((ws: any) => ws.id === s.id && (ws.isPrimary || ws.is_primary))
        ).length
        const assignedCount = BALANCED_EFFECTIF[s.code] ?? (primaryCount || 1)

        // Standard cycle time / operator (GSD SAM / assigned operators; OP5 has 1 laser machine constraint)
        const gsdSec = s.takt_time_seconds || (s.hourly_target > 0 ? +(3600 / s.hourly_target).toFixed(2) : 0)
        const rawCharge = assignedCount > 0 ? +(gsdSec / assignedCount).toFixed(2) : gsdSec
        const chargePerOp = s.code === 'OP5' ? Math.max(gsdSec, rawCharge) : rawCharge
        const engagementPct = taktTarget > 0 ? +((chargePerOp / taktTarget) * 100).toFixed(1) : 0
        const attainment = planned > 0 ? +((prod / planned) * 100).toFixed(1) : 0
        const ofStationProgress = ofPlannedQty > 0 ? +((prod / ofPlannedQty) * 100).toFixed(1) : 0
        const ecartObj = prod - planned
        const exceedsTakt = isLineStation && chargePerOp > taktTarget

        return {
          id: s.id,
          code: s.code,
          name: s.name,
          isLineStation,
          prod,
          planned,
          ecartObj,
          good,
          rework,
          assignedCount,
          gsdSec,
          chargePerOp,
          engagementPct,
          attainment,
          ofStationProgress,
          exceedsTakt,
        }
      })
  }, [stations, ofEntries, workers, taktTarget, ofPlannedQty])

  // Bottleneck Station (highest chargePerOp among main PRODUCTION line stations)
  const bottleneckStation = useMemo(() => {
    const active = stationStats.filter(s => s.isLineStation && s.chargePerOp > 0)
    if (active.length === 0) return null
    return [...active].sort((a, b) => b.chargePerOp - a.chargePerOp)[0]
  }, [stationStats])

  // 3. Daily Evolution
  const dailyEvolution = useMemo(() => {
    const map: Record<string, any> = {}
    ofEntries.forEach(e => {
      if (!e.entry_date) return
      if (!map[e.entry_date]) {
        map[e.entry_date] = { date: e.entry_date, produced: 0, planned: 0, rework: 0 }
      }
      map[e.entry_date].produced += e.produced_quantity || 0
      map[e.entry_date].planned += e.planned_quantity || 0
      map[e.entry_date].rework += e.rework_quantity || 0
    })
    return Object.values(map).sort((a: any, b: any) => a.date.localeCompare(b.date))
  }, [ofEntries])

  // 4. Global Totals, Predictions & OF Decision Engine
  const summary = useMemo(() => {
    const totalProd = ofEntries.reduce((s, e) => s + (e.produced_quantity || 0), 0)
    const totalPlanned = ofEntries.reduce((s, e) => s + (e.planned_quantity || 0), 0)
    const totalGood = ofEntries.reduce((s, e) => s + (e.good_quantity || 0), 0)
    const totalRework = ofEntries.reduce((s, e) => s + (e.rework_quantity || 0), 0)

    const globalYield = totalPlanned > 0 ? +((totalProd / totalPlanned) * 100).toFixed(1) : 0
    const qualityRate = totalProd > 0 ? +((totalGood / totalProd) * 100).toFixed(1) : 100
    const reworkRate = totalProd > 0 ? +((totalRework / totalProd) * 100).toFixed(2) : 0

    // Engagement rate across main PRODUCTION line stations (exclude QUALITE / RET_*)
    const mainOps = stationStats.filter(s => s.isLineStation && s.chargePerOp > 0)
    const avgEngagement = mainOps.length > 0
      ? +(mainOps.reduce((s, o) => s + o.engagementPct, 0) / mainOps.length).toFixed(1)
      : 0

    // Bottleneck daily capacity (pcs/day in 30600s)
    const bottleneckCycle = bottleneckStation?.chargePerOp || taktTarget
    const maxLineDailyCapacity = bottleneckCycle > 0 ? Math.round(30600 / bottleneckCycle) : dailyWorkshopTarget

    // Weighted capability from active operators
    const avgOpRendement = operatorComparison.length > 0
      ? operatorComparison.reduce((s, o) => s + o.rendement, 0) / operatorComparison.length
      : globalYield || 85

    const estimatedDailyOutput = Math.round(maxLineDailyCapacity * Math.min(1.15, avgOpRendement / 100))
    const ofProgressPct = ofPlannedQty > 0 ? +((totalProd / ofPlannedQty) * 100).toFixed(1) : 0
    const remainingToProduce = Math.max(0, ofPlannedQty - totalProd)
    const projectedAdditional = estimatedDailyOutput * remainingDays
    const projectedTotalAtEnd = totalProd + projectedAdditional
    const projectedOfRatio = ofPlannedQty > 0 ? +((projectedTotalAtEnd / ofPlannedQty) * 100).toFixed(1) : 100

    // Decision recommendation
    let decision: 'AUGMENTER' | 'MAINTENIR' | 'DIMINUER' = 'MAINTENIR'
    let decisionColor = 'badge-blue'
    let decisionTitle = 'MAINTENIR L’OF ACTUEL'
    let decisionReason = ''

    if (projectedOfRatio < 95 || avgEngagement > 100 || (bottleneckStation && bottleneckStation.exceedsTakt && remainingToProduce > projectedAdditional)) {
      decision = 'DIMINUER'
      decisionColor = 'badge-red'
      decisionTitle = 'DIMINUER L’OF OU RENFORCER LES GOULOTS'
      const gapPcs = Math.max(0, ofPlannedQty - projectedTotalAtEnd)
      decisionReason = `Avec l'effectif actuel (${workers.length} opérateurs, rendement moy. ${avgOpRendement.toFixed(1)}%), la capacité estimée atteint ${projectedTotalAtEnd.toLocaleString('fr-FR')} pcs (${projectedOfRatio}% de l'OF). Déficit prévu : -${gapPcs.toLocaleString('fr-FR')} pcs. Recommandation : réduire l'OF à ~${projectedTotalAtEnd.toLocaleString('fr-FR')} pcs ou affecter +1/+2 polyvalents sur ${bottleneckStation?.code || 'le poste goulot'}.`
    } else if (projectedOfRatio > 110 && avgEngagement < 88) {
      decision = 'AUGMENTER'
      decisionColor = 'badge-green'
      decisionTitle = 'AUGMENTER LA QUANTITÉ DE L’OF'
      const surplus = projectedTotalAtEnd - ofPlannedQty
      decisionReason = `Capacité excédentaire détectée (engagement ${avgEngagement}% < 88%, projection ${projectedTotalAtEnd.toLocaleString('fr-FR')} pcs = ${projectedOfRatio}% de l'OF). Vous pouvez augmenter l'OF de +${surplus.toLocaleString('fr-FR')} pcs.`
    } else {
      decisionReason = `La ligne est alignée avec l'objectif OF (${projectedOfRatio}% projeté, engagement moyen ${avgEngagement}%). Maintenir l'OF actuel en surveillant le poste goulot ${bottleneckStation?.code || ''}.`
    }

    // Dynamic actionable suggestions
    const suggestions: string[] = []
    if (bottleneckStation?.exceedsTakt) {
      suggestions.push(`🚨 Poste goulot ${bottleneckStation.code} (${bottleneckStation.chargePerOp}s/p > Takt ${taktTarget}s) : transférer 1 opérateur polyvalent depuis un poste sous-chargé (ex: OP8 à 43% d'engagement) pour ramener la charge sous ${taktTarget}s.`)
    }
    const lowOps = operatorComparison.filter(o => o.rendement > 0 && o.rendement < 75)
    if (lowOps.length > 0) {
      suggestions.push(`👷 ${lowOps.length} opérateur(s) sous 75% de rendement (${lowOps.slice(0, 3).map(o => `${o.name} ${o.rendement}%`).join(', ')}) : prévoir un accompagnement technique ou rééquilibrage de poste.`)
    }
    if (reworkRate > 2) {
      suggestions.push(`🔧 Taux de retouche estimé à ${reworkRate}% : renforcer le contrôle semi-fini (OP7) et l'alimentation de l'îlot Retouche (ABIR JMILI - 120% capacité).`)
    } else {
      suggestions.push(`✅ Taux de qualité projeté à ${qualityRate}% (retouche ${reworkRate}%) : niveau conforme aux standards Sagemcom.`)
    }

    return {
      totalProd,
      totalPlanned,
      totalGood,
      totalRework,
      globalYield,
      qualityRate,
      reworkRate,
      avgEngagement,
      maxLineDailyCapacity,
      estimatedDailyOutput,
      ofProgressPct,
      remainingToProduce,
      projectedTotalAtEnd,
      projectedOfRatio,
      decision,
      decisionColor,
      decisionTitle,
      decisionReason,
      suggestions,
    }
  }, [ofEntries, stationStats, bottleneckStation, taktTarget, dailyWorkshopTarget, operatorComparison, ofPlannedQty, remainingDays, workers.length])

  if (loading) {
    return <div className="page-wrapper text-center py-20 text-slate-400">Chargement du pilotage rendement &amp; prédictions...</div>
  }

  return (
    <div className="page-wrapper space-y-5">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">📈 Rendement Global Atelier, Pilotage OF &amp; Prédictions</h1>
          <p className="page-subtitle">
            Comparaison Réel vs Théorique • Contrainte Takt Time ({taktTarget}s) • Poste Goulot • Aide à la décision OF
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="label">OF Assigné</label>
            <select className="input input-sm font-semibold" value={selectedOrderId} onChange={e => setSelectedOrderId(e.target.value)}>
              {orders.length === 0 && (
                <option value="">— Aucun OF créé (Simulation {dailyWorkshopTarget} pcs/j) —</option>
              )}
              {orders.map(o => (
                <option key={o.id} value={o.id}>
                  {o.order_number} ({(o.planned_quantity || 0).toLocaleString('fr-FR')} pcs)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Jours restants</label>
            <input
              type="number"
              min={1}
              max={60}
              className="input input-sm w-24 text-center font-bold"
              value={remainingDays}
              onChange={e => setRemainingDays(Math.max(1, parseInt(e.target.value, 10) || 1))}
            />
          </div>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="kpi-card border-l-4 border-l-blue-600">
          <span className="kpi-label">Rendement Global (R%)</span>
          <span className="kpi-value">{summary.globalYield}%</span>
          <span className="kpi-trend text-slate-500">
            {summary.totalProd.toLocaleString('fr-FR')} / {summary.totalPlanned.toLocaleString('fr-FR')} pcs
          </span>
        </div>

        <div className="kpi-card border-l-4 border-l-indigo-600">
          <span className="kpi-label">Avancement OF Assigné</span>
          <span className="kpi-value">{summary.ofProgressPct}%</span>
          <div className="kpi-bar">
            <div className="kpi-bar-fill bg-indigo-600" style={{ width: `${Math.min(100, summary.ofProgressPct)}%` }} />
          </div>
          <span className="kpi-trend text-slate-500">Reste : {summary.remainingToProduce.toLocaleString('fr-FR')} pcs</span>
        </div>

        <div className="kpi-card border-l-4 border-l-emerald-600">
          <span className="kpi-label">Qualité &amp; Retouche Estimée</span>
          <span className="kpi-value text-emerald-700">{summary.qualityRate}%</span>
          <span className="kpi-trend text-amber-600">Retouche : {summary.reworkRate}% ({summary.totalRework} pcs)</span>
        </div>

        <div className="kpi-card border-l-4 border-l-purple-600">
          <span className="kpi-label">Engagement vs Takt ({taktTarget}s)</span>
          <span className="kpi-value text-purple-700">{summary.avgEngagement}%</span>
          <span className="kpi-trend text-slate-500">Capacité : ~{summary.estimatedDailyOutput.toLocaleString('fr-FR')} pcs/j</span>
        </div>

        <div className={`kpi-card border-l-4 ${bottleneckStation?.exceedsTakt ? 'border-l-red-600 bg-red-50/40' : 'border-l-amber-500'}`}>
          <span className="kpi-label">Poste Goulot Actuel</span>
          <span className={`kpi-value ${bottleneckStation?.exceedsTakt ? 'text-red-700' : 'text-amber-700'}`}>
            {bottleneckStation?.code || '—'}
          </span>
          <span className="kpi-trend text-slate-600">
            {bottleneckStation ? `${bottleneckStation.chargePerOp}s/p (Takt ${taktTarget}s)` : 'Aucun'}
          </span>
        </div>
      </div>

      {/* Decision & Prediction Engine */}
      <div className="card border-2 border-indigo-200 bg-gradient-to-r from-slate-50 to-indigo-50/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xl">🧠</span>
              <h2 className="font-bold text-slate-900 text-base">Prédiction &amp; Décision sur l’OF ({selectedOrder?.order_number || 'OF'})</h2>
              <span className={`badge ${summary.decisionColor}`}>{summary.decisionTitle}</span>
            </div>
            <p className="text-sm text-slate-700">{summary.decisionReason}</p>
          </div>
          <div className="flex gap-3 flex-shrink-0">
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-center">
              <div className="text-[10px] font-bold uppercase text-slate-400">Projection Fin OF</div>
              <div className="text-lg font-extrabold text-indigo-700">{summary.projectedTotalAtEnd.toLocaleString('fr-FR')} pcs</div>
              <div className="text-xs font-semibold text-slate-500">{summary.projectedOfRatio}% de l'objectif</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-center">
              <div className="text-[10px] font-bold uppercase text-slate-400">Estimation / Jour</div>
              <div className="text-lg font-extrabold text-blue-700">{summary.estimatedDailyOutput.toLocaleString('fr-FR')} pcs</div>
              <div className="text-xs font-semibold text-slate-500">Sur {remainingDays} jours</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {summary.suggestions.map((sug, i) => (
            <div key={i} className="bg-white border border-slate-200 rounded-lg p-3 text-xs text-slate-700 leading-relaxed">
              {sug}
            </div>
          ))}
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Operator Real vs Theoretical */}
        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">👷 Comparaison Réel vs Théorique par Opérateur</h3>
          <p className="text-xs text-slate-500 mb-3">Quantité produite réelle vs objectif théorique (OBJ/J) et Rendement R%</p>
          <ResponsiveContainer width="100%" height={290}>
            <ComposedChart data={operatorComparison.slice(0, 18)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" height={60} />
              <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="right" orientation="right" domain={[0, 160]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar yAxisId="left" dataKey="reel" name="Produit Réel" fill="#2563eb" radius={[4, 4, 0, 0]} />
              <Bar yAxisId="left" dataKey="theorique" name="Théorique (OBJ)" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
              <Line yAxisId="right" type="monotone" dataKey="rendement" name="Rendement R%" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Chart 2: Always Visible Bottleneck (Charge vs Takt Time 7.65s) */}
        <div className="card">
          <div className="flex items-center justify-between mb-1">
            <h3 className="font-bold text-slate-900 text-sm">🚨 Poste Goulot — Charge/Opérateur vs Takt Time ({taktTarget}s)</h3>
            {bottleneckStation && (
              <span className={`badge ${bottleneckStation.exceedsTakt ? 'badge-red' : 'badge-green'}`}>
                Goulot : {bottleneckStation.code} ({bottleneckStation.chargePerOp}s)
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mb-3">Aucune opération ne doit dépasser la ligne rouge du Takt Time ({taktTarget}s/pièce)</p>
          <ResponsiveContainer width="100%" height={290}>
            <BarChart data={stationStats.filter(s => s.isLineStation && s.chargePerOp > 0)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="code" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={v => `${v}s`} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v: any, _n: any, p: any) => [`${v}s/pcs (Engagement ${p.payload.engagementPct}%)`, 'Charge / Opérateur']} />
              <ReferenceLine
                y={taktTarget}
                stroke="#dc2626"
                strokeDasharray="6 4"
                strokeWidth={2}
                label={{ value: `Takt Time ${taktTarget}s`, position: 'top', fontSize: 11, fill: '#dc2626', fontWeight: 700 }}
              />
              <Bar dataKey="chargePerOp" name="Charge / Opérateur (s)" radius={[4, 4, 0, 0]}>
                {stationStats.filter(s => s.isLineStation && s.chargePerOp > 0).map((entry, idx) => (
                  <Cell key={idx} fill={entry.exceedsTakt ? '#ef4444' : entry.engagementPct >= 85 ? '#f59e0b' : '#10b981'} />
                ))}
                <LabelList dataKey="chargePerOp" position="top" formatter={(v: any) => `${Number(v).toFixed(2)}s`} style={{ fontSize: 10, fill: '#334155', fontWeight: 600 }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Chart 3: Station Production vs Objective & OF */}
        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">🏭 Évolution par Poste — Réalisé vs Objectif &amp; Avancement OF</h3>
          <p className="text-xs text-slate-500 mb-3">Volume réel par poste vs objectif poste, avec % d'atteinte et % d'avancement sur l'OF</p>
          <ResponsiveContainer width="100%" height={270}>
            <ComposedChart data={stationStats}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="code" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="right" orientation="right" domain={[0, 150]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar yAxisId="left" dataKey="prod" name="Réalisé (pcs)" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              <Bar yAxisId="left" dataKey="planned" name="Objectif Poste" fill="#e2e8f0" radius={[4, 4, 0, 0]} />
              <Line yAxisId="right" type="monotone" dataKey="attainment" name="Atteinte Obj %" stroke="#8b5cf6" strokeWidth={2.5} dot={{ r: 3 }} />
              <Line yAxisId="right" type="monotone" dataKey="ofStationProgress" name="Avancement OF %" stroke="#10b981" strokeWidth={2} strokeDasharray="4 4" dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Chart 4: Daily Production Trend vs Objective */}
        <div className="card">
          <h3 className="font-bold text-slate-900 text-sm mb-1">📅 Évolution Journalière de l’Atelier</h3>
          <p className="text-xs text-slate-500 mb-3">Tendance des quantités produites par jour par rapport aux objectifs</p>
          <ResponsiveContainer width="100%" height={270}>
            <ComposedChart data={dailyEvolution}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="produced" name="Produit Réel" fill="#10b981" radius={[4, 4, 0, 0]} />
              <Line type="monotone" dataKey="planned" name="Objectif Jour" stroke="#f59e0b" strokeWidth={2} strokeDasharray="5 5" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Station Comparison Table: Real vs Objective vs OF */}
      <div className="table-wrapper">
        <div className="px-5 py-3 border-b border-slate-200 flex justify-between items-center bg-slate-50">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">📊 Comparaison par Poste — Production Réalisée vs Objectif &amp; Évolution OF</h3>
            <p className="text-xs text-slate-500">Suivi poste par poste par rapport à l'objectif théorique et à la quantité de l'OF ({ofPlannedQty.toLocaleString('fr-FR')} pcs)</p>
          </div>
          <span className="badge badge-blue">{stationStats.length} postes (hors logistique)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="table-th">Poste</th>
                <th className="table-th">Opération</th>
                <th className="table-th text-center">Opérateurs</th>
                <th className="table-th text-center">Réalisé</th>
                <th className="table-th text-center">Objectif Poste</th>
                <th className="table-th text-center">Écart Obj</th>
                <th className="table-th text-center">Atteinte %</th>
                <th className="table-th text-center">Avancement OF %</th>
                <th className="table-th text-center">Cycle/Op vs Takt ({taktTarget}s)</th>
              </tr>
            </thead>
            <tbody>
              {stationStats.map(s => (
                <tr key={s.id} className="table-row">
                  <td className="table-td font-mono font-bold text-slate-900">{s.code}</td>
                  <td className="table-td text-slate-700">{s.name}</td>
                  <td className="table-td text-center font-semibold">{s.assignedCount}</td>
                  <td className="table-td text-center font-bold text-blue-700">{s.prod.toLocaleString('fr-FR')}</td>
                  <td className="table-td text-center text-slate-600">{s.planned.toLocaleString('fr-FR')}</td>
                  <td className={`table-td text-center font-bold ${s.ecartObj >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    {s.ecartObj >= 0 ? '+' : ''}{s.ecartObj.toLocaleString('fr-FR')}
                  </td>
                  <td className="table-td text-center">
                    <span className={`badge ${s.attainment >= 95 ? 'badge-green' : s.attainment >= 80 ? 'badge-yellow' : 'badge-red'}`}>
                      {s.attainment}%
                    </span>
                  </td>
                  <td className="table-td text-center font-semibold text-indigo-700">{s.ofStationProgress}%</td>
                  <td className="table-td text-center">
                    <span className={`badge ${s.exceedsTakt ? 'badge-red' : 'badge-green'}`}>
                      {s.chargePerOp}s {s.exceedsTakt ? '⚠ > Takt' : '✓ OK'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Factory Retouche Attribution Table */}
      <div className="table-wrapper">
        <div className="px-5 py-3 border-b border-slate-200 flex justify-between items-center bg-slate-50">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">🔧 Attribution des Retouches Usine par Pièce &amp; Opérateur</h3>
            <p className="text-xs text-slate-500">Enregistrements extraits des opérations RETOUCHE MANUELLE / AUTOMATIQUE et remarques qualité</p>
          </div>
          <span className="badge badge-yellow">{quality.length} dossier(s) retouche</span>
        </div>
        {quality.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Aucune retouche enregistrée.</div>
        ) : (
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="table-th">Date</th>
                  <th className="table-th">Opérateur</th>
                  <th className="table-th">Poste</th>
                  <th className="table-th">Type de Retouche Usine</th>
                  <th className="table-th text-center">Qté Inspectée</th>
                  <th className="table-th text-center">Qté Retouche</th>
                </tr>
              </thead>
              <tbody>
                {quality.map((q: any) => (
                  <tr key={q.id} className="table-row">
                    <td className="table-td font-mono">{q.entry_date}</td>
                    <td className="table-td font-semibold text-slate-900">{q.worker_name || '—'}</td>
                    <td className="table-td"><span className="badge badge-gray">{q.station_code || q.operation_type}</span></td>
                    <td className="table-td font-medium text-amber-800">{q.defect_name || q.remarks}</td>
                    <td className="table-td text-center">{q.inspected_quantity}</td>
                    <td className="table-td text-center font-bold text-amber-700">{q.rework_quantity}</td>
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
