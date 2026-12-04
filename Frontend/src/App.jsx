import LoginPage from "./pages/LoginPage"
import DashboardPage from "./pages/DashboardPage"
import PartnerPage from "./pages/PartnerPage"
import ProtectedRoute from "./components/ProtectedRoute"
import PartnerMobile from "./components/PartnerMobile"
// import MobileTest from "./components/MobileTest"
import { Routes, Route, Navigate } from "react-router-dom"
import { useAuth } from "./context/AuthContext"

function App() {
  const { token, role, loading } = useAuth()

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <p>Loading your profile...</p>
      </div>
    )
  }

  const homeForRole =
  role === "admin"            ? "/dashboard" :
  role === "delivery_partner" ? "/partner"   :
  null

  return (
    <Routes>
      <Route path="/" element={
  token && homeForRole
    ? <Navigate to={homeForRole} replace />
    : <Navigate to="/login" replace />
} />
      
      <Route path="/login" element={
  token && homeForRole
    ? <Navigate to={homeForRole} replace />
    : <LoginPage />
} />
      
      <Route path="/dashboard" element={
        <ProtectedRoute allowedRole="admin">
          <DashboardPage />
        </ProtectedRoute>
      } />
      
      <Route path="/partner" element={
        <ProtectedRoute allowedRole="delivery_partner">
          <PartnerMobile />
        </ProtectedRoute>
      } />
    </Routes>
  )
}

export default App