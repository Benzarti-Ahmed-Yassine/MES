import { create } from 'zustand'
import api from '../lib/api'

interface User {
  id: string
  username: string
  fullName: string
  role: string
  delegatedRoles?: string[]
  stationScopes?: string[]
}

interface ImpersonatorBackup {
  token: string
  user: User
}

interface AuthState {
  user: User | null
  token: string | null
  impersonator: ImpersonatorBackup | null
  isLoading: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => void
  loadUser: () => Promise<void>
  startImpersonation: (targetToken: string, targetUser: User) => void
  stopImpersonation: () => void
}

const getStoredImpersonator = (): ImpersonatorBackup | null => {
  try {
    const raw = localStorage.getItem('lbm_impersonator')
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: localStorage.getItem('lbm_token'),
  impersonator: getStoredImpersonator(),
  isLoading: false,

  login: async (username, password) => {
    set({ isLoading: true })
    const { data } = await api.post('/auth/login', { username, password })
    localStorage.setItem('lbm_token', data.token)
    localStorage.removeItem('lbm_impersonator')
    set({ user: data.user, token: data.token, impersonator: null, isLoading: false })
  },

  logout: () => {
    localStorage.removeItem('lbm_token')
    localStorage.removeItem('lbm_impersonator')
    set({ user: null, token: null, impersonator: null })
  },

  loadUser: async () => {
    const token = localStorage.getItem('lbm_token')
    if (!token) return
    try {
      const { data } = await api.get('/auth/me')
      set({ user: data })
    } catch {
      localStorage.removeItem('lbm_token')
      localStorage.removeItem('lbm_impersonator')
      set({ user: null, token: null, impersonator: null })
    }
  },

  startImpersonation: (targetToken, targetUser) => {
    const { token, user, impersonator } = get()
    const backup = impersonator || (token && user ? { token, user } : null)
    if (backup) {
      localStorage.setItem('lbm_impersonator', JSON.stringify(backup))
    }
    localStorage.setItem('lbm_token', targetToken)
    set({ token: targetToken, user: targetUser, impersonator: backup })
  },

  stopImpersonation: () => {
    const backup = get().impersonator || getStoredImpersonator()
    if (!backup) return
    localStorage.setItem('lbm_token', backup.token)
    localStorage.removeItem('lbm_impersonator')
    set({ token: backup.token, user: backup.user, impersonator: null })
  }
}))
