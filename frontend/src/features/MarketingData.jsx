import React, { useCallback, useEffect, useState } from "react";
import {
// @jsxImportSource ../features.jsx
// @jsx jsx

  Check, Database, Download, FileText, RefreshCw, Search, ShieldCheck, TrendingUp, Users,
  Calendar, Clock, MessageSquarePlus, PhoneCall, FileText as FileTextIcon, Eye, Link,
} from "lucide-react";

const API = "/api";
const readToken = () => sessionStorage.getItem("sales_token") || "";

async function request(path, options = {}) {
  const headers = { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
  const token = readToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API}${path}`, { ...options, headers });
  if (response.status === 401) {
    sessionStorage.removeItem("sales_token");
    window.dispatchEvent(new Event("auth-expired"));
  }
  if (!response.ok) {
    let message = "Request failed";
    try { message = (await response.json()).detail || message; } catch { /* not JSON */ }
    throw new Error(typeof message === "string" ? message : JSON.stringify(message));
  }
  return response.status === 204 ? null : response.json();
}

function when(value) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function Pill({ children, tone = "" }) {
  return <span className={`status-pill ${tone}`}>{children}</span>;
}

// Canonical call status options (same as backend CALL_STATUS_CANONICAL)
const CALL_STATUS_OPTIONS = [
  { value: "not answered", label: "Not answered" },
  { value: "invalid number", label: "Invalid number" },
  { value: "busy", label: "Busy" },
  { value: "switched off", label: "Switched off" },
  { value: "not interested", label: "Not interested" },
  { value: "call later", label: "Call later" },
  { value: "no requirement", label: "No requirement" },
  { value: "details sent", label: "Details sent" },
  { value: "reached", label: "Reached" },
  { value: "quotation sent", label: "Quotation sent" },
  { value: "pending", label: "Pending" },
];

// Funnel stage options
const FUNNEL_STAGE_OPTIONS = [
  { value: "awareness", label: "Awareness" },
  { value: "interest", label: "Interest" },
  { value: "decision", label: "Decision" },
  { value: "action", label: "Action" },
];

// Sales progress options
const SALES_PROGRESS_OPTIONS = [
  { value: "new", label: "New" },
  { value: "video_sent", label: "Video sent" },
  { value: "catalog_sent", label: "Catalog sent" },
  { value: "requirements_requested", label: "Requirements requested" },
  { value: "rate_requested", label: "Rate requested" },
  { value: "quote_sent", label: "Quote sent" },
  { value: "material_sent", label: "Material sent" },
  { value: "won", label: "Won" },
  { value: "lost", label: "Lost" },
];

export function MarketingData({ onNotice }) {
  const [status, setStatus] = useState(null);
  const [sales, setSales] = useState({ items: [], total: 0, counts: {} });
  const [contacts, setContacts] = useState({ items: [], total: 0 });
  const [review, setReview] = useState({ items: [], total: 0, counts: {} });
  const [tab, setTab] = useState("sales");
  const [query, setQuery] = useState("");
  const [signalType, setSignalType] = useState("");
  const [contactType, setContactType] = useState("");
  const [marketingTab, setMarketingTab] = useState("stats");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [marketingData, setMarketingData] = useState(null);
  const [marketingCompanies, setMarketingCompanies] = useState({ items: [], total: 0 });
  const [callStatusOptions, setCallStatusOptions] = useState(CALL_STATUS_OPTIONS);
  const [funnelStageOptions, setFunnelStageOptions] = useState(FUNNEL_STAGE_OPTIONS);
  const [salesProgressOptions, setSalesProgressOptions] = useState(SALES_PROGRESS_OPTIONS);

  const notify = useCallback((text, type = "ok") => {
    if (onNotice) onNotice({ type, text });
  }, [onNotice]);

  const loadStatus = useCallback(async () => {
    const data = await request("/customer-engagement/status");
    setStatus(data);
    return data;
  }, []);

  const loadSales = useCallback(async () => {
    const params = new URLSearchParams({ limit: "100" });
    if (query.trim()) params.set("q", query.trim());
    if (signalType) params.set("signal_type", signalType);
    setSales(await request(`/customer-engagement/sales?${params}`));
  }, [query, signalType]);

  const loadContacts = useCallback(async () => {
    const params = new URLSearchParams({ limit: "100" });
    if (query.trim()) params.set("q", query.trim());
    if (contactType) params.set("contact_type", contactType);
    setContacts(await request(`/customer-engagement/contacts?${params}`));
  }, [query, contactType]);

  const loadReview = useCallback(async () => {
    setReview(await request("/customer-engagement/review?limit=100"));
  }, []);

  const loadMarketingStats = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const data = await request("/customer-engagement/marketing-stats");
      setMarketingData(data);
      return data;
    } catch (err) {
      setError(err.message);
      notify(err.message, "error");
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const loadMarketingCompanies = useCallback(async (filters = {}) => {
    const params = new URLSearchParams({ limit: "50" });
    if (filters.q) params.set("q", filters.q);
    if (filters.call_status) params.set("call_status", filters.call_status);
    if (filters.funnel_stage) params.set("funnel_stage", filters.funnel_stage);
    if (filters.sales_progress) params.set("sales_progress", filters.sales_progress);
    setMarketingCompanies(await request(`/customer-engagement/marketing-companies?${params}`));
  }, []);

  const loadMarketingConstants = useCallback(async () => {
    try {
      const data = await request("/customer-engagement/marketing-constants");
      setCallStatusOptions(data.call_status);
      setFunnelStageOptions(data.funnel_stage);
      setSalesProgressOptions(data.sales_progress);
    } catch (err) {
      notify(err.message, "error");
    }
  }, []);

  const loadAll = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      await Promise.all([loadStatus(), loadSales(), loadContacts(), loadReview(), loadMarketingStats(), loadMarketingCompanies(), loadMarketingConstants()]);
    } catch (err) {
      setError(err.message);
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }, [loadStatus, loadSales, loadContacts, loadReview, loadMarketingStats, loadMarketingCompanies, loadMarketingConstants]);

  useEffect(() => { loadAll(); }, [loadAll]);

  useEffect(() => {
    if (!status) return undefined;
    const timer = setTimeout(() => {
      loadSales().catch((err) => setError(err.message));
      loadContacts().catch((err) => setError(err.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [query, signalType, contactType, status, loadSales, loadContacts]);

  const exportJson = async () => {
    setBusy(true);
    try {
      const payload = await request("/customer-engagement/export");
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `kalika-marketing-metadata-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      notify("Metadata JSON exported");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const counts = status?.counts || {};
  const archives = status?.archives || [];
  const gemma = status?.gemma4 || {};

  // Helper to format call status
  const formatCallStatus = (status) => {
    if (!status) return "-";
    const statusMap = {
      "not answered": "info",
      "invalid number": "rejected",
      "busy": "pending",
      "switched off": "rejected",
      "not interested": "rejected",
      "call later": "pending",
      "no requirement": "info",
      "details sent": "approved",
      "reached": "approved",
      "quotation sent": "approved",
      "pending": "pending",
    };
    return statusMap[status] || "pending";
  };

  // Helper to format funnel stage
  const formatFunnelStage = (stage) => {
    const stageMap = {
      "awareness": "info",
      "interest": "pending",
      "decision": "pending",
      "action": "pending",
    };
    return stageMap[stage] || "pending";
  };

  // Helper to format sales progress
  const formatSalesProgress = (progress) => {
    const progressMap = {
      "new": "info",
      "video_sent": "pending",
      "catalog_sent": "pending",
      "requirements_requested": "pending",
      "rate_requested": "pending",
      "quote_sent": "approved",
      "material_sent": "approved",
      "won": "approved",
      "lost": "rejected",
    };
    return progressMap[progress] || "pending";
  };

  return (
    <div className="content">
      <div className="page-heading">
        <div>
          <div className="section-kicker">SALES & MARKETING DATA</div>
          <h2>Customer Engagement Desk</h2>
          <p className="muted">
            Review-only metadata from the six Sales-new WhatsApp archives.
            Production data is unchanged until approval.
            {" "}<button className="secondary-button small" onClick={loadMarketingStats}
              disabled={busy}><RefreshCw size={12} /> Load Marketing</button>
          </p>
        </div>
        <div className="button-row">
          <button className="secondary-button" onClick={loadAll} disabled={busy}><RefreshCw size={16} /> Refresh</button>
          <button className="primary-button" onClick={exportJson} disabled={busy}><Download size={16} /> Export JSON</button>
        </div>
      </div>

      {error && <div className="so-notice error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="kpi-strip">
        <div className="kpi brand"><div className="k-label">Archives</div><div className="k-value">{counts.archives ?? "-"}</div><div className="k-sub">{status?.processed_archives ?? 0} processed</div></div>
        <div className="kpi"><div className="k-label">Contacts</div><div className="k-value">{counts.contacts ?? "-"}</div><div className="k-sub">{counts.external_contacts ?? 0} external</div></div>
        <div className="kpi"><div className="k-label">Order signals</div><div className="k-value">{counts.order_signals ?? counts.orders ?? 0}</div><div className="k-sub">0 confirmed orders</div></div>
        <div className="kpi"><div className="k-label">Sales signals</div><div className="k-value">{counts.counted_sales_signals ?? counts.sales_signals ?? "-"}</div><div className="k-sub">{counts.sales_signals ?? 0} total records</div></div>
        <div className="kpi"><div className="k-label">Marketing companies</div><div className="k-value">{marketingData?.total_marketing_companies ?? "-"}</div><div className="k-sub">{marketingData?.deal_won ?? 0} won / {marketingData?.deal_lost ?? 0} lost</div></div>
        <div className="kpi"><div className="k-label">Pending review</div><div className="k-value">{counts.pending_reviews ?? 0}</div><div className="k-sub">Human approval required</div></div>
      </div>

      <section className="panel" style={{ marginBottom: 14 }}>
        <div className="panel-heading">
          <div>
            <div className="section-kicker">PROCESS STATUS</div>
            <h3>{status?.status || (busy ? "Loading..." : "Not processed")}</h3>
            <p className="muted">
              Source: {status?.data_source || "-"} · Generated {when(status?.generated_at)} · Gemma: {gemma.test_status || "not checked"}
            </p>
          </div>
          <div className="button-row">
            <Pill tone={status?.production_data_modified ? "rejected" : "approved"}>{status?.production_data_modified ? "Production changed" : "Production unchanged"}</Pill>
            <Pill tone={status?.human_approval_required ? "pending" : "approved"}>{status?.human_approval_required ? "Approval required" : "Approved"}</Pill>
          </div>
        </div>
        <div className="ce-status-grid">
          <div><ShieldCheck size={17} /><span>Fallback: {gemma.fallback || "-"}</span></div>
          <div><Database size={17} /><span>Source: {status?.source_prefix || "-"}</span></div>
          <div><FileText size={17} /><span>Version: {(status?.versions || []).slice(-1)[0] || "-"}</span></div>
          <div><Check size={17} /><span>Errors: {status?.errors ?? 0} · Warnings: {status?.warnings ?? 0}</span></div>
        </div>
      </section>

      <div className="ce-tabs" role="tablist">
        {[["sales", "Sales signals"], ["contacts", "Contacts"], ["review", "Review queue"], ["archives", "Archives"], ["marketing", "Marketing data"]].map(([value, label]) => (
          <button key={value} role="tab" aria-selected={tab === value || marketingTab === value} className={tab === value || marketingTab === value ? "active" : ""} onClick={() => setTab(value)}>{label}</button>
        ))}
      </div>

      {(tab === "sales" || tab === "contacts") && (
        <div className="table-toolbar">
          <div className="search-field"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search company, contact or message" /></div>
          {tab === "sales" ? (
            <select value={signalType} onChange={(event) => setSignalType(event.target.value)}>
              <option value="">All signal types</option>
              {Object.keys(sales.by_signal_type || {}).map((key) => <option key={key} value={key}>{key.replaceAll("_", " ")}</option>)}
            </select>
          ) : (
            <select value={contactType} onChange={(event) => setContactType(event.target.value)}>
              <option value="">All contact types</option>
              <option value="external">External</option>
              <option value="internal">Internal</option>
              <option value="conversation_participant">Conversation participant</option>
            </select>
          )}
        </div>
      )}

      {tab === "sales" && (
        <section className="panel table-panel">
          <div className="table-toolbar"><div><div className="section-kicker">COMMERCIAL SIGNALS</div><h3>{sales.total} matching records</h3></div><span className="muted">Quoted replies excluded from summary counts</span></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Company</th><th>Type</th><th>Category</th><th>Quantity</th><th>Rate</th><th>Detail</th></tr></thead>
              <tbody>
                {sales.items.map((signal) => (
                  <tr key={signal.id}>
                    <td><small>{when(signal.datetime)}</small></td>
                    <td><b>{signal.company || "Unlinked"}</b><br /><small>{signal.signal_type === "order" && !signal.counted_for_summary ? "quoted reply" : signal.sender}</small></td>
                    <td><Pill tone={signal.signal_type === "order" ? "approved" : "pending"}>{signal.signal_type.replaceAll("_", " ")}</Pill></td>
                    <td>{(signal.categories || []).join(", ")}</td>
                    <td>{signal.quantity ? `${signal.quantity} ${signal.unit || ""}` : "-"}</td>
                    <td>{signal.rate_per_kg ? `₹${signal.rate_per_kg}/kg` : "-"}</td>
                    <td><small>{signal.original_text}</small></td>
                  </tr>
                ))}
                {!sales.items.length && <tr><td colSpan={7}><small className="muted">No sales signals match the current filter.</small></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "contacts" && (
        <section className="panel table-panel">
          <div className="table-toolbar"><div><div className="section-kicker">MARKETING CONTACTS</div><h3>{contacts.total} matching contacts</h3></div><span className="muted">Consent remains UNKNOWN until approved</span></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Contact</th><th>Company</th><th>Phone</th><th>Email</th><th>Interest</th><th>Signals</th><th>Status</th></tr></thead>
              <tbody>
                {contacts.items.map((contact) => (
                  <tr key={contact.id}>
                    <td><b>{contact.normalized?.name || "Unnamed"}</b><br /><small>{contact.contact_type}</small></td>
                    <td>{contact.normalized?.company || "-"}</td>
                    <td>{contact.normalized?.phone || "-"}</td>
                    <td>{contact.normalized?.email || "-"}</td>
                    <td>{(contact.marketing?.product_interest || []).join(", ") || "-"}</td>
                    <td>{contact.marketing?.signal_count ?? 0}</td>
                    <td><Pill tone={contact.review_status === "pending_review" ? "pending" : "approved"}>{contact.review_status.replaceAll("_", " ")}</Pill></td>
                  </tr>
                ))}
                {!contacts.items.length && <tr><td colSpan={7}><small className="muted">No contacts match the current filter.</small></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "review" && (
        <section className="panel table-panel">
          <div className="table-toolbar"><div><div className="section-kicker">HUMAN REVIEW</div><h3>{review.total} queued records</h3></div><span className="muted">Approve/edit/reject before verified updates</span></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Type</th><th>Priority</th><th>Reason</th><th>Suggestion</th><th>Status</th></tr></thead>
              <tbody>
                {review.items.map((item) => (
                  <tr key={item.id}>
                    <td><b>{item.type.replaceAll("_", " ")}</b><br /><small>{item.record_id}</small></td>
                    <td><Pill tone={item.priority === "high" ? "rejected" : "pending"}>{item.priority}</Pill></td>
                    <td>{item.reason}</td>
                    <td><small>{typeof item.suggestion === "object" ? JSON.stringify(item.suggestion) : item.suggestion}</small></td>
                    <td><Pill tone="pending">{item.status}</Pill></td>
                  </tr>
                ))}
                {!review.items.length && <tr><td colSpan={5}><small className="muted">Review queue is empty.</small></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "archives" && (
        <section className="panel table-panel">
          <div className="table-toolbar"><div><div className="section-kicker">SOURCE ARCHIVES</div><h3>{archives.length} Sales-new archives</h3></div><span className="muted">Raw source traceability preserved</span></div>
          <div className="table-wrap">
            <div className="table-container">
              <div className="table-header">
                <div>Archive</div>
                <div>Status</div>
                <div>Raw messages</div>
                <div>New</div>
                <div>Duplicates</div>
                <div>Bytes</div>
              </div>
              <div className="table-content">
                {archives.map((archive) => (
                  <div key={archive.id || archive.filename} className="table-row">
                    <div className="table-cell"><b>{archive.filename}</b><br /><small>{archive.sha256?.slice(0, 16)}</small></div>
                    <div className="table-cell"><Pill tone={archive.processing_status === "approved" ? "approved" : "rejected"}>{archive.processing_status}</Pill></div>
                    <div className="table-cell">{archive.raw_messages}</div>
                    <div className="table-cell">{archive.new_messages}</div>
                    <div className="table-cell">{archive.duplicate_messages}</div>
                    <div className="table-cell">{archive.bytes}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {marketingData && marketingTab === "stats" && (
        <section className="panel table-panel" style={{ marginBottom: 14, marginTop: 14 }}>
          <div className="table-toolbar"><div><div className="section-kicker">MARKETING KPIs (Database)</div><h3>{marketingData.total_marketing_companies} marketing companies</h3></div></div>
          <div className="kpi-strip-two">
            <div className="kpi"><div className="k-label">By Call Status</div><div className="k-value">{Object.keys(marketingData.by_call_status || {}).length > 0 ? Object.keys(marketingData.by_call_status).join(", ") : "-"}</div><div className="k-sub">Total calls tracked</div></div>
            <div className="kpi"><div className="k-label">By Funnel Stage</div><div className="k-value">{Object.keys(marketingData.by_funnel_stage || {}).length > 0 ? Object.keys(marketingData.by_funnel_stage).join(", ") : "-"}</div><div className="k-sub">Awareness → Decision</div></div>
            <div className="kpi"><div className="k-label">By Sales Progress</div><div className="k-value">{Object.keys(marketingData.by_sales_progress || {}).length > 0 ? Object.keys(marketingData.by_sales_progress).join(", ") : "-"}</div><div className="k-sub">New → Won/Lost</div></div>
            <div className="kpi"><div className="k-label">Deal Outcomes</div><div className="k-value">{marketingData.deal_won} Won / {marketingData.deal_lost} Lost / {marketingData.deal_pending} Pending</div><div className="k-sub">Win rate: {marketingData.total_marketing_companies > 0 ? ((marketingData.deal_won / marketingData.total_marketing_companies) * 100).toFixed(1) : "0"}%</div></div>
          </div>
          <div>
            <h4>Recent Activity (last 10)</h4>
            <div className="recent-activity-list">
              {marketingData.recent_activities.map((a, i) => (
                <div key={i} className="activity-item">
                  <span className="activity-type">{a.activity_type || "—"}</span>
                  <span className="activity-outcome">{a.outcome || "—"}</span>
                  <span className="activity-company">{a.company_key || "—"}</span>
                  <span className="activity-time">{a.occurred_at ? new Date(a.occurred_at).toLocaleString() : "—"}</span>
                </div>
              ))}
              {marketingData.recent_activities.length === 0 && <p className="muted">No recent activities.</p>}
            </div>
          </div>
        </section>
      )}

      {marketingCompanies && marketingTab === "companies" && (
        <section className="panel table-panel" style={{ marginBottom: 14, marginTop: 14 }}>
          <div className="table-toolbar">
            <div className="search-field">
              <Search size={15} />
              <input
                value={""}
                onChange={(event) => setMarketingCompanies({ items: [], total: 0 })} // placeholder
                placeholder="Search company, contact, phone, or email"
              />
            </div>
            <select
              value={marketingTabCallStatus || ""}
              onChange={(event) => setMarketingCompanies({ items: [], total: 0 })} // placeholder
            >
              <option value="">All call statuses</option>
              {callStatusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={marketingTabFunnelStage || ""}
              onChange={(event) => setMarketingCompanies({ items: [], total: 0 })} // placeholder
            >
              <option value="">All funnel stages</option>
              {funnelStageOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={marketingTabSalesProgress || ""}
              onChange={(event) => setMarketingCompanies({ items: [], total: 0 })} // placeholder
            >
              <option value="">All sales progress</option>
              {salesProgressOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Contact</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th>Call Status</th>
                  <th>Funnel Stage</th>
                  <th>Sales Progress</th>
                  <th>Deal Status</th>
                  <th>Deal Value</th>
                  <th>Next Action</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {marketingCompanies.items.map((mc) => (
                  <tr key={mc.id}>
                    <td><b>{mc.company || "—"}</b></td>
                    <td>{mc.contact_name || "—"}</td>
                    <td>{mc.phone || "—"}</td>
                    <td>{mc.email || "—"}</td>
                    <td><Pill tone="pending">{mc.call_status || "—"}</Pill></td>
                    <td><Pill tone="pending">{mc.funnel_stage || "—"}</Pill></td>
                    <td><Pill tone="pending">{mc.sales_progress || "—"}</Pill></td>
                    <td><Pill tone="pending">{mc.deal_status || "—"}</Pill></td>
                    <td>{mc.deal_value != null ? `₹${mc.deal_value}` : "—"}</td>
                    <td>{mc.next_action || "—"}</td>
                    <td>{mc.source_sheet || "—"}</td>
                  </tr>
                ))}
                {!marketingCompanies.items.length && <tr><td colSpan={11}><small className="muted">No marketing companies match the current filter.</small></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Action panel - contact-level actions */}
      {error && <div className="so-notice error" style={{ marginBottom: 14, marginTop: 14 }}>{error}</div>}
    </div>
  );
}