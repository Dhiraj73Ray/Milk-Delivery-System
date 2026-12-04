import { createContext, useState, useContext, useEffect, useMemo } from "react"
import api from "../api"

const AuthContext = createContext()

export function AuthProvider({ children }) {
  const [role, setRole] = useState(null)
  const [partnerID, setPartnerID] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // On app load, ask backend "Who am I?" via the HttpOnly cookie
    api.get("/auth/me")
      .then((res) => {
        setRole(res.data.role)
        setPartnerID(res.data.delivery_partner_id)
      })
      .catch((err) => {
        // 401 means not logged in or cookie expired. Do nothing.
        setRole(null)
        setPartnerID(null)
      })
      .finally(() => {
        setLoading(false)
      })
  }, [])

  const login = (userData) => {
    // Backend already set the cookie. We just save the UI state.
    setRole(userData.role)
    setPartnerID(userData.delivery_partner_id)
  }

  const logout = async () => {
    try {
      await api.post("/auth/logout") // Backend clears cookie
    } catch (err) {
      console.error("Logout failed", err)
    }
    setRole(null)
    setPartnerID(null)
  }

  const value = useMemo(
    () => ({ role, partnerID, loading, login, logout }),
    [role, partnerID, loading]
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}