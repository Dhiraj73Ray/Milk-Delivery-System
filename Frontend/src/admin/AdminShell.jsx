import { useNavigate } from "react-router-dom"
import { useAuth } from "../context/AuthContext"

const ICON_PATHS = {
  dashboard: "M3 3h7v7H3V3zm11 0h7v7h-7V3zM3 14h7v7H3v-7zm11 0h7v7h-7v-7z",
  users: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z",
  calendar: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z",
  briefcase: "M20 7H4a2 2 0 00-2 2v8a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2zM8 7V5a2 2 0 012-2h4a2 2 0 012 2v2",
  card: "M3 10h18M7 15h2m4 0h2M5 6h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2z",
  receipt: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h10a2 2 0 012 2v14a2 2 0 01-2 2z",
  chart: "M4 19V5m0 14h16M8 15v-4m4 4V9m4 6v-2",
  user: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
  logout: "M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1",
  drop: "M12 3c3 4 6 7 6 11a6 6 0 11-12 0c0-4 3-7 6-11z",
}

function NavIcon({ name, className = "w-5 h-5" }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={ICON_PATHS[name]} />
    </svg>
  )
}

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard", disabled: true },
  { id: "customers", label: "Customers", icon: "users" },
  { id: "schedule", label: "Schedule", icon: "calendar" },
  { id: "partners", label: "Partners", icon: "briefcase" },
  { id: "payments", label: "Payments", icon: "card" },
  { id: "bills", label: "Bills", icon: "receipt" },
  { id: "dsr", label: "DSR", icon: "chart" },
  { id: "users", label: "Users", icon: "user" },
  { id: "milk_types", label: "Milk Types", icon: "drop" },
]

export default function AdminShell({ title, children, activeSection, onSectionChange }) {
  const { logout } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await logout()
    navigate("/login")
  }

  function handleNav(item) {
    if (item.disabled) return
    onSectionChange?.(item.id)
  }

  return (
    <div className="min-h-screen bg-mds-cream text-mds-ink md:flex">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:flex-col md:fixed md:inset-y-0 md:w-60 bg-mds-green text-white">
        <div className="h-16 px-4 flex items-center gap-3 border-b border-white/10">
          <div className="w-9 h-9 rounded-full bg-mds-gold/20 ring-2 ring-mds-gold flex items-center justify-center">
            <NavIcon name="drop" className="w-5 h-5 text-mds-gold" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight">Milk Delivery</p>
            <p className="text-[11px] text-white/50">Admin</p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeSection === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item)}
                disabled={item.disabled}
                aria-current={active ? "page" : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition
                  ${active
                    ? "bg-mds-gold/20 text-mds-gold"
                    : "text-white/75 hover:bg-white/10 hover:text-white"}
                  ${item.disabled ? "opacity-40 cursor-not-allowed" : ""}
                `}
              >
                <NavIcon name={item.icon} className="w-5 h-5 shrink-0" />
                <span className="truncate">{item.label}</span>
                {item.disabled && (
                  <span className="ml-auto text-[10px] uppercase tracking-wide text-white/40">soon</span>
                )}
              </button>
            )
          })}
        </nav>

        <div className="p-3 border-t border-white/10 text-[11px] text-white/40">
          MDS Admin
        </div>
      </aside>

      {/* Main column */}
      <div className="md:pl-60 flex-1 min-w-0">
        <header className="sticky top-0 z-40 bg-white border-b border-mds-line">
          <div className="h-12 md:h-14 px-4 md:px-6 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-base md:text-lg font-bold text-mds-ink truncate">{title}</h1>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-mds-crimson text-white text-sm font-semibold active:scale-95 transition"
            >
              <NavIcon name="logout" className="w-4 h-4" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        <main className="p-4 md:p-6 pb-24 md:pb-6">
          {children}
        </main>
      </div>

      {/* Mobile bottom nav: horizontal scroll so all items stay usable at 360px */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white border-t border-mds-line">
        <div className="flex overflow-x-auto scrollbar-hide">
          {NAV_ITEMS.map((item) => {
            const active = activeSection === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item)}
                disabled={item.disabled}
                aria-current={active ? "page" : undefined}
                className={`relative shrink-0 min-w-[64px] flex flex-col items-center gap-0.5 py-2 px-2 text-[10px] font-semibold
                  ${active ? "text-mds-green" : "text-gray-400"}
                  ${item.disabled ? "opacity-40" : ""}
                `}
              >
                {active && (
                  <span className="absolute top-0 h-[3px] w-8 rounded-b-full bg-mds-gold" />
                )}
                <NavIcon name={item.icon} className="w-5 h-5" />
                <span className="leading-none">{item.label}</span>
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}