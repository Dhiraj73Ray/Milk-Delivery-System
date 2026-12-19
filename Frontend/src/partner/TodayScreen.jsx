import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import api from "../api"
import { useAuth } from "../context/AuthContext"
import DeliveryCard from "./DeliveryCard"
import { Icon, PartnerHeader, WEEKDAY, MONTH, addDays, fmtQty, fromISO, toISO, useToast } from "./Ui"

const STATUS_GROUPS = [
  ["pending", "Baaki"],
  ["done", "Ho gaya"],
  ["cancelled", "Cancel kiya"],
  ["skipped", "Admin ne roka"],
]
const FILTERS = [
  { key: "all", label: "Sab" },
  { key: "pending", label: "Baaki" },
  { key: "done", label: "Ho gaya" },
  { key: "other", label: "Cancel" },
]

function summarize(items) {
  const s = { total: items.length, pending: 0, done: 0, cancelled: 0, skipped: 0, planned: 0, delivered: 0 }
  for (const i of items) {
    s[i.status] = (s[i.status] || 0) + 1
    if (!i.plan.skip) s.planned += i.plan.quantity
    if (i.status === "done") s.delivered += i.log?.quantity || 0
  }
  return s
}

// Server jawab dene se pehle hi card badal do (network slow ho toh bhi turant dikhe)
function optimistic(item, payload) {
  if (payload.status === "pending") {
    return { ...item, status: item.plan.skip ? "skipped" : "pending", log: null }
  }
  const qty = payload.status === "done" ? payload.quantity ?? item.plan.quantity : 0
  const milk = payload.milk_type || item.plan.milk_type
  const same = qty === item.plan.quantity && milk === item.plan.milk_type
  return {
    ...item,
    status: payload.status,
    log: {
      log_id: item.log?.log_id ?? null, quantity: qty, milk_type: milk, rate_applied: null,
      amount: payload.status === "done" ? (same ? item.plan.amount : null) : 0, time: null,
    },
  }
}

function dayTitle(day, today, tomorrow) {
  if (day === today) return "Aaj ki delivery"
  if (day === tomorrow) return "Kal ka plan"
  const d = fromISO(day)
  return `${WEEKDAY[d.getDay()]}, ${d.getDate()} ${MONTH[d.getMonth()]}`
}

