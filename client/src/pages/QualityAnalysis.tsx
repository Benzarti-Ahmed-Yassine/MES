import { useState, useEffect } from 'react'
import api from '../lib/api'
import { format, subDays } from 'date-fns'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  LineChart, Line, ComposedChart, Area, ReferenceLine
} from 'recharts'

export default function QualityAnalysis() {
  const [paretoData, setParetoData] = useState<any[]>([])
  const [trendData, setTrendData] = useState<any[]>([])
  const [defects, setDefects] = useState<any[]>([])
  const [filters, setFilters] = useState({
    from: format(subDays(new Date(), 30), 'yyyy-MM-dd'),
    to: format(new Date(), 'yyyy-MM-dd'),
    operation_type: '',
    station_id: ''
  })
  const [stations, setStations] = useState<any[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    api.get('/stations').then(r => setStations(r.data))
  }, [])

  useEffect(() => {
    setLoading(true)
    const p = new URLSearchParams()
    Object.entries(filters).forEach(([k, v]) => v && p.append(k, v))
    Promise.all([
      api.get(`/quality/pareto?${p}`),
      api.get(`/quality/trend?${p}`),
      api.get(`/quality?${p}`)
    ]).then(([par, trend, defs]) => {
      setParetoData(par.data)
      setTrendData(trend.data)
      setDefects(defs.data)
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [filters])

  const totalRejected = paretoData.reduce((s, r) => s + r.total_rejected, 0)

  return (
    <div className="page-wrapper space-y-5">
      <h1 className="page-title">Analyse Qualité & Pareto des Défauts</h1>

      {/* Filters */}
      <div className="card">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div><label className="label">Du</label><input type="date" className="input" value={filters.from} onChange={e => setFilters(f => ({ ...f, from: e.target.value }))} /></div>
          <div><label className="label">Au</label><input type="date" className="input" value={filters.to} onChange={e => setFilters(f => ({ ...f, to: e.target.value }))} /></div>
          <div>
            <label className="label">Nature / Opération</label>
            <select className="input" value={filters.operation_type} onChange={e => setFilters(f => ({ ...f, operation_type: e.target.value }))}>
              <option value="">Toutes les opérations</option>
              {Array.from(new Set(stations.filter(s => s.active).map((s: any) => s.operation_type || s.code))).map((op: any) => (
                <option key={op} value={op}>{op}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Poste Qualité / Atelier</label>
            <select className="input" value={filters.station_id} onChange={e => setFilters(f => ({ ...f, station_id: e.target.value }))}>
              <option value="">Tous les postes</option>
              {stations.filter(s => s.active).map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.code} – {s.name} {s.operation_type === 'QUALITE' ? '(Qualité)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {loading ? <div className="text-center py-10 text-slate-400">Chargement...</div> : (
        <>
          {paretoData.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <div className="text-5xl mb-3">🔍</div>
              <p className="font-medium">Aucune donnée qualité disponible pour cette sélection</p>
              <p className="text-sm">Les défauts apparaîtront ici dès que les contrôleurs qualité auront enregistré leurs inspections.</p>
            </div>
          ) : (
            <>
              {/* KPIs */}
              <div className="grid grid-cols-3 gap-4">
                <div className="kpi-card">
                  <div className="text-xs text-slate-500">Total défauts</div>
                  <div className="text-2xl font-bold text-red-600">{totalRejected}</div>
                </div>
                <div className="kpi-card">
                  <div className="text-xs text-slate-500">Types de défauts</div>
                  <div className="text-2xl font-bold text-blue-600">{paretoData.length}</div>
                </div>
                <div className="kpi-card">
                  <div className="text-xs text-slate-500">Entrées qualité</div>
                  <div className="text-2xl font-bold text-gray-600">{defects.length}</div>
                </div>
              </div>

              {/* Pareto chart */}
              <div className="card">
                <h3 className="section-title">Pareto des défauts (règle 80/20)</h3>
                <div className="mb-4 p-3 bg-blue-50 rounded-lg text-xs text-blue-700">
                  📊 Les barres représentent la quantité par type de défaut. La ligne montre le cumul en %.
                </div>
                <ResponsiveContainer width="100%" height={300}>
                  <ComposedChart data={paretoData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="defect_name" tick={{ fontSize: 11 }} angle={-30} textAnchor="end" height={60} />
                    <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar yAxisId="left" dataKey="total_rejected" name="Rejetés" fill="#ef4444" radius={[3,3,0,0]} />
                    <Bar yAxisId="left" dataKey="total_rework" name="Retouchés" fill="#f59e0b" radius={[3,3,0,0]} />
                    <Line yAxisId="right" type="monotone" dataKey="cumulative_pct" name="Cumul %" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} />
                    <ReferenceLine yAxisId="right" y={80} stroke="#6366f1" strokeDasharray="5 5" label={{ value: '80%', position: 'right', fontSize: 11 }} />
                  </ComposedChart>
                </ResponsiveContainer>

                {/* Pareto table */}
                <div className="overflow-x-auto mt-4">
                  <table className="w-full text-sm">
                    <thead><tr>
                      <th className="table-th">#</th>
                      <th className="table-th">Code</th>
                      <th className="table-th">Type de défaut</th>
                      <th className="table-th">Opération</th>
                      <th className="table-th">Rejetés</th>
                      <th className="table-th">Retouchés</th>
                      <th className="table-th">%</th>
                      <th className="table-th">Cumul %</th>
                    </tr></thead>
                    <tbody>
                      {paretoData.map((d: any, i) => (
                        <tr key={i} className={`border-t border-slate-100 ${+d.cumulative_pct <= 80 ? 'bg-red-50' : ''}`}>
                          <td className="table-td text-slate-400">{i + 1}</td>
                          <td className="table-td font-mono">{d.defect_code}</td>
                          <td className="table-td font-medium">{d.defect_name}</td>
                          <td className="table-td"><span className={`badge ${d.operation_type === 'OP7' ? 'badge-blue' : d.operation_type === 'OP9' ? 'badge-yellow' : 'badge-gray'}`}>{d.operation_type}</span></td>
                          <td className="table-td text-red-600 font-medium">{d.total_rejected}</td>
                          <td className="table-td text-yellow-600">{d.total_rework}</td>
                          <td className="table-td">{d.percentage}%</td>
                          <td className="table-td font-medium">{d.cumulative_pct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Trend chart */}
              {trendData.length > 0 && (
                <div className="card">
                  <h3 className="section-title">Évolution des défauts dans le temps</h3>
                  <ResponsiveContainer width="100%" height={250}>
                    <LineChart data={trendData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis dataKey="entry_date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="total_rejected" name="Rejetés" stroke="#ef4444" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="total_rework" name="Retouchés" stroke="#f59e0b" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="total_inspected" name="Inspectés" stroke="#6366f1" strokeWidth={1} strokeDasharray="4 4" dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* Detail table */}
              <div className="card overflow-hidden">
                <h3 className="section-title">Détail des enregistrements qualité</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr>
                      {['Date','H','Op.','Poste','Opérateur','Défaut','Insp.','Conf.','Rej.','Ret.','OF'].map(h => <th key={h} className="table-th">{h}</th>)}
                    </tr></thead>
                    <tbody>
                      {defects.slice(0, 50).map((d: any, i) => (
                        <tr key={d.id} className="table-row">
                          <td className="table-td">{d.entry_date}</td>
                          <td className="table-td">{d.hour_slot || '—'}</td>
                          <td className="table-td"><span className={`badge ${d.operation_type === 'OP7' ? 'badge-blue' : 'badge-yellow'}`}>{d.operation_type}</span></td>
                          <td className="table-td">{d.station_code}</td>
                          <td className="table-td">{d.worker_name || '—'}</td>
                          <td className="table-td font-medium">{d.defect_type_code} – {d.defect_type_name}</td>
                          <td className="table-td">{d.inspected_quantity}</td>
                          <td className="table-td text-green-600">{d.conforming_quantity}</td>
                          <td className="table-td text-red-600">{d.rejected_quantity}</td>
                          <td className="table-td text-yellow-600">{d.rework_quantity}</td>
                          <td className="table-td text-slate-400">{d.order_number || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {defects.length > 50 && <div className="p-3 text-xs text-slate-400 border-t">Affichage limité à 50 entrées. Utilisez l'export Excel pour voir toutes les données.</div>}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
