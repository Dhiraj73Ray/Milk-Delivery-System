import { useEffect, useMemo, useState } from "react"
import api from "../api"
import { Icon, PartnerHeader, fmtQty } from "./ui"

export default function CustomersScreen() {
  const [customers, setCustomers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [q, setQ] = useState("")

  useEffect(() => {
    api.get("/customers/my/list")
      .then((res) => setCustomers(res.data))
      .catch(() => setError("Customers load nahi hue. Internet check karo."))
      .finally(() => setLoading(false))
  }, [])

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return customers
    return customers.filter((c) =>
      [c.name, c.phone, c.address].some((v) => (v || "").toLowerCase().includes(t)))
  }, [customers, q])

  return (
    <>
      <PartnerHeader title="Mere customers" eyebrow={loading ? " " : `${customers.length} customers`} />
      <main className="p-4 space-y-3">
        <div className="relative">
          <Icon name="search" className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Naam, phone ya address"
            className="w-full h-12 pl-11 pr-4 rounded-xl bg-white border border-mds-line text-mds-ink placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-mds-blue/40" />
        </div>

        {loading && [0, 1, 2].map((n) => <div key={n} className="h-24 rounded-2xl bg-white border border-mds-line animate-pulse" />)}
        {error && <p className="rounded-xl bg-white border border-mds-crimson/30 text-mds-crimson p-4 text-sm">{error}</p>}
        {!loading && !error && list.length === 0 && <p className="text-center text-gray-500 py-10">Koi customer nahi mila.</p>}

        {list.map((c) => (
          <article key={c.id} className="rounded-2xl bg-white border border-mds-line shadow-sm p-4 flex gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-mds-ink truncate">{c.name}</h3>
              <p className="text-sm text-gray-500 line-clamp-2">{c.address}</p>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-full bg-mds-blue text-white font-medium">{c.milk_type}</span>
                <span className="px-2.5 py-1 rounded-full bg-mds-cream border border-mds-line font-semibold">{fmtQty(c.default_quantity ?? 1)} L roz</span>
                {c.status !== "active" && <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-500 font-medium">Inactive</span>}
              </div>
            </div>
            <a href={`tel:${c.phone}`} aria-label={`Call ${c.name}`}
              className="self-center w-12 h-12 shrink-0 rounded-full bg-mds-gold text-mds-ink flex items-center justify-center active:scale-95">
              <Icon name="phone" />
            </a>
          </article>
        ))}
      </main>
    </>
  )
}