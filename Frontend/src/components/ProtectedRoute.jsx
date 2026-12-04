import { Navigate } from "react-router-dom"
import { useAuth } from "../context/AuthContext"

function ProtectedRoute({ children, allowedRole }) {
  const { token, role } = useAuth()

  const homeForRole =
    role === "admin"            ? "/dashboard" :
    role === "delivery_partner" ? "/partner"   :
    null

  // Not authenticated at all, or unknown role → login
  if (!token || !homeForRole) {
    return <Navigate to="/login" replace />
  }

  // Logged in, but wrong role → send them to THEIR home, not login
  if (allowedRole && role !== allowedRole) {
    return <Navigate to={homeForRole} replace />
  }

  return children
}

export default ProtectedRoute