import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import api from "../api"
import { useAuth } from "../context/AuthContext"
import {
  Icon, PartnerHeader, WEEKDAY, MONTH, addDays, fmtQty, fromISO, toISO,
} from "./Ui"

function dayTitle(day, today, tomorrow) {
  if (day === today) return "Aaj ka pickup"
  if (day === tomorrow) return "Kal ka pickup"
  const d = fromISO(day)
  return `${WEEKDAY[d.getDay()]}, ${d.getDate()} ${MONTH[d.getMonth()]}`
}

export default function ScheduleScreen({ partner, setPartner }) {
  const { partnerID } = useAuth()
  const today = toISO(new Date())
  const tomorrow = toISO(addDays(new Date(), 1))

  const [day, setDay] = useState(today)
  const [items, setItems] = useState([])
  const [milkTypes, setMilkTypes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [groupMode, setGroupMode] = useState("milk") // area | milk
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("all") // all|changed|skipped|done|pending
  const [milkFilter, setMilkFilter] = useState("")
  const [areaFilter, setAreaFilter] = useState("")
  const [expandedId, setExpandedId] = useState(null)
  const lastLoad = useRef(0)

  const load = useCallback(async (silent = false) => {
    if (!partnerID) return
    if (!silent) { setLoading(true); setError("") }
    try {
      const res = await api.get(`/schedule/partner/${partnerID}/date/${day}`, {
        params: { sort: "area" },
      })
      setItems(res.data.items || [])
      setMilkTypes(res.data.milk_types || [])
      if (res.data.partner) setPartner?.(res.data.partner)
      lastLoad.current = Date.now()
    } catch {
      if (!silent) setError("Sheet load nahi hui. Internet check karke dobara try karo.")
    } finally {
      if (!silent) setLoading(false)
    }
  }, [partnerID, day, setPartner])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastLoad.current > 45000) load(true)
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [load])

  useEffect(() => { setExpandedId(null) }, [day])

  const milkOrder = useMemo(() => {
    const map = new Map()
    milkTypes.forEach((m, idx) => { if (m?.milk_type) map.set(m.milk_type, idx) })
    return map
  }, [milkTypes])

  const totals = useMemo(() => {
    const byMilk = new Map()
    let totalQty = 0, activeCount = 0, skipped = 0, changed = 0
    for (const i of items) {
      if (i.plan?.skip) { skipped++; continue }
      activeCount++
      const q = Number(i.plan?.quantity || 0)
      totalQty += q
      if (i.plan?.changed) changed++
      const m = i.plan?.milk_type || "—"
      const cur = byMilk.get(m) || { qty: 0, count: 0 }
      cur.qty += q
      cur.count += 1
      byMilk.set(m, cur)
    }
    const milkList = [...byMilk.entries()]
      .map(([milk, v]) => ({ milk, ...v }))
      .sort((a, b) => {
        const ai = milkOrder.has(a.milk) ? milkOrder.get(a.milk) : 999
        const bi = milkOrder.has(b.milk) ? milkOrder.get(b.milk) : 999
        return ai - bi || a.milk.localeCompare(b.milk)
      })
    return { totalQty: Math.round(totalQty * 100) / 100, activeCount, skipped, changed, milkList }
  }, [items, milkOrder])

  const areaList = useMemo(() => {
    const map = new Map()
    for (const i of items) {
      const key = i.area || "Bina area ke"
      map.set(key, (map.get(key) || 0) + 1)
    }
    return [...map.entries()].sort((a, b) => {
      const al = a[0] === "Bina area ke", bl = b[0] === "Bina area ke"
      if (al !== bl) return al ? 1 : -1
      return a[0].localeCompare(b[0])
    })
  }, [items])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((i) => {
      if (q) {
        const hay = `${i.name || ""} ${i.phone || ""} ${i.address || ""} ${i.area || ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (milkFilter && (i.plan?.milk_type || "") !== milkFilter) return false
      if (areaFilter && (i.area || "Bina area ke") !== areaFilter) return false
      if (statusFilter === "changed" && !(i.plan?.changed && !i.plan?.skip)) return false
      if (statusFilter === "skipped" && !i.plan?.skip) return false
      if (statusFilter === "done" && i.status !== "done") return false
      if (statusFilter === "pending" && i.status !== "pending") return false
      return true
    })
  }, [items, search, milkFilter, areaFilter, statusFilter])

  const groups = useMemo(() => {
    const map = new Map()
    for (const i of filtered) {
      const key = groupMode === "milk"
        ? (i.plan?.milk_type || "—")
        : (i.area || "Bina area ke")
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(i)
    }
    const entries = [...map.entries()]
    if (groupMode === "milk") {
      entries.sort((a, b) => {
        const ai = milkOrder.has(a[0]) ? milkOrder.get(a[0]) : 999
        const bi = milkOrder.has(b[0]) ? milkOrder.get(b[0]) : 999
        return ai - bi || a[0].localeCompare(b[0])
      })
    } else {
      entries.sort((a, b) => {
        const al = a[0] === "Bina area ke", bl = b[0] === "Bina area ke"
        if (al !== bl) return al ? 1 : -1
        return a[0].localeCompare(b[0])
      })
    }
    return entries
  }, [filtered, groupMode, milkOrder])

  const hasActiveFilters = !!(search.trim() || milkFilter || areaFilter || statusFilter !== "all")

  return (
    <>
      <PartnerHeader
        tall
        eyebrow="Pickup sheet"
        title={partner?.name || "Delivery Partner"}
        right={
          <button onClick={() => load()} aria-label="Refresh"
            className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center active:scale-95">
            <Icon name="refresh" className={`w-5 h-5 ${loading ? "animate-spin" : ""}`} />
          </button>
        }
      />

      <main className="px-4 -mt-9 space-y-4">
        <section className="bg-white rounded-2xl border border-mds-line shadow-md p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="min-w-0">
              <h2 className="font-bold text-mds-ink leading-tight">{dayTitle(day, today, tomorrow)}</h2>
              <p className="text-xs text-gray-500">{day}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setDay(today)}
                className={`h-9 px-3 rounded-xl text-xs font-semibold border active:scale-95 ${day === today ? "bg-mds-blue text-white border-mds-blue" : "bg-white text-mds-ink border-mds-line"}`}>Aaj</button>
              <button type="button" onClick={() => setDay(tomorrow)}
                className={`h-9 px-3 rounded-xl text-xs font-semibold border active:scale-95 ${day === tomorrow ? "bg-mds-saffron text-mds-ink border-mds-saffron" : "bg-white text-mds-ink border-mds-line"}`}>Kal</button>
              <label className="relative inline-flex items-center justify-center w-9 h-9 rounded-xl border border-mds-line text-mds-blue cursor-pointer bg-white active:scale-95">
                <Icon name="calendar" className="w-4 h-4" />
                <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer" aria-label="Date chuno" />
              </label>
            </div>
          </div>

          {!loading && !error && items.length > 0 && (
            <div className="pt-3 border-t border-mds-line space-y-3">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs text-gray-500">Total pack karna hai</p>
                  <p className="text-3xl font-bold text-mds-ink tabular-nums leading-tight">
                    {fmtQty(totals.totalQty)} <span className="text-base font-medium text-gray-500">L</span>
                  </p>
                </div>
                <div className="text-right space-y-0.5">
                  <p className="text-sm font-semibold text-mds-ink">{totals.activeCount} customers</p>
                  {totals.skipped > 0 && <p className="text-xs font-semibold text-mds-crimson">{totals.skipped} Skipped</p>}
                  {totals.changed > 0 && <p className="text-xs font-semibold text-[#8A5A00]">{totals.changed} Changes</p>}
                </div>
              </div>

              {totals.milkList.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {totals.milkList.map((m) => {
                    const selected = milkFilter === m.milk
                    return (
                      <button key={m.milk} type="button"
                        onClick={() => setMilkFilter(selected ? "" : m.milk)}
                        className={`px-3 py-2 rounded-xl border text-left active:scale-95 transition ${selected ? "bg-mds-blue text-white border-mds-blue" : "bg-mds-cream/60 border-mds-line text-mds-ink"}`}>
                        <p className="text-[11px] font-semibold leading-none">{m.milk}</p>
                        <p className="text-sm font-bold mt-1 tabular-nums leading-none">
                          {fmtQty(m.qty)} L
                          <span className={`text-[11px] font-medium ${selected ? "text-white/75" : "text-gray-500"}`}> · {m.count}</span>
                        </p>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        {!loading && !error && items.length > 0 && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-white border border-mds-line p-1">
                {[["area", "Area wise"], ["milk", "Milk wise"]].map(([k, label]) => (
                  <button key={k} type="button" onClick={() => setGroupMode(k)}
                    className={`px-3 h-9 rounded-lg text-xs font-semibold transition ${groupMode === k ? "bg-mds-blue text-white" : "text-gray-600"}`}>
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative flex-1 min-w-[160px]">
                <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="Naam / phone / area dhundo"
                  className="w-full h-11 pl-9 pr-3 text-sm bg-white border border-mds-line rounded-xl focus:outline-none focus:ring-2 focus:ring-mds-gold" />
                <Icon name="search" className="w-4 h-4 absolute left-3 top-3.5 text-gray-400" />
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto scrollbar-hide">
              {[
                ["all", "All"],
                ["changed", `Changed${totals.changed ? ` ${totals.changed}` : ""}`],
                ["skipped", `Skip${totals.skipped ? ` ${totals.skipped}` : ""}`],
                ...(day <= today ? [["pending", "Pending"], ["done", "Done"]] : []),
              ].map(([key, label]) => (
                <button key={key} type="button" onClick={() => setStatusFilter(key)}
                  className={`shrink-0 px-4 h-10 rounded-full text-sm font-semibold border active:scale-95 transition ${
                    statusFilter === key ? "bg-mds-green text-white border-mds-green" : "bg-white text-mds-ink border-mds-line"
                  }`}>{label}</button>
              ))}
            </div>

            {areaList.length > 1 && (
              <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1 pb-0.5">
                <button type="button" onClick={() => setAreaFilter("")}
                  className={`shrink-0 px-3 h-9 rounded-full text-xs font-semibold border active:scale-95 ${!areaFilter ? "bg-mds-green text-white border-mds-green" : "bg-white text-mds-ink border-mds-line"}`}>
                  All areas
                </button>
                {areaList.map(([area, count]) => (
                  <button key={area} type="button"
                    onClick={() => setAreaFilter(areaFilter === area ? "" : area)}
                    className={`shrink-0 px-3 h-9 rounded-full text-xs font-semibold border active:scale-95 ${areaFilter === area ? "bg-mds-blue text-white border-mds-blue" : "bg-white text-mds-ink border-mds-line"}`}>
                    {area} <span className={areaFilter === area ? "text-white/75" : "text-gray-400"}>{count}</span>
                  </button>
                ))}
              </div>
            )}

            {hasActiveFilters && (
              <button type="button"
                onClick={() => { setSearch(""); setStatusFilter("all"); setMilkFilter(""); setAreaFilter("") }}
                className="text-xs text-mds-crimson underline">
                Filters clear karo
              </button>
            )}
          </section>
        )}

        {loading && (
          <div className="space-y-3" aria-busy="true">
            {[0, 1, 2].map((n) => <div key={n} className="h-28 rounded-2xl bg-white border border-mds-line animate-pulse" />)}
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-white border border-mds-crimson/30 p-5 text-center">
            <Icon name="alert" className="w-8 h-8 mx-auto text-mds-crimson" />
            <p className="mt-2 text-sm text-mds-ink">{error}</p>
            <button onClick={() => load()} className="mt-3 px-5 h-11 rounded-xl bg-mds-gold font-bold text-mds-ink active:scale-95">Dobara try karo</button>
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="rounded-2xl bg-white border border-mds-line p-8 text-center text-gray-500">
            <Icon name="users" className="w-10 h-10 mx-auto text-gray-300" />
            <p className="mt-2 font-semibold text-mds-ink">Is din koi customer nahi mila</p>
            <p className="text-sm">Admin se customers assign karwao.</p>
          </div>
        )}

        {!loading && !error && items.length > 0 && filtered.length === 0 && (
          <p className="text-center text-gray-500 py-8">Is filter mein kuch nahi hai.</p>
        )}

        {!loading && !error && groups.map(([title, list]) => {
          const activeQty = list.reduce((s, i) => s + (i.plan?.skip ? 0 : Number(i.plan?.quantity || 0)), 0)
          const skips = list.filter((i) => i.plan?.skip).length
          const activeCount = list.length - skips
          return (
            <section key={title} className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-bold tracking-wide uppercase text-gray-600">
                  {title} <span className="text-gray-400">· {list.length}</span>
                </h3>
                <p className="text-xs font-semibold text-mds-blue">
                  {fmtQty(Math.round(activeQty * 100) / 100)} L · {activeCount} cust{skips ? ` · ${skips} skip` : ""}
                </p>
              </div>

              {list.map((i) => {
                const expanded = expandedId === i.customer_id
                const skipped = !!i.plan?.skip
                const changed = !!i.plan?.changed && !skipped
                return (
                  <article key={i.customer_id}
                    className={`rounded-2xl bg-white border overflow-hidden ${
                      skipped ? "border-mds-crimson/40" : changed ? "border-mds-saffron/70" : "border-mds-line"
                    }`}>
                    <button type="button"
                      onClick={() => setExpandedId(expanded ? null : i.customer_id)}
                      className="w-full text-left pl-3 pr-3 py-3 flex items-stretch gap-3 active:bg-mds-cream/60">
                      <span className={`w-1.5 rounded-full shrink-0 ${skipped ? "bg-mds-crimson" : changed ? "bg-mds-saffron" : i.status === "done" ? "bg-mds-active" : "bg-mds-line"}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className={`font-semibold leading-snug truncate ${skipped ? "text-mds-crimson line-through" : "text-mds-ink"}`}>{i.address}</p>
                          {changed && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-mds-saffron/25 text-[#8A5A00] font-bold">Changed</span>}
                          {skipped && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-mds-crimson text-white font-bold">SKIP</span>}
                          {i.status === "done" && !skipped && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-mds-active/10 text-mds-active font-bold">✓ Done</span>}
                        </div>
                        <p className="text-xs text-gray-500 truncate mt-0.5">
                          {groupMode === "milk" ? (i.area || "Bina area ke") : `${i.phone || "—"}`}
                        </p>
                        {i.plan?.note && (
                          <p className="text-xs text-[#8A5A00] truncate mt-0.5">Note: {i.plan.note}</p>
                        )}
                      </div>
                      <div className="shrink-0 text-right flex flex-col items-end justify-center gap-1">
                        <p className={`text-lg font-bold tabular-nums leading-none ${skipped ? "text-gray-400" : "text-mds-ink"}`}>
                          {fmtQty(i.plan?.quantity || 0)}<span className="text-xs font-medium text-gray-500"> L</span>
                        </p>
                        <span className="px-2 py-0.5 rounded-full bg-mds-blue text-white text-[11px] font-semibold">
                          {i.plan?.milk_type || "—"}
                        </span>
                      </div>
                    </button>

                    {expanded && (
                      <div className="px-3 pb-3 pt-2 border-t border-mds-line bg-mds-cream/40 space-y-1.5 text-xs">
                        {i.name && (
                          <p className="flex items-start gap-1.5 text-gray-600">
                            <Icon name="pin" className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                            <span>{i.name}</span>
                          </p>
                        )}
                        <p className="text-gray-600">
                          <span className="font-semibold text-mds-ink">Default:</span>{" "}
                          {fmtQty(i.default?.quantity || 0)} L {i.default?.milk_type}
                          {(changed || skipped) && (
                            <>
                              {" → "}
                              <span className={`font-semibold ${skipped ? "text-mds-crimson" : "text-[#8A5A00]"}`}>
                                {skipped ? "SKIP (aaj band)" : `${fmtQty(i.plan?.quantity || 0)} L ${i.plan?.milk_type}`}
                              </span>
                            </>
                          )}
                        </p>
                        {i.log && (
                          <p className="text-gray-600">
                            <span className="font-semibold text-mds-ink">Delivered:</span>{" "}
                            {i.log.quantity ? `${fmtQty(i.log.quantity)} L ${i.log.milk_type || ""}` : "—"}
                            {i.log.time ? ` · ${i.log.time}` : ""}
                          </p>
                        )}
                        {i.phone && (
                          <a href={`tel:${i.phone}`}
                            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-mds-line bg-white text-mds-blue font-semibold active:scale-95">
                            <Icon name="phone" className="w-4 h-4" /> {i.phone}
                          </a>
                        )}
                      </div>
                    )}
                  </article>
                )
              })}
            </section>
          )
        })}
      </main>
    </>
  )
}