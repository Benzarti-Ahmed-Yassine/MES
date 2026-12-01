import { useEffect, useState } from 'react'
import api from '../lib/api'
import { format, subDays } from 'date-fns'
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine
} from 'recharts'

interface DashboardData {
  summary: any
  stationSummary: any[]
  workerSummary: any[]
  hourlyTrend: any[]
  dailyTrend: any[]
  qualitySummary: any[]
  kpis: Record<string, any>
  alerts: { type: string; message: string }[]
}

function KpiCard({ label, value, unit, color = 'blue', note }: { label: string; value: string | number | null; unit?: string; color?: string; note?: string }) {
  const colorMap: Record<string, string> = { blue: 'text-blue-600', green: 'text-green-600', red: 'text-red-600', yellow: 'text-yellow-600', gray: 'text-slate-400' }
  return (
    <div className="kpi-card">
      <div className="text-xs text-slate-500 font-medium">{label}</div>
      <div className={`text-2xl font-bold ${value === null || value === undefined ? 'text-slate-300' : colorMap[color]}`}>
        {value === null || value === undefined ? 'N/D' : value}
        {value !== null && unit && <span className="text-sm font-normal text-slate-400 ml-1">{unit}</span>}
      </div>
      {note && <div className="text-xs text-slate-400 italic">{note}</div>}
    </div>
  )
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState({
    from: format(subDays(new Date(), 7), 'yyyy-MM-dd'),
    to: format(new Date(), 'yyyy-MM-dd'),
    station_id: '',
    worker_id: '',
    shift_id: ''
  })
  const [stations, setStations] = useState<any[]>([])
  const [workers, setWorkers] = useState<any[]>([])
  const [shifts, setShifts] = useState<any[]>([])
  const [setupNeeded, setSetupNeeded] = useState(false)

  useEffect(() => {
    Promise.all([
      api.get('/stations'),
      api.get('/workers'),
      api.get('/shifts'),
      api.get('/config')
    ]).then(([sRes, wRes, shRes, cRes]) => {
      setStations(sRes.data)
      setWorkers(wRes.data)
      setShifts(shRes.data)
      if (cRes.data.setup_complete !== 'true') setSetupNeeded(true)
    })
  }, [])

  useEffect(() => {
    setLoading(true)
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([k, v]) => v && params.append(k, v))
    api.get(`/dashboard?${params}`).then(r => { setData(r.data); setLoading(false) }).catch(() => setLoading(false))
  }, [filters])

  const pct = (val: number | null | undefined) => val !== null && val !== undefined ? `${(val * 100).toFixed(1)}%` : null

  if (setupNeeded) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center max-w-md p-8">
          <div className="text-6xl mb-4">🏭</div>
          <h2 className="text-xl font-semibold mb-2">Configuration requise</h2>
          <p className="text-slate-500 text-sm mb-6">L'atelier n'a pas encore été configuré. Lancez l'assistant de configuration pour commencer.</p>
          <a href="/setup" className="btn-primary">Configurer l'atelier →</a>
        </div>
      </div>
    )
  }

  return (
    <div className="page-wrapper space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">Tableau de bord</h1>
          <p className="page-subtitle">Suivi de production en temps réel</p>
        </div>
        <a href="/setup" className="btn-secondary btn-sm">⚙️ Assistant config</a>
      </div>

      {/* Filters */}
      <div className="card">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div>
            <label className="label">Du</label>
            <input type="date" className="input" value={filters.from} onChange={e => setFilters(f => ({ ...f, from: e.target.value }))} />
          </div>
          <div>
            <label className="label">Au</label>
            <input type="date" className="input" value={filters.to} onChange={e => setFilters(f => ({ ...f, to: e.target.value }))} />
          </div>
          <div>
            <label className="label">Poste</label>
            <select className="input" value={filters.station_id} onChange={e => setFilters(f => ({ ...f, station_id: e.target.value }))}>
              <option value="">Tous les postes</option>
              {stations.filter((s: any) => s.active).map((s: any) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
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
              {workers.filter((w: any) => w.active).map((w: any) => <option key={w.id} value={w.id}>{w.full_name}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Alerts */}
      {data?.alerts && data.alerts.length > 0 && (
        <div className="space-y-2">
          {data.alerts.map((a, i) => (
            <div key={i} className={a.type === 'danger' ? 'alert-danger' : 'alert-warning'}>
              {a.type === 'danger' ? '🚨' : '⚠️'} {a.message}
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-slate-400">Chargement des données...</div>
      ) : !data?.summary?.total_produced ? (
        <div className="text-center py-16 text-slate-400">
          <div className="text-5xl mb-3">📭</div>
          <p className="font-medium">Aucune donnée de production</p>
          <p className="text-sm mt-1">Commencez par saisir des données de production.</p>
          <a href="/production/saisie" className="btn-primary mt-4 inline-flex">Saisir la production →</a>
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
            <KpiCard label="Total produit" value={data.summary.total_produced} unit="pcs" color="blue" />
            <KpiCard label="Total bon" value={data.summary.total_good} unit="pcs" color="green" />
            <KpiCard label="Taux qualité" value={pct(data.kpis.quality_rate)} color={data.kpis.quality_rate >= 0.95 ? 'green' : 'red'} />
            <KpiCard label="Taux défaut" value={pct(data.kpis.defect_rate)} color={data.kpis.defect_rate <= 0.05 ? 'green' : 'red'} />
            <KpiCard label="Taux retouche" value={pct(data.kpis.rework_rate)} color={data.kpis.rework_rate <= 0.03 ? 'green' : 'yellow'} />
            <KpiCard label="Atteinement prod." value={data.kpis.production_attainment ? pct(data.kpis.production_attainment) : null} color={data.kpis.production_attainment >= 0.9 ? 'green' : 'red'} note={!data.kpis.production_attainment ? 'Qté prévue non renseignée' : undefined} />
            <KpiCard label="Moy. produit/h" value={data.kpis.avg_hourly_production?.toFixed(0)} unit="pcs/h" color="blue" />
            <KpiCard label="Rejetés" value={data.summary.total_rejected} unit="pcs" color="red" />
            <KpiCard label="Retouchés" value={data.summary.total_rework} unit="pcs" color="yellow" />
            <KpiCard label="Takt time" value={data.kpis.takt_time_seconds ? `${data.kpis.takt_time_seconds}s` : null} note={!data.kpis.takt_time_seconds ? 'Non configuré' : 'Depuis config poste'} color="gray" />
          </div>

          {/* Charts row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Daily trend */}
            {data.dailyTrend.length > 0 && (
              <div className="card">
                <h3 className="section-title">Production journalière</h3>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={data.dailyTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="entry_date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="total_produced" name="Produit" fill="#3b82f6" radius={[3,3,0,0]} />
                    <Bar dataKey="total_good" name="Bon" fill="#22c55e" radius={[3,3,0,0]} />
                    {data.dailyTrend[0]?.total_planned && <Line type="monotone" dataKey="total_planned" name="Prévu" stroke="#f59e0b" strokeDasharray="5 5" />}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Hourly trend */}
            {data.hourlyTrend.length > 0 && (
              <div className="card">
                <h3 className="section-title">Tendance horaire</h3>
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={data.hourlyTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="hour_slot" tickFormatter={h => `H${h}`} tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v, n) => [v, n === 'total_produced' ? 'Produit' : 'Bon']} />
                    <Legend />
                    <Line type="monotone" dataKey="total_produced" name="Produit" stroke="#3b82f6" dot={false} strokeWidth={2} />
                    <Line type="monotone" dataKey="total_good" name="Bon" stroke="#22c55e" dot={false} strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Station & Worker summaries */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Station summary */}
            <div className="card overflow-hidden">
              <h3 className="section-title">Production par poste</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr>
                    <th className="table-th">Poste</th>
                    <th className="table-th">Produit</th>
                    <th className="table-th">Bon</th>
                    <th className="table-th">Rejeté</th>
                    <th className="table-th">Objectif</th>
                    <th className="table-th">Atteinement</th>
                  </tr></thead>
                  <tbody>
                    {data.stationSummary.map((s, i) => {
                      const att = s.total_planned ? s.total_produced / s.total_planned : null
                      return (
                        <tr key={i} className="table-row">
                          <td className="table-td font-medium">{s.station_code} – {s.station_name}</td>
                          <td className="table-td">{s.total_produced}</td>
                          <td className="table-td text-green-600">{s.total_good}</td>
                          <td className="table-td text-red-600">{s.total_rejected}</td>
                          <td className="table-td text-slate-400">{s.total_planned || '—'}</td>
                          <td className="table-td">
                            {att ? <span className={`badge ${att >= 0.9 ? 'badge-green' : 'badge-red'}`}>{(att*100).toFixed(0)}%</span> : <span className="text-slate-300">—</span>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Worker summary (non-punitive) */}
            <div className="card overflow-hidden">
              <h3 className="section-title">Données opérateurs</h3>
              <p className="text-xs text-slate-400 mb-3">Données pour gestion de charge et formation — non publiées comme classement</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr>
                    <th className="table-th">Opérateur</th>
                    <th className="table-th">Produit</th>
                    <th className="table-th">Bon</th>
                    <th className="table-th">Heures</th>
                    <th className="table-th">Taux Q.</th>
                  </tr></thead>
                  <tbody>
                    {data.workerSummary.map((w, i) => {
                      const qRate = w.total_produced > 0 ? w.total_good / w.total_produced : null
                      return (
                        <tr key={i} className="table-row">
                          <td className="table-td">{w.worker_name}</td>
                          <td className="table-td">{w.total_produced}</td>
                          <td className="table-td text-green-600">{w.total_good}</td>
                          <td className="table-td">{w.hour_count}h</td>
                          <td className="table-td">{qRate ? `${(qRate*100).toFixed(1)}%` : '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Quality summary */}
          {data.qualitySummary.length > 0 && (
            <div className="card">
              <h3 className="section-title">Résumé qualité OP7 / OP9</h3>
              <div className="grid grid-cols-2 gap-4">
                {data.qualitySummary.map((q: any, i: number) => (
                  <div key={i} className="bg-slate-50 rounded-lg p-4">
                    <div className="text-sm font-semibold text-slate-700 mb-2">{q.operation_type}</div>
                    <div className="grid grid-cols-3 gap-2 text-sm">
                      <div><div className="text-slate-400 text-xs">Inspectés</div><div className="font-medium">{q.total_inspected}</div></div>
                      <div><div className="text-slate-400 text-xs">Rejetés</div><div className="font-medium text-red-600">{q.total_rejected}</div></div>
                      <div><div className="text-slate-400 text-xs">Retouchés</div><div className="font-medium text-yellow-600">{q.total_rework}</div></div>
                    </div>
                    {q.total_inspected > 0 && (
                      <div className="mt-2 text-xs text-slate-500">
                        Taux rejet: {(q.total_rejected / q.total_inspected * 100).toFixed(1)}%
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
