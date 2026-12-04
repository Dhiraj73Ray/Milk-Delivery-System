import LoginPage from "./pages/LoginPage"
import DashboardPage from "./pages/DashboardPage"
import PartnerPage from "./pages/PartnerPage"
import ProtectedRoute from "./components/ProtectedRoute"
import PartnerMobile from "./components/PartnerMobile"
import { Routes, Route, Navigate } from "react-router-dom"
import { useAuth } from "./context/AuthContext"

function App() {
  const { role, loading } = useAuth() // 👈 token removed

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
        role && homeForRole // 👈 Check role instead of token
          ? <Navigate to={homeForRole} replace />
          : <Navigate to="/login" replace />
      } />
      
      <Route path="/login" element={
        role && homeForRole // 👈 Check role instead of token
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