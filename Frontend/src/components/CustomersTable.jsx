import React, { useState, useEffect, useMemo } from "react";
import api from "../api";


// ---------- Area helpers ----------
const norm = (s) => (s || "").toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, " ").trim();

// typed text ko existing areas se match karta hai
//  exact : poora naam same            ("thane" -> Thane)
//  auto  : area ka naam typed text ke shuru ke poore words hain ("Thane, Balkum" -> Thane)
//  list  : filtered + sorted suggestions (contains / shared word)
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

// form submit se pehle area ka final faisla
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

  // focus se bahar jaate hi: exact ya "Thane, Balkum" jaisa auto match ho toh wahi area set
  const onBlur = () => {
    setOpen(false);
    if (isNew || value.id || !text) return;
    if (m.exact) pick(m.exact);
    else if (m.auto) pick(m.auto);
  };

  const border = showRed ? "border-red-400 ring-2 ring-red-100" : isNew ? "border-green-400" : "border-gray-300";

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
          className={`w-full px-4 py-2.5 pr-10 border rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent transition duration-200 ${border}`}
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
          className="mt-1 border border-gray-200 rounded-xl bg-white shadow-md max-h-52 overflow-y-auto"
          onMouseDown={(e) => e.preventDefault()}
        >
          {options.map((o, i) =>
            o.type === "area" ? (
              <button
                key={o.a.id}
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(o.a)}
                className={`w-full text-left px-4 py-2.5 text-sm flex items-center justify-between ${i === active ? "bg-teal-50" : ""}`}
              >
                <span className="font-medium text-gray-800">{o.a.name}</span>
                {o.a === m.auto && !m.exact && (
                  <span className="text-xs text-teal-700 bg-teal-100 rounded-full px-2 py-0.5">auto match</span>
                )}
              </button>
            ) : (
              <button
                key="new"
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={makeNew}
                className={`w-full text-left px-4 py-2.5 text-sm border-t border-gray-100 text-teal-700 font-semibold ${i === active ? "bg-teal-50" : ""}`}
              >
                + Other / Nayi area{text ? `: "${text}"` : ""}
              </button>
            )
          )}
        </div>
      )}

      {isNew && (
        <p className="text-xs text-green-700 mt-1">
          Nayi area banegi.{" "}
          <button type="button" className="underline" onClick={() => onChange({ id: null, name: "", mode: "pick" })}>
            List se chuno
          </button>
        </p>
      )}
      {showRed && (
        <p className="text-xs text-red-600 mt-1">
          Milti-julti area hai. List se chuno, ya "Other / Nayi area" dabao.
        </p>
      )}
      {!isNew && !open && value.id && (
        <p className="text-xs text-gray-500 mt-1">Existing area chuni gayi hai.</p>
      )}
    </div>
  );
}

