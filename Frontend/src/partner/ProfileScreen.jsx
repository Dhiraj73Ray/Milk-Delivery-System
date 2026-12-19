import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import api from "../api"
import { useAuth } from "../context/AuthContext"
import { Icon, MONTH, PartnerHeader, fmtQty } from "./Ui"

export default function ProfileScreen({ partner }) {
  const { partnerID, logout } = useAuth()
  const navigate = useNavigate()
  const now = new Date()
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
  const [stats, setStats] = useState(null)

  useEffect(() => {
    if (!partnerID) return
    api.get(`/dsr/partner/${partnerID}/month/${month}`).then((r) => setStats(r.data)).catch(() => setStats(false))
  }, [partnerID, month])

  async function handleLogout() {
    await logout()
    navigate("/login")
  }

  const tiles = stats
    ? [["Deliveries", stats.done], ["Litres", fmtQty(stats.total_litres)], ["Cancel", stats.cancelled]]
    : null

  return (
    <>
      <PartnerHeader title={partner?.name || "Delivery Partner"} eyebrow={partner?.area || `Partner #${partnerID ?? ""}`} />
      <main className="p-4 space-y-4">
        <section className="rounded-2xl bg-white border border-mds-line shadow-sm p-4">
          <h2 className="font-bold text-mds-ink mb-3">Is mahine ({MONTH[now.getMonth()]} {now.getFullYear()})</h2>
          {stats === null && <div className="h-16 rounded-xl bg-mds-cream animate-pulse" />}
          {stats === false && <p className="text-sm text-gray-500">Abhi numbers nahi mil paaye.</p>}
          {tiles && (
            <div className="grid grid-cols-3 gap-3">
              {tiles.map(([label, value]) => (
                <div key={label} className="rounded-xl bg-mds-cream border border-mds-line py-3 text-center">
                  <p className="text-2xl font-bold text-mds-blue tabular-nums">{value}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{label}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <button onClick={handleLogout}
          className="w-full h-12 rounded-xl border border-mds-crimson/40 bg-white text-mds-crimson font-semibold flex items-center justify-center gap-2 active:scale-[0.98]">
          <Icon name="logout" className="w-5 h-5" /> Logout
        </button>
      </main>
    </>
  )
}