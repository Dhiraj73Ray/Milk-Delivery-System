import { useState } from "react"
import AdminShell from "../admin/AdminShell"
import SchedulePage from "../admin/SchedulePage"
import CustomersTable from "../components/CustomersTable"
import PartnersTable from "../components/PartnersTable"
import UsersTable from "../components/UsersTable"
import DSRTable from "../components/DSRTable"
import BillsTable from "../components/BillsTable"
import PaymentsTable from "../components/PaymentsTable"
import MilkRatesPage from "../admin/MilkRatesPage"

function DashboardPage() {
  const [activeSection, setActiveSection] = useState("customers")

  const menuItems = [
    { id: "customers", label: "Customers" },
    { id: "schedule", label: "Schedule" },
    { id: "partners", label: "Partners" },
    { id: "users", label: "Users" },
    { id: "dsr", label: "DSR" },
    { id: "bills", label: "Bills" },
    { id: "payments", label: "Payments" },
    { id: "milk_types", label: "Milk Types" },
  ]

  const activeLabel =
    menuItems.find((item) => item.id === activeSection)?.label || "Dashboard"

  return (
    <AdminShell
      title={activeLabel}
      activeSection={activeSection}
      onSectionChange={setActiveSection}
    >
      {activeSection === "schedule" ? (
        <SchedulePage />
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-mds-line overflow-hidden">
          <div className="p-4">
            {activeSection === "customers" && <CustomersTable />}
            {activeSection === "partners" && <PartnersTable />}
            {activeSection === "users" && <UsersTable />}
            {activeSection === "milk_types" && <MilkRatesPage />}
            {activeSection === "dsr" && <DSRTable />}
            {activeSection === "bills" && <BillsTable />}
            {activeSection === "payments" && <PaymentsTable />}
          </div>
        </div>
      )}
    </AdminShell>
  )
}

export default DashboardPage