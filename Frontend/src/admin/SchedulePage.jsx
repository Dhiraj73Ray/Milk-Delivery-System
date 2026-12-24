import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import api from "../api"
import {
  Icon, useToast, toISO, fromISO, addDays,
  fmtQty, inr, WEEKDAY, MONTH,
} from "../partner/Ui"

const STATUS_BADGE = {
  pending:   "bg-mds-gold/15 text-[#8A6212] border-mds-gold/40",
  done:      "bg-mds-active/10 text-mds-active border-mds-active/30",
  cancelled: "bg-mds-crimson/10 text-mds-crimson border-mds-crimson/30",
  skipped:   "bg-gray-100 text-gray-500 border-gray-300",
}

function errText(err, fallback = "Request failed") {
  const d = err?.response?.data?.detail
  if (!d) return fallback
  if (typeof d === "string") return d
  if (Array.isArray(d)) return d.map((x) => x.msg || JSON.stringify(x)).join(", ")
  if (d.message) return d.message
  return JSON.stringify(d)
}

function MultiFilter({ label, options, selected, onChange }) {
  const count = selected.size
  const summary = count === 0 ? `${label}: All` : `${label}: ${count}`
  const toggle = (val) => {
    const next = new Set(selected)
    if (next.has(val)) next.delete(val)
    else next.add(val)
    onChange(next)
  }
  return (
    <details className="relative">
      <summary className="list-none cursor-pointer select-none h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-semibold bg-white border border-mds-line rounded-md text-mds-ink hover:bg-mds-cream/60">
        <span className="truncate max-w-[130px]">{summary}</span>
        <span className="text-gray-400">▾</span>
      </summary>
      <div className="absolute left-0 mt-1 z-50 w-52 max-h-60 overflow-y-auto bg-white border border-mds-line rounded-md shadow-lg p-1.5">
        {options.length === 0 && (
          <p className="px-2 py-1.5 text-xs text-gray-400">No options</p>
        )}
        {options.map((o) => (
          <label key={String(o.value)} className="flex items-center gap-2 px-2 py-1.5 text-xs rounded hover:bg-mds-cream cursor-pointer">
            <input
              type="checkbox"
              checked={selected.has(o.value)}
              onChange={() => toggle(o.value)}
              className="accent-mds-green"
            />
            <span className="truncate">{o.label}</span>
          </label>
        ))}
        {count > 0 && (
          <button
            type="button"
            onClick={() => onChange(new Set())}
            className="w-full mt-1 px-2 py-1 text-[11px] text-left text-mds-crimson hover:bg-mds-crimson/5 rounded"
          >
            Clear {label}
          </button>
        )}
      </div>
    </details>
  )
}

function isContiguous(dates) {
  if (!dates.length) return false
  const sorted = [...dates].sort()
  const first = fromISO(sorted[0])
  const last = fromISO(sorted[sorted.length - 1])
  const span = Math.round((last - first) / 86400000) + 1
  return span === sorted.length
}

const MOBILE_TABS = ["customers", "calendar", "bulk"]

export default function SchedulePage() {
  const today = toISO(new Date())
  const tomorrow = toISO(addDays(new Date(), 1))

  const [selectedDay, setSelectedDay] = useState(tomorrow)
  const [monthCursor, setMonthCursor] = useState(() => {
    const d = fromISO(tomorrow)
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [sort, setSort] = useState("area")

  const [dayData, setDayData] = useState(null)
  const [dayLoading, setDayLoading] = useState(true)
  const [dayError, setDayError] = useState("")

  const [partners, setPartners] = useState([])
  const [upcoming, setUpcoming] = useState([])
  const [upcomingLoading, setUpcomingLoading] = useState(false)

  // Filters (multi-select)
  const [search, setSearch] = useState("")
  const [areaFilter, setAreaFilter] = useState(new Set())
  const [partnerFilter, setPartnerFilter] = useState(new Set())
  const [milkFilter, setMilkFilter] = useState(new Set())
  const [overrideFilter, setOverrideFilter] = useState("all") // all | skip | change | none

  // Selections
  const [selectedCustomerIds, setSelectedCustomerIds] = useState(new Set())
  const [focusedCustomerId, setFocusedCustomerId] = useState(null)
  const [selectedDates, setSelectedDates] = useState(new Set())

  // Bulk editor state
  const [actionMode, setActionMode] = useState("skip") // skip | change
  const [qtyInput, setQtyInput] = useState("")
  const [milkInput, setMilkInput] = useState("")
  const [noteInput, setNoteInput] = useState("")
  const [confirming, setConfirming] = useState(null) // {type, summary, dates, customers}
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0 })

  const [rowBusy, setRowBusy] = useState({})
  const [showDayList, setShowDayList] = useState(true)
  const [toastNode, toast] = useToast()

  // Mobile-only: 3 panes ko tab ke peeche rakhte hai (desktop par teeno sath dikhte hain)
  const [mobileTab, setMobileTab] = useState("calendar") // customers | calendar | bulk
  const [filtersOpen, setFiltersOpen] = useState(false)
  const swipeStartX = useRef(null) // mobile: left/right swipe se tab badalne ke liye
  const activeFilterCount =
    areaFilter.size + partnerFilter.size + milkFilter.size +
    (overrideFilter !== "all" ? 1 : 0) + (search.trim() ? 1 : 0)

  const loadDay = useCallback(async (silent = false) => {
    if (!silent) { setDayLoading(true); setDayError("") }
    try {
      const res = await api.get(`/schedule/date/${selectedDay}`, { params: { sort } })
      setDayData(res.data)
    } catch (err) {
      if (!silent) setDayError(errText(err, "Schedule load nahi hua"))
    } finally {
      if (!silent) setDayLoading(false)
    }
  }, [selectedDay, sort])

  const loadUpcoming = useCallback(async () => {
    setUpcomingLoading(true)
    try {
      const res = await api.get("/schedule/overrides/upcoming", { params: { days: 90 } })
      setUpcoming(Array.isArray(res.data) ? res.data : [])
    } catch (err) {
      toast(errText(err, "Upcoming overrides load nahi hue"))
    } finally {
      setUpcomingLoading(false)
    }
  }, [toast])

  useEffect(() => { loadDay() }, [loadDay])
  useEffect(() => { loadUpcoming() }, [loadUpcoming])

  useEffect(() => {
    api.get("/delivery-partners")
      .then((res) => setPartners(Array.isArray(res.data) ? res.data : []))
      .catch(() => {})
  }, [])

  // When day changes, sync calendar month if needed
  const pickDay = (iso) => {
    setSelectedDay(iso)
    const d = fromISO(iso)
    setMonthCursor(new Date(d.getFullYear(), d.getMonth(), 1))
  }

  // Derived day items
  const items = dayData?.items || []
  const summary = dayData?.summary || {}
  const milkTypes = useMemo(
    () => (dayData?.milk_types || []).map((m) => m.milk_type),
    [dayData]
  )

  // Upcoming overrides lookup
  const upcomingMap = useMemo(() => {
    const map = new Map()
    for (const o of upcoming) map.set(`${o.customer_id}|${o.date}`, o)
    return map
  }, [upcoming])

  // Options for filters
  const areaOptions = useMemo(() => {
    const names = new Set()
    for (const i of items) if (i.area) names.add(i.area)
    return [...names].sort().map((n) => ({ value: n, label: n }))
  }, [items])

  const partnerOptions = useMemo(() => {
    const map = new Map()
    for (const p of partners) map.set(p.id, p.name)
    // Include partners present in items even if partners list hasn't loaded
    for (const i of items) {
      if (i.delivery_partner_id && !map.has(i.delivery_partner_id)) {
        map.set(i.delivery_partner_id, `Partner #${i.delivery_partner_id}`)
      }
    }
    return [...map.entries()].map(([id, name]) => ({ value: id, label: name }))
  }, [partners, items])

  const milkOptions = useMemo(() => {
    const set = new Set(milkTypes)
    for (const i of items) {
      if (i.plan?.milk_type) set.add(i.plan.milk_type)
      if (i.default?.milk_type) set.add(i.default.milk_type)
    }
    return [...set].sort().map((m) => ({ value: m, label: m }))
  }, [items, milkTypes])

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((i) => {
      if (q) {
        const hay = `${i.name} ${i.phone || ""} ${i.address || ""} ${i.area || ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (areaFilter.size > 0 && !areaFilter.has(i.area || "")) return false
      if (partnerFilter.size > 0 && !partnerFilter.has(i.delivery_partner_id)) return false
      if (milkFilter.size > 0) {
        const m = i.plan?.milk_type || i.default?.milk_type || ""
        if (!milkFilter.has(m)) return false
      }
      if (overrideFilter !== "all") {
        const ov = i.plan?.override || null
        if (overrideFilter === "none" && ov) return false
        if (overrideFilter === "skip" && ov !== "skip") return false
        if (overrideFilter === "change" && ov !== "change") return false
      }
      return true
    })
  }, [items, search, areaFilter, partnerFilter, milkFilter, overrideFilter])

  const focusedItem = useMemo(
    () => items.find((i) => i.customer_id === focusedCustomerId) || null,
    [items, focusedCustomerId]
  )

  // Calendar cells for monthCursor
  const calendar = useMemo(() => {
    const year = monthCursor.getFullYear()
    const month = monthCursor.getMonth()
    const firstDow = new Date(year, month, 1).getDay()
    const totalDays = new Date(year, month + 1, 0).getDate()
    const cells = []
    for (let i = 0; i < firstDow; i++) cells.push(null)
    for (let d = 1; d <= totalDays; d++) {
      const iso = toISO(new Date(year, month, d))
      cells.push({ day: d, iso })
    }
    return cells
  }, [monthCursor])

  // Customer default lookup for focused calendar display
  const customerById = useMemo(() => {
    const m = new Map()
    for (const i of items) m.set(i.customer_id, i)
    return m
  }, [items])

  function calendarCellInfo(iso) {
    // Returns overrides/badge info for selected/focused customers on this date
    const selected = selectedCustomerIds.size > 0
      ? [...selectedCustomerIds].map((id) => customerById.get(id)).filter(Boolean)
      : focusedItem ? [focusedItem] : []

    if (selected.length === 1) {
      const c = selected[0]
      const ov = upcomingMap.get(`${c.customer_id}|${iso}`)
      if (ov) {
        if (ov.action === "skip") return { badge: "Skip", tone: "crimson" }
        return {
          badge: `${fmtQty(ov.quantity ?? c.default.quantity)}L ${ov.milk_type || c.default.milk_type}`,
          tone: "saffron",
        }
      }
      return { badge: `${fmtQty(c.default.quantity)}L ${c.default.milk_type}`, tone: "muted" }
    }

    // Aggregate count for selected group or all
    const pool = selected.length > 1 ? selected : items
    let skips = 0, changes = 0
    for (const c of pool) {
      const ov = upcomingMap.get(`${c.customer_id}|${iso}`)
      if (ov) {
        if (ov.action === "skip") skips++
        else changes++
      }
    }
    if (skips || changes) {
      const parts = []
      if (skips) parts.push(`${skips} skip`)
      if (changes) parts.push(`${changes} chg`)
      return { badge: parts.join(" · "), tone: "saffron" }
    }
    return null
  }

  // Toggle helpers
  const toggleCustomer = (id) => {
    setSelectedCustomerIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectAllFiltered = () => {
    setSelectedCustomerIds(new Set(filteredItems.map((i) => i.customer_id)))
  }

  const toggleDate = (iso) => {
    setSelectedDates((prev) => {
      const next = new Set(prev)
      if (next.has(iso)) next.delete(iso)
      else next.add(iso)
      return next
    })
  }

  const selectDateRange = (fromIso, toIso) => {
    if (!fromIso || !toIso) return
    const a = fromISO(fromIso), b = fromISO(toIso)
    const start = a <= b ? a : b
    const end = a <= b ? b : a
    const next = new Set()
    for (let cur = new Date(start); cur <= end; cur = addDays(cur, 1)) {
      next.add(toISO(cur))
    }
    setSelectedDates(next)
  }

  // Inline single-row override actions (optimistic with rollback)
  async function rowAction(item, payload, isDelete = false) {
    const cid = item.customer_id
    const beforeItem = item
    const beforeUpcoming = upcoming
    setRowBusy((b) => ({ ...b, [cid]: true }))

    // Optimistic update on dayData
    setDayData((d) => {
      if (!d) return d
      return {
        ...d,
        items: d.items.map((it) => {
          if (it.customer_id !== cid) return it
          if (isDelete) {
            return {
              ...it,
              status: it.log ? it.status : "pending",
              plan: {
                ...it.plan,
                quantity: it.default.quantity,
                milk_type: it.default.milk_type,
                skip: false,
                changed: false,
                override: null,
                note: null,
                amount: Math.round(it.default.quantity * (it.default.rate || 0) * 100) / 100,
              },
            }
          }
          if (payload.action === "skip") {
            return {
              ...it,
              status: it.log ? it.status : "skipped",
              plan: { ...it.plan, skip: true, changed: false, override: "skip", note: payload.note || null },
            }
          }
          const q = payload.quantity ?? it.plan.quantity
          const m = payload.milk_type || it.plan.milk_type
          const rate = m === it.plan.milk_type ? it.plan.rate : (dayData?.milk_types?.find((x) => x.milk_type === m)?.rate ?? it.plan.rate)
          return {
            ...it,
            plan: {
              ...it.plan,
              quantity: q,
              milk_type: m,
              rate,
              amount: Math.round(q * rate * 100) / 100,
              skip: false,
              changed: true,
              override: "change",
              note: payload.note || null,
            },
          }
        }),
      }
    })

    try {
      if (isDelete) {
        await api.delete(`/schedule/override/customer/${cid}/date/${selectedDay}`)
        setUpcoming((list) => list.filter((o) => !(o.customer_id === cid && o.date === selectedDay)))
      } else {
        const res = await api.put("/schedule/override", {
          customer_id: cid,
          date: selectedDay,
          ...payload,
        })
        // Backend returns updated item directly
        if (res.data && res.data.customer_id) {
          setDayData((d) => d ? {
            ...d,
            items: d.items.map((it) => (it.customer_id === cid ? res.data : it)),
          } : d)
        }
        // Sync upcoming list entry
        setUpcoming((list) => {
          const rest = list.filter((o) => !(o.customer_id === cid && o.date === selectedDay))
          return [
            ...rest,
            {
              customer_id: cid,
              customer_name: item.name,
              date: selectedDay,
              action: payload.action,
              quantity: payload.quantity ?? null,
              milk_type: payload.milk_type ?? null,
              note: payload.note ?? null,
            },
          ]
        })
      }
    } catch (err) {
      // Rollback
      setDayData((d) => d ? {
        ...d,
        items: d.items.map((it) => (it.customer_id === cid ? beforeItem : it)),
      } : d)
      setUpcoming(beforeUpcoming)
      toast(errText(err, "Override save nahi hua"))
    } finally {
      setRowBusy((b) => { const n = { ...b }; delete n[cid]; return n })
    }
  }

  // Prepare bulk confirmation
  function prepareBulk(type) {
    const customerIds = [...selectedCustomerIds]
    const dates = [...selectedDates].sort()
    if (customerIds.length === 0) { toast("Pehle left list se kam se kam 1 customer chuno"); return }
    if (dates.length === 0) { toast("Calendar se kam se kam 1 date chuno"); return }

    // Validate past dates
    const past = dates.filter((d) => d < today)
    if (past.length > 0) {
      toast(`Past date(s) edit nahi ho sakti: ${past.slice(0, 3).join(", ")}${past.length > 3 ? "…" : ""}`)
      return
    }
    // Validate span <= 366
    const first = fromISO(dates[0]), last = fromISO(dates[dates.length - 1])
    const span = Math.round((last - first) / 86400000) + 1
    if (span > 366) { toast("Ek baar mein maximum 366 din ka range allowed hai"); return }

    if (type === "change" && !qtyInput && !milkInput) {
      toast("Change ke liye quantity ya milk type daalo")
      return
    }

    const qty = qtyInput ? parseFloat(qtyInput) : undefined
    if (type === "change" && qtyInput && (!Number.isFinite(qty) || qty <= 0)) {
      toast("Quantity 0 se badi honi chahiye")
      return
    }

    const dateLabel = dates.length === 1
      ? dates[0]
      : `${dates[0]} → ${dates[dates.length - 1]} (${dates.length} din)`

    const summaryText = type === "clear"
      ? `Clear overrides for ${customerIds.length} customer(s) on ${dateLabel}`
      : type === "skip"
        ? `SKIP ${customerIds.length} customer(s) on ${dateLabel}`
        : `CHANGE ${customerIds.length} customer(s) on ${dateLabel} → ${qty ? `${fmtQty(qty)} L` : ""}${qty && milkInput ? " · " : ""}${milkInput || ""}`

    setConfirming({ type, customerIds, dates, summaryText })
  }

  async function executeBulk() {
    if (!confirming) return
    const { type, customerIds, dates } = confirming
    setConfirming(null)
    setBulkBusy(true)

    const totalOps = type === "change" ? customerIds.length * dates.length : customerIds.length
    setBulkProgress({ done: 0, total: totalOps })
    let done = 0
    const errors = []

    const qty = qtyInput ? parseFloat(qtyInput) : undefined
    const milk = milkInput || undefined
    const note = noteInput.trim() || undefined

    // Optimistic upcoming snapshot
    const prevUpcoming = upcoming
    try {
      if (type === "skip" && isContiguous(dates)) {
        const from_date = dates[0]
        const to_date = dates[dates.length - 1]
        for (const cid of customerIds) {
          try {
            await api.post("/schedule/override/range", { customer_id: cid, from_date, to_date, note })
            done++
            setBulkProgress({ done, total: totalOps })
          } catch (err) {
            errors.push(`${cid}: ${errText(err)}`)
          }
        }
      } else if (type === "clear" && isContiguous(dates)) {
        const from_date = dates[0]
        const to_date = dates[dates.length - 1]
        for (const cid of customerIds) {
          try {
            await api.post("/schedule/override/range/clear", { customer_id: cid, from_date, to_date })
            done++
            setBulkProgress({ done, total: totalOps })
          } catch (err) {
            errors.push(`${cid}: ${errText(err)}`)
          }
        }
      } else {
        // Per customer × date
        for (const cid of customerIds) {
          for (const d of dates) {
            try {
              if (type === "clear") {
                await api.delete(`/schedule/override/customer/${cid}/date/${d}`)
              } else if (type === "skip") {
                await api.put("/schedule/override", {
                  customer_id: cid, date: d, action: "skip", note,
                })
              } else {
                await api.put("/schedule/override", {
                  customer_id: cid, date: d, action: "change",
                  quantity: qty, milk_type: milk, note,
                })
              }
              done++
              setBulkProgress({ done, total: totalOps })
            } catch (err) {
              errors.push(`${cid}@${d}: ${errText(err)}`)
            }
          }
        }
      }

      // Reload authoritative state
      await Promise.all([loadDay(true), loadUpcoming()])
      if (errors.length) {
        toast(`Done with ${errors.length} error(s): ${errors[0]}`)
      } else {
        toast(`${type.toUpperCase()} applied: ${customerIds.length} customer(s), ${dates.length} date(s)`, "success")
      }
      setSelectedDates(new Set())
    } catch (err) {
      setUpcoming(prevUpcoming)
      toast(errText(err, "Bulk update failed"))
    } finally {
      setBulkBusy(false)
      setBulkProgress({ done: 0, total: 0 })
    }
  }

  async function clearUpcomingOne(o) {
    try {
      await api.delete(`/schedule/override/customer/${o.customer_id}/date/${o.date}`)
      setUpcoming((list) => list.filter((x) => !(x.customer_id === o.customer_id && x.date === o.date)))
      if (o.date === selectedDay) loadDay(true)
      toast("Override cleared", "success")
    } catch (err) {
      toast(errText(err, "Clear failed"))
    }
  }

  function shiftMonth(delta) {
    setMonthCursor((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1))
  }

  const selectedDateList = [...selectedDates].sort()

  return (
    <div className="space-y-3 text-mds-ink">
      {/* Top bar: date navigation + summary chips */}
      <div className="bg-white border border-mds-line rounded-md p-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-mds-green">Schedule</span>
            <input
              type="date"
              value={selectedDay}
              onChange={(e) => e.target.value && pickDay(e.target.value)}
              className="h-8 px-2 text-xs bg-mds-cream/50 border border-mds-line rounded-sm font-semibold"
            />
            <button
              type="button"
              onClick={() => pickDay(today)}
              className={`h-8 px-2.5 text-xs font-semibold border rounded-sm ${selectedDay === today ? "bg-mds-green text-white border-mds-green" : "bg-white border-mds-line hover:bg-mds-cream"}`}
            >Aaj</button>
            <button
              type="button"
              onClick={() => pickDay(tomorrow)}
              className={`h-8 px-2.5 text-xs font-semibold border rounded-sm ${selectedDay === tomorrow ? "bg-mds-gold text-mds-ink border-mds-gold" : "bg-white border-mds-line hover:bg-mds-cream"}`}
            >Kal</button>
            <div className="inline-flex border border-mds-line rounded-sm overflow-hidden">
              {[["area", "Area"], ["status", "Status"]].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSort(k)}
                  className={`h-8 px-2.5 text-xs font-semibold ${sort === k ? "bg-mds-blue text-white" : "bg-white text-mds-ink hover:bg-mds-cream"}`}
                >{label} sort</button>
              ))}
            </div>
          </div>

          <div className="flex flex-nowrap lg:flex-wrap items-center gap-1.5 text-xs overflow-x-auto lg:overflow-visible -mx-1 px-1 lg:mx-0 lg:px-0">
            <span className="shrink-0 px-2 py-1 rounded-sm border border-mds-line bg-mds-cream/60">Total <b>{summary.total ?? 0}</b></span>
            <span className="shrink-0 px-2 py-1 rounded-sm border border-mds-gold/40 bg-mds-gold/15 text-[#8A6212]">Pending <b>{summary.pending ?? 0}</b></span>
            <span className="shrink-0 px-2 py-1 rounded-sm border border-mds-active/30 bg-mds-active/10 text-mds-active">Done <b>{summary.done ?? 0}</b></span>
            <span className="shrink-0 px-2 py-1 rounded-sm border border-mds-crimson/30 bg-mds-crimson/10 text-mds-crimson">Cancel/Skip <b>{(summary.cancelled ?? 0) + (summary.skipped ?? 0)}</b></span>
            <span className="shrink-0 px-2 py-1 rounded-sm border border-mds-blue/30 bg-mds-blue/10 text-mds-blue">Plan <b>{fmtQty(summary.planned_litres ?? 0)} L</b></span>
            <span className="shrink-0 px-2 py-1 rounded-sm border border-mds-line bg-white">Delivered <b>{fmtQty(summary.delivered_litres ?? 0)} L</b></span>
          </div>
        </div>

        {/* Filter strip toggle (mobile only) */}
        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          className="lg:hidden w-full flex items-center justify-between h-9 px-3 border-t border-mds-line text-xs font-semibold text-mds-ink"
        >
          <span className="flex items-center gap-1.5">
            <Icon name="search" className="w-3.5 h-3.5 text-gray-400" />
            Search &amp; Filters
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-mds-gold text-mds-ink text-[10px]">{activeFilterCount}</span>
            )}
          </span>
          <span className="text-gray-400">{filtersOpen ? "▾" : "▸"}</span>
        </button>

        {/* Filter strip */}
        <div className={`${filtersOpen ? "flex" : "hidden"} lg:flex flex-wrap items-center gap-2 pt-2 border-t border-mds-line`}>
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name / phone / area..."
              className="w-full h-8 pl-7 pr-2 text-xs bg-white border border-mds-line rounded-md focus:outline-none focus:ring-1 focus:ring-mds-gold"
            />
            <Icon name="search" className="w-3.5 h-3.5 absolute left-2 top-2.5 text-gray-400" />
          </div>
          <MultiFilter label="Area" options={areaOptions} selected={areaFilter} onChange={setAreaFilter} />
          <MultiFilter label="Partner" options={partnerOptions} selected={partnerFilter} onChange={setPartnerFilter} />
          <MultiFilter label="Milk" options={milkOptions} selected={milkFilter} onChange={setMilkFilter} />

          <div className="inline-flex border border-mds-line rounded-md overflow-hidden text-xs">
            {[
              ["all", "All"],
              ["skip", "Skipped"],
              ["change", "Changed"],
              ["none", "Default"],
            ].map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setOverrideFilter(k)}
                className={`h-8 px-2 font-semibold ${overrideFilter === k ? "bg-mds-green text-white" : "bg-white text-mds-ink hover:bg-mds-cream"}`}
              >{label}</button>
            ))}
          </div>

          {(search || areaFilter.size || partnerFilter.size || milkFilter.size || overrideFilter !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearch(""); setAreaFilter(new Set()); setPartnerFilter(new Set());
                setMilkFilter(new Set()); setOverrideFilter("all")
              }}
              className="h-8 px-2 text-xs text-mds-crimson border border-mds-crimson/30 rounded-md hover:bg-mds-crimson/5"
            >Reset filters</button>
          )}
        </div>
      </div>

      {/* Mobile-only pane switcher: ek sliding pill + content ek dusre mein slide hoke jaate hai */}
      <div className="lg:hidden sticky top-0 z-20 bg-mds-cream pt-0.5 pb-1.5 -mx-1 px-1">
        <div className="relative grid grid-cols-3 bg-white border border-mds-line rounded-md p-1">
          <div
            className="absolute top-1 bottom-1 w-[calc(33.333%-0.1667rem)] rounded-sm bg-mds-green transition-transform duration-300 ease-out"
            style={{ transform: `translateX(${MOBILE_TABS.indexOf(mobileTab) * 100}%)` }}
          />
          {MOBILE_TABS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setMobileTab(key)}
              className={`relative z-10 h-9 px-1 text-[11px] font-semibold rounded-sm truncate transition-colors duration-200 ${
                mobileTab === key ? "text-white" : "text-mds-ink"
              }`}
            >
              {key === "customers" && `Customers (${filteredItems.length})`}
              {key === "calendar" && "Schedule"}
              {key === "bulk" && `Bulk${selectedCustomerIds.size || selectedDates.size ? ` (${selectedCustomerIds.size}×${selectedDates.size})` : ""}`}
            </button>
          ))}
        </div>
      </div>

      {/* 3-pane workspace: desktop = grid, sab saath; mobile = ek row jo slide hoke panes badalti hai */}
      <div
        className="lg:grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)_320px] gap-3 items-start overflow-hidden lg:overflow-visible"
      >
        <div
          className="flex lg:contents w-[300%] lg:w-auto transition-transform duration-300 ease-out touch-pan-y"
          style={{ transform: `translateX(-${MOBILE_TABS.indexOf(mobileTab) * (100 / 3)}%)` }}
          onTouchStart={(e) => { swipeStartX.current = e.touches[0].clientX }}
          onTouchEnd={(e) => {
            if (swipeStartX.current == null) return
            const dx = e.changedTouches[0].clientX - swipeStartX.current
            swipeStartX.current = null
            if (Math.abs(dx) < 40) return
            const idx = MOBILE_TABS.indexOf(mobileTab)
            if (dx < 0 && idx < MOBILE_TABS.length - 1) setMobileTab(MOBILE_TABS[idx + 1])
            else if (dx > 0 && idx > 0) setMobileTab(MOBILE_TABS[idx - 1])
          }}
        >
        {/* LEFT: Customer list */}
        <section className="w-1/3 shrink-0 lg:w-auto px-0.5 lg:px-0 bg-white border border-mds-line rounded-md overflow-hidden lg:overflow-hidden">
          <div className="px-2.5 py-2 bg-mds-green text-white flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide">Customers ({filteredItems.length})</span>
            <button
              type="button"
              onClick={selectAllFiltered}
              className="text-[11px] px-1.5 py-0.5 bg-white/15 rounded-sm hover:bg-white/25"
            >All</button>
          </div>
          <div className="p-2 border-b border-mds-line flex items-center justify-between text-[11px] text-gray-500">
            <span>Selected: <b className="text-mds-ink">{selectedCustomerIds.size}</b></span>
            {selectedCustomerIds.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedCustomerIds(new Set())}
                className="text-mds-crimson hover:underline"
              >Clear</button>
            )}
          </div>
          <div className="max-h-[520px] overflow-y-auto divide-y divide-mds-line">
            {dayLoading && <p className="p-3 text-xs text-gray-400">Loading…</p>}
            {!dayLoading && filteredItems.length === 0 && (
              <p className="p-3 text-xs text-gray-400">No customers match filters.</p>
            )}
            {!dayLoading && filteredItems.map((i) => {
              const checked = selectedCustomerIds.has(i.customer_id)
              const focused = focusedCustomerId === i.customer_id
              return (
                <div
                  key={i.customer_id}
                  className={`px-2 py-2 flex items-start gap-2 cursor-pointer ${focused ? "bg-mds-gold/10" : "hover:bg-mds-cream/50"}`}
                  onClick={() => setFocusedCustomerId(i.customer_id)}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => { e.stopPropagation(); toggleCustomer(i.customer_id) }}
                    onClick={(e) => e.stopPropagation()}
                    className="mt-0.5 accent-mds-green"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <p className="text-xs font-bold truncate">{i.name}</p>
                      {i.plan?.override === "skip" && <span className="text-[10px] px-1 rounded-sm bg-mds-crimson/10 text-mds-crimson">Skip</span>}
                      {i.plan?.override === "change" && <span className="text-[10px] px-1 rounded-sm bg-mds-saffron/20 text-[#8A5A00]">Chg</span>}
                    </div>
                    <p className="text-[11px] text-gray-500 truncate">{i.area || "—"} · {fmtQty(i.plan.quantity)}L {i.plan.milk_type}</p>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* CENTER: Calendar grid + selected day inline list */}
        <section className="w-1/3 shrink-0 lg:w-auto px-0.5 lg:px-0 space-y-3 min-w-0">
          <div className="bg-white border border-mds-line rounded-md overflow-hidden">
            {/* Calendar header */}
            <div className="px-3 py-2 bg-mds-cream/70 border-b border-mds-line flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => shiftMonth(-1)} className="h-7 w-7 border border-mds-line bg-white rounded-sm text-xs font-bold hover:bg-mds-cream">‹</button>
                <span className="text-xs font-bold">
                  {MONTH[monthCursor.getMonth()]} {monthCursor.getFullYear()}
                </span>
                <button type="button" onClick={() => shiftMonth(1)} className="h-7 w-7 border border-mds-line bg-white rounded-sm text-xs font-bold hover:bg-mds-cream">›</button>
                <input
                  type="month"
                  value={`${monthCursor.getFullYear()}-${String(monthCursor.getMonth() + 1).padStart(2, "0")}`}
                  onChange={(e) => {
                    if (!e.target.value) return
                    const [y, m] = e.target.value.split("-").map(Number)
                    setMonthCursor(new Date(y, m - 1, 1))
                  }}
                  className="h-7 px-1.5 text-xs border border-mds-line rounded-sm bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="text-gray-600">
                  Selected dates: <b>{selectedDates.size}</b>
                  {focusedItem ? ` · Focus: ${focusedItem.name}` : selectedCustomerIds.size > 1 ? ` · ${selectedCustomerIds.size} customers` : ""}
                </span>
                <input
                  type="date"
                  aria-label="Range from"
                  onChange={(e) => {
                    const to = document.getElementById("sched-range-to")?.value
                    if (e.target.value && to) selectDateRange(e.target.value, to)
                  }}
                  className="h-7 px-1 border border-mds-line rounded-sm bg-white"
                />
                <span>→</span>
                <input
                  id="sched-range-to"
                  type="date"
                  aria-label="Range to"
                  onChange={(e) => {
                    const from = document.querySelector('input[aria-label="Range from"]')?.value
                    if (e.target.value && from) selectDateRange(from, e.target.value)
                  }}
                  className="h-7 px-1 border border-mds-line rounded-sm bg-white"
                />
                {selectedDates.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedDates(new Set())}
                    className="text-mds-crimson hover:underline"
                  >Clear dates</button>
                )}
              </div>
            </div>

            {/* Weekday headers */}
            <div className="grid grid-cols-7 border-b border-mds-line bg-mds-cream/40 text-center text-[11px] font-bold text-gray-600">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => (
                <div key={w} className="py-1.5 border-r last:border-r-0 border-mds-line">{w}</div>
              ))}
            </div>

            {/* Calendar cells */}
            <div className="grid grid-cols-7">
              {calendar.map((cell, idx) => {
                if (!cell) return <div key={`blank-${idx}`} className="min-h-[64px] border-b border-r border-mds-line bg-mds-cream/30" />
                const isSelected = selectedDates.has(cell.iso)
                const isViewing = cell.iso === selectedDay
                const isPast = cell.iso < today
                const info = calendarCellInfo(cell.iso)
                return (
                  <div
                    key={cell.iso}
                    className={`min-h-[64px] p-1 border-b border-r border-mds-line relative cursor-pointer transition
                      ${isSelected ? "bg-mds-gold/15 ring-1 ring-inset ring-mds-gold" : "bg-white hover:bg-mds-cream/40"}
                      ${isViewing ? "outline outline-1 outline-mds-blue z-10" : ""}
                      ${isPast ? "opacity-70" : ""}
                    `}
                    onClick={() => pickDay(cell.iso)}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-[11px] font-bold ${isViewing ? "text-mds-blue" : isPast ? "text-gray-400" : "text-mds-ink"}`}>
                        {cell.day}
                      </span>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => { e.stopPropagation(); toggleDate(cell.iso) }}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select ${cell.iso}`}
                        className="accent-mds-gold"
                      />
                    </div>
                    {info && (
                      <div className={`mt-1 text-[10px] leading-tight px-1 py-0.5 rounded-sm truncate border ${
                        info.tone === "crimson"
                          ? "bg-mds-crimson/10 text-mds-crimson border-mds-crimson/30"
                          : info.tone === "saffron"
                            ? "bg-mds-saffron/20 text-[#7A4D00] border-mds-saffron/40"
                            : "bg-mds-cream text-gray-600 border-mds-line"
                      }`} title={info.badge}>
                        {info.badge}
                      </div>
                    )}
                    {cell.iso === today && (
                      <span className="absolute bottom-1 right-1 w-1.5 h-1.5 rounded-full bg-mds-gold" title="Today" />
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Selected day inline list (collapsible) */}
          <div className="bg-white border border-mds-line rounded-md overflow-hidden">
            <button
              type="button"
              onClick={() => setShowDayList((v) => !v)}
              className="w-full px-3 py-2 bg-mds-cream/70 border-b border-mds-line flex items-center justify-between text-xs font-bold"
            >
              <span>Day list · {selectedDay} ({items.length} customers)</span>
              <span>{showDayList ? "▾" : "▸"}</span>
            </button>

            {showDayList && (
              <div>
                {dayLoading && <p className="p-3 text-xs text-gray-400">Loading…</p>}
                {dayError && (
                  <div className="p-3 text-xs text-mds-crimson flex items-center justify-between">
                    <span>{dayError}</span>
                    <button type="button" onClick={() => loadDay()} className="underline">Retry</button>
                  </div>
                )}
                {!dayLoading && !dayError && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-mds-cream/50 border-b border-mds-line text-gray-600">
                        <tr>
                          <th className="text-left px-2 py-1.5 font-semibold">Customer</th>
                          <th className="text-left px-2 py-1.5 font-semibold">Area</th>
                          <th className="text-left px-2 py-1.5 font-semibold">Plan (default)</th>
                          <th className="text-left px-2 py-1.5 font-semibold">Status</th>
                          <th className="text-right px-2 py-1.5 font-semibold">Inline Override</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-mds-line">
                        {filteredItems.map((it) => {
                          const busy = !!rowBusy[it.customer_id]
                          const hasOv = !!it.plan?.override
                          return (
                            <tr key={it.customer_id} className={`${busy ? "opacity-50" : ""} hover:bg-mds-cream/30`}>
                              <td className="px-2 py-1.5">
                                <div className="font-semibold">{it.name}</div>
                                <div className="text-[11px] text-gray-500">{it.phone || "—"}</div>
                              </td>
                              <td className="px-2 py-1.5 text-gray-600">{it.area || "—"}</td>
                              <td className="px-2 py-1.5">
                                <span className="font-semibold">{fmtQty(it.plan.quantity)} L</span>{" "}
                                <span className="text-mds-blue font-medium">{it.plan.milk_type}</span>
                                {it.plan.changed && <span className="ml-1 text-[10px] px-1 bg-mds-saffron/20 text-[#8A5A00] rounded-sm">Changed</span>}
                                {it.plan.skip && <span className="ml-1 text-[10px] px-1 bg-mds-crimson/10 text-mds-crimson rounded-sm">Skip</span>}
                                {it.plan.note && <div className="text-[10px] text-gray-500 truncate max-w-[160px]" title={it.plan.note}>{it.plan.note}</div>}
                              </td>
                              <td className="px-2 py-1.5">
                                <span className={`inline-block px-1.5 py-0.5 text-[10px] font-semibold border rounded-sm ${STATUS_BADGE[it.status] || STATUS_BADGE.pending}`}>
                                  {it.status}
                                </span>
                              </td>
                              <td className="px-2 py-1.5">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    disabled={busy || selectedDay < today}
                                    onClick={() => rowAction(it, { action: "skip" })}
                                    className={`h-7 px-2 text-[11px] font-semibold border rounded-sm ${it.plan?.override === "skip" ? "bg-mds-crimson text-white border-mds-crimson" : "border-mds-crimson/40 text-mds-crimson hover:bg-mds-crimson/5"}`}
                                  >Skip</button>
                                  <button
                                    type="button"
                                    disabled={busy || selectedDay < today}
                                    onClick={() => rowAction(it, {
                                      action: "change",
                                      quantity: Math.max(0.5, (it.plan.quantity || 1) - 0.5),
                                      milk_type: it.plan.milk_type,
                                    })}
                                    className="h-7 w-7 border border-mds-line rounded-sm hover:bg-mds-cream font-bold"
                                    title="Decrease qty by 0.5L"
                                  >−</button>
                                  <button
                                    type="button"
                                    disabled={busy || selectedDay < today}
                                    onClick={() => rowAction(it, {
                                      action: "change",
                                      quantity: (it.plan.quantity || 1) + 0.5,
                                      milk_type: it.plan.milk_type,
                                    })}
                                    className="h-7 w-7 border border-mds-line rounded-sm hover:bg-mds-cream font-bold"
                                    title="Increase qty by 0.5L"
                                  >+</button>
                                  {hasOv && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => rowAction(it, {}, true)}
                                      className="h-7 px-1.5 border border-mds-line rounded-sm text-gray-600 hover:text-mds-crimson"
                                      title="Clear override"
                                    >✕</button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT: Bulk override editor + Upcoming overrides */}
        <section className="w-1/3 shrink-0 lg:w-auto px-0.5 lg:px-0 space-y-3">
          {/* Bulk override editor */}
          <div className="bg-white border border-mds-line rounded-md overflow-hidden">
            <div className="px-3 py-2 bg-mds-green text-white text-xs font-bold uppercase tracking-wide">
              Bulk Override
            </div>
            <div className="p-3 space-y-3 text-xs">
              <div className="bg-mds-cream/60 border border-mds-line rounded-sm p-2 space-y-1">
                <p>Customers selected: <b>{selectedCustomerIds.size}</b></p>
                <p>Dates selected: <b>{selectedDates.size}</b>
                  {selectedDateList.length > 0 && (
                    <span className="text-gray-500">
                      {" "}({selectedDateList[0]}{selectedDateList.length > 1 ? ` → ${selectedDateList[selectedDateList.length - 1]}` : ""})
                    </span>
                  )}
                </p>
              </div>

              <div>
                <label className="block font-semibold mb-1">Action</label>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setActionMode("skip")}
                    className={`h-8 rounded-sm border font-semibold ${actionMode === "skip" ? "bg-mds-crimson text-white border-mds-crimson" : "bg-white border-mds-line"}`}
                  >Skip</button>
                  <button
                    type="button"
                    onClick={() => setActionMode("change")}
                    className={`h-8 rounded-sm border font-semibold ${actionMode === "change" ? "bg-mds-gold text-mds-ink border-mds-gold" : "bg-white border-mds-line"}`}
                  >Change qty/milk</button>
                </div>
              </div>

              {actionMode === "change" && (
                <div className="space-y-2 border border-mds-line rounded-sm p-2 bg-mds-cream/30">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 mb-1">Quantity (litres, optional)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      value={qtyInput}
                      onChange={(e) => setQtyInput(e.target.value)}
                      placeholder="e.g. 1.5"
                      className="w-full h-8 px-2 border border-mds-line rounded-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 mb-1">Milk type (optional)</label>
                    <select
                      value={milkInput}
                      onChange={(e) => setMilkInput(e.target.value)}
                      className="w-full h-8 px-2 border border-mds-line rounded-sm bg-white"
                    >
                      <option value="">— Keep default —</option>
                      {milkOptions.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Note (optional)</label>
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  maxLength={300}
                  placeholder="e.g. guest aaye hain"
                  className="w-full h-8 px-2 border border-mds-line rounded-sm"
                />
              </div>

              {confirming ? (
                <div className="border-2 border-mds-gold rounded-md p-2.5 bg-mds-gold/10 space-y-2">
                  <p className="font-bold text-mds-ink">Confirm bulk action?</p>
                  <p className="text-[11px] text-mds-ink leading-snug">{confirming.summaryText}</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={executeBulk}
                      className="flex-1 h-8 bg-mds-gold text-mds-ink font-bold rounded-sm border border-mds-gold"
                    >Confirm</button>
                    <button
                      type="button"
                      onClick={() => setConfirming(null)}
                      className="flex-1 h-8 bg-white border border-mds-line rounded-sm font-semibold"
                    >Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => prepareBulk(actionMode)}
                    className="h-9 bg-mds-gold text-mds-ink font-bold rounded-sm border border-mds-gold disabled:opacity-50"
                  >Apply {actionMode === "skip" ? "Skip" : "Change"}</button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => prepareBulk("clear")}
                    className="h-9 bg-white text-mds-crimson font-semibold rounded-sm border border-mds-crimson/40 disabled:opacity-50"
                  >Clear overrides</button>
                </div>
              )}

              {bulkBusy && (
                <div className="text-[11px] text-mds-blue font-semibold">
                  Working… {bulkProgress.done}/{bulkProgress.total}
                </div>
              )}
              <p className="text-[10px] text-gray-500 leading-snug">
                Past dates locked. Range max 366 days. Skip range uses fast range API; change loops per day.
              </p>
            </div>
          </div>

          {/* Upcoming overrides */}
          <div className="bg-white border border-mds-line rounded-md overflow-hidden">
            <div className="px-3 py-2 bg-mds-cream/70 border-b border-mds-line flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide">Upcoming Overrides</span>
              <button type="button" onClick={loadUpcoming} className="text-[11px] text-mds-blue hover:underline">
                {upcomingLoading ? "…" : "Refresh"}
              </button>
            </div>
            <div className="max-h-[300px] overflow-y-auto divide-y divide-mds-line">
              {upcoming.length === 0 && (
                <p className="p-3 text-xs text-gray-400">No upcoming overrides (next 90 days).</p>
              )}
              {upcoming.map((o, idx) => (
                <div key={`${o.customer_id}-${o.date}-${idx}`} className="px-2.5 py-2 flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold truncate">{o.customer_name}</span>
                      <span className="text-[10px] px-1 rounded-sm bg-mds-cream border border-mds-line">{o.date}</span>
                      <span className={`text-[10px] px-1 rounded-sm font-semibold ${o.action === "skip" ? "bg-mds-crimson/10 text-mds-crimson" : "bg-mds-saffron/20 text-[#8A5A00]"}`}>
                        {o.action === "skip" ? "Skip" : "Change"}
                      </span>
                    </div>
                    {o.action === "change" && (
                      <p className="text-[11px] text-gray-600 mt-0.5">
                        {o.quantity ? `${fmtQty(o.quantity)} L` : ""}{o.quantity && o.milk_type ? " · " : ""}{o.milk_type || ""}
                      </p>
                    )}
                    {o.note && <p className="text-[10px] text-gray-500 truncate">{o.note}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => clearUpcomingOne(o)}
                    className="shrink-0 h-6 w-6 border border-mds-line rounded-sm text-gray-500 hover:text-mds-crimson hover:border-mds-crimson/40"
                    title="Clear override"
                  >✕</button>
                </div>
              ))}
            </div>
          </div>
        </section>
        </div>
      </div>

      {toastNode}
    </div>
  )
}