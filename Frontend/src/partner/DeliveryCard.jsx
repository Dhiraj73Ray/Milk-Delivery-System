import { useState } from "react"
import { Icon, fmtQty, inr } from "./Ui"

const STATUS = {
  pending:   { label: "PENDING",           bar: "bg-mds-gold",   badge: "bg-mds-gold/15 text-[#8A6212]" },
  done:      { label: "DONE",         bar: "bg-mds-active", badge: "bg-mds-active/10 text-mds-active" },
  cancelled: { label: "CANCEL",          bar: "bg-gray-500",    badge: "bg-gray-600 text-white" },
  skipped:   { label: "SKIP",        bar: "bg-mds-crimson", badge: "bg-mds-crimson text-white" },
}

const initials = (name) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("")

export default function DeliveryCard({ item, readOnly, milkTypes, busy, showArea, onAct }) {
  const [open, setOpen] = useState(false)
  const [qty, setQty] = useState(1)
  const [milk, setMilk] = useState("")

  const st = STATUS[item.status] || STATUS.pending
  const isDone = item.status === "done"
  const isChanged = item.plan.changed && !isDone && item.status === "pending"
  const tone =
    item.status === "skipped"   ? "bg-[#FBE9E6] border-mds-crimson border-2" :
    item.status === "cancelled" ? "bg-gray-100 border-gray-400 border-dashed border-2" :
    isChanged                   ? "bg-[#FFF3DC] border-mds-saffron border-2" :
                                  "bg-white border-mds-line"

  const curQty = isDone ? item.log.quantity : item.plan.quantity
  const curMilk = isDone ? item.log.milk_type || item.plan.milk_type : item.plan.milk_type

  const openEditor = () => { setQty(curQty); setMilk(curMilk); setOpen(true) }
  const act = (payload) => { navigator.vibrate?.(15); setOpen(false); onAct(item, payload) }
  const step = (delta) => setQty((q) => Math.min(50, Math.max(0.5, Math.round((q + delta) * 2) / 2)))

  const milkOptions = [...new Set([item.default.milk_type, ...milkTypes.map((m) => m.milk_type)])]

  console.log("milkTypes prop:", milkTypes, "default:", item.default.milk_type, "options:", milkOptions)
  return (
    <article className={`relative rounded-2xl border shadow-sm overflow-hidden ${tone} ${busy ? "pointer-events-none animate-pulse" : ""}`}>
      <span className={`absolute left-0 top-0 bottom-0 w-1.5 ${st.bar}`} />

      <div className="pl-5 pr-4 py-4">
        {item.status === "skipped" && (
          <p className="mb-3 rounded-lg bg-mds-crimson text-white text-sm font-bold px-3 py-2">
            Aaj band hai. Packet mat lena.
          </p>
        )}
        {isChanged && (
          <p className="mb-3 rounded-lg bg-mds-saffron text-mds-ink text-sm font-bold px-3 py-2">
            Badlav: {fmtQty(item.default.quantity)} L {item.default.milk_type} → {fmtQty(item.plan.quantity)} L {item.plan.milk_type}
          </p>
        )}
        {/* naam + status */}
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 shrink-0 rounded-full bg-mds-blue/10 text-mds-blue font-bold flex items-center justify-center">
            {initials(item.name)}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-mds-ink leading-snug line-clamp-2">{item.address}</h3>
            <p className="text-sm text-gray-500 leading-snug truncate">{item.name}</p>
          </div>
          <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold ${st.badge}`}>{st.label}</span>
        </div>

        {/* chips */}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-mds-blue text-white font-medium">
            {isDone ? curMilk : item.plan.milk_type}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-mds-cream border border-mds-line font-semibold text-mds-ink">
            {fmtQty(curQty)} L
          </span>
          {(isDone ? item.log.amount : item.plan.amount) != null && (
            <span className="text-gray-500">{inr(isDone ? item.log.amount : item.plan.amount)}</span>
          )}
          {showArea && item.area && (
            <span className="inline-flex items-center gap-1 text-gray-500"><Icon name="pin" className="w-3.5 h-3.5" />{item.area}</span>
          )}
          <a href={`tel:${item.phone}`} aria-label={`Call ${item.name}`}
             className="ml-auto w-9 h-9 rounded-full border border-mds-line text-mds-blue flex items-center justify-center active:scale-95">
            <Icon name="phone" className="w-4 h-4" />
          </a>
        </div>

        {item.plan.note && (
          <div className="mt-1 flex gap-2 rounded-xl bg-mds-saffron/15 border border-mds-saffron/40 px-3 py-2 text-sm text-[#6B4500]">
            <Icon name="note" className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{item.plan.note}</span>
          </div>
        )}

        {/* actions */}
        {!readOnly && !open && item.status !== "skipped" && (
          <div className="mt-2">
            {item.status === "pending" && (
              <div className="flex gap-2">
                <button onClick={() => act({ status: "cancelled" })} aria-label="Cancel"
                  className="w-12 h-12 rounded-xl border border-mds-crimson/40 text-mds-crimson flex items-center justify-center active:scale-95">
                  {/* <Icon name="x" /> */}
                  <p className="text-sm">Cancel</p>
                </button>
                <button onClick={openEditor} aria-label="Quantity ya milk badlo"
                  className="w-12 h-12 rounded-xl border border-mds-green/30 text-mds-green flex items-center justify-center active:scale-95">
                  {/* <Icon name="edit" /> */}
                  <p className="text-sm">Edit</p>
                </button>
                <button onClick={() => act({ status: "done" })}
                  className="flex-1 h-12 rounded-xl bg-mds-gold text-mds-ink font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition">
                  <Icon name="check" className="w-5 h-5" strokeWidth={3} /> Done · {fmtQty(item.plan.quantity)} L
                </button>
              </div>
            )}

            {isDone && (
              <div className="flex gap-2">
                <button onClick={openEditor}
                  className="flex-1 h-11 rounded-xl border border-mds-green/30 text-mds-green font-semibold flex items-center justify-center gap-2 active:scale-[0.98]">
                  <Icon name="edit" className="w-4 h-4" /> Badlo
                </button>
                <button onClick={() => act({ status: "pending" })}
                  className="flex-1 h-11 rounded-xl border border-mds-line text-gray-600 font-semibold flex items-center justify-center gap-2 active:scale-[0.98]">
                  <Icon name="undo" className="w-4 h-4" /> Undo
                </button>
              </div>
            )}

            {item.status === "cancelled" && (
              <button onClick={() => act({ status: "pending" })}
                className="w-full h-11 rounded-xl border border-mds-line text-gray-700 font-semibold flex items-center justify-center gap-2 active:scale-[0.98]">
                <Icon name="undo" className="w-4 h-4" /> Undo, wapas baaki karo
              </button>
            )}
          </div>
        )}

        {/* inline editor, koi form nahi */}
        {!readOnly && open && (
          <div className="mt-4 rounded-xl bg-mds-cream border border-mds-line p-4 space-y-4">
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-2">Kitna diya (litre)</p>
              <div className="flex items-center justify-between gap-3">
                <button onClick={() => step(-0.5)} aria-label="Kam karo"
                  className="w-14 h-14 rounded-xl bg-white border border-mds-line flex items-center justify-center active:scale-95">
                  <Icon name="minus" className="w-6 h-6" />
                </button>
                <div className="text-3xl font-bold text-mds-ink tabular-nums">{fmtQty(qty)} <span className="text-base font-medium text-gray-500">L</span></div>
                <button onClick={() => step(0.5)} aria-label="Zyada karo"
                  className="w-14 h-14 rounded-xl bg-white border border-mds-line flex items-center justify-center active:scale-95">
                  <Icon name="plus" className="w-6 h-6" />
                </button>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-gray-500 mb-2">Kaunsa milk</p>
              <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1">
                {milkOptions.map((m) => (
                  <button
                    key={m}
                    onClick={() => setMilk(m)}
                    className={`shrink-0 px-4 h-10 rounded-full text-sm font-semibold border transition active:scale-95 ${
                      milk === m
                        ? "bg-mds-blue text-white border-mds-blue"
                        : "bg-white text-mds-ink border-mds-line"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              <button onClick={() => act({ status: "done", quantity: qty, milk_type: milk })}
                className="flex-1 h-12 rounded-xl bg-mds-gold text-mds-ink font-bold flex items-center justify-center gap-2 active:scale-[0.98]">
                <Icon name="check" className="w-5 h-5" strokeWidth={3} /> {isDone ? "Update" : "Done"} · {fmtQty(qty)} L
              </button>
              <button onClick={() => setOpen(false)}
                className="px-5 h-12 rounded-xl border border-mds-line bg-white text-gray-600 font-semibold active:scale-95">
                Band
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  )
}