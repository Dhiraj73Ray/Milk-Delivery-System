import { useState } from "react"
import { NavLink, Navigate, Route, Routes } from "react-router-dom"
import TodayScreen from "./TodayScreen"
import ScheduleScreen from "./ScheduleScreen"
import CustomersScreen from "./CustomersScreen"
import ProfileScreen from "./ProfileScreen"
import { Icon } from "./Ui"

const TABS = [
  { to: "/partner", end: true, label: "Delivery", icon: "route" },
  { to: "/partner/schedule", label: "Schedule", icon: "calendar" },
  { to: "/partner/customers", label: "Customers", icon: "users" },
  { to: "/partner/me", label: "Profile", icon: "user" },
]

export default function PartnerApp() {
  const [partner, setPartner] = useState(null)

  return (
    <div className="min-h-screen bg-mds-ink/5">
      <div className="relative mx-auto max-w-md min-h-screen bg-mds-cream text-mds-ink shadow-xl pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
        <Routes>
          <Route index element={<TodayScreen partner={partner} setPartner={setPartner} />} />
          <Route path="schedule" element={<ScheduleScreen partner={partner} setPartner={setPartner} />} />
          <Route path="customers" element={<CustomersScreen />} />
          <Route path="me" element={<ProfileScreen partner={partner} />} />
          <Route path="*" element={<Navigate to="/partner" replace />} />
        </Routes>

        <nav className="fixed bottom-0 inset-x-0 z-30 pointer-events-none">
          <div className="mx-auto max-w-md bg-white border-t border-mds-line shadow-[0_-4px_14px_rgba(0,0,0,0.06)] pb-[env(safe-area-inset-bottom)] pointer-events-auto">
            <div className="grid grid-cols-4">
              {TABS.map((t) => (
                <NavLink key={t.to} to={t.to} end={t.end}
                  className={({ isActive }) =>
                    `relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${isActive ? "text-mds-green" : "text-gray-400"}`}>
                  {({ isActive }) => (
                    <>
                      {isActive && <span className="absolute top-0 h-[3px] w-10 rounded-b-full bg-mds-gold" />}
                      <Icon name={t.icon} className="w-6 h-6" />
                      {t.label}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        </nav>
      </div>
    </div>
  )
}