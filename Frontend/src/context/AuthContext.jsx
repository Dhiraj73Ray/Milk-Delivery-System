import { createContext, useState, useContext, useEffect, useMemo } from "react"
import api from "../api"

const AuthContext = createContext()

export function AuthProvider({ children }) {
  const [role, setRole] = useState(null)
  const [partnerID, setPartnerID] = useState(null)
  const [partnerName, setPartnerName] = useState(null)   // 👈 new
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get("/auth/me")
      .then((res) => {
        setRole(res.data.role)
        setPartnerID(res.data.delivery_partner_id)
        setPartnerName(res.data.partner_name ?? null)     // 👈 new
      })
      .catch(() => {
        setRole(null); setPartnerID(null); setPartnerName(null)
      })
      .finally(() => setLoading(false))
  }, [])

  const login = (userData) => {
    setRole(userData.role)
    setPartnerID(userData.delivery_partner_id)
    setPartnerName(userData.partner_name ?? null)          // 👈 new
  }

  const logout = async () => {
    try { await api.post("/auth/logout") } catch (err) { console.error(err) }
    setRole(null); setPartnerID(null); setPartnerName(null)
  }

  const value = useMemo(
    () => ({ role, partnerID, partnerName, loading, login, logout }),
    [role, partnerID, partnerName, loading]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}