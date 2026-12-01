import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { format } from 'date-fns'

interface EntryForm {
  entry_date: string
  shift_id: string
  hour_slot: number
  station_id: string
  worker_id: string
  production_order_id: string
  planned_quantity: number | ''
  produced_quantity: number
  good_quantity: number
  rejected_quantity: number
  rework_quantity: number
  downtime_minutes: number
  remarks: string
}

export default function ProductionEntry() {
  const [stations, setStations] = useState<any[]>([])
  const [workers, setWorkers] = useState<any[]>([])
  const [shifts, setShifts] = useState<any[]>([])
  const [orders, setOrders] = useState<any[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [lastEntries, setLastEntries] = useState<any[]>([])

  const { register, handleSubmit, watch, setValue, reset, formState: { errors } } = useForm<EntryForm>({
    defaultValues: {
      entry_date: format(new Date(), 'yyyy-MM-dd'),
      hour_slot: new Date().getHours() || 1,
      produced_quantity: 0, good_quantity: 0, rejected_quantity: 0, rework_quantity: 0, downtime_minutes: 0
    }
  })

  const produced = watch('produced_quantity')
  const good = watch('good_quantity')
  const rejected = watch('rejected_quantity')

  useEffect(() => {
    // Auto-calculate good = produced - rejected
    if (+produced >= 0 && +rejected >= 0) {
      const calc = Math.max(0, +produced - +rejected)
      if (+good !== calc) setValue('good_quantity', calc)
    }
  }, [produced, rejected])

  useEffect(() => {
    Promise.all([api.get('/stations'), api.get('/workers'), api.get('/shifts'), api.get('/config/production-orders')])
      .then(([s, w, sh, o]) => { setStations(s.data.filter((x: any) => x.active)); setWorkers(w.data.filter((x: any) => x.active)); setShifts(sh.data); setOrders(o.data.filter((x: any) => x.status === 'open')) })
  }, [])

  useEffect(() => {
    // Load recent entries
    api.get('/production?from=' + format(new Date(), 'yyyy-MM-dd')).then(r => setLastEntries(r.data.slice(0, 10)))
  }, [])

  const onSubmit = async (data: EntryForm) => {
    setSubmitting(true)
    try {
      await api.post('/production', data)
      toast.success('Saisie enregistrée avec succès')
      const r = await api.get('/production?from=' + format(new Date(), 'yyyy-MM-dd'))
      setLastEntries(r.data.slice(0, 10))
      reset({ ...data, produced_quantity: 0, good_quantity: 0, rejected_quantity: 0, rework_quantity: 0, downtime_minutes: 0, remarks: '' })
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur lors de la saisie')
    } finally {
      setSubmitting(false)
    }
  }

  const statusBadge = (s: string) => {
    if (s === 'validated') return <span className="badge badge-green">Validé</span>
    if (s === 'locked') return <span className="badge badge-blue">Verrouillé</span>
    return <span className="badge badge-gray">Brouillon</span>
  }

  if (!stations.length || !shifts.length) {
    return (
      <div className="p-6 text-center py-20 text-slate-500">
        <div className="text-5xl mb-3">⚙️</div>
        <p className="font-medium">Configuration incomplète</p>
        <p className="text-sm mt-1">Configurez d'abord des postes et équipes.</p>
        <a href="/setup" className="btn-primary mt-4 inline-flex">Configurer →</a>
      </div>
    )
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Saisie horaire de production</h1>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form */}
        <div className="lg:col-span-2 card">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Date *</label>
                <input type="date" className="input" {...register('entry_date', { required: true })} />
                {errors.entry_date && <span className="text-red-500 text-xs">Requis</span>}
              </div>
              <div>
                <label className="label">Heure (créneau) *</label>
                <select className="input" {...register('hour_slot', { required: true, valueAsNumber: true })}>
                  {Array.from({ length: 24 }, (_, i) => i + 1).map(h => (
                    <option key={h} value={h}>{String(h).padStart(2,'0')}:00 – {String(h % 24).padStart(2,'0')}:59</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Équipe *</label>
                <select className="input" {...register('shift_id', { required: true })}>
                  <option value="">— Sélectionner —</option>
                  {shifts.map((s: any) => <option key={s.id} value={s.id}>{s.name} ({s.start_time}–{s.end_time})</option>)}
                </select>
                {errors.shift_id && <span className="text-red-500 text-xs">Requis</span>}
              </div>
              <div>
                <label className="label">Poste de travail *</label>
                <select className="input" {...register('station_id', { required: true })}>
                  <option value="">— Sélectionner —</option>
                  {stations.map((s: any) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
                </select>
                {errors.station_id && <span className="text-red-500 text-xs">Requis</span>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Opérateur *</label>
                <select className="input" {...register('worker_id', { required: true })}>
                  <option value="">— Sélectionner —</option>
                  {workers.map((w: any) => <option key={w.id} value={w.id}>{w.full_name} ({w.employee_id})</option>)}
                </select>
                {errors.worker_id && <span className="text-red-500 text-xs">Requis</span>}
              </div>
              <div>
                <label className="label">Ordre de fabrication (OF)</label>
                <select className="input" {...register('production_order_id')}>
                  <option value="">— Aucun —</option>
                  {orders.map((o: any) => <option key={o.id} value={o.id}>{o.order_number}{o.description ? ` – ${o.description}` : ''}</option>)}
                </select>
              </div>
            </div>

            <div className="border-t pt-4">
              <h3 className="text-sm font-semibold text-slate-700 mb-3">Quantités</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <div>
                  <label className="label">Qté prévue</label>
                  <input type="number" min="0" className="input" placeholder="Optionnel" {...register('planned_quantity', { valueAsNumber: true })} />
                </div>
                <div>
                  <label className="label">Qté produite *</label>
                  <input type="number" min="0" className="input" {...register('produced_quantity', { required: true, valueAsNumber: true, min: 0 })} />
                </div>
                <div>
                  <label className="label">Qté rejetée</label>
                  <input type="number" min="0" className="input" {...register('rejected_quantity', { valueAsNumber: true, min: 0 })} />
                </div>
                <div>
                  <label className="label">Qté bonne (auto)</label>
                  <input type="number" min="0" className="input bg-slate-50" {...register('good_quantity', { valueAsNumber: true })} readOnly />
                </div>
                <div>
                  <label className="label">Retouches</label>
                  <input type="number" min="0" className="input" {...register('rework_quantity', { valueAsNumber: true, min: 0 })} />
                </div>
                <div>
                  <label className="label">Arrêt (min)</label>
                  <input type="number" min="0" className="input" {...register('downtime_minutes', { valueAsNumber: true, min: 0 })} />
                </div>
              </div>
            </div>

            <div>
              <label className="label">Remarques</label>
              <textarea rows={2} className="input resize-none" placeholder="Observations, incidents, causes d'arrêt..." {...register('remarks')} />
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full">
              {submitting ? 'Enregistrement...' : '💾 Enregistrer la saisie'}
            </button>
          </form>
        </div>

        {/* Recent entries */}
        <div className="card overflow-hidden">
          <h3 className="section-title text-base">Saisies du jour</h3>
          {lastEntries.length === 0 ? (
            <p className="text-slate-400 text-sm text-center py-6">Aucune saisie aujourd'hui</p>
          ) : (
            <div className="space-y-2 overflow-y-auto max-h-96">
              {lastEntries.map((e: any) => (
                <div key={e.id} className="bg-slate-50 rounded-lg p-3 text-xs">
                  <div className="flex justify-between items-start">
                    <div className="font-medium">H{e.hour_slot} – {e.station_code}</div>
                    {statusBadge(e.status)}
                  </div>
                  <div className="text-slate-500 mt-1">{e.worker_name}</div>
                  <div className="flex gap-3 mt-1">
                    <span className="text-blue-600">Prod: {e.produced_quantity}</span>
                    <span className="text-green-600">Bon: {e.good_quantity}</span>
                    <span className="text-red-600">Rej: {e.rejected_quantity}</span>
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
