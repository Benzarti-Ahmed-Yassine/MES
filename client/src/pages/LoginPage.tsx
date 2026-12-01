import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../stores/authStore'
import toast from 'react-hot-toast'

export default function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const { login } = useAuthStore()
  const navigate = useNavigate()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      await login(username, password)
      navigate('/')
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Identifiant ou mot de passe incorrect')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(135deg, #0a0f1e 0%, #0d1b35 50%, #0a0f1e 100%)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
        position: 'relative', overflow: 'hidden',
      }}
    >
      {/* Background decorative circles */}
      <div style={{ position: 'absolute', top: -120, right: -120, width: 400, height: 400, borderRadius: '50%', background: 'rgba(37,99,235,0.08)', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', bottom: -100, left: -100, width: 350, height: 350, borderRadius: '50%', background: 'rgba(79,70,229,0.07)', pointerEvents: 'none' }} />

      <div style={{ width: '100%', maxWidth: 380, position: 'relative', zIndex: 1 }}>

        {/* Logo block */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: 60, height: 60, borderRadius: 16,
            background: 'linear-gradient(135deg,#2563eb,#1d4ed8)',
            boxShadow: '0 8px 32px rgba(37,99,235,0.45)',
            marginBottom: 16,
            fontSize: 22, fontWeight: 800, color: '#fff', letterSpacing: '-1px',
          }}>RS</div>
          <div style={{ color: '#fff', fontSize: 22, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.2 }}>
            Reglisse
          </div>
          <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: 12, letterSpacing: '0.12em', marginTop: 4, textTransform: 'uppercase' }}>
            Sagemcom · Suivi de Production MES
          </div>
        </div>

        {/* Login card */}
        <div style={{
          background: '#fff',
          borderRadius: 20,
          padding: '32px 28px',
          boxShadow: '0 24px 64px rgba(0,0,0,0.3)',
          border: '1px solid rgba(255,255,255,0.08)',
        }}>
          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>Connexion</div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>Accès sécurisé à votre espace de travail</div>
          </div>

          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: 16 }}>
              <label className="label">Identifiant</label>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                className="input"
                placeholder="Votre identifiant"
                autoComplete="username"
                autoFocus
                required
              />
            </div>
            <div style={{ marginBottom: 24 }}>
              <label className="label">Mot de passe</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="input"
                placeholder="••••••••"
                autoComplete="current-password"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary"
              style={{ width: '100%', padding: '10px 0', fontSize: 14 }}
            >
              {loading ? (
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <span style={{ width: 14, height: 14, border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', borderRadius: '50%', display: 'inline-block', animation: 'spin 0.6s linear infinite' }} />
                  Connexion en cours…
                </span>
              ) : 'Se connecter'}
            </button>
          </form>

          <div style={{
            marginTop: 20, padding: '10px 14px',
            background: '#f0f9ff', borderRadius: 10,
            border: '1px solid #bae6fd',
            fontSize: 11, color: '#0369a1', lineHeight: 1.6,
          }}>
            <strong>Première connexion :</strong> admin / admin123<br />
            Veuillez changer votre mot de passe après la première connexion.
          </div>
        </div>

        <div style={{ textAlign: 'center', marginTop: 20, fontSize: 11, color: 'rgba(255,255,255,0.2)' }}>
          Reglisse / Sagemcom MES · v2.0
        </div>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}