function CustomersTable() {
  const [customers, setCustomers] = useState([]);
  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [areas, setAreas] = useState([]);          // datalist suggestions
  const [areaError, setAreaError] = useState(false);

  // Form state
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

  // Milk types from your backend
  const milkTypes = ["kesav srishti", "Go-Amrut", "Raw Milk"];

  // Fetch customers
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

  // Fetch partners for dropdown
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

  useEffect(() => {
    fetchCustomers();
    fetchPartners();
    fetchAreas();
  }, []);

  // Get partner name by ID
  const getPartnerName = (partnerId) => {
    const partner = partners.find((p) => p.id === partnerId);
    return partner ? partner.name : "Not Assigned";
  };

  const transferCustomerLogs = async (customerIds, newPartnerId) => {
    try {
      const response = await api.post('/logs/bulk-update-partner', {
        customer_ids: Array.isArray(customerIds) ? customerIds : [customerIds],
        new_partner_id: newPartnerId
      });
      console.log('Logs updated:', response.data);
      return true;
    } catch (err) {
      console.error('Failed to update logs:', err);
      setError(err.response?.data?.detail || 'Failed to update delivery logs');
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
      const oldCustomer = customers.find(c => c.id === editingId);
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
        await api.post('/customers', submitData);
      }

      resetForm();
      fetchCustomers();
      fetchAreas();
      setError(null);
    } catch (err) {
      let errorMessage = 'Operation failed';
      if (err.response?.data?.detail) {
        if (typeof err.response.data.detail === 'string') {
          errorMessage = err.response.data.detail;
        } else if (Array.isArray(err.response.data.detail)) {
          errorMessage = err.response.data.detail.map(e => e.msg).join(', ');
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

  // Calculate summary stats
  const activeCustomers = customers.filter(c => c.status === 'active').length;
  const totalPreviousBalance = customers.reduce((sum, c) => sum + (parseFloat(c.previous_balance) || 0), 0);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-gradient-to-r from-teal-600 to-cyan-600 rounded-2xl p-4 text-white">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
            <div>
              <h2 className="text-xl font-bold">Customers</h2>
              <p className="text-sm text-teal-100 mt-0.5">Manage customer information</p>
            </div>
          </div>
          <button
            onClick={() => setShowForm(true)}
            className="px-4 py-2 bg-white/20 rounded-xl font-medium text-sm hover:bg-white/30 active:scale-95 transition-all duration-200 backdrop-blur"
          >
            + Add Customer
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      {!loading && customers.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
            <p className="text-xs text-gray-500 mb-1">Total Customers</p>
            <p className="text-2xl font-bold text-gray-800">{customers.length}</p>
            <p className="text-xs text-green-600 mt-1">{activeCustomers} active</p>
          </div>
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
            <p className="text-xs text-gray-500 mb-1">Total Previous Balance</p>
            <p className="text-2xl font-bold text-orange-600">₹{totalPreviousBalance.toLocaleString('en-IN')}</p>
            <p className="text-xs text-gray-500 mt-1">Across all customers</p>
          </div>
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div className="bg-white rounded-2xl p-8 text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-teal-200 border-t-teal-600"></div>
          <p className="mt-3 text-gray-500">Loading customers...</p>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl flex items-center gap-2">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>{error}</span>
        </div>
      )}

      {/* Customers Table */}
      {!loading && customers.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gradient-to-r from-gray-50 to-gray-100 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Name</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Phone</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Milk Type</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider">Rate</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Area</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider">Qty/day</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Partner</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider">Balance</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {customers.map((customer) => (
                  <tr 
                    key={customer.id} 
                    className={`hover:bg-gray-50 transition-colors duration-150 ${
                      customer.status === 'deleted' ? 'bg-red-50/50' : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div>
                        <p className="text-sm font-medium text-gray-800">{customer.name}</p>
                        {customer.address && (
                          <p className="text-xs text-gray-500 mt-0.5">{customer.address}</p>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {customer.phone || '-'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${
                        customer.milk_type === 'kesav srishti' ? 'bg-orange-100 text-orange-700' :
                        customer.milk_type === 'Go-Amrut' ? 'bg-green-100 text-green-700' :
                        'bg-blue-100 text-blue-700'
                      }`}>
                        {customer.milk_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600 text-right">
                      ₹{parseFloat(customer.rate).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {customer.area_name || '-'}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600 text-right">
                      {customer.default_quantity ?? 1} L
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {getPartnerName(customer.delivery_partner_id)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className={`text-sm font-semibold ${
                        parseFloat(customer.previous_balance) > 0 ? 'text-red-600' :
                        parseFloat(customer.previous_balance) < 0 ? 'text-green-600' : 'text-gray-600'
                      }`}>
                        ₹{parseFloat(customer.previous_balance || 0).toLocaleString('en-IN')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => handleEdit(customer)}
                          className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors duration-200"
                          title="Edit"
                        >
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                          </svg>
                        </button>
                        {customer.status !== "deleted" && (
                          <button
                            onClick={() => handleDelete(customer.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors duration-200"
                            title="Delete"
                          >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && customers.length === 0 && !error && (
        <div className="bg-white rounded-2xl p-8 text-center border border-gray-100">
          <svg className="w-16 h-16 mx-auto text-gray-300 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <p className="text-gray-500">No customers found. Click "Add Customer" to get started.</p>
        </div>
      )}

      {/* Modal Overlay */}
      {showForm && (
        <>
          <div 
            className="fixed inset-0 bg-black/50 z-40"
            onClick={resetForm}
          />
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[90%] max-w-lg max-h-[85vh] overflow-y-auto">
            <div className="bg-white rounded-2xl shadow-2xl">
              {/* Modal Header */}
              <div className="sticky top-0 bg-gradient-to-r from-teal-600 to-cyan-600 rounded-t-2xl p-5 text-white">
                <h3 className="text-lg font-bold">
                  {editingId ? "Edit Customer" : "Add New Customer"}
                </h3>
                <p className="text-sm text-teal-100 mt-0.5">
                  {editingId ? "Update customer information" : "Fill in customer details"}
                </p>
              </div>

              {/* Modal Body */}
              <form onSubmit={handleSubmit} className="p-5 space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">
                    Name *
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    required
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent transition duration-200"
                    placeholder="Enter customer name"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">
                    Phone
                  </label>
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent transition duration-200"
                    placeholder="Enter phone number"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">
                    Address
                  </label>
                  <textarea
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent transition duration-200"
                    rows="2"
                    placeholder="Enter address"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">
                    Area
                  </label>
                  <AreaPicker
                    areas={areas}
                    value={formData.area}
                    forceError={areaError}
                    onChange={(area) => { setFormData({ ...formData, area }); setAreaError(false); }}
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">
                    Milk Type *
                  </label>
                  <select
                    value={formData.milk_type}
                    onChange={(e) => setFormData({ ...formData, milk_type: e.target.value })}
                    required
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent transition duration-200 bg-white"
                  >
                    <option value="">Select Milk Type</option>
                    {milkTypes.map((type) => (
                      <option key={type} value={type}>{type}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">
                    Rate (₹ per litre) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.rate}
                    onChange={(e) => setFormData({ ...formData, rate: e.target.value })}
                    required
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent transition duration-200"
                    placeholder="Enter rate"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">
                    Daily Quantity (litre)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={formData.default_quantity}
                    onChange={(e) => setFormData({ ...formData, default_quantity: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent transition duration-200"
                    placeholder="1"
                  />
                  <p className="text-xs text-gray-500 mt-1">Roz kitna doodh jaata hai. Partner ki list mein yahi pehle se bhara milega.</p>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">
                    Delivery Partner
                  </label>
                  <select
                    value={formData.delivery_partner_id}
                    onChange={(e) => setFormData({ ...formData, delivery_partner_id: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent transition duration-200 bg-white"
                  >
                    <option value="">Select Partner</option>
                    {partners.map((partner) => (
                      <option key={partner.id} value={partner.id}>{partner.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">
                    Previous Balance
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.previous_balance}
                    onChange={(e) => setFormData({ ...formData, previous_balance: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent transition duration-200"
                    placeholder="0.00"
                  />
                </div>

                {editingId && (
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">
                      Status
                    </label>
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent transition duration-200 bg-white"
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                      <option value="deleted">Deleted</option>
                    </select>
                  </div>
                )}

                {/* Modal Actions */}
                <div className="flex gap-3 pt-4">
                  <button
                    type="button"
                    onClick={resetForm}
                    className="flex-1 px-4 py-2.5 text-gray-700 bg-gray-100 rounded-xl font-medium hover:bg-gray-200 active:scale-95 transition-all duration-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 px-4 py-2.5 bg-gradient-to-r from-teal-600 to-cyan-600 text-white rounded-xl font-medium hover:from-teal-700 hover:to-cyan-700 active:scale-95 transition-all duration-200 shadow-md disabled:opacity-50"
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