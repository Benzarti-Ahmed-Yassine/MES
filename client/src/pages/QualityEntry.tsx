import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { format } from 'date-fns'

interface QualityEntryForm {
  entry_date: string
  operation_type: string
  hour_slot: number
  shift_id: string
  station_id: string
  worker_id: string
  defect_type_id: string
  production_order_id: string
  inspected_quantity: number
  conforming_quantity: number
  rejected_quantity: number
  rework_quantity: number
  remarks: string
}

export default function QualityEntry() {
  const [stations, setStations] = useState<any[]>([])
  const [workers, setWorkers] = useState<any[]>([])
  const [shifts, setShifts] = useState<any[]>([])
  const [orders, setOrders] = useState<any[]>([])
  const [defectTypes, setDefectTypes] = useState<any[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [recentEntries, setRecentEntries] = useState<any[]>([])

  const { register, handleSubmit, watch, reset, formState: { errors } } = useForm<QualityEntryForm>({
    defaultValues: {
      entry_date: format(new Date(), 'yyyy-MM-dd'),
      operation_type: 'OP7',
      hour_slot: new Date().getHours() || 1,
      shift_id: '',
      station_id: '',
      worker_id: '',
      defect_type_id: '',
      production_order_id: '',
      inspected_quantity: 0,
      conforming_quantity: 0,
      rejected_quantity: 0,
      rework_quantity: 0,
      remarks: ''
    }
  })

  const opType = watch('operation_type')

  const filteredDefects = defectTypes.filter(d => d.active && (d.operation_type === opType || d.operation_type === 'BOTH'))

  useEffect(() => {
    Promise.all([
      api.get('/stations'),
      api.get('/workers'),
      api.get('/shifts'),
      api.get('/config/production-orders'),
      api.get('/config/defect-types')
    ]).then(([s, w, sh, o, d]) => {
      setStations(s.data.filter((x: any) => x.active))
      setWorkers(w.data.filter((x: any) => x.active))
      setShifts(sh.data)
      setOrders(o.data.filter((x: any) => x.status === 'open'))
      setDefectTypes(d.data)
    })
    loadRecent()
  }, [])

  const loadRecent = () => {
    api.get('/quality?from=' + format(new Date(), 'yyyy-MM-dd')).then(r => setRecentEntries(r.data.slice(0, 10)))
  }

  const onSubmit = async (data: any) => {
    setSubmitting(true)
    try {
      await api.post('/quality', data)
      toast.success('Défaut qualité enregistré')
      loadRecent()
      reset({ ...data, inspected_quantity: 0, conforming_quantity: 0, rejected_quantity: 0, rework_quantity: 0, remarks: '', defect_type_id: '' })
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur')
    } finally {
      setSubmitting(false)
    }
  }

  if (!stations.length) {
    return (
      <div className="p-6 text-center py-20 text-slate-500">
        <div className="text-5xl mb-3">⚙️</div>
        <p className="font-medium">Configurez d'abord des postes et types de défauts</p>
        <a href="/setup" className="btn-primary mt-4 inline-flex">Configurer →</a>
      </div>
    )
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Saisie qualité – OP7 / OP9</h1>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {/* Operation type selector */}
            <div>
              <label className="label">Type d'opération *</label>
              <div className="flex gap-3">
                {['OP7', 'OP9'].map(op => (
                  <label key={op} className={`flex-1 flex items-center justify-center gap-2 p-3 rounded-lg border-2 cursor-pointer transition-colors ${opType === op ? 'border-blue-500 bg-blue-50 text-blue-700 font-semibold' : 'border-slate-200 hover:border-blue-300'}`}>
                    <input type="radio" value={op} {...register('operation_type')} className="sr-only" />
                    {op}
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div><label className="label">Date *</label><input type="date" className="input" {...register('entry_date', { required: true })} /></div>
              <div>
                <label className="label">Heure</label>
                <select className="input" {...register('hour_slot', { valueAsNumber: true })}>
                  {Array.from({ length: 24 }, (_, i) => i + 1).map(h => (
                    <option key={h} value={h}>H{h}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Équipe</label>
                <select className="input" {...register('shift_id')}><option value="">—</option>{shifts.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              </div>
              <div>
                <label className="label">Poste *</label>
                <select className="input" {...register('station_id', { required: true })}>
                  <option value="">— Sélectionner —</option>
                  {stations.map((s: any) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
                </select>
                {errors.station_id && <span className="text-red-500 text-xs">Requis</span>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Opérateur</label>
                <select className="input" {...register('worker_id')}><option value="">—</option>{workers.map((w: any) => <option key={w.id} value={w.id}>{w.full_name}</option>)}</select>
              </div>
              <div>
                <label className="label">Type de défaut *</label>
                <select className="input" {...register('defect_type_id', { required: true })}>
                  <option value="">— Sélectionner —</option>
                  {filteredDefects.map((d: any) => <option key={d.id} value={d.id}>{d.code} – {d.name}</option>)}
                </select>
                {errors.defect_type_id && <span className="text-red-500 text-xs">Requis</span>}
                {filteredDefects.length === 0 && <span className="text-yellow-600 text-xs">Aucun type de défaut pour {opType}. <a href="/configuration" className="underline">Configurer</a></span>}
              </div>
            </div>

            <div>
              <label className="label">OF</label>
              <select className="input" {...register('production_order_id')}><option value="">—</option>{orders.map((o: any) => <option key={o.id} value={o.id}>{o.order_number}</option>)}</select>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 border-t pt-4">
              <div><label className="label">Inspectés</label><input type="number" min="0" className="input" {...register('inspected_quantity', { valueAsNumber: true })} /></div>
              <div><label className="label">Conformes</label><input type="number" min="0" className="input" {...register('conforming_quantity', { valueAsNumber: true })} /></div>
              <div><label className="label">Rejetés</label><input type="number" min="0" className="input" {...register('rejected_quantity', { valueAsNumber: true })} /></div>
              <div><label className="label">Retouchés</label><input type="number" min="0" className="input" {...register('rework_quantity', { valueAsNumber: true })} /></div>
            </div>

            <div>
              <label className="label">Remarques</label>
              <textarea rows={2} className="input resize-none" {...register('remarks')} />
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full">
              {submitting ? 'Enregistrement...' : '💾 Enregistrer le défaut'}
            </button>
          </form>
        </div>

        {/* Recent */}
        <div className="card overflow-hidden">
          <h3 className="section-title text-base">Défauts du jour</h3>
          {recentEntries.length === 0 ? (
            <p className="text-slate-400 text-sm text-center py-6">Aucun défaut aujourd'hui</p>
          ) : (
            <div className="space-y-2 overflow-y-auto max-h-[500px]">
              {recentEntries.map((e: any) => (
                <div key={e.id} className="bg-slate-50 rounded-lg p-3 text-xs">
                  <div className="flex justify-between">
                    <span className={`badge ${e.operation_type === 'OP7' ? 'badge-blue' : 'badge-yellow'}`}>{e.operation_type}</span>
                    <span className="text-slate-400">H{e.hour_slot || '—'}</span>
                  </div>
                  <div className="font-medium mt-1">{e.defect_type_code} – {e.defect_type_name}</div>
                  <div className="text-slate-500">{e.station_code} · {e.worker_name || '—'}</div>
                  <div className="flex gap-3 mt-1 text-gray-600">
                    <span>Insp: {e.inspected_quantity}</span>
                    <span className="text-red-600">Rej: {e.rejected_quantity}</span>
                    <span className="text-yellow-600">Ret: {e.rework_quantity}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