export default function TodayScreen({ partner, setPartner }) {
  const { partnerID } = useAuth()
  const today = toISO(new Date())
  const tomorrow = toISO(addDays(new Date(), 1))

  const [day, setDay] = useState(today)
  const [sort, setSort] = useState("status")
  const [filter, setFilter] = useState("all")
  const [items, setItems] = useState([])
  const [milkTypes, setMilkTypes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState({})
  const [toastNode, toast] = useToast()
  const lastLoad = useRef(0)

  const readOnly = day > today

  const load = useCallback(async (silent = false) => {
    if (!partnerID) return
    if (!silent) { setLoading(true); setError("") }
    try {
      const res = await api.get(`/schedule/partner/${partnerID}/date/${day}`, { params: { sort } })
      setItems(res.data.items)
      setMilkTypes(res.data.milk_types || [])
      if (res.data.partner) setPartner?.(res.data.partner)
      lastLoad.current = Date.now()
    } catch {
      if (!silent) setError("List load nahi hui. Internet check karke dobara try karo.")
    } finally {
      if (!silent) setLoading(false)
    }
  }, [partnerID, day, sort, setPartner])

  useEffect(() => { load() }, [load])

  // Phone background se wapas aaye (admin ne kuch badla ho sakta hai)
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastLoad.current > 45000) load(true)
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [load])

  async function act(item, payload) {
    const id = item.customer_id
    const before = item
    setBusy((b) => ({ ...b, [id]: true }))
    setItems((list) => list.map((i) => (i.customer_id === id ? optimistic(i, payload) : i)))
    try {
      const res = await api.put(`/schedule/partner/${partnerID}/date/${day}/customer/${id}`, payload)
      if (res.data.item) setItems((list) => list.map((i) => (i.customer_id === id ? res.data.item : i)))
    } catch (err) {
      setItems((list) => list.map((i) => (i.customer_id === id ? before : i)))
      toast(err.response?.data?.detail || "Save nahi hua. Dobara try karo.")
    } finally {
      setBusy((b) => { const n = { ...b }; delete n[id]; return n })
    }
  }

  const summary = useMemo(() => summarize(items), [items])
  const handled = summary.total - summary.pending
  const pct = summary.total ? Math.round((handled / summary.total) * 100) : 0

  const visible = useMemo(() => items.filter((i) => {
    if (filter === "pending") return i.status === "pending"
    if (filter === "done") return i.status === "done"
    if (filter === "other") return i.status === "cancelled" || i.status === "skipped"
    return true
  }), [items, filter])

  const groups = useMemo(() => {
    if (sort === "area") {
      const map = new Map()
      for (const i of visible) {
        const k = i.area || "Bina area ke"
        if (!map.has(k)) map.set(k, [])
        map.get(k).push(i)
      }
      return [...map.entries()].map(([title, list]) => ({ title, list }))
    }
    return STATUS_GROUPS
      .map(([key, title]) => ({ title, list: visible.filter((i) => i.status === key) }))
      .filter((g) => g.list.length)
  }, [visible, sort])

  // date strip: pichhle 5 din + aaj + kal, aur agar koi purani date chuni ho toh wo bhi
  const strip = useMemo(() => {
    const base = Array.from({ length: 7 }, (_, i) => toISO(addDays(new Date(), i - 5)))
    return base.includes(day) ? base : [day, ...base]
  }, [day])

  return (
    <>
      <PartnerHeader
        tall
        eyebrow="🙏 Namaste"
        title={partner?.name || "Delivery Partner"}
        right={
          <button onClick={() => load()} aria-label="Refresh"
            className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center active:scale-95">
            <Icon name="refresh" className={`w-5 h-5 ${loading ? "animate-spin" : ""}`} />
          </button>
        }
      />

      <main className="px-4 -mt-9 space-y-4">
        {/* date strip + progress */}
        <section className="bg-white rounded-2xl border border-mds-line shadow-md p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-mds-ink">{dayTitle(day, today, tomorrow)}</h2>
            <label className="relative inline-flex items-center gap-1.5 text-sm font-semibold text-mds-blue cursor-pointer">
              <Icon name="calendar" className="w-4 h-4" /> Date
              <input type="date" max={tomorrow} value={day}
                onChange={(e) => e.target.value && setDay(e.target.value)}
                className="absolute inset-0 opacity-0 cursor-pointer" aria-label="Date chuno" />
            </label>
          </div>

          <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1 pb-1">
            {strip.map((iso) => {
              const d = fromISO(iso)
              const selected = iso === day
              return (
                <button key={iso} onClick={() => setDay(iso)}
                  className="shrink-0 w-12 flex flex-col items-center gap-1 active:scale-95">
                  <span className="text-[11px] text-gray-500">{iso === today ? "Aaj" : iso === tomorrow ? "Kal" : WEEKDAY[d.getDay()]}</span>
                  <span className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold border ${
                    selected ? "bg-mds-blue text-white border-mds-blue"
                             : iso === tomorrow ? "bg-mds-saffron/20 text-[#8A5A00] border-mds-saffron/50"
                             : "bg-white text-mds-ink border-mds-line"}`}>
                    {d.getDate()}
                  </span>
                  <span className={`w-1.5 h-1.5 rounded-full ${iso === today ? "bg-mds-gold" : "bg-transparent"}`} />
                </button>
              )
            })}
          </div>

          {!loading && !error && summary.total > 0 && (
            <div className="mt-3 pt-3 border-t border-mds-line">
              {readOnly ? (
                <>
                  <div className="flex items-end justify-between">
                    <p className="text-sm text-gray-600">
                      <span className="text-2xl font-bold text-mds-ink">{summary.total - summary.skipped}</span>
                      <span className="font-semibold"> customers</span>
                      {summary.skipped > 0 && <span className="text-gray-400"> · {summary.skipped} skip</span>}
                    </p>
                    <p className="text-sm font-semibold text-mds-blue">{fmtQty(summary.planned)} L plan</p>
                  </div>
                  <p className="mt-3 text-xs text-[#8A5A00] bg-mds-saffron/15 rounded-lg px-3 py-2">
                    Ye kal ka plan hai. Dekh sakte ho, delivery kal hi log hogi.
                  </p>
                </>
              ) : (
              <>
              <div className="flex items-end justify-between mb-2">
                <p className="text-sm text-gray-600">
                  <span className="text-2xl font-bold text-mds-ink">{handled}</span>
                  <span className="font-semibold"> / {summary.total}</span> ho gaye
                </p>
                <p className="text-sm font-semibold text-mds-blue">
                  {fmtQty(summary.delivered)} / {fmtQty(summary.planned)} L
                </p>
              </div>
              <div className="h-2.5 rounded-full bg-mds-cream overflow-hidden">
                <div className="h-full rounded-full bg-mds-blue transition-all duration-500" style={{ width: `${pct}%` }} />
              </div>
              </>
              )}
            </div>
          )}
        </section>

        {/* controls */}
        {!loading && !error && summary.total > 0 && (
          <section className="space-y-3">
            {!readOnly && <div className="flex gap-2 overflow-x-auto scrollbar-hide">
              {FILTERS.map((f) => {
                const count = f.key === "all" ? summary.total : f.key === "other" ? summary.cancelled + summary.skipped : summary[f.key]
                return (
                  <button key={f.key} onClick={() => setFilter(f.key)}
                    className={`shrink-0 px-4 h-10 rounded-full text-sm font-semibold border active:scale-95 transition ${
                      filter === f.key ? "bg-mds-green text-white border-mds-green" : "bg-white text-mds-ink border-mds-line"}`}>
                    {f.label} <span className={filter === f.key ? "text-mds-gold" : "text-gray-400"}>{count}</span>
                  </button>
                )
              })}
            </div>}
            <div className="inline-flex rounded-xl bg-white border border-mds-line p-1">
              {[["status", "Status wise"], ["area", "Area wise"]].map(([k, label]) => (
                <button key={k} onClick={() => setSort(k)}
                  className={`px-4 h-9 rounded-lg text-sm font-semibold transition ${
                    sort === k ? "bg-mds-blue text-white" : "text-gray-600"}`}>
                  {label}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* list */}
        {loading && (
          <div className="space-y-3" aria-busy="true">
            {[0, 1, 2].map((n) => <div key={n} className="h-40 rounded-2xl bg-white border border-mds-line animate-pulse" />)}
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-white border border-mds-crimson/30 p-5 text-center">
            <Icon name="alert" className="w-8 h-8 mx-auto text-mds-crimson" />
            <p className="mt-2 text-sm text-mds-ink">{error}</p>
            <button onClick={() => load()} className="mt-3 px-5 h-11 rounded-xl bg-mds-gold font-bold text-mds-ink active:scale-95">Dobara try karo</button>
          </div>
        )}

        {!loading && !error && summary.total === 0 && (
          <div className="rounded-2xl bg-white border border-mds-line p-8 text-center text-gray-500">
            <Icon name="users" className="w-10 h-10 mx-auto text-gray-300" />
            <p className="mt-2 font-semibold text-mds-ink">Koi customer nahi mila</p>
            <p className="text-sm">Admin se customers assign karwao.</p>
          </div>
        )}

        {!loading && !error && summary.total > 0 && visible.length === 0 && (
          <p className="text-center text-gray-500 py-8">Is filter mein kuch nahi hai.</p>
        )}

        {!loading && !error && groups.map((g) => (
          <section key={g.title} className="space-y-3">
            <h3 className="px-1 text-xs font-bold tracking-wide uppercase text-gray-500">
              {g.title} · {g.list.length}
            </h3>
            {g.list.map((item) => (
              <DeliveryCard key={item.customer_id} item={item} readOnly={readOnly} milkTypes={milkTypes}
                busy={!!busy[item.customer_id]} showArea={sort === "status"} onAct={act} />
            ))}
          </section>
        ))}
      </main>
      {toastNode}
    </>
  )
}