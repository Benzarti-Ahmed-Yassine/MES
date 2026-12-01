import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../lib/api'
import toast from 'react-hot-toast'

type Step = 'welcome' | 'workshop' | 'shifts' | 'stations' | 'defects' | 'done'

export default function SetupWizard() {
  const navigate = useNavigate()
  const [step, setStep] = useState<Step>('welcome')
  const [config, setConfig] = useState({ app_name: 'Live Monitor', product_name: '', workshop_name: '', workshop_description: '' })
  const [shifts, setShifts] = useState([{ name: '', start_time: '07:00', end_time: '15:30' }])
  const [stations, setStations] = useState([{ code: '', name: '', operation_type: 'PRODUCTION', daily_target: 0, hourly_target: 0 }])
  const [defectTypes, setDefectTypes] = useState<{ code: string; name: string; operation_type: string }[]>([])
  const [loading, setLoading] = useState(false)
  const [workshopId, setWorkshopId] = useState('')

  const steps: Step[] = ['welcome', 'workshop', 'shifts', 'stations', 'defects', 'done']
  const currentIdx = steps.indexOf(step)

  const handleSave = async () => {
    setLoading(true)
    try {
      // Save config
      await api.put('/config', { app_name: config.app_name, product_name: config.product_name, setup_complete: 'true' })
      // Save workshop
      const wResp = await api.post('/config/workshops', { name: config.workshop_name || 'Atelier Principal', description: config.workshop_description })
      const wid = wResp.data.id
      setWorkshopId(wid)
      // Save shifts
      for (const s of shifts) {
        await api.post('/shifts', { ...s, workshop_id: wid })
      }
      // Save stations
      for (const s of stations) {
        await api.post('/stations', { ...s, workshop_id: wid })
      }
      // Save defect types
      for (const d of defectTypes) {
        await api.post('/config/defect-types', d)
      }
      setStep('done')
      toast.success('Configuration initiale enregistrée!')
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Erreur lors de la configuration')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-blue-950 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden">
        {/* Progress */}
        <div className="bg-blue-600 p-6 text-white">
          <h1 className="text-xl font-bold mb-1">Assistant de configuration</h1>
          <p className="text-blue-200 text-sm">Configurez votre atelier avant la première utilisation</p>
          <div className="flex gap-2 mt-4">
            {steps.slice(0, -1).map((s, i) => (
              <div key={s} className={`flex-1 h-1.5 rounded-full ${i <= currentIdx ? 'bg-white' : 'bg-blue-400/40'}`} />
            ))}
          </div>
        </div>

        <div className="p-8">
          {step === 'welcome' && (
            <div>
              <h2 className="text-lg font-semibold mb-2">Bienvenue sur Livebox Monitor</h2>
              <p className="text-gray-600 text-sm mb-4">Cet assistant va vous aider à configurer votre atelier en quelques étapes. Vous pourrez modifier tous ces paramètres ultérieurement.</p>
              <div className="grid grid-cols-2 gap-3 my-6">
                {[['📊', 'Tableau de bord temps réel'], ['✏️', 'Saisie horaire'], ['🔍', 'Suivi qualité configurable'], ['📥', 'Export Excel avec graphes']].map(([icon, label]) => (
                  <div key={label} className="flex items-center gap-2 text-sm text-slate-700 bg-slate-50 rounded-lg p-3">
                    <span className="text-xl">{icon}</span>{label}
                  </div>
                ))}
              </div>
              <button className="btn-primary w-full" onClick={() => setStep('workshop')}>Commencer →</button>
            </div>
          )}

          {step === 'workshop' && (
            <div>
              <h2 className="text-lg font-semibold mb-4">Informations de l'atelier</h2>
              <div className="space-y-4">
                <div>
                  <label className="label">Nom de l'application</label>
                  <input className="input" value={config.app_name} onChange={e => setConfig(c => ({ ...c, app_name: e.target.value }))} />
                </div>
                <div>
                  <label className="label">Produit fabriqué</label>
                  <input className="input" value={config.product_name} onChange={e => setConfig(c => ({ ...c, product_name: e.target.value }))} />
                </div>
                <div>
                  <label className="label">Nom de l'atelier</label>
                  <input className="input" value={config.workshop_name} onChange={e => setConfig(c => ({ ...c, workshop_name: e.target.value }))} placeholder="Ex: Atelier Injection/Assemblage" />
                </div>
                <div>
                  <label className="label">Description (optionnel)</label>
                  <input className="input" value={config.workshop_description} onChange={e => setConfig(c => ({ ...c, workshop_description: e.target.value }))} />
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button className="btn-secondary flex-1" onClick={() => setStep('welcome')}>← Retour</button>
                <button className="btn-primary flex-1" onClick={() => setStep('shifts')}>Suivant →</button>
              </div>
            </div>
          )}

          {step === 'shifts' && (
            <div>
              <h2 className="text-lg font-semibold mb-4">Équipes de travail</h2>
              <div className="space-y-3">
                {shifts.map((sh, i) => (
                  <div key={i} className="border border-slate-200 rounded-lg p-3 grid grid-cols-3 gap-2">
                    <input className="input" placeholder="Nom équipe" value={sh.name} onChange={e => setShifts(s => s.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
                    <input className="input" type="time" value={sh.start_time} onChange={e => setShifts(s => s.map((x, j) => j === i ? { ...x, start_time: e.target.value } : x))} />
                    <div className="flex gap-2">
                      <input className="input flex-1" type="time" value={sh.end_time} onChange={e => setShifts(s => s.map((x, j) => j === i ? { ...x, end_time: e.target.value } : x))} />
                      {shifts.length > 1 && <button className="btn-danger btn-sm" onClick={() => setShifts(s => s.filter((_, j) => j !== i))}>✕</button>}
                    </div>
                  </div>
                ))}
                <button className="btn-secondary btn-sm" onClick={() => setShifts(s => [...s, { name: '', start_time: '06:00', end_time: '14:00' }])}>+ Ajouter une équipe</button>
              </div>
              <div className="flex gap-3 mt-6">
                <button className="btn-secondary flex-1" onClick={() => setStep('workshop')}>← Retour</button>
                <button className="btn-primary flex-1" onClick={() => setStep('stations')}>Suivant →</button>
              </div>
            </div>
          )}

          {step === 'stations' && (
            <div>
              <h2 className="text-lg font-semibold mb-4">Postes de travail</h2>
              <div className="space-y-3">
                {stations.map((st, i) => (
                  <div key={i} className="border border-slate-200 rounded-lg p-3">
                    <div className="grid grid-cols-2 gap-2 mb-2">
                      <div>
                        <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">Code du poste</label>
                        <input className="input" placeholder="ex: OP1" value={st.code} onChange={e => setStations(s => s.map((x, j) => j === i ? { ...x, code: e.target.value } : x))} />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">Nom du poste</label>
                        <input className="input" placeholder="ex: Colle sur le bord" value={st.name} onChange={e => setStations(s => s.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 items-end">
                      <div>
                        <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">Nature de l'opération</label>
                        <select className="input" value={st.operation_type} onChange={e => setStations(s => s.map((x, j) => j === i ? { ...x, operation_type: e.target.value } : x))}>
                          <option value="PRODUCTION">Production</option>
                          <option value="QUALITE">Contrôle Qualité</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">Obj. / Jour (pièces)</label>
                        <input className="input" type="number" placeholder="ex: 800" value={st.daily_target} onChange={e => setStations(s => s.map((x, j) => j === i ? { ...x, daily_target: +e.target.value } : x))} />
                      </div>
                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <label className="text-xs font-semibold text-slate-500 uppercase">Obj. / Heure</label>
                          {stations.length > 1 && <button type="button" className="text-red-500 hover:text-red-700 text-xs font-bold" onClick={() => setStations(s => s.filter((_, j) => j !== i))}>Supprimer ✕</button>}
                        </div>
                        <input className="input" type="number" placeholder="ex: 100" value={st.hourly_target} onChange={e => setStations(s => s.map((x, j) => j === i ? { ...x, hourly_target: +e.target.value } : x))} />
                      </div>
                    </div>
                  </div>
                ))}
                <button className="btn-secondary btn-sm" onClick={() => setStations(s => [...s, { code: '', name: '', operation_type: 'PRODUCTION', daily_target: 0, hourly_target: 0 }])}>+ Ajouter un poste</button>
              </div>
              <div className="flex gap-3 mt-6">
                <button className="btn-secondary flex-1" onClick={() => setStep('shifts')}>← Retour</button>
                <button className="btn-primary flex-1" onClick={() => setStep('defects')}>Suivant →</button>
              </div>
            </div>
          )}

          {step === 'defects' && (
            <div>
              <h2 className="text-lg font-semibold mb-1">Types de défauts qualité</h2>
              <p className="text-xs text-slate-500 mb-3">Ajoutez les défauts à surveiller et associez-les à un poste de contrôle qualité (ou à tous).</p>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {defectTypes.length === 0 && <div className="text-sm text-slate-400 py-4 text-center border border-dashed rounded-lg">Aucun défaut configuré pour le moment. Cliquez sur "+ Ajouter" ci-dessous.</div>}
                {defectTypes.map((d, i) => (
                  <div key={i} className="grid grid-cols-3 gap-2 items-center">
                    <input className="input" placeholder="Code (ex: BAV)" value={d.code} onChange={e => setDefectTypes(s => s.map((x, j) => j === i ? { ...x, code: e.target.value } : x))} />
                    <input className="input" placeholder="Nom du défaut" value={d.name} onChange={e => setDefectTypes(s => s.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
                    <div className="flex gap-2">
                      <select className="input flex-1" value={d.operation_type} onChange={e => setDefectTypes(s => s.map((x, j) => j === i ? { ...x, operation_type: e.target.value } : x))}>
                        <option value="ALL">Tous les postes</option>
                        {stations.filter(st => st.code.trim() !== '').map((st, idx) => (
                          <option key={idx} value={st.code}>{st.code} {st.operation_type === 'QUALITE' ? '(Qualité)' : ''}</option>
                        ))}
                      </select>
                      <button className="btn-danger btn-sm" onClick={() => setDefectTypes(s => s.filter((_, j) => j !== i))}>✕</button>
                    </div>
                  </div>
                ))}
              </div>
              <button className="btn-secondary btn-sm mt-2" onClick={() => setDefectTypes(s => [...s, { code: '', name: '', operation_type: 'ALL' }])}>+ Ajouter un défaut</button>
              <div className="flex gap-3 mt-6">
                <button className="btn-secondary flex-1" onClick={() => setStep('stations')}>← Retour</button>
                <button className="btn-primary flex-1" onClick={handleSave} disabled={loading}>{loading ? 'Enregistrement...' : 'Terminer la configuration'}</button>
              </div>
            </div>
          )}

          {step === 'done' && (
            <div className="text-center">
              <div className="text-6xl mb-4">✅</div>
              <h2 className="text-xl font-semibold mb-2">Configuration terminée !</h2>
              <p className="text-gray-600 text-sm mb-6">Votre atelier est prêt. Vous pouvez maintenant ajouter des opérateurs et commencer la saisie de production.</p>
              <button className="btn-primary" onClick={() => navigate('/')}>Accéder au tableau de bord →</button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
