import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import api from "../api"
import {
  Icon, useToast, toISO, fromISO, addDays,
  fmtQty, MONTH,
} from "../partner/Ui"

const STATUS_BADGE = {
  pending:   "bg-mds-gold/15 text-[#8A6212] border-mds-gold/40",
  done:      "bg-mds-active/10 text-mds-active border-mds-active/30",
  cancelled: "bg-mds-crimson/10 text-mds-crimson border-mds-crimson/30",
  skipped:   "bg-gray-100 text-gray-500 border-gray-300",
}

const TONE = {
  crimson: "bg-mds-crimson/10 text-mds-crimson border-mds-crimson/30",
  saffron: "bg-mds-saffron/20 text-[#7A4D00] border-mds-saffron/40",
  active:  "bg-mds-active/10 text-mds-active border-mds-active/30",
  muted:   "bg-mds-cream text-gray-600 border-mds-line",
}

const MOBILE_TABS = ["customers", "calendar", "bulk"]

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

export default function SchedulePage() {
  const today = toISO(new Date())
  const tomorrow = toISO(addDays(new Date(), 1))

  const [selectedDay, setSelectedDay] = useState(tomorrow)
  const [monthCursor, setMonthCursor] = useState(() => {
    const d = fromISO(tomorrow)
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [sort, setSort] = useState("area")

  // Month calendar data
  const [calendarData, setCalendarData] = useState(null)
  const [calendarLoading, setCalendarLoading] = useState(true)
  const [calendarError, setCalendarError] = useState("")

  // Selected day data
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
  const [rangeFrom, setRangeFrom] = useState("")
  const [rangeTo, setRangeTo] = useState("")

  // Bulk editor state
  const [actionMode, setActionMode] = useState("skip") // skip | change
  const [qtyInput, setQtyInput] = useState("")
  const [milkInput, setMilkInput] = useState("")
  const [noteInput, setNoteInput] = useState("")
  const [confirming, setConfirming] = useState(null) // { payload, preview, sourceInfo }
  const [bulkBusy, setBulkBusy] = useState(false)

  const [rowBusy, setRowBusy] = useState({})
  const [showDayList, setShowDayList] = useState(true)
  const [toastNode, toast] = useToast()

  // Mobile 3-pane tabs
  const [mobileTab, setMobileTab] = useState("calendar") // customers | calendar | bulk
  const [filtersOpen, setFiltersOpen] = useState(false)
  const swipeStartX = useRef(null)

  const activeFilterCount =
    areaFilter.size + partnerFilter.size + milkFilter.size +
    (overrideFilter !== "all" ? 1 : 0) + (search.trim() ? 1 : 0)

  // ---------- loaders ----------

  const loadCalendar = useCallback(async (silent = false) => {
    const from = toISO(new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1))
    const to = toISO(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 0))
    if (!silent) { setCalendarLoading(true); setCalendarError("") }
    try {
      const res = await api.get("/schedule/calendar", {
        params: { from_date: from, to_date: to },
      })
      setCalendarData(res.data)
    } catch (err) {
      if (!silent) setCalendarError(errText(err, "Calendar load nahi hua"))
    } finally {
      if (!silent) setCalendarLoading(false)
    }
  }, [monthCursor])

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

  useEffect(() => { loadCalendar() }, [loadCalendar])
  useEffect(() => { loadDay() }, [loadDay])
  useEffect(() => { loadUpcoming() }, [loadUpcoming])

  useEffect(() => {
    api.get("/delivery-partners")
      .then((res) => setPartners(Array.isArray(res.data) ? res.data : []))
      .catch(() => {})
  }, [])

  // ---------- derived calendar data ----------

  const enrichedCustomers = useMemo(() => {
    return (calendarData?.customers || []).map((c) => {
      const overrideByDate = new Map()
      for (const o of c.overrides || []) overrideByDate.set(o.date, o)
      const logByDate = new Map()
      for (const l of c.logs || []) logByDate.set(l.date, l)
      return { ...c, overrideByDate, logByDate }
    })
  }, [calendarData])

  const customerById = useMemo(() => {
    const m = new Map()
    for (const c of enrichedCustomers) m.set(c.customer_id, c)
    return m
  }, [enrichedCustomers])

  const dayItems = dayData?.items || []
  const filteredSummary = useMemo(() => {
    const s = { total: 0, pending: 0, done: 0, cancelled: 0, skipped: 0, planned_litres: 0, delivered_litres: 0 }
    for (const i of dayItems) {
      s.total++
      s[i.status] = (s[i.status] || 0) + 1
      if (!i.plan?.skip) s.planned_litres += Number(i.plan?.quantity || 0)
      if (i.status === "done") s.delivered_litres += Number(i.log?.quantity || 0)
    }
    s.planned_litres = Math.round(s.planned_litres * 100) / 100
    s.delivered_litres = Math.round(s.delivered_litres * 100) / 100
    return s
  }, [dayItems])

  // Customer pool after search/area/partner/milk (no overrideFilter) — used for calendar and bulk fallback
  const poolCustomers = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = enrichedCustomers.filter((c) => {
      if (q) {
        const hay = `${c.name || ""} ${c.phone || ""} ${c.area || ""} ${c.partner_name || ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (areaFilter.size > 0 && !areaFilter.has(c.area_id)) return false
      if (partnerFilter.size > 0 && !partnerFilter.has(c.delivery_partner_id)) return false
      if (milkFilter.size > 0 && !milkFilter.has(c.default_milk_type)) return false
      return true
    })
    list.sort((a, b) => {
      const aa = (a.area || "~").toLowerCase()
      const ba = (b.area || "~").toLowerCase()
      if (aa !== ba) return aa.localeCompare(ba)
      return (a.name || "").localeCompare(b.name || "")
    })
    return list
  }, [enrichedCustomers, search, areaFilter, partnerFilter, milkFilter])

  // Customer list displayed in left pane (adds overrideFilter based on selectedDay)
  const listCustomers = useMemo(() => {
    if (overrideFilter === "all") return poolCustomers
    return poolCustomers.filter((c) => {
      const ov = c.overrideByDate.get(selectedDay)
      const act = ov?.action || null
      if (overrideFilter === "none") return !act
      if (overrideFilter === "skip") return act === "skip"
      if (overrideFilter === "change") return act === "change"
      return true
    })
  }, [poolCustomers, overrideFilter, selectedDay])

  // Options for filters
  const areaOptions = useMemo(() => {
    const map = new Map()
    for (const c of enrichedCustomers) if (c.area_id != null) map.set(c.area_id, c.area || `Area #${c.area_id}`)
    for (const it of dayItems) if (it.area_id != null && !map.has(it.area_id)) map.set(it.area_id, it.area || `Area #${it.area_id}`)
    const opts = [...map.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => ({ value: id, label: name }))
    if (enrichedCustomers.some((c) => c.area_id == null) || dayItems.some((it) => it.area_id == null)) {
      opts.push({ value: null, label: "— No area —" })
    }
    return opts
  }, [enrichedCustomers, dayItems])

  const partnerOptions = useMemo(() => {
    const map = new Map()
    for (const p of partners) if (p.id != null) map.set(p.id, p.name || `Partner #${p.id}`)
    for (const c of enrichedCustomers) if (c.delivery_partner_id != null && c.partner_name) map.set(c.delivery_partner_id, c.partner_name)
    for (const it of dayItems) if (it.delivery_partner_id != null && !map.has(it.delivery_partner_id)) map.set(it.delivery_partner_id, `Partner #${it.delivery_partner_id}`)
    const opts = [...map.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => ({ value: id, label: name }))
    if (enrichedCustomers.some((c) => c.delivery_partner_id == null) || dayItems.some((it) => it.delivery_partner_id == null)) {
      opts.push({ value: null, label: "— Unassigned —" })
    }
    return opts
  }, [partners, enrichedCustomers, dayItems])

  const milkOptions = useMemo(() => {
    const set = new Set()
    for (const m of (calendarData?.milk_types || [])) if (m.milk_type) set.add(m.milk_type)
    for (const c of enrichedCustomers) if (c.default_milk_type) set.add(c.default_milk_type)
    for (const it of dayItems) {
      if (it.plan?.milk_type) set.add(it.plan.milk_type)
      if (it.default?.milk_type) set.add(it.default.milk_type)
    }
    return [...set].sort().map((m) => ({ value: m, label: m }))
  }, [calendarData, enrichedCustomers, dayItems])

  // Filtered day list
  const dayFilteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return dayItems.filter((i) => {
      if (q) {
        const hay = `${i.name || ""} ${i.phone || ""} ${i.address || ""} ${i.area || ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (areaFilter.size > 0 && !areaFilter.has(i.area_id)) return false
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
  }, [dayItems, search, areaFilter, partnerFilter, milkFilter, overrideFilter])

  // Focus customer for calendar tags
  const focusCustomer = useMemo(() => {
    if (selectedCustomerIds.size === 1) {
      const id = [...selectedCustomerIds][0]
      return customerById.get(id) || null
    }
    if (focusedCustomerId != null) return customerById.get(focusedCustomerId) || null
    return null
  }, [selectedCustomerIds, focusedCustomerId, customerById])

  // Calendar grid cells
  const calendarCells = useMemo(() => {
    const year = monthCursor.getFullYear()
    const month = monthCursor.getMonth()
    const firstDow = new Date(year, month, 1).getDay()
    const totalDays = new Date(year, month + 1, 0).getDate()
    const cells = []
    for (let i = 0; i < firstDow; i++) cells.push(null)
    for (let d = 1; d <= totalDays; d++) {
      cells.push({ day: d, iso: toISO(new Date(year, month, d)) })
    }
    return cells
  }, [monthCursor])

  // Per-day stats for current filtered pool (used on calendar cells)
  const dayStatsFiltered = useMemo(() => {
    const year = monthCursor.getFullYear()
    const month = monthCursor.getMonth()
    const totalDays = new Date(year, month + 1, 0).getDate()
    const map = new Map()
    for (let d = 1; d <= totalDays; d++) {
      const iso = toISO(new Date(year, month, d))
      let skipped = 0, changed = 0, planned = 0, delivered = 0
      for (const c of poolCustomers) {
        const ov = c.overrideByDate.get(iso)
        let qty = c.default_quantity
        let skip = false
        let chg = false
        if (ov) {
          if (ov.action === "skip") skip = true
          else {
            chg = true
            if (ov.quantity != null) qty = ov.quantity
          }
        }
        if (skip) skipped++
        else planned += qty
        if (chg) changed++
        const log = c.logByDate.get(iso)
        if (log && log.status === "done") delivered += log.quantity || 0
      }
      map.set(iso, {
        total: poolCustomers.length,
        skipped,
        changed,
        planned: Math.round(planned * 100) / 100,
        delivered: Math.round(delivered * 100) / 100,
      })
    }
    return map
  }, [monthCursor, poolCustomers])

  // Upcoming overrides enriched + filtered by current filters
  const filteredUpcoming = useMemo(() => {
    const q = search.trim().toLowerCase()
    return upcoming.filter((o) => {
      const meta = customerById.get(o.customer_id)
      if (q) {
        const hay = `${o.customer_name || ""} ${meta?.area || ""} ${meta?.phone || ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (areaFilter.size > 0) {
        if (!meta || !areaFilter.has(meta.area_id)) return false
      }
      if (partnerFilter.size > 0) {
        if (!meta || !partnerFilter.has(meta.delivery_partner_id)) return false
      }
      if (milkFilter.size > 0) {
        if (!meta || !milkFilter.has(meta.default_milk_type)) return false
      }
      if (overrideFilter !== "all") {
        if (overrideFilter === "none") return false
        if (overrideFilter === "skip" && o.action !== "skip") return false
        if (overrideFilter === "change" && o.action !== "change") return false
      }
      return true
    })
  }, [upcoming, customerById, search, areaFilter, partnerFilter, milkFilter, overrideFilter])

  // ---------- helpers ----------

  function customerPlanForDay(c, iso) {
    const ov = c.overrideByDate.get(iso)
    let qty = c.default_quantity
    let milk = c.default_milk_type
    let skip = false, changed = false, override = null
    if (ov) {
      override = ov.action
      if (ov.action === "skip") skip = true
      else {
        changed = true
        if (ov.quantity != null) qty = ov.quantity
        if (ov.milk_type) milk = ov.milk_type
      }
    }
    return { qty, milk, skip, changed, override, note: ov?.note }
  }

  function calendarCellInfo(iso) {
    if (focusCustomer) {
      const log = focusCustomer.logByDate.get(iso)
      const plan = customerPlanForDay(focusCustomer, iso)
      if (log && log.status === "done") {
        return {
          badge: `✓ ${fmtQty(log.quantity)}L ${log.milk_type || plan.milk}`,
          tone: "active",
          title: `${focusCustomer.name} · delivered ${fmtQty(log.quantity)}L ${log.milk_type || plan.milk}`,
        }
      }
      if (log && log.status === "cancelled") {
        return { badge: "Cancel", tone: "crimson", title: `${focusCustomer.name} · cancelled` }
      }
      if (plan.skip) return { badge: "Skip", tone: "crimson", title: `${focusCustomer.name} · admin skip` }
      if (plan.changed) {
        return {
          badge: `${fmtQty(plan.qty)}L ${plan.milk}`,
          tone: "saffron",
          title: `${focusCustomer.name} · changed to ${fmtQty(plan.qty)}L ${plan.milk}`,
        }
      }
      return {
        badge: `${fmtQty(plan.qty)}L ${plan.milk}`,
        tone: "muted",
        title: `${focusCustomer.name} · default ${fmtQty(plan.qty)}L ${plan.milk}`,
      }
    }

    if (selectedCustomerIds.size > 1) {
      let skips = 0, changes = 0
      for (const id of selectedCustomerIds) {
        const c = customerById.get(id)
        if (!c) continue
        const ov = c.overrideByDate.get(iso)
        if (ov) {
          if (ov.action === "skip") skips++
          else changes++
        }
      }
      if (skips || changes) {
        const parts = []
        if (skips) parts.push(`${skips} skip`)
        if (changes) parts.push(`${changes} chg`)
        return {
          badge: parts.join(" · "),
          tone: skips && !changes ? "crimson" : "saffron",
          title: `${skips} skipped, ${changes} changed`,
        }
      }
      return null
    }

    const stats = dayStatsFiltered.get(iso)
    if (!stats || stats.total === 0) return null
    const main = `${stats.total}c · ${fmtQty(stats.planned)}L`
    if (stats.skipped || stats.changed) {
      return {
        badge: main,
        sub: `${stats.skipped}s · ${stats.changed}c`,
        tone: "muted",
        title: `Total ${stats.total}, skipped ${stats.skipped}, changed ${stats.changed}, planned ${stats.planned}L, delivered ${stats.delivered}L`,
      }
    }
    return {
      badge: main,
      tone: "muted",
      title: `Total ${stats.total}, planned ${stats.planned}L, delivered ${stats.delivered}L`,
    }
  }

  function pickDay(iso) {
    setSelectedDay(iso)
    const d = fromISO(iso)
    if (d.getFullYear() !== monthCursor.getFullYear() || d.getMonth() !== monthCursor.getMonth()) {
      setMonthCursor(new Date(d.getFullYear(), d.getMonth(), 1))
    }
  }

  function shiftMonth(delta) {
    setMonthCursor((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1))
  }

  function toggleCustomer(id) {
    setSelectedCustomerIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function selectAllVisible() {
    setSelectedCustomerIds(new Set(listCustomers.map((c) => c.customer_id)))
  }

  function toggleDate(iso) {
    if (iso < today) {
      toast("Past date select nahi kar sakte")
      return
    }
    setSelectedDates((prev) => {
      const next = new Set(prev)
      if (next.has(iso)) next.delete(iso)
      else next.add(iso)
      return next
    })
  }

  function selectDateRange(fromIso, toIso) {
    if (!fromIso || !toIso) return
    const a = fromISO(fromIso), b = fromISO(toIso)
    const start = a <= b ? a : b
    const end = a <= b ? b : a
    const next = new Set()
    for (let cur = new Date(start); cur <= end; cur = addDays(cur, 1)) {
      const iso = toISO(cur)
      if (iso >= today) next.add(iso)
    }
    if (next.size === 0) {
      toast("Selected range has no future/today dates")
      return
    }
    setSelectedDates(next)
  }

  function selectWholeMonth() {
    const year = monthCursor.getFullYear()
    const month = monthCursor.getMonth()
    const totalDays = new Date(year, month + 1, 0).getDate()
    const next = new Set()
    for (let d = 1; d <= totalDays; d++) {
      const iso = toISO(new Date(year, month, d))
      if (iso >= today) next.add(iso)
    }
    if (next.size === 0) {
      toast("Is month mein koi future/today date nahi hai")
      return
    }
    setSelectedDates(next)
  }

  function clearDates() {
    setSelectedDates(new Set())
    setRangeFrom("")
    setRangeTo("")
  }

  function goToUpcoming(o) {
    pickDay(o.date)
    setFocusedCustomerId(o.customer_id)
  }

  // ---------- single row inline actions ----------

  async function rowAction(item, payload, isDelete = false) {
    const cid = item.customer_id
    const beforeItem = item
    const beforeUpcoming = upcoming
    setRowBusy((b) => ({ ...b, [cid]: true }))

    // Optimistic dayData update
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
                rate: it.default.rate,
                amount: Math.round((it.default.quantity || 0) * (it.default.rate || 0) * 100) / 100,
                skip: false,
                changed: false,
                override: null,
                note: null,
              },
            }
          }
          if (payload.action === "skip") {
            return {
              ...it,
              status: it.log ? it.status : "skipped",
              plan: {
                ...it.plan,
                quantity: it.default.quantity,
                milk_type: it.default.milk_type,
                rate: it.default.rate,
                amount: Math.round((it.default.quantity || 0) * (it.default.rate || 0) * 100) / 100,
                skip: true,
                changed: false,
                override: "skip",
                note: payload.note || null,
              },
            }
          }
          const q = payload.quantity ?? it.plan.quantity
          const m = payload.milk_type || it.plan.milk_type
          const rate =
            m === it.plan.milk_type
              ? it.plan.rate
              : (dayData?.milk_types?.find((x) => x.milk_type === m)?.rate ?? it.plan.rate)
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
        // Sync upcoming locally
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
      // Refresh calendar silently so month grid/left list reflect new override
      loadCalendar(true)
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

  // ---------- bulk override via new endpoint ----------

  function computeTargetCustomers() {
    if (selectedCustomerIds.size > 0) {
      return { ids: [...selectedCustomerIds], source: "selected" }
    }
    return { ids: listCustomers.map((c) => c.customer_id), source: "visible" }
  }

  function computeEffectiveDates() {
    if (selectedDates.size > 0) {
      return { dates: [...selectedDates].sort(), source: "selected" }
    }
    return { dates: [selectedDay], source: "selectedDay" }
  }

  async function prepareBulk(type) {
    const target = computeTargetCustomers()
    if (target.ids.length === 0) {
      toast("No customers selected or visible. Check filters or tick customers.")
      return
    }
    const dateInfo = computeEffectiveDates()
    const dates = dateInfo.dates
    if (dates.length === 0) {
      toast("No dates selected")
      return
    }

    const past = dates.filter((d) => d < today)
    if (past.length > 0) {
      toast(`Past date(s) edit nahi ho sakti: ${past.slice(0, 3).join(", ")}${past.length > 3 ? "…" : ""}`)
      return
    }

    if (target.ids.length * dates.length > 20000) {
      toast("Too many combinations (customers × days > 20,000). Narrow the selection or date range.")
      return
    }

    let qty
    let milk
    if (type === "change") {
      qty = qtyInput.trim() ? parseFloat(qtyInput) : undefined
      milk = milkInput || undefined
      if (qty === undefined && !milk) {
        toast("Change ke liye quantity ya milk type daalo (ya dono)")
        return
      }
      if (qty !== undefined && (!Number.isFinite(qty) || qty <= 0 || qty > 1000)) {
        toast("Quantity 0 se badi aur 1000 se kam/barabar honi chahiye")
        return
      }
    }

    const payload = {
      action: type,
      customer_ids: target.ids,
      dates,
      quantity: type === "change" ? qty : undefined,
      milk_type: type === "change" ? milk : undefined,
      note: noteInput.trim() || undefined,
    }

    setBulkBusy(true)
    try {
      const res = await api.post("/schedule/overrides/bulk", { ...payload, dry_run: true })
      setConfirming({
        payload,
        preview: res.data,
        sourceInfo: {
          customerSource: target.source,
          dateSource: dateInfo.source,
        },
      })
    } catch (err) {
      toast(errText(err, "Bulk preview failed"))
    } finally {
      setBulkBusy(false)
    }
  }

  async function executeBulk() {
    if (!confirming) return
    setBulkBusy(true)
    try {
      const res = await api.post("/schedule/overrides/bulk", {
        ...confirming.payload,
        dry_run: false,
      })
      const d = res.data
      if (confirming.payload.action === "clear") {
        toast(`Cleared ${d.applied} override(s) for ${d.affected_customers} customer(s) × ${d.affected_dates} date(s)`, "success")
      } else {
        toast(`Applied ${confirming.payload.action.toUpperCase()}: ${d.applied} row(s) (${d.affected_customers} customers × ${d.affected_dates} dates)`, "success")
      }
      setConfirming(null)
      clearDates()
      await Promise.all([loadCalendar(true), loadDay(true), loadUpcoming()])
    } catch (err) {
      toast(errText(err, "Bulk update failed"))
    } finally {
      setBulkBusy(false)
    }
  }

  async function clearUpcomingOne(o) {
    try {
      await api.delete(`/schedule/override/customer/${o.customer_id}/date/${o.date}`)
      setUpcoming((list) => list.filter((x) => !(x.customer_id === o.customer_id && x.date === o.date)))
      if (o.date === selectedDay) loadDay(true)
      loadCalendar(true)
      toast("Override cleared", "success")
    } catch (err) {
      toast(errText(err, "Clear failed"))
    }
  }

  const selectedDateList = [...selectedDates].sort()
  const effectiveCustomerCount = selectedCustomerIds.size > 0 ? selectedCustomerIds.size : listCustomers.length
  const effectiveDatesLabel = selectedDates.size > 0
    ? `${selectedDateList[0]}${selectedDateList.length > 1 ? ` → ${selectedDateList[selectedDateList.length - 1]} (${selectedDateList.length} din)` : ""}`
    : `Selected day ${selectedDay} (no dates ticked)`

  return (
    <div className="space-y-3 text-mds-ink">
      {/* Top bar: date navigation + summary chips */}
      <div className="bg-white border border-mds-line rounded-md p-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-mds-green">Schedule</span>
            {activeFilterCount > 0 && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-sm bg-mds-gold/20 text-[#8A6212] border border-mds-gold/40">
                Filtered
              </span>
            )}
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
            <span className="shrink-0 px-2 py-1 rounded-sm border border-mds-line bg-mds-cream/60">Total <b>{filteredSummary.total}</b></span>
            <span className="shrink-0 px-2 py-1 rounded-sm border border-mds-gold/40 bg-mds-gold/15 text-[#8A6212]">Pending <b>{filteredSummary.pending}</b></span>
            <span className="shrink-0 px-2 py-1 rounded-sm border border-mds-active/30 bg-mds-active/10 text-mds-active">Done <b>{filteredSummary.done}</b></span>
            <span className="shrink-0 px-2 py-1 rounded-sm border border-mds-crimson/30 bg-mds-crimson/10 text-mds-crimson">Cancel/Skip <b>{filteredSummary.cancelled + filteredSummary.skipped}</b></span>
            <span className="shrink-0 px-2 py-1 rounded-sm border border-mds-blue/30 bg-mds-blue/10 text-mds-blue">Plan <b>{fmtQty(filteredSummary.planned_litres)} L</b></span>
            <span className="shrink-0 px-2 py-1 rounded-sm border border-mds-line bg-white">Delivered <b>{fmtQty(filteredSummary.delivered_litres)} L</b></span>
          </div>
        </div>

        {/* Filter strip toggle (mobile) */}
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
          <MultiFilter label="Milk (default)" options={milkOptions} selected={milkFilter} onChange={setMilkFilter} />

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

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setSearch("")
                setAreaFilter(new Set())
                setPartnerFilter(new Set())
                setMilkFilter(new Set())
                setOverrideFilter("all")
              }}
              className="h-8 px-2 text-xs text-mds-crimson border border-mds-crimson/30 rounded-md hover:bg-mds-crimson/5"
            >Reset filters</button>
          )}
        </div>
      </div>

      {/* Mobile pane switcher */}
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
              {key === "customers" && `Customers (${listCustomers.length})`}
              {key === "calendar" && "Schedule"}
              {key === "bulk" && `Bulk${selectedCustomerIds.size || selectedDates.size ? ` (${selectedCustomerIds.size}×${selectedDates.size})` : ""}`}
            </button>
          ))}
        </div>
      </div>

      {/* 3-pane workspace */}
      <div className="lg:grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)_320px] gap-3 items-start overflow-hidden lg:overflow-visible">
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
          <section className="w-1/3 shrink-0 lg:w-auto px-0.5 lg:px-0 bg-white border border-mds-line rounded-md overflow-hidden">
            <div className="px-2.5 py-2 bg-mds-green text-white flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide">Customers ({listCustomers.length})</span>
              <button
                type="button"
                onClick={selectAllVisible}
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
              {calendarLoading && !calendarData && <p className="p-3 text-xs text-gray-400">Loading…</p>}
              {!calendarLoading && listCustomers.length === 0 && (
                <p className="p-3 text-xs text-gray-400">No customers match filters.</p>
              )}
              {listCustomers.map((c) => {
                const checked = selectedCustomerIds.has(c.customer_id)
                const focused = focusedCustomerId === c.customer_id
                const plan = customerPlanForDay(c, selectedDay)
                return (
                  <div
                    key={c.customer_id}
                    className={`px-2 py-2 flex items-start gap-2 cursor-pointer ${focused ? "bg-mds-gold/10" : "hover:bg-mds-cream/50"}`}
                    onClick={() => setFocusedCustomerId(c.customer_id)}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => { e.stopPropagation(); toggleCustomer(c.customer_id) }}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-0.5 accent-mds-green"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <p className="text-xs font-bold truncate">{c.name}</p>
                        {plan.override === "skip" && (
                          <span className="text-[10px] px-1 rounded-sm bg-mds-crimson/10 text-mds-crimson">Skip</span>
                        )}
                        {plan.override === "change" && (
                          <span className="text-[10px] px-1 rounded-sm bg-mds-saffron/20 text-[#8A5A00]">Chg</span>
                        )}
                      </div>
                      <p className="text-[11px] text-gray-500 truncate">
                        {c.area || "—"} · {fmtQty(plan.qty)}L {plan.milk}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* CENTER: Calendar + day list */}
          <section className="w-1/3 shrink-0 lg:w-auto px-0.5 lg:px-0 space-y-3 min-w-0">
            <div className="bg-white border border-mds-line rounded-md overflow-hidden">
              {/* Calendar header */}
              <div className="px-3 py-2 bg-mds-cream/70 border-b border-mds-line flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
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
                  <button
                    type="button"
                    onClick={selectWholeMonth}
                    className="h-7 px-2 text-[11px] font-semibold border border-mds-line bg-white rounded-sm hover:bg-mds-cream"
                    title="Select all future/today dates in this month"
                  >Whole month</button>
                  {calendarLoading && calendarData && (
                    <span className="text-[10px] text-mds-blue font-semibold">Updating…</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-gray-600">
                    Selected dates: <b>{selectedDates.size}</b>
                    {focusCustomer
                      ? ` · Focus: ${focusCustomer.name}`
                      : selectedCustomerIds.size > 1
                        ? ` · ${selectedCustomerIds.size} customers`
                        : ""}
                  </span>
                  <input
                    type="date"
                    aria-label="Range from"
                    min={today}
                    value={rangeFrom}
                    onChange={(e) => {
                      const v = e.target.value
                      setRangeFrom(v)
                      if (v && rangeTo) selectDateRange(v, rangeTo)
                    }}
                    className="h-7 px-1 border border-mds-line rounded-sm bg-white"
                  />
                  <span>→</span>
                  <input
                    type="date"
                    aria-label="Range to"
                    min={today}
                    value={rangeTo}
                    onChange={(e) => {
                      const v = e.target.value
                      setRangeTo(v)
                      if (v && rangeFrom) selectDateRange(rangeFrom, v)
                    }}
                    className="h-7 px-1 border border-mds-line rounded-sm bg-white"
                  />
                  {selectedDates.size > 0 && (
                    <button
                      type="button"
                      onClick={clearDates}
                      className="text-mds-crimson hover:underline"
                    >Clear dates</button>
                  )}
                </div>
              </div>

              {calendarError && !calendarData && (
                <div className="p-4 text-xs text-mds-crimson flex items-center justify-between">
                  <span>{calendarError}</span>
                  <button type="button" onClick={() => loadCalendar()} className="underline">Retry</button>
                </div>
              )}

              {!calendarError && calendarLoading && !calendarData && (
                <div className="p-6 text-center text-xs text-gray-400">Loading calendar…</div>
              )}

              {calendarData && (
                <>
                  {/* Weekday headers */}
                  <div className="grid grid-cols-7 border-b border-mds-line bg-mds-cream/40 text-center text-[11px] font-bold text-gray-600">
                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => (
                      <div key={w} className="py-1.5 border-r last:border-r-0 border-mds-line">{w}</div>
                    ))}
                  </div>

                  {/* Calendar cells */}
                  <div className="grid grid-cols-7">
                    {calendarCells.map((cell, idx) => {
                      if (!cell) {
                        return <div key={`blank-${idx}`} className="min-h-[64px] border-b border-r border-mds-line bg-mds-cream/30" />
                      }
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
                              disabled={isPast}
                              onChange={(e) => { e.stopPropagation(); toggleDate(cell.iso) }}
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`Select ${cell.iso}`}
                              title={isPast ? "Past date" : "Select date for bulk"}
                              className="accent-mds-gold disabled:opacity-40"
                            />
                          </div>
                          {info && (
                            <div
                              className={`mt-1 text-[10px] leading-tight px-1 py-0.5 rounded-sm truncate border ${TONE[info.tone] || TONE.muted}`}
                              title={info.title || info.badge}
                            >
                              {info.badge}
                            </div>
                          )}
                          {info?.sub && (
                            <div className="text-[9px] leading-tight px-1 text-mds-crimson font-semibold truncate" title={info.sub}>
                              {info.sub}
                            </div>
                          )}
                          {cell.iso === today && (
                            <span className="absolute bottom-1 right-1 w-1.5 h-1.5 rounded-full bg-mds-gold" title="Today" />
                          )}
                        </div>
                      )
                    })}
                  </div>
                </>
              )}
            </div>

            {/* Selected day inline list */}
            <div className="bg-white border border-mds-line rounded-md overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDayList((v) => !v)}
                className="w-full px-3 py-2 bg-mds-cream/70 border-b border-mds-line flex items-center justify-between text-xs font-bold"
              >
                <span>Day list · {selectedDay} ({dayFilteredItems.length} customers)</span>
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
                  {!dayLoading && !dayError && dayFilteredItems.length === 0 && (
                    <p className="p-3 text-xs text-gray-400">No customers match filters for this day.</p>
                  )}
                  {!dayLoading && !dayError && dayFilteredItems.length > 0 && (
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
                          {dayFilteredItems.map((it) => {
                            const busy = !!rowBusy[it.customer_id]
                            const hasOv = !!it.plan?.override
                            const isSkip = it.plan?.override === "skip"
                            const past = selectedDay < today
                            const curMilk = it.plan?.milk_type || it.default?.milk_type || ""
                            return (
                              <tr key={it.customer_id} className={`${busy ? "opacity-50" : ""} hover:bg-mds-cream/30`}>
                                <td className="px-2 py-1.5">
                                  <div className="font-semibold">{it.name}</div>
                                  <div className="text-[11px] text-gray-500">{it.phone || "—"}</div>
                                </td>
                                <td className="px-2 py-1.5 text-gray-600">{it.area || "—"}</td>
                                <td className="px-2 py-1.5" title={`Default: ${fmtQty(it.default.quantity)}L ${it.default.milk_type}`}>
                                  <div className="flex items-center gap-1 flex-wrap">
                                    <span className="font-semibold">{fmtQty(it.plan.quantity)} L</span>
                                    <select
                                      value={curMilk}
                                      disabled={busy || past}
                                      onChange={(e) => rowAction(it, {
                                        action: "change",
                                        quantity: it.plan.quantity,
                                        milk_type: e.target.value,
                                      })}
                                      className="h-6 max-w-[110px] px-1 text-[11px] font-medium text-mds-blue bg-white border border-mds-line rounded-sm disabled:opacity-50"
                                      title="Change milk type for this day"
                                    >
                                      {milkOptions.map((o) => (
                                        <option key={o.value} value={o.value}>{o.label}</option>
                                      ))}
                                    </select>
                                    {it.plan.changed && <span className="text-[10px] px-1 bg-mds-saffron/20 text-[#8A5A00] rounded-sm">Changed</span>}
                                    {it.plan.skip && <span className="text-[10px] px-1 bg-mds-crimson/10 text-mds-crimson rounded-sm">Skip</span>}
                                  </div>
                                  {it.plan.note && (
                                    <div className="text-[10px] text-gray-500 truncate max-w-[180px]" title={it.plan.note}>{it.plan.note}</div>
                                  )}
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
                                      disabled={busy || past}
                                      onClick={() => {
                                        if (isSkip) rowAction(it, {}, true)
                                        else rowAction(it, { action: "skip" })
                                      }}
                                      className={`h-7 px-2 text-[11px] font-semibold border rounded-sm ${
                                        isSkip
                                          ? "bg-mds-crimson text-white border-mds-crimson"
                                          : "border-mds-crimson/40 text-mds-crimson hover:bg-mds-crimson/5"
                                      } disabled:opacity-50`}
                                    >{isSkip ? "Unskip" : "Skip"}</button>
                                    <button
                                      type="button"
                                      disabled={busy || past}
                                      onClick={() => rowAction(it, {
                                        action: "change",
                                        quantity: Math.max(0.5, (it.plan.quantity || 1) - 0.5),
                                        milk_type: it.plan.milk_type,
                                      })}
                                      className="h-7 w-7 border border-mds-line rounded-sm hover:bg-mds-cream font-bold disabled:opacity-50"
                                      title="Decrease qty by 0.5L"
                                    >−</button>
                                    <button
                                      type="button"
                                      disabled={busy || past}
                                      onClick={() => rowAction(it, {
                                        action: "change",
                                        quantity: Math.min(1000, (it.plan.quantity || 1) + 0.5),
                                        milk_type: it.plan.milk_type,
                                      })}
                                      className="h-7 w-7 border border-mds-line rounded-sm hover:bg-mds-cream font-bold disabled:opacity-50"
                                      title="Increase qty by 0.5L"
                                    >+</button>
                                    {hasOv && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => rowAction(it, {}, true)}
                                        className="h-7 px-1.5 border border-mds-line rounded-sm text-gray-600 hover:text-mds-crimson disabled:opacity-50"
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

          {/* RIGHT: Bulk editor + Upcoming */}
          <section className="w-1/3 shrink-0 lg:w-auto px-0.5 lg:px-0 space-y-3">
            {/* Bulk override */}
            <div className="bg-white border border-mds-line rounded-md overflow-hidden">
              <div className="px-3 py-2 bg-mds-green text-white text-xs font-bold uppercase tracking-wide">
                Bulk Override
              </div>
              <div className="p-3 space-y-3 text-xs">
                <div className="bg-mds-cream/60 border border-mds-line rounded-sm p-2 space-y-1">
                  <p>
                    Customers: <b>{effectiveCustomerCount}</b>
                    {selectedCustomerIds.size === 0 && (
                      <span className="text-gray-500"> (visible list; no checkboxes ticked)</span>
                    )}
                  </p>
                  <p className="text-[11px] text-gray-600">Dates: {effectiveDatesLabel}</p>
                  {selectedDates.size === 0 && (
                    <p className="text-[10px] text-[#8A6212]">No dates ticked — will use selected day above.</p>
                  )}
                </div>

                <div>
                  <label className="block font-semibold mb-1">Action</label>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => setActionMode("skip")}
                      className={`h-8 rounded-sm border font-semibold ${actionMode === "skip" ? "bg-mds-crimson text-white border-mds-crimson" : "bg-white border-mds-line"}`}
                    >Skip (cancel delivery)</button>
                    <button
                      type="button"
                      onClick={() => setActionMode("change")}
                      className={`h-8 rounded-sm border font-semibold ${actionMode === "change" ? "bg-mds-gold text-mds-ink border-mds-gold" : "bg-white border-mds-line"}`}
                    >Change qty / milk</button>
                  </div>
                </div>

                {actionMode === "change" && (
                  <div className="space-y-2 border border-mds-line rounded-sm p-2 bg-mds-cream/30">
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                        Quantity (litres) — empty = customer default
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="1000"
                        value={qtyInput}
                        onChange={(e) => setQtyInput(e.target.value)}
                        placeholder="e.g. 1.5"
                        className="w-full h-8 px-2 border border-mds-line rounded-sm bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                        Milk type — empty = customer default
                      </label>
                      <select
                        value={milkInput}
                        onChange={(e) => setMilkInput(e.target.value)}
                        className="w-full h-8 px-2 border border-mds-line rounded-sm bg-white"
                      >
                        <option value="">— Customer default —</option>
                        {milkOptions.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    </div>
                    <p className="text-[10px] text-gray-500 leading-snug">
                      Bulk change replaces existing overrides on those dates with these values. Leave a field empty to use each customer's default.
                    </p>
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
                    <p className="text-[11px] text-mds-ink leading-snug">
                      <b>{confirming.payload.action.toUpperCase()}</b> ·{" "}
                      {confirming.preview.affected_customers} customer(s) × {confirming.preview.affected_dates} date(s)
                    </p>
                    <p className="text-[11px] text-gray-700">
                      Dates: {confirming.preview.from_date === confirming.preview.to_date
                        ? confirming.preview.from_date
                        : `${confirming.preview.from_date} → ${confirming.preview.to_date}`}
                    </p>
                    {confirming.sourceInfo.customerSource === "visible" && (
                      <p className="text-[10px] text-[#8A6212]">
                        Applying to visible customer list (no explicit checkboxes).
                      </p>
                    )}
                    {confirming.sourceInfo.dateSource === "selectedDay" && (
                      <p className="text-[10px] text-[#8A6212]">
                        No calendar dates ticked — using selected day {selectedDay}.
                      </p>
                    )}
                    {confirming.preview.sample_customers?.length > 0 && (
                      <p className="text-[10px] text-gray-600">
                        Sample: {confirming.preview.sample_customers.join(", ")}
                        {confirming.preview.affected_customers > confirming.preview.sample_customers.length ? "…" : ""}
                      </p>
                    )}
                    {confirming.payload.action === "change" && (
                      <p className="text-[10px] text-gray-700">
                        Qty: {confirming.payload.quantity != null ? `${fmtQty(confirming.payload.quantity)} L` : "customer default"} · Milk:{" "}
                        {confirming.payload.milk_type || "customer default"}
                      </p>
                    )}
                    {confirming.preview.affected_customers * confirming.preview.affected_dates > 5000 && (
                      <p className="text-[10px] text-mds-crimson font-semibold">
                        Large operation — may take a few seconds.
                      </p>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={executeBulk}
                        className="flex-1 h-8 bg-mds-gold text-mds-ink font-bold rounded-sm border border-mds-gold disabled:opacity-50"
                      >{bulkBusy ? "Applying…" : "Confirm"}</button>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => setConfirming(null)}
                        className="flex-1 h-8 bg-white border border-mds-line rounded-sm font-semibold disabled:opacity-50"
                      >Cancel</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => prepareBulk(actionMode)}
                        className="h-9 bg-mds-gold text-mds-ink font-bold rounded-sm border border-mds-gold disabled:opacity-50"
                      >{bulkBusy ? "Checking…" : `Apply ${actionMode === "skip" ? "Skip" : "Change"}`}</button>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => prepareBulk("clear")}
                        className="h-9 bg-white text-mds-crimson font-semibold rounded-sm border border-mds-crimson/40 disabled:opacity-50"
                      >Clear overrides</button>
                    </div>
                    <p className="text-[10px] text-gray-500 leading-snug">
                      Preview shows exact customer × date counts from server before applying. Past dates locked. Max 366 days / 20,000 combinations.
                    </p>
                  </>
                )}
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
                {filteredUpcoming.length === 0 && (
                  <p className="p-3 text-xs text-gray-400">
                    {upcoming.length === 0
                      ? "No upcoming overrides (next 90 days)."
                      : "No upcoming overrides match current filters."}
                  </p>
                )}
                {filteredUpcoming.map((o, idx) => (
                  <div
                    key={`${o.customer_id}-${o.date}-${idx}`}
                    className="px-2.5 py-2 flex items-start justify-between gap-2 text-xs hover:bg-mds-cream/40 cursor-pointer"
                    onClick={() => goToUpcoming(o)}
                    title="Click to focus this customer and date"
                  >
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
                          {o.quantity ? `${fmtQty(o.quantity)} L` : ""}
                          {o.quantity && o.milk_type ? " · " : ""}
                          {o.milk_type || ""}
                        </p>
                      )}
                      {o.note && <p className="text-[10px] text-gray-500 truncate">{o.note}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); clearUpcomingOne(o) }}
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