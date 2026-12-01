import { useState, useEffect } from 'react'
import api from '../lib/api'

// ─── Types ───────────────────────────────────────────────────────────────────
interface AuditLog {
  id: string
  created_at: string
  user_id: string
  username: string
  full_name: string
  action: string
  table_name: string
  record_id: string
  module: string
  result: string
  reason: string
  old_values: string | null
  new_values: string | null
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
const ACTION_CLS: Record<string, string> = {
  INSERT: 'badge-green',
  UPDATE: 'badge-blue',
  DELETE: 'badge-red',
  VALIDATE: 'badge-green',
  LOCK: 'badge-blue',
  REJECT_CORRECTION: 'badge-yellow',
  SOD_BLOCKED: 'badge-red',
  ACCESS_DENIED: 'badge-red',
  LOGIN: 'badge-gray',
  RESET: 'badge-red',
}

function ActionBadge({ action }: { action: string }) {
  const cls = ACTION_CLS[action] ?? 'badge-gray'
  return <span className={`badge ${cls} font-mono text-xs`}>{action}</span>
}

function ResultBadge({ result }: { result: string }) {
  if (!result) return null
  const isOk = result === 'SUCCESS' || result === 'OK'
  return <span className={`badge ${isOk ? 'badge-green' : 'badge-red'} text-xs`}>{isOk ? '✔ Succès' : '✘ Refusé'}</span>
}

function JsonDiff({ label, raw }: { label: string; raw: string | null }) {
  const [open, setOpen] = useState(false)
  if (!raw) return null
  let parsed: any = null
  try { parsed = JSON.parse(raw) } catch { return null }
  return (
    <div className="mt-1">
      <button className="text-xs text-blue-500 underline" onClick={() => setOpen(o => !o)}>{open ? '▲' : '▼'} {label}</button>
      {open && (
        <pre className="mt-1 bg-slate-50 border border-slate-200 rounded p-2 text-xs overflow-x-auto max-w-sm whitespace-pre-wrap">
          {JSON.stringify(parsed, null, 2)}
        </pre>
      )}
    </div>
  )
}

// ─── Component ───────────────────────────────────────────────────────────────
const MODULES = ['Production', 'Qualité', 'Administration', 'Sécurité', 'Délégation', 'Atelier']
const RESULTS = ['SUCCESS', 'DENIED', 'ERROR']

export default function AuditPage() {
  const [logs, setLogs]               = useState<AuditLog[]>([])
  const [loading, setLoading]         = useState(true)
  const [tableFilter, setTableFilter] = useState('')
  const [moduleFilter, setModuleFilter] = useState('')
  const [resultFilter, setResultFilter] = useState('')
  const [page, setPage]               = useState(1)
  const PAGE_SIZE = 50

  const load = () => {
    setLoading(true)
    const p = new URLSearchParams({ limit: '500' })
    if (tableFilter)  p.append('table',  tableFilter)
    if (moduleFilter) p.append('module', moduleFilter)
    if (resultFilter) p.append('result', resultFilter)
    api.get(`/audit?${p}`).then(r => { setLogs(r.data); setLoading(false); setPage(1) }).catch(() => setLoading(false))
  }

  useEffect(() => { load() }, [tableFilter, moduleFilter, resultFilter])

  const tables = ['production_entries', 'quality_defects', 'workers', 'stations', 'shifts', 'defect_types', 'users']

  // paginate client-side
  const totalPages = Math.max(1, Math.ceil(logs.length / PAGE_SIZE))
  const slice = logs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  return (
    <div className="page-wrapper">
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Journal d'audit</h1>

      {/* Filters */}
      <div className="card mb-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div>
            <label className="label">Module</label>
            <select className="input" value={moduleFilter} onChange={e => setModuleFilter(e.target.value)}>
              <option value="">Tous les modules</option>
              {MODULES.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Table / Entité</label>
            <select className="input" value={tableFilter} onChange={e => setTableFilter(e.target.value)}>
              <option value="">Toutes</option>
              {tables.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Résultat</label>
            <select className="input" value={resultFilter} onChange={e => setResultFilter(e.target.value)}>
              <option value="">Tous</option>
              {RESULTS.map(r => <option key={r} value={r}>{r === 'SUCCESS' ? '✔ Succès' : r === 'DENIED' ? '✘ Refusé' : '⚠ Erreur'}</option>)}
            </select>
          </div>
          <div className="flex items-end">
            <button className="btn-secondary w-full" onClick={load}>🔄 Actualiser</button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-10 text-slate-400">Chargement...</div>
      ) : logs.length === 0 ? (
        <div className="text-center py-16 text-slate-400">Aucune entrée dans le journal</div>
      ) : (
        <>
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr>
                  <th className="table-th">Date / Heure</th>
                  <th className="table-th">Utilisateur</th>
                  <th className="table-th">Module</th>
                  <th className="table-th">Action</th>
                  <th className="table-th">Résultat</th>
                  <th className="table-th">Table</th>
                  <th className="table-th">ID</th>
                  <th className="table-th">Motif / Détails</th>
                </tr></thead>
                <tbody>
                  {slice.map((l) => (
                    <tr key={l.id} className={`border-t border-slate-100 hover:bg-slate-50 ${l.result === 'DENIED' || l.result === 'ERROR' ? 'bg-red-50/40' : ''}`}>
                      <td className="table-td whitespace-nowrap text-xs text-slate-500">{l.created_at}</td>
                      <td className="table-td">
                        <span className="font-medium">{l.username || '—'}</span>
                        {l.full_name && <span className="block text-xs text-slate-400">{l.full_name}</span>}
                      </td>
                      <td className="table-td">
                        <span className="text-xs font-medium text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">{l.module || '—'}</span>
                      </td>
                      <td className="table-td"><ActionBadge action={l.action} /></td>
                      <td className="table-td"><ResultBadge result={l.result} /></td>
                      <td className="table-td font-mono text-xs">{l.table_name}</td>
                      <td className="table-td font-mono text-xs text-slate-400">{l.record_id?.slice(0, 8) ?? '—'}</td>
                      <td className="table-td max-w-xs">
                        {l.reason && <p className="text-xs italic text-gray-600">📝 {l.reason}</p>}
                        <JsonDiff label="Ancienne valeur" raw={l.old_values} />
                        <JsonDiff label="Nouvelle valeur" raw={l.new_values} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="p-3 flex items-center justify-between text-xs text-slate-400 border-t">
              <span>{logs.length} entrée(s) au total — Page {page}/{totalPages}</span>
              <div className="flex gap-2">
                <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Préc.</button>
                <button className="btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Suiv. →</button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
