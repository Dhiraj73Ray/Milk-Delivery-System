import { useCallback, useEffect, useMemo, useState } from "react"
import api from "../api"
import { Icon, useToast, inr } from "../partner/Ui"

function errText(err, fallback = "Request failed") {
  const d = err?.response?.data?.detail
  if (!d) return fallback
  if (typeof d === "string") return d
  if (Array.isArray(d)) return d.map((x) => x.msg || JSON.stringify(x)).join(", ")
  if (d.message) return d.message
  return JSON.stringify(d)
}

export default function MilkRatesPage() {
  const [rates, setRates] = useState([])
  const [customers, setCustomers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [search, setSearch] = useState("")

  // inline add
  const [newType, setNewType] = useState("")
  const [newRate, setNewRate] = useState("")
  const [adding, setAdding] = useState(false)

  // inline edit
  const [editId, setEditId] = useState(null)
  const [editType, setEditType] = useState("")
  const [editRate, setEditRate] = useState("")
  const [savingId, setSavingId] = useState(null)
  const [confirmCascade, setConfirmCascade] = useState(null) // {id, oldName, newName}
  const [deletingId, setDeletingId] = useState(null)

  const [toastNode, toast] = useToast()

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const [r, c] = await Promise.all([
        api.get("/milk-rates"),
        api.get("/customers"),
      ])
      setRates(Array.isArray(r.data) ? r.data : [])
      setCustomers(Array.isArray(c.data) ? c.data : [])
    } catch (err) {
      setError(errText(err, "Milk types load nahi hue"))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const normKey = (s) => (s || "").trim().toLowerCase()

  const usageCount = useMemo(() => {
    const m = new Map()
    for (const c of customers) {
      const k = normKey(c.milk_type)
      if (!k) continue
      m.set(k, (m.get(k) || 0) + 1)
    }
    return m
  }, [customers])

  const activeCount = useMemo(() => {
    const m = new Map()
    for (const c of customers) {
      const k = normKey(c.milk_type)
      if (!k || c.status === "deleted") continue
      m.set(k, (m.get(k) || 0) + 1)
    }
    return m
  }, [customers])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rates
      .filter((r) => !q || r.milk_type.toLowerCase().includes(q))
      .sort((a, b) => a.milk_type.localeCompare(b.milk_type))
  }, [rates, search])

  async function handleAdd(e) {
    e.preventDefault()
    const name = newType.trim()
    const r = parseFloat(newRate)
    if (!name) { toast("Milk type ka naam daalo"); return }
    if (!Number.isFinite(r) || r <= 0) { toast("Rate 0 se badi honi chahiye"); return }
    setAdding(true)
    try {
      await api.post("/milk-rates", { milk_type: name, rate: r })
      setNewType("")
      setNewRate("")
      await load()
      toast(`Added ${name} @ ${inr(r)}/L`, "success")
    } catch (err) {
      toast(errText(err, "Add failed"))
    } finally {
      setAdding(false)
    }
  }

  function startEdit(r) {
    setEditId(r.id)
    setEditType(r.milk_type)
    setEditRate(String(r.rate))
  }

  function cancelEdit() {
    setEditId(null)
    setEditType("")
    setEditRate("")
    setConfirmCascade(null)
  }

  async function saveEdit(row) {
    const name = editType.trim()
    const r = parseFloat(editRate)
    if (!name) { toast("Naam khali nahi ho sakta"); return }
    if (!Number.isFinite(r) || r <= 0) { toast("Rate 0 se badi honi chahiye"); return }

    const renamed = name !== row.milk_type
    const inUse = (usageCount.get(row.milk_type) || 0) > 0

    if (renamed && inUse) {
      // Ask for confirmation to cascade rename
      setConfirmCascade({
        id: row.id,
        oldName: row.milk_type,
        newName: name,
        newRate: r,
        count: usageCount.get(row.milk_type) || 0,
      })
      return
    }
    await persistEdit(row.id, { milk_type: name, rate: r, cascade_rename: renamed })
  }

  async function confirmCascadeDo() {
    if (!confirmCascade) return
    const { id, newName, newRate } = confirmCascade
    await persistEdit(id, { milk_type: newName, rate: newRate, cascade_rename: true })
  }

  async function persistEdit(id, payload) {
    setSavingId(id)
    try {
      await api.patch(`/milk-rates/${id}`, payload)
      cancelEdit()
      await load()
      toast("Updated", "success")
    } catch (err) {
      toast(errText(err, "Update failed"))
    } finally {
      setSavingId(null)
    }
  }

  async function handleDelete(row) {
    const inUse = activeCount.get(row.milk_type) || 0
    if (inUse > 0) {
      toast(`'${row.milk_type}' ${inUse} active customer(s) me use ho raha hai — pehle unko reassign karo`)
      return
    }
    if (!window.confirm(`Delete milk type "${row.milk_type}"?`)) return
    setDeletingId(row.id)
    try {
      await api.delete(`/milk-rates/${row.id}`)
      await load()
      toast("Deleted", "success")
    } catch (err) {
      toast(errText(err, "Delete failed"))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-3 text-mds-ink">
      <div className="bg-white border border-mds-line rounded-md p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-mds-green">Milk Types &amp; Rates</h2>
            <p className="text-[11px] text-gray-500">Default rate per litre. Naye customers isi default rate se banenge (jab tak manually rate na do).</p>
          </div>
          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search milk type..."
              className="w-56 h-8 pl-7 pr-2 text-xs bg-white border border-mds-line rounded-md focus:outline-none focus:ring-1 focus:ring-mds-gold"
            />
            <Icon name="search" className="w-3.5 h-3.5 absolute left-2 top-2.5 text-gray-400" />
          </div>
        </div>

        {/* Add form */}
        <form onSubmit={handleAdd} className="flex flex-wrap items-end gap-2 pt-2 border-t border-mds-line">
          <div className="flex-1 min-w-[160px]">
            <label className="block text-[11px] font-semibold text-gray-600 mb-1">New milk type</label>
            <input
              type="text"
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
              placeholder="e.g. Go-Amrut"
              className="w-full h-8 px-2 text-xs bg-white border border-mds-line rounded-sm"
            />
          </div>
          <div className="w-32">
            <label className="block text-[11px] font-semibold text-gray-600 mb-1">Rate (₹/L)</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={newRate}
              onChange={(e) => setNewRate(e.target.value)}
              placeholder="60.00"
              className="w-full h-8 px-2 text-xs bg-white border border-mds-line rounded-sm"
            />
          </div>
          <button
            type="submit"
            disabled={adding}
            className="h-8 px-3 text-xs font-bold bg-mds-gold text-mds-ink border border-mds-gold rounded-sm disabled:opacity-50"
          >{adding ? "Adding…" : "+ Add"}</button>
        </form>
      </div>

      {error && (
        <div className="bg-mds-crimson/10 border border-mds-crimson/30 text-mds-crimson px-3 py-2 rounded-md text-xs flex items-center justify-between">
          <span>{error}</span>
          <button onClick={load} className="underline">Retry</button>
        </div>
      )}

      {loading && (
        <div className="bg-white border border-mds-line rounded-md p-6 text-center text-xs text-gray-400">
          Loading milk types…
        </div>
      )}

      {!loading && !error && (
        <div className="bg-white border border-mds-line rounded-md overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-mds-cream/70 border-b border-mds-line text-gray-600">
              <tr>
                <th className="text-left px-3 py-2 font-semibold">Milk Type</th>
                <th className="text-right px-3 py-2 font-semibold w-32">Rate (₹/L)</th>
                <th className="text-left px-3 py-2 font-semibold w-40">Used by</th>
                <th className="text-right px-3 py-2 font-semibold w-32">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-mds-line">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-gray-400">
                    {rates.length === 0 ? "Koi milk type nahi hai. Upar se add karo." : "Search se koi match nahi."}
                  </td>
                </tr>
              )}
              {filtered.map((r) => {
                const editing = editId === r.id
                const saving = savingId === r.id
                const deleting = deletingId === r.id
                const cnt = usageCount.get(normKey(r.milk_type)) || 0
                const act = activeCount.get(normKey(r.milk_type)) || 0
                const busy = saving || deleting
                return (
                  <tr key={r.id} className="hover:bg-mds-cream/30">
                    <td className="px-3 py-2">
                      {editing ? (
                        <input
                          type="text"
                          value={editType}
                          onChange={(e) => setEditType(e.target.value)}
                          className="w-full h-7 px-2 text-xs border border-mds-line rounded-sm"
                          autoFocus
                        />
                      ) : (
                        <span className="font-semibold">{r.milk_type}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {editing ? (
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={editRate}
                          onChange={(e) => setEditRate(e.target.value)}
                          className="w-24 h-7 px-2 text-xs border border-mds-line rounded-sm text-right"
                        />
                      ) : (
                        <span className="tabular-nums font-semibold">{inr(r.rate)}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-gray-600">
                      {cnt === 0 ? (
                        <span className="text-gray-400">—</span>
                      ) : (
                        <span>
                          {cnt} cust{act < cnt ? ` (${act} active)` : ""}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {editing ? (
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => saveEdit(r)}
                            className="h-7 px-2 text-[11px] font-bold bg-mds-gold text-mds-ink border border-mds-gold rounded-sm disabled:opacity-50"
                          >{saving ? "Saving…" : "Save"}</button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={cancelEdit}
                            className="h-7 px-2 text-[11px] font-semibold bg-white border border-mds-line rounded-sm"
                          >Cancel</button>
                        </div>
                      ) : (
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => startEdit(r)}
                            className="h-7 px-2 text-[11px] font-semibold bg-white border border-mds-line rounded-sm hover:bg-mds-cream disabled:opacity-50"
                          >Edit</button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDelete(r)}
                            className="h-7 px-2 text-[11px] font-semibold text-mds-crimson border border-mds-crimson/40 rounded-sm hover:bg-mds-crimson/5 disabled:opacity-50"
                          >{deleting ? "…" : "Delete"}</button>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Cascade rename confirmation */}
      {confirmCascade && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setConfirmCascade(null)}>
          <div className="bg-white border border-mds-line rounded-md shadow-xl max-w-md w-full p-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-mds-ink">Rename milk type?</h3>
            <p className="text-xs text-gray-600 mt-2">
              <b>{confirmCascade.oldName}</b> → <b>{confirmCascade.newName}</b>
            </p>
            <p className="text-xs text-gray-600 mt-1">
              {confirmCascade.count} customer(s) currently is milk type par hain. Rename karne se:
            </p>
            <ul className="text-xs text-gray-600 mt-1 list-disc pl-5 space-y-0.5">
              <li>Customers ka milk_type update ho jaayega</li>
              <li>Future/pending overrides ka milk_type update ho jaayega</li>
              <li><b>Delivery logs</b> purane naam se hi rahenge (history safe)</li>
            </ul>
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setConfirmCascade(null)}
                className="h-8 px-3 text-xs font-semibold bg-white border border-mds-line rounded-sm"
              >Cancel</button>
              <button
                type="button"
                onClick={confirmCascadeDo}
                className="h-8 px-3 text-xs font-bold bg-mds-gold text-mds-ink border border-mds-gold rounded-sm"
              >Rename &amp; cascade</button>
            </div>
          </div>
        </div>
      )}

      {toastNode}
    </div>
  )
}