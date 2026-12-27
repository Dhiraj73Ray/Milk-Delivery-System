import { useMemo, useState } from "react"

// Same area matching logic as CustomersTable
const norm = (s) => (s || "").toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, " ").trim()

function matchAreas(areas, text) {
  const t = norm(text)
  if (!t) return { exact: null, auto: null, list: areas }
  const tw = t.split(" ")
  let exact = null, auto = null, autoLen = 0
  for (const a of areas) {
    const k = norm(a.name)
    if (!k) continue
    const kw = k.split(" ")
    if (k === t) exact = a
    else if (kw.length < tw.length && kw.every((w, i) => w === tw[i]) && kw.length > autoLen) {
      auto = a; autoLen = kw.length
    }
  }
  const scored = []
  for (const a of areas) {
    const k = norm(a.name)
    if (!k) continue
    const kw = k.split(" ")
    let score = 0
    if (a === exact) score = 100
    else if (a === auto) score = 90
    else if (k.startsWith(t)) score = 80
    else if (k.includes(t)) score = 60
    else if (kw.some((w) => w.length >= 3 && tw.includes(w))) score = 40
    if (score) scored.push({ a, score })
  }
  scored.sort((x, y) => y.score - x.score || x.a.name.localeCompare(y.a.name))
  return { exact, auto, list: scored.map((x) => x.a) }
}

export function resolveAreaPayload(v, areas) {
  const text = v.name.trim()
  if (!text) return {}
  if (v.id) return { area_id: v.id }
  if (v.mode === "new") return { area_name: text, confirm_new_area: true }
  const m = matchAreas(areas, text)
  if (m.exact) return { area_id: m.exact.id }
  if (m.auto) return { area_id: m.auto.id }
  if (m.list.length) return { error: "Milti-julti area mili hai. List se chuno, ya \"Nayi area\" pe click karo." }
  return { area_name: text, confirm_new_area: true }
}

export function AreaPicker({ areas, value, onChange, forceError }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const text = value.name.trim()
  const m = useMemo(() => matchAreas(areas, value.name), [areas, value.name])
  const isNew = value.mode === "new"
  const unresolved = !isNew && !value.id && !!text && !m.exact && !m.auto && m.list.length > 0
  const showRed = unresolved && (forceError || !open)

  const pick = (a) => { onChange({ id: a.id, name: a.name, mode: "pick" }); setOpen(false) }
  const makeNew = () => { onChange({ id: null, name: value.name, mode: "new" }); setOpen(false) }

  const options = m.list.map((a) => ({ type: "area", a }))
  options.push({ type: "new" })

  const onKeyDown = (e) => {
    if (isNew) return
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, options.length - 1)) }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
    else if (e.key === "Enter" && open) {
      e.preventDefault()
      const o = options[active] || options[0]
      o.type === "area" ? pick(o.a) : makeNew()
    } else if (e.key === "Escape") setOpen(false)
  }

  const onBlur = () => {
    setOpen(false)
    if (isNew || value.id || !text) return
    if (m.exact) pick(m.exact)
    else if (m.auto) pick(m.auto)
  }

  const border = showRed
    ? "border-mds-crimson ring-2 ring-mds-crimson/20"
    : isNew
      ? "border-mds-active"
      : "border-mds-line"

  return (
    <div>
      <div className="relative">
        <input
          type="text"
          value={value.name}
          onFocus={() => { if (!isNew) { setOpen(true); setActive(0) } }}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          onChange={(e) => {
            onChange({ id: null, name: e.target.value, mode: isNew ? "new" : "pick" })
            if (!isNew) { setOpen(true); setActive(0) }
          }}
          className={`w-full px-3 py-2.5 pr-10 text-sm bg-white border rounded-md focus:ring-2 focus:ring-mds-gold focus:border-mds-gold transition duration-150 ${border}`}
          placeholder={isNew ? "Nayi area ka naam likho" : "Area search karo ya chuno"}
          autoComplete="off"
        />
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => { e.preventDefault(); if (!isNew) setOpen((o) => !o) }}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-500"
          aria-label="Areas dikhao"
        >
          <svg className={`w-5 h-5 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>

      {open && !isNew && (
        <div
          className="mt-1 border border-mds-line rounded-md bg-white shadow-md max-h-52 overflow-y-auto"
          onMouseDown={(e) => e.preventDefault()}
        >
          {options.map((o, i) =>
            o.type === "area" ? (
              <button
                key={o.a.id}
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(o.a)}
                className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between ${i === active ? "bg-mds-cream" : ""}`}
              >
                <span className="font-medium text-mds-ink">{o.a.name}</span>
                {o.a === m.auto && !m.exact && (
                  <span className="text-[10px] text-mds-blue bg-mds-blue/10 rounded-sm px-1.5 py-0.5">auto match</span>
                )}
              </button>
            ) : (
              <button
                key="new"
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={makeNew}
                className={`w-full text-left px-3 py-2 text-sm border-t border-mds-line text-mds-blue font-semibold ${i === active ? "bg-mds-cream" : ""}`}
              >
                + Other / Nayi area{text ? `: "${text}"` : ""}
              </button>
            )
          )}
        </div>
      )}

      {isNew && (
        <p className="text-[11px] text-mds-active mt-1">
          Nayi area banegi.{" "}
          <button type="button" className="underline" onClick={() => onChange({ id: null, name: "", mode: "pick" })}>
            List se chuno
          </button>
        </p>
      )}
      {showRed && (
        <p className="text-[11px] text-mds-crimson mt-1">
          Milti-julti area hai. List se chuno, ya "Other / Nayi area" dabao.
        </p>
      )}
      {!isNew && !open && value.id && (
        <p className="text-[11px] text-gray-500 mt-1">Existing area chuni gayi hai.</p>
      )}
    </div>
  )
}