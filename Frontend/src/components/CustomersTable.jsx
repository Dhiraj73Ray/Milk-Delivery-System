import React, { useState, useEffect, useMemo } from "react";
import api from "../api";
import { Icon, fmtQty, inr } from "../partner/Ui";

// ---------- Area helpers (unchanged logic) ----------
const norm = (s) => (s || "").toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, " ").trim();

function matchAreas(areas, text) {
  const t = norm(text);
  if (!t) return { exact: null, auto: null, list: areas };
  const tw = t.split(" ");
  let exact = null, auto = null, autoLen = 0;
  for (const a of areas) {
    const k = norm(a.name);
    if (!k) continue;
    const kw = k.split(" ");
    if (k === t) exact = a;
    else if (kw.length < tw.length && kw.every((w, i) => w === tw[i]) && kw.length > autoLen) {
      auto = a; autoLen = kw.length;
    }
  }
  const scored = [];
  for (const a of areas) {
    const k = norm(a.name);
    if (!k) continue;
    const kw = k.split(" ");
    let score = 0;
    if (a === exact) score = 100;
    else if (a === auto) score = 90;
    else if (k.startsWith(t)) score = 80;
    else if (k.includes(t)) score = 60;
    else if (kw.some((w) => w.length >= 3 && tw.includes(w))) score = 40;
    if (score) scored.push({ a, score });
  }
  scored.sort((x, y) => y.score - x.score || x.a.name.localeCompare(y.a.name));
  return { exact, auto, list: scored.map((x) => x.a) };
}

function resolveAreaPayload(v, areas) {
  const text = v.name.trim();
  if (!text) return {};
  if (v.id) return { area_id: v.id };
  if (v.mode === "new") return { area_name: text, confirm_new_area: true };
  const m = matchAreas(areas, text);
  if (m.exact) return { area_id: m.exact.id };
  if (m.auto) return { area_id: m.auto.id };
  if (m.list.length) return { error: "Milti-julti area mili hai. List se chuno, ya \"Nayi area\" pe click karo." };
  return { area_name: text, confirm_new_area: true };
}

function AreaPicker({ areas, value, onChange, forceError }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const text = value.name.trim();
  const m = useMemo(() => matchAreas(areas, value.name), [areas, value.name]);
  const isNew = value.mode === "new";
  const unresolved = !isNew && !value.id && !!text && !m.exact && !m.auto && m.list.length > 0;
  const showRed = unresolved && (forceError || !open);

  const pick = (a) => { onChange({ id: a.id, name: a.name, mode: "pick" }); setOpen(false); };
  const makeNew = () => { onChange({ id: null, name: value.name, mode: "new" }); setOpen(false); };

  const options = m.list.map((a) => ({ type: "area", a }));
  options.push({ type: "new" });

  const onKeyDown = (e) => {
    if (isNew) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, options.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && open) {
      e.preventDefault();
      const o = options[active] || options[0];
      o.type === "area" ? pick(o.a) : makeNew();
    } else if (e.key === "Escape") setOpen(false);
  };

  const onBlur = () => {
    setOpen(false);
    if (isNew || value.id || !text) return;
    if (m.exact) pick(m.exact);
    else if (m.auto) pick(m.auto);
  };

  const border = showRed
    ? "border-mds-crimson ring-2 ring-mds-crimson/20"
    : isNew
      ? "border-mds-active"
      : "border-mds-line";

  return (
    <div>
      <div className="relative">
        <input
          type="text"
          value={value.name}
          onFocus={() => { if (!isNew) { setOpen(true); setActive(0); } }}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          onChange={(e) => {
            onChange({ id: null, name: e.target.value, mode: isNew ? "new" : "pick" });
            if (!isNew) { setOpen(true); setActive(0); }
          }}
          className={`w-full px-3 py-2.5 pr-10 text-sm bg-white border rounded-md focus:ring-2 focus:ring-mds-gold focus:border-mds-gold transition duration-150 ${border}`}
          placeholder={isNew ? "Nayi area ka naam likho" : "Area search karo ya chuno"}
          autoComplete="off"
        />
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => { e.preventDefault(); if (!isNew) setOpen((o) => !o); }}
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
  );
}

function CustomersTable() {
  const [customers, setCustomers] = useState([]);
  const [partners, setPartners] = useState([]);
  const [milkRates, setMilkRates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [areas, setAreas] = useState([]);
  const [areaError, setAreaError] = useState(false);

  // List/table view state (new)
  const [search, setSearch] = useState("");
  const [areaFilter, setAreaFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("active"); // active | inactive | deleted | all
  const [sortBy, setSortBy] = useState("name"); // name | area | balance | qty | partner | rate
  const [sortDir, setSortDir] = useState("asc");
  const [showDeleted, setShowDeleted] = useState(false); // legacy keep-var

  // Form state (unchanged)
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    address: "",
    milk_type: "",
    rate: "",
    delivery_partner_id: "",
    previous_balance: "0",
    default_quantity: "1",
    area: { id: null, name: "", mode: "pick" },
    status: "active",
  });

  const milkTypes = useMemo(
    () => (milkRates || []).map((m) => m.milk_type).filter(Boolean),
    [milkRates]
  );

  const fetchCustomers = () => {
    setLoading(true);
    api
      .get("/customers")
      .then((res) => {
        setCustomers(res.data);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.response?.data?.detail || "Failed to fetch customers");
        setLoading(false);
      });
  };

  const fetchPartners = () => {
    api
      .get("/delivery-partners")
      .then((res) => setPartners(res.data))
      .catch((err) => console.error("Failed to fetch partners", err));
  };

  const fetchAreas = () => {
    api
      .get("/areas")
      .then((res) => setAreas(res.data))
      .catch((err) => console.error("Failed to fetch areas", err));
  };

  const fetchMilkRates = () => {
    api
      .get("/milk-rates")
      .then((res) => setMilkRates(Array.isArray(res.data) ? res.data : []))
      .catch((err) => console.error("Failed to fetch milk rates", err));
  };

  useEffect(() => {
    fetchCustomers();
    fetchPartners();
    fetchAreas();
    fetchMilkRates();
  }, []);

  const getPartnerName = (partnerId) => {
    const partner = partners.find((p) => p.id === partnerId);
    return partner ? partner.name : "Not Assigned";
  };

  const transferCustomerLogs = async (customerIds, newPartnerId) => {
    try {
      const response = await api.post("/logs/bulk-update-partner", {
        customer_ids: Array.isArray(customerIds) ? customerIds : [customerIds],
        new_partner_id: newPartnerId,
      });
      console.log("Logs updated:", response.data);
      return true;
    } catch (err) {
      console.error("Failed to update logs:", err);
      setError(err.response?.data?.detail || "Failed to update delivery logs");
      return false;
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    save();
  };

  const save = async () => {
    const areaPart = resolveAreaPayload(formData.area, areas);
    if (areaPart.error) {
      setAreaError(true);
      return;
    }
    setAreaError(false);
    setLoading(true);

    let oldPartnerId = null;
    if (editingId) {
      const oldCustomer = customers.find((c) => c.id === editingId);
      oldPartnerId = oldCustomer?.delivery_partner_id;
    }

    const submitData = {
      name: formData.name,
      phone: formData.phone || null,
      address: formData.address || null,
      milk_type: formData.milk_type,
      rate: formData.rate ? parseFloat(formData.rate) : null,
      delivery_partner_id: formData.delivery_partner_id ? parseInt(formData.delivery_partner_id) : null,
      previous_balance: formData.previous_balance ? parseFloat(formData.previous_balance) : 0,
      default_quantity: formData.default_quantity ? parseFloat(formData.default_quantity) : 1,
      status: formData.status,
      ...areaPart,
    };

    try {
      if (editingId) {
        await api.patch(`/customers/${editingId}`, submitData);
        const newPartnerId = submitData.delivery_partner_id;
        if (newPartnerId && oldPartnerId !== newPartnerId) {
          await transferCustomerLogs(editingId, newPartnerId);
        }
      } else {
        await api.post("/customers", submitData);
      }

      resetForm();
      fetchCustomers();
      fetchAreas();
      setError(null);
    } catch (err) {
      let errorMessage = "Operation failed";
      if (err.response?.data?.detail) {
        if (typeof err.response.data.detail === "string") {
          errorMessage = err.response.data.detail;
        } else if (Array.isArray(err.response.data.detail)) {
          errorMessage = err.response.data.detail.map((e) => e.msg).join(", ");
        } else if (err.response.data.detail.message) {
          errorMessage = err.response.data.detail.message;
        } else {
          errorMessage = JSON.stringify(err.response.data.detail);
        }
      }
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this customer? This will preserve billing history.")) return;

    setLoading(true);
    try {
      await api.delete(`/customers/${id}`);
      fetchCustomers();
    } catch (err) {
      setError(err.response?.data?.detail || "Delete failed");
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (customer) => {
    setEditingId(customer.id);
    setFormData({
      name: customer.name,
      phone: customer.phone || "",
      address: customer.address || "",
      milk_type: customer.milk_type,
      rate: customer.rate,
      delivery_partner_id: customer.delivery_partner_id || "",
      previous_balance: customer.previous_balance || "0",
      default_quantity: customer.default_quantity ?? "1",
      area: { id: customer.area_id || null, name: customer.area_name || "", mode: "pick" },
      status: customer.status,
    });
    setShowForm(true);
  };

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setFormData({
      name: "",
      phone: "",
      address: "",
      milk_type: "",
      rate: "",
      delivery_partner_id: "",
      previous_balance: "0",
      default_quantity: "1",
      area: { id: null, name: "", mode: "pick" },
      status: "active",
    });
    setAreaError(false);
    setError(null);
  };

  // ---- Summary ----
  const totalCustomers = customers.length;
  const activeCustomers = customers.filter((c) => c.status === "active").length;
  const totalPreviousBalance = customers.reduce(
    (sum, c) => sum + (parseFloat(c.previous_balance) || 0),
    0
  );

  const areaOptions = useMemo(() => {
    const set = new Set();
    for (const a of areas) if (a.name) set.add(a.name);
    for (const c of customers) if (c.area_name) set.add(c.area_name);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [areas, customers]);

  // ---- Filter + sort ----
  const filteredSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = customers.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (areaFilter !== "all") {
        const aName = c.area_name || "";
        if (aName !== areaFilter) return false;
      }
      if (q) {
        const hay = `${c.name || ""} ${c.phone || ""} ${c.area_name || ""} ${c.address || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const dir = sortDir === "asc" ? 1 : -1;
    const val = (c, key) => {
      switch (key) {
        case "name": return (c.name || "").toLowerCase();
        case "area": return (c.area_name || "").toLowerCase();
        case "balance": return parseFloat(c.previous_balance) || 0;
        case "qty": return parseFloat(c.default_quantity) || 0;
        case "rate": return parseFloat(c.rate) || 0;
        case "partner": return getPartnerName(c.delivery_partner_id).toLowerCase();
        default: return "";
      }
    };
    list.sort((a, b) => {
      const av = val(a, sortBy);
      const bv = val(b, sortBy);
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
    return list;
  }, [customers, search, areaFilter, statusFilter, sortBy, sortDir, partners]);

  const toggleSort = (key) => {
    if (sortBy === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortBy(key);
      setSortDir(key === "balance" || key === "qty" || key === "rate" ? "desc" : "asc");
    }
  };

  const sortArrow = (key) => (sortBy === key ? (sortDir === "asc" ? " ▲" : " ▼") : "");

  const statusCounts = useMemo(() => {
    const c = { active: 0, inactive: 0, deleted: 0, all: customers.length };
    for (const x of customers) c[x.status] = (c[x.status] || 0) + 1;
    return c;
  }, [customers]);

  return (
    <div className="space-y-3 text-mds-ink">
      {/* Header strip */}
      <div className="bg-mds-green rounded-md p-3 border-b-[3px] border-mds-gold">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-mds-gold/20 ring-2 ring-mds-gold flex items-center justify-center shrink-0">
              <Icon name="users" className="w-5 h-5 text-mds-gold" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white leading-tight">Customers</h2>
              <p className="text-[11px] text-white/60">Manage customer information</p>
            </div>
          </div>
          <button
            onClick={() => setShowForm(true)}
            className="h-9 px-3.5 bg-mds-gold text-mds-ink font-bold text-xs rounded-sm border border-mds-gold hover:bg-mds-saffron active:scale-95 transition"
          >
            + Add Customer
          </button>
        </div>
      </div>

      {/* Summary cards */}
      {!loading && customers.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white rounded-md border border-mds-line p-3">
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">Total Customers</p>
            <p className="text-2xl font-bold text-mds-ink mt-0.5">{totalCustomers}</p>
            <p className="text-[11px] text-mds-active mt-0.5">{activeCustomers} active</p>
          </div>
          <div className="bg-white rounded-md border border-mds-line p-3">
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">Total Previous Balance</p>
            <p className={`text-2xl font-bold mt-0.5 ${totalPreviousBalance > 0 ? "text-mds-crimson" : "text-mds-ink"}`}>
              {inr(totalPreviousBalance)}
            </p>
            <p className="text-[11px] text-gray-500 mt-0.5">Across all customers</p>
          </div>
        </div>
      )}

      {/* Status pills + search + filters */}
      {!loading && customers.length > 0 && (
        <div className="bg-white rounded-md border border-mds-line p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {[
                ["active", "Active"],
                ["inactive", "Inactive"],
                ["deleted", "Deleted"],
                ["all", "All"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`h-8 px-3 text-xs font-semibold rounded-sm border transition ${
                    statusFilter === key
                      ? "bg-mds-green text-white border-mds-green"
                      : "bg-white text-mds-ink border-mds-line hover:bg-mds-cream"
                  }`}
                >
                  {label}{" "}
                  <span className={statusFilter === key ? "text-mds-gold" : "text-gray-400"}>
                    {statusCounts[key] ?? 0}
                  </span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name / phone / area..."
                  className="w-52 h-8 pl-7 pr-2 text-xs bg-white border border-mds-line rounded-sm focus:outline-none focus:ring-1 focus:ring-mds-gold"
                />
                <Icon name="search" className="w-3.5 h-3.5 absolute left-2 top-2.5 text-gray-400" />
              </div>
              <select
                value={areaFilter}
                onChange={(e) => setAreaFilter(e.target.value)}
                className="h-8 px-2 text-xs bg-white border border-mds-line rounded-sm"
              >
                <option value="all">All areas</option>
                {areaOptions.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
              {(search || areaFilter !== "all" || statusFilter !== "active") && (
                <button
                  type="button"
                  onClick={() => { setSearch(""); setAreaFilter("all"); setStatusFilter("active"); }}
                  className="h-8 px-2 text-xs text-mds-crimson border border-mds-crimson/30 rounded-sm hover:bg-mds-crimson/5"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="bg-white rounded-md border border-mds-line p-8 text-center">
          <div className="inline-block animate-spin rounded-full h-7 w-7 border-4 border-mds-gold/30 border-t-mds-gold" />
          <p className="mt-2 text-xs text-gray-500">Loading customers...</p>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="bg-mds-crimson/10 border border-mds-crimson/30 text-mds-crimson px-3 py-2 rounded-md flex items-center justify-between text-xs">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="underline ml-3">Dismiss</button>
        </div>
      )}

      {/* Desktop table */}
      {!loading && customers.length > 0 && (
        <>
          <div className="hidden md:block bg-white rounded-md border border-mds-line overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-mds-cream/70 border-b border-mds-line text-gray-600">
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold cursor-pointer select-none" onClick={() => toggleSort("name")}>Name{sortArrow("name")}</th>
                    <th className="text-left px-3 py-2 font-semibold">Phone</th>
                    <th className="text-left px-3 py-2 font-semibold">Milk</th>
                    <th className="text-right px-3 py-2 font-semibold cursor-pointer select-none" onClick={() => toggleSort("rate")}>Rate{sortArrow("rate")}</th>
                    <th className="text-left px-3 py-2 font-semibold cursor-pointer select-none" onClick={() => toggleSort("area")}>Area{sortArrow("area")}</th>
                    <th className="text-right px-3 py-2 font-semibold cursor-pointer select-none" onClick={() => toggleSort("qty")}>Qty/day{sortArrow("qty")}</th>
                    <th className="text-left px-3 py-2 font-semibold cursor-pointer select-none" onClick={() => toggleSort("partner")}>Partner{sortArrow("partner")}</th>
                    <th className="text-right px-3 py-2 font-semibold cursor-pointer select-none" onClick={() => toggleSort("balance")}>Balance{sortArrow("balance")}</th>
                    <th className="text-right px-3 py-2 font-semibold w-24">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-mds-line">
                  {filteredSorted.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-3 py-6 text-center text-gray-400">
                        No customers match the current filters.
                      </td>
                    </tr>
                  )}
                  {filteredSorted.map((customer) => {
                    const bal = parseFloat(customer.previous_balance || 0);
                    return (
                      <tr
                        key={customer.id}
                        className={`hover:bg-mds-cream/40 transition ${
                          customer.status === "deleted" ? "bg-mds-crimson/5 opacity-70" :
                          customer.status === "inactive" ? "opacity-75" : ""
                        }`}
                      >
                        <td className="px-3 py-2">
                          <p className="font-semibold text-mds-ink leading-tight">{customer.name}</p>
                          {customer.address && (
                            <p className="text-[10px] text-gray-500 leading-tight truncate max-w-[180px]" title={customer.address}>{customer.address}</p>
                          )}
                        </td>
                        <td className="px-3 py-2 text-gray-600">{customer.phone || "—"}</td>
                        <td className="px-3 py-2">
                          <span className="inline-block px-2 py-0.5 text-[11px] font-semibold rounded-full bg-mds-blue text-white">
                            {customer.milk_type || "—"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-gray-700">{inr(customer.rate || 0)}</td>
                        <td className="px-3 py-2 text-gray-700">{customer.area_name || "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold">{fmtQty(customer.default_quantity ?? 1)} L</td>
                        <td className="px-3 py-2 text-gray-700">{getPartnerName(customer.delivery_partner_id)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          <span className={`font-semibold ${
                            bal > 0 ? "text-mds-crimson" : bal < 0 ? "text-mds-active" : "text-gray-600"
                          }`}>{inr(bal)}</span>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => handleEdit(customer)}
                              className="h-7 px-2 text-[11px] font-semibold border border-mds-line rounded-sm hover:bg-mds-cream text-mds-blue"
                              title="Edit"
                            >Edit</button>
                            {customer.status !== "deleted" && (
                              <button
                                onClick={() => handleDelete(customer.id)}
                                className="h-7 w-7 flex items-center justify-center border border-mds-crimson/40 rounded-sm text-mds-crimson hover:bg-mds-crimson/5"
                                title="Delete"
                              >✕</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile card view */}
          <div className="md:hidden space-y-2">
            {filteredSorted.length === 0 && (
              <p className="text-center text-xs text-gray-400 py-6">No customers match the filters.</p>
            )}
            {filteredSorted.map((customer) => {
              const bal = parseFloat(customer.previous_balance || 0);
              return (
                <article key={customer.id}
                  className={`rounded-md bg-white border border-mds-line p-3 ${
                    customer.status === "deleted" ? "opacity-70 border-mds-crimson/30" : ""
                  }`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-mds-ink leading-tight truncate">{customer.name}</p>
                      <p className="text-xs text-gray-500 truncate">{customer.phone || "—"} · {customer.area_name || "—"}</p>
                    </div>
                    <span className="shrink-0 px-2 py-0.5 text-[10px] font-semibold rounded-full bg-mds-blue text-white">
                      {customer.milk_type || "—"}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="text-gray-600">{fmtQty(customer.default_quantity ?? 1)}L · {inr(customer.rate || 0)}</span>
                    <span className={`font-bold tabular-nums ${bal > 0 ? "text-mds-crimson" : bal < 0 ? "text-mds-active" : "text-gray-600"}`}>
                      {inr(bal)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-gray-500">
                    <span>Partner: {getPartnerName(customer.delivery_partner_id)}</span>
                    <div className="flex gap-1">
                      <button
                        onClick={() => handleEdit(customer)}
                        className="h-7 px-2 font-semibold border border-mds-line rounded-sm bg-white text-mds-blue"
                      >Edit</button>
                      {customer.status !== "deleted" && (
                        <button
                          onClick={() => handleDelete(customer.id)}
                          className="h-7 px-2 font-semibold border border-mds-crimson/40 rounded-sm bg-white text-mds-crimson"
                        >Delete</button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Empty state */}
      {!loading && customers.length === 0 && !error && (
        <div className="bg-white rounded-md border border-mds-line p-8 text-center">
          <Icon name="users" className="w-12 h-12 mx-auto text-gray-300" />
          <p className="text-sm text-gray-500 mt-2">No customers found. Click "Add Customer" to get started.</p>
        </div>
      )}

      {/* ---- Modal (form logic unchanged, only theme colors) ---- */}
      {showForm && (
        <>
          <div className="fixed inset-0 bg-black/50 z-40" onClick={resetForm} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 pointer-events-none">
            <div className="bg-white rounded-md shadow-2xl border border-mds-line w-full max-w-lg max-h-[90vh] flex flex-col pointer-events-auto">
              {/* Header — fixed, never scrolls */}
              <div className="bg-mds-green px-4 py-3 text-white border-b-[3px] border-mds-gold rounded-t-md shrink-0">
                <h3 className="text-base font-bold leading-tight">
                  {editingId ? "Edit Customer" : "Add New Customer"}
                </h3>
                <p className="text-xs text-white/70 mt-0.5">
                  {editingId ? "Update customer information" : "Fill in customer details"}
                </p>
              </div>

              {/* Scrollable body */}
              <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
                <div className="p-4 space-y-3 overflow-y-auto flex-1 min-h-0">
                  <div>
                    <label className="block text-xs font-semibold text-mds-ink mb-1">Name *</label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                      className="w-full px-3 py-2 text-sm bg-white border border-mds-line rounded-md focus:ring-2 focus:ring-mds-gold focus:border-mds-gold"
                      placeholder="Enter customer name"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-mds-ink mb-1">Phone</label>
                    <input
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-white border border-mds-line rounded-md focus:ring-2 focus:ring-mds-gold focus:border-mds-gold"
                      placeholder="Enter phone number"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-mds-ink mb-1">Address</label>
                    <textarea
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-white border border-mds-line rounded-md focus:ring-2 focus:ring-mds-gold focus:border-mds-gold"
                      rows="2"
                      placeholder="Enter address"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-mds-ink mb-1">Area</label>
                    <AreaPicker
                      areas={areas}
                      value={formData.area}
                      forceError={areaError}
                      onChange={(area) => { setFormData({ ...formData, area }); setAreaError(false); }}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-mds-ink mb-1">Milk Type *</label>
                    <select
                      value={formData.milk_type}
                      onChange={(e) => {
                        const mt = e.target.value;
                        const found = milkRates.find((r) => r.milk_type === mt);
                        setFormData({
                          ...formData,
                          milk_type: mt,
                          rate: found && !formData.rate ? String(found.rate) : formData.rate,
                        });
                      }}
                      required
                      className="w-full px-3 py-2 text-sm bg-white border border-mds-line rounded-md focus:ring-2 focus:ring-mds-gold focus:border-mds-gold"
                    >
                      <option value="">Select Milk Type</option>
                      {milkTypes.map((type) => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                      {formData.milk_type && !milkTypes.includes(formData.milk_type) && (
                        <option value={formData.milk_type}>{formData.milk_type} (legacy)</option>
                      )}
                    </select>
                    <p className="text-[10px] text-gray-500 mt-1">
                      List Milk Types page se aati hai. Rate auto-fill hota hai (edit kar sakte ho).
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-mds-ink mb-1">Rate (₹ per litre) *</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.rate}
                      onChange={(e) => setFormData({ ...formData, rate: e.target.value })}
                      required
                      className="w-full px-3 py-2 text-sm bg-white border border-mds-line rounded-md focus:ring-2 focus:ring-mds-gold focus:border-mds-gold"
                      placeholder="Enter rate"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-mds-ink mb-1">Daily Quantity (litre)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      value={formData.default_quantity}
                      onChange={(e) => setFormData({ ...formData, default_quantity: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-white border border-mds-line rounded-md focus:ring-2 focus:ring-mds-gold focus:border-mds-gold"
                      placeholder="1"
                    />
                    <p className="text-[10px] text-gray-500 mt-1">Roz kitna doodh jaata hai. Partner ki list mein yahi pehle se bhara milega.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-mds-ink mb-1">Delivery Partner</label>
                    <select
                      value={formData.delivery_partner_id}
                      onChange={(e) => setFormData({ ...formData, delivery_partner_id: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-white border border-mds-line rounded-md focus:ring-2 focus:ring-mds-gold focus:border-mds-gold"
                    >
                      <option value="">Select Partner</option>
                      {partners.map((partner) => (
                        <option key={partner.id} value={partner.id}>{partner.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-mds-ink mb-1">Previous Balance</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.previous_balance}
                      onChange={(e) => setFormData({ ...formData, previous_balance: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-white border border-mds-line rounded-md focus:ring-2 focus:ring-mds-gold focus:border-mds-gold"
                      placeholder="0.00"
                    />
                  </div>

                  {editingId && (
                    <div>
                      <label className="block text-xs font-semibold text-mds-ink mb-1">Status</label>
                      <select
                        value={formData.status}
                        onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                        className="w-full px-3 py-2 text-sm bg-white border border-mds-line rounded-md focus:ring-2 focus:ring-mds-gold focus:border-mds-gold"
                      >
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                        <option value="deleted">Deleted</option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Footer — fixed, never scrolls */}
                <div className="flex gap-2 p-3 border-t border-mds-line bg-mds-cream/40 shrink-0">
                  <button
                    type="button"
                    onClick={resetForm}
                    className="flex-1 px-3 py-2 text-sm text-mds-ink bg-white border border-mds-line rounded-md font-semibold hover:bg-mds-cream active:scale-95"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 px-3 py-2 text-sm bg-mds-gold text-mds-ink border border-mds-gold rounded-md font-bold hover:bg-mds-saffron active:scale-95 disabled:opacity-50"
                  >
                    {loading ? "Saving..." : (editingId ? "Update" : "Create")}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default CustomersTable;