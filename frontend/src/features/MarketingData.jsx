import React, { useCallback, useEffect, useState } from "react";
import {
  Check, Database, Download, FileText, Filter, History, Mail, MapPin, Phone, Plus, RefreshCw, RotateCcw, Search, ShieldCheck, TrendingUp, Upload, Users, X,
  Calendar, Clock, MessageSquarePlus, PhoneCall, FileText as FileTextIcon, Eye, Link,
} from "lucide-react";
import {
  CompanyHistoryDrawer,
  DailyActivityModal,
  ExcelUploadWizard,
  ImportHistoryTab,
} from "./EngagementModals";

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
    let message = `Request failed (HTTP ${response.status} on ${path})`;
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
  const [tab, setTab] = useState("companies");
  const [query, setQuery] = useState("");
  const [signalType, setSignalType] = useState("");
  const [contactType, setContactType] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [marketingData, setMarketingData] = useState(null);
  const [marketingCompanies, setMarketingCompanies] = useState({ items: [], total: 0 });
  const [mcFilters, setMcFilters] = useState({
    q: "",
    call_status: "",
    category: "",
    region: "",
    deal_status: "",
    source_file: "",
    details_sent: "",
    quotation_status: "",
    follow_up_status: "",
    quick_filter: "",
    requirements_only: false,
    funnel_stage: "",
    sales_progress: "",
    sort: "recent",
  });
  const [mcOffset, setMcOffset] = useState(0);
  const [editingMc, setEditingMc] = useState(null);
  const [editBusy, setEditBusy] = useState(false);
  const [activityModal, setActivityModal] = useState({ open: false, company: null });
  const [excelOpen, setExcelOpen] = useState(false);
  const [historyState, setHistoryState] = useState({ company: null, data: null, loading: false });
  const [importHistory, setImportHistory] = useState([]);
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const activeAdvancedFilterCount = [
    mcFilters.category,
    mcFilters.region,
    mcFilters.follow_up_status,
    mcFilters.deal_status,
    mcFilters.source_file,
    mcFilters.details_sent,
    mcFilters.quotation_status,
    mcFilters.requirements_only ? "yes" : "",
  ].filter(Boolean).length;

  const resetMcFilters = () => {
    const empty = {
      q: "",
      call_status: "",
      category: "",
      region: "",
      deal_status: "",
      source_file: "",
      details_sent: "",
      quotation_status: "",
      follow_up_status: "",
      quick_filter: "",
      requirements_only: false,
      funnel_stage: "",
      sales_progress: "",
      sort: "recent",
    };
    setMcFilters(empty);
    setMcOffset(0);
    loadMarketingCompanies(empty, 0);
  };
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

  const loadMarketingCompanies = useCallback(async (filters = {}, nextOffset = 0) => {
    const params = new URLSearchParams({ limit: "50", offset: String(nextOffset) });
    if (filters.q) params.set("q", filters.q);
    if (filters.call_status) params.set("call_status", filters.call_status);
    if (filters.funnel_stage) params.set("funnel_stage", filters.funnel_stage);
    if (filters.sales_progress) params.set("sales_progress", filters.sales_progress);
    if (filters.category) params.set("category", filters.category);
    if (filters.region) params.set("region", filters.region);
    if (filters.deal_status) params.set("deal_status", filters.deal_status);
    if (filters.source_file) params.set("source_file", filters.source_file);
    if (filters.details_sent) params.set("details_sent", filters.details_sent);
    if (filters.quotation_status) params.set("quotation_status", filters.quotation_status);
    if (filters.follow_up_status) params.set("follow_up_status", filters.follow_up_status);
    if (filters.quick_filter) params.set("quick_filter", filters.quick_filter);
    if (filters.requirements_only) params.set("requirements_only", "true");
    if (filters.sort) params.set("sort", filters.sort);
    setMarketingCompanies(await request(`/customer-engagement/marketing-companies?${params}`));
  }, []);

  const saveCompanyTracking = async (event) => {
    event.preventDefault();
    if (!editingMc) return;
    setEditBusy(true);
    try {
      await request(`/marketing-companies/${editingMc.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          call_status: editingMc.call_status || "",
          requirements: editingMc.requirements || "",
          details_sent: editingMc.details_sent || "",
          whatsapp_status: editingMc.whatsapp_status || "",
          quotation_status: editingMc.quotation_status || "",
          follow_up_date: editingMc.follow_up_date || "",
          sales_progress: editingMc.sales_progress || "new",
          next_action: editingMc.next_action || "",
        }),
      });
      notify("Marketing activity updated.", "success");
      setEditingMc(null);
      await Promise.all([loadMarketingCompanies(mcFilters, mcOffset), loadMarketingStats()]);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setEditBusy(false);
    }
  };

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

  const loadImportHistory = useCallback(async () => {
    try {
      const data = await request("/customer-engagement/import-history?limit=25");
      setImportHistory(data.items || []);
    } catch {
      /* optional */
    }
  }, []);

  const openCompanyHistory = async (mc) => {
    setHistoryState({ company: mc, data: null, loading: true });
    try {
      const data = await request(`/customer-engagement/companies/${mc.id}/history`);
      setHistoryState({ company: mc, data, loading: false });
    } catch (err) {
      notify(err.message, "error");
      setHistoryState({ company: mc, data: { timeline: [] }, loading: false });
    }
  };

  const loadAll = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const results = await Promise.allSettled([
        loadMarketingCompanies(mcFilters, mcOffset),
        loadMarketingStats(),
        loadMarketingConstants(),
        loadImportHistory(),
        loadStatus(),
        loadSales(),
        loadContacts(),
        loadReview(),
      ]);
      const dbFailed = results.slice(0, 2).find((r) => r.status === "rejected");
      if (dbFailed) {
        setError(dbFailed.reason?.message || "Failed to load marketing data");
        notify(dbFailed.reason?.message || "Failed to load marketing data", "error");
      }
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadStatus, loadSales, loadContacts, loadReview, loadMarketingStats, loadMarketingCompanies, loadMarketingConstants, loadImportHistory]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const initialArchiveFilterRef = React.useRef(true);
  useEffect(() => {
    if (initialArchiveFilterRef.current) {
      initialArchiveFilterRef.current = false;
      return undefined;
    }
    const timer = setTimeout(() => {
      loadSales().catch((err) => setError(err.message));
      loadContacts().catch((err) => setError(err.message));
    }, 300);
    return () => clearTimeout(timer);
  }, [query, signalType, contactType, loadSales, loadContacts]);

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
      <div className="page-heading" style={{ alignItems: "flex-start", gap: 14 }}>
        <div>
          <div className="section-kicker">SALES &amp; MARKETING DATA</div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0 }}>Customer Engagement Desk</h2>
            {status && status.data_available === false && (
              <span
                className="status-pill pending"
                title="WhatsApp archive metadata (gs://kalika_enterprises/sales-metadata/) is not synced locally; live database workbook is active."
              >
                Archive metadata offline · DB live
              </span>
            )}
          </div>
          <p className="muted" style={{ marginTop: 4 }}>
            Daily calling, follow-ups, Excel imports, and WhatsApp archive review in one workspace.
          </p>
        </div>
        <div className="button-row" style={{ flexWrap: "wrap" }}>
          <button className="primary-button" onClick={() => setActivityModal({ open: true, company: null })}><Plus size={16} /> Add Daily Activity</button>
          <button className="secondary-button" onClick={() => setExcelOpen(true)}><Upload size={16} /> Upload Excel</button>
          <button className="secondary-button" onClick={loadAll} disabled={busy} title="Refresh data"><RefreshCw size={15} /></button>
          <button className="secondary-button" onClick={exportJson} disabled={busy} title="Export JSON"><Download size={15} /></button>
        </div>
      </div>

      {error && <div className="so-notice error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="kpi-strip" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 10, marginBottom: 14 }}>
        <div className="kpi brand" role="button" tabIndex={0} onClick={() => setTab("companies")} style={{ cursor: "pointer" }}>
          <div className="k-label">Marketing Companies</div>
          <div className="k-value">{marketingData?.unique_marketing_companies ?? marketingData?.total_marketing_companies ?? "-"}</div>
          <div className="k-sub">{marketingData?.total_marketing_companies ?? 0} rows · {marketingData?.deal_won ?? 0} won</div>
        </div>
        <div className="kpi" role="button" tabIndex={0} onClick={() => setTab("stats")} style={{ cursor: "pointer" }}>
          <div className="k-label">Tracked Call Statuses</div>
          <div className="k-value">{Object.values(marketingData?.by_call_status || {}).reduce((a, b) => a + b, 0)}</div>
          <div className="k-sub">{Object.keys(marketingData?.by_call_status || {}).length} distinct statuses</div>
        </div>
        <div className="kpi" role="button" tabIndex={0} onClick={() => setTab("sales")} style={{ cursor: "pointer" }}>
          <div className="k-label">Archive Sales Signals</div>
          <div className="k-value">{counts.counted_sales_signals ?? counts.sales_signals ?? 0}</div>
          <div className="k-sub">{counts.order_signals ?? counts.orders ?? 0} orders · {counts.contacts ?? 0} contacts</div>
        </div>
        <div className="kpi" role="button" tabIndex={0} onClick={() => setTab("review")} style={{ cursor: "pointer" }}>
          <div className="k-label">Pending Review</div>
          <div className="k-value">{counts.pending_reviews ?? 0}</div>
          <div className="k-sub">{counts.archives ?? 0} archives ({status?.processed_archives ?? 0} processed)</div>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <div className="button-row" style={{ flexWrap: "wrap", gap: 6 }}>
          {[
            ["companies", `Marketing Workbook (${marketingCompanies?.total ?? 0})`],
            ["stats", "Analytics & KPIs"],
            ["imports", `Import History (${importHistory.length})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={tab === key ? "primary-button compact" : "secondary-button compact"}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="button-row" style={{ flexWrap: "wrap", gap: 6, padding: "4px 8px", background: "var(--surface-alt, #f1f5f9)", borderRadius: 10 }}>
          <small className="muted" style={{ fontWeight: 600, marginRight: 2 }}>Archive Desk:</small>
          {[
            ["sales", `Signals (${sales?.total ?? 0})`],
            ["contacts", `Contacts (${contacts?.total ?? 0})`],
            ["review", `Review (${review?.total ?? 0})`],
            ["archives", `Archives (${archives.length})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={tab === key ? "primary-button compact" : "secondary-button compact"}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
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

      {marketingData && tab === "stats" && (
        <section className="panel table-panel" style={{ marginBottom: 14, marginTop: 14 }}>
          <div className="table-toolbar"><div><div className="section-kicker">MARKETING KPIs (DATABASE)</div><h3>{marketingData.unique_marketing_companies ?? marketingData.total_marketing_companies} unique companies ({marketingData.total_marketing_companies} total rows)</h3></div></div>
          <div className="kpi-strip-two">
            <div className="kpi">
              <div className="k-label">Top Call Statuses</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {Object.entries(marketingData.by_call_status || {}).slice(0, 8).map(([k, v]) => (
                  <Pill key={k} tone={formatCallStatus(k)}>{k}: {v}</Pill>
                ))}
                {!Object.keys(marketingData.by_call_status || {}).length && <span className="muted">No call statuses yet</span>}
              </div>
            </div>
            <div className="kpi">
              <div className="k-label">Funnel Stages</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {Object.entries(marketingData.by_funnel_stage || {}).map(([k, v]) => (
                  <Pill key={k} tone={formatFunnelStage(k)}>{k}: {v}</Pill>
                ))}
                {!Object.keys(marketingData.by_funnel_stage || {}).length && <span className="muted">—</span>}
              </div>
            </div>
            <div className="kpi">
              <div className="k-label">Sales Progress</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {Object.entries(marketingData.by_sales_progress || {}).map(([k, v]) => (
                  <Pill key={k} tone={formatSalesProgress(k)}>{k.replaceAll("_", " ")}: {v}</Pill>
                ))}
                {!Object.keys(marketingData.by_sales_progress || {}).length && <span className="muted">—</span>}
              </div>
            </div>
            <div className="kpi">
              <div className="k-label">Deal Outcomes</div>
              <div className="k-value">{marketingData.deal_won} Won / {marketingData.deal_lost} Lost / {marketingData.deal_pending} Pending</div>
              <div className="k-sub">Win rate: {marketingData.total_marketing_companies > 0 ? ((marketingData.deal_won / marketingData.total_marketing_companies) * 100).toFixed(1) : "0"}%</div>
            </div>
          </div>
          <div style={{ marginTop: 14 }}>
            <h4>Recent Activity (last 10)</h4>
            <div className="recent-activity-list">
              {(marketingData.recent_activities || []).map((a, i) => (
                <div key={i} className="activity-item">
                  <span className="activity-type">{a.activity_type || "—"}</span>
                  <span className="activity-outcome">{a.outcome || "—"}</span>
                  <span className="activity-company">{a.company_key || "—"}</span>
                  <span className="activity-time">{a.occurred_at ? new Date(a.occurred_at).toLocaleString() : "—"}</span>
                </div>
              ))}
              {!(marketingData.recent_activities || []).length && <p className="muted">No recent activities.</p>}
            </div>
          </div>
        </section>
      )}

      {tab === "imports" && <ImportHistoryTab items={importHistory} />}

      {marketingCompanies && tab === "companies" && (
        <section className="panel table-panel" style={{ marginBottom: 14, marginTop: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, padding: "12px 14px 4px" }}>
            <div className="button-row" style={{ flexWrap: "wrap", gap: 6 }}>
              {[
                ["", "All"],
                ["today_followups", "Today's Follow-ups"],
                ["pending_followups", "Pending Follow-ups"],
                ["overdue_followups", "Overdue"],
                ["interested", "Interested"],
                ["catalog_shared", "Catalog Shared"],
              ].map(([val, label]) => (
                <button
                  key={val || "all"}
                  type="button"
                  className={mcFilters.quick_filter === val ? "primary-button compact" : "secondary-button compact"}
                  onClick={() => {
                    const next = { ...mcFilters, quick_filter: val };
                    setMcFilters(next);
                    setMcOffset(0);
                    loadMarketingCompanies(next, 0);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {(activeAdvancedFilterCount > 0 || mcFilters.q || mcFilters.call_status || mcFilters.sales_progress || mcFilters.quick_filter) && (
              <button type="button" className="secondary-button compact" onClick={resetMcFilters}>
                <RotateCcw size={13} /> Reset Filters
              </button>
            )}
          </div>

          <div className="table-toolbar" style={{ flexWrap: "wrap", gap: 8 }}>
            <div className="search-field" style={{ flex: "1 1 240px" }}>
              <Search size={15} />
              <input
                value={mcFilters.q}
                onChange={(event) => {
                  const next = { ...mcFilters, q: event.target.value };
                  setMcFilters(next);
                  setMcOffset(0);
                  loadMarketingCompanies(next, 0);
                }}
                placeholder="Search company, contact, phone, or email..."
              />
            </div>
            <select
              value={mcFilters.call_status}
              onChange={(event) => {
                const next = { ...mcFilters, call_status: event.target.value };
                setMcFilters(next);
                setMcOffset(0);
                loadMarketingCompanies(next, 0);
              }}
            >
              <option value="">All call statuses</option>
              {callStatusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <select
              value={mcFilters.sales_progress}
              onChange={(event) => {
                const next = { ...mcFilters, sales_progress: event.target.value };
                setMcFilters(next);
                setMcOffset(0);
                loadMarketingCompanies(next, 0);
              }}
            >
              <option value="">All sales progress</option>
              {salesProgressOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <select
              value={mcFilters.sort}
              onChange={(event) => {
                const next = { ...mcFilters, sort: event.target.value };
                setMcFilters(next);
                setMcOffset(0);
                loadMarketingCompanies(next, 0);
              }}
            >
              <option value="recent">Sort: Recent</option>
              <option value="company">Sort: Company A-Z</option>
              <option value="follow_up">Sort: Follow-up Date</option>
              <option value="progress">Sort: Sales Progress</option>
              <option value="updated">Sort: Last Updated</option>
            </select>
            <button
              type="button"
              className={showMoreFilters || activeAdvancedFilterCount > 0 ? "primary-button compact" : "secondary-button compact"}
              onClick={() => setShowMoreFilters((prev) => !prev)}
            >
              <Filter size={14} /> Filters{activeAdvancedFilterCount > 0 ? ` (${activeAdvancedFilterCount})` : ""}
            </button>
          </div>

          {showMoreFilters && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: 8,
                padding: "10px 14px",
                margin: "0 14px 10px",
                background: "var(--surface-alt, #f8fafc)",
                borderRadius: 8,
                border: "1px solid var(--line, #e2e8f0)",
              }}
            >
              <input
                placeholder="Category"
                value={mcFilters.category}
                onChange={(event) => {
                  const next = { ...mcFilters, category: event.target.value };
                  setMcFilters(next);
                  setMcOffset(0);
                  loadMarketingCompanies(next, 0);
                }}
              />
              <input
                placeholder="Region"
                value={mcFilters.region}
                onChange={(event) => {
                  const next = { ...mcFilters, region: event.target.value };
                  setMcFilters(next);
                  setMcOffset(0);
                  loadMarketingCompanies(next, 0);
                }}
              />
              <select
                value={mcFilters.follow_up_status}
                onChange={(event) => {
                  const next = { ...mcFilters, follow_up_status: event.target.value };
                  setMcFilters(next);
                  setMcOffset(0);
                  loadMarketingCompanies(next, 0);
                }}
              >
                <option value="">All follow-ups</option>
                <option value="due">Due / Overdue</option>
                <option value="upcoming">Upcoming</option>
                <option value="completed">Completed</option>
              </select>
              <select
                value={mcFilters.deal_status}
                onChange={(event) => {
                  const next = { ...mcFilters, deal_status: event.target.value };
                  setMcFilters(next);
                  setMcOffset(0);
                  loadMarketingCompanies(next, 0);
                }}
              >
                <option value="">All deals</option>
                <option value="pending">Pending</option>
                <option value="won">Won</option>
                <option value="lost">Lost</option>
              </select>
              <input
                placeholder="Details sent"
                value={mcFilters.details_sent}
                onChange={(event) => {
                  const next = { ...mcFilters, details_sent: event.target.value };
                  setMcFilters(next);
                  setMcOffset(0);
                  loadMarketingCompanies(next, 0);
                }}
              />
              <input
                placeholder="Quotation status"
                value={mcFilters.quotation_status}
                onChange={(event) => {
                  const next = { ...mcFilters, quotation_status: event.target.value };
                  setMcFilters(next);
                  setMcOffset(0);
                  loadMarketingCompanies(next, 0);
                }}
              />
              <input
                placeholder="Source workbook"
                value={mcFilters.source_file}
                onChange={(event) => {
                  const next = { ...mcFilters, source_file: event.target.value };
                  setMcFilters(next);
                  setMcOffset(0);
                  loadMarketingCompanies(next, 0);
                }}
              />
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={mcFilters.requirements_only}
                  onChange={(event) => {
                    const next = { ...mcFilters, requirements_only: event.target.checked };
                    setMcFilters(next);
                    setMcOffset(0);
                    loadMarketingCompanies(next, 0);
                  }}
                />
                Has requirements
              </label>
            </div>
          )}

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Company &amp; Location</th>
                  <th>Contact &amp; Reach</th>
                  <th>Call Status</th>
                  <th>Requirements &amp; Pipeline</th>
                  <th>Outreach &amp; Quote</th>
                  <th>Follow-up &amp; Activity</th>
                  <th>Source</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {marketingCompanies.items.map((mc) => (
                  <tr key={mc.id}>
                    <td>
                      <b>{mc.company || "—"}</b>
                      {(mc.category || mc.region) && (
                        <div><small className="muted">{[mc.category, mc.region].filter(Boolean).join(" · ")}</small></div>
                      )}
                      {mc.address && (
                        <div><small className="muted" title={mc.address}>{mc.address.length > 42 ? `${mc.address.slice(0, 42)}…` : mc.address}</small></div>
                      )}
                    </td>
                    <td>
                      <div>{mc.contact_name || "—"}</div>
                      {mc.phone && <div><small>{mc.phone}</small></div>}
                      {mc.email && <div><small className="muted">{mc.email}</small></div>}
                    </td>
                    <td>
                      <Pill tone={formatCallStatus(mc.call_status)}>{mc.raw_call_status || mc.call_status || "—"}</Pill>
                      {mc.raw_call_status && mc.call_status && mc.raw_call_status.toLowerCase() !== mc.call_status.toLowerCase() && (
                        <div><small className="muted">norm: {mc.call_status}</small></div>
                      )}
                    </td>
                    <td style={{ maxWidth: 220 }}>
                      <div><small>{mc.requirements || "—"}</small></div>
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                        <Pill tone={formatSalesProgress(mc.sales_progress)}>{(mc.sales_progress || "new").replaceAll("_", " ")}</Pill>
                        {mc.deal_status && <Pill tone={mc.deal_status === "won" ? "approved" : mc.deal_status === "lost" ? "rejected" : "pending"}>{mc.deal_status}</Pill>}
                      </div>
                    </td>
                    <td>
                      {mc.details_sent ? <div><small>Details: <b>{mc.details_sent}</b></small></div> : null}
                      {mc.whatsapp_status ? <div><small>WA: {mc.whatsapp_status}</small></div> : null}
                      {mc.quotation_status ? <div><small>Quote: {mc.quotation_status}</small></div> : null}
                      {!mc.details_sent && !mc.whatsapp_status && !mc.quotation_status && <small className="muted">—</small>}
                    </td>
                    <td>
                      <div><b>{mc.follow_up_date || "—"}</b></div>
                      <div><small className="muted">{mc.last_activity_at ? `Last: ${new Date(mc.last_activity_at).toLocaleDateString()}` : (mc.last_status || "No activity")}</small></div>
                    </td>
                    <td>
                      <small>{mc.source_file || "—"}</small>
                      {mc.source_sheet && <div><small className="muted">{mc.source_sheet}</small></div>}
                    </td>
                    <td>
                      <div className="button-row" style={{ gap: 4 }}>
                        <button
                          type="button"
                          className="secondary-button compact"
                          onClick={() => setActivityModal({ open: true, company: mc })}
                          title="Log daily activity"
                        >
                          <Plus size={13} /> Log
                        </button>
                        <button
                          type="button"
                          className="secondary-button compact"
                          onClick={() => openCompanyHistory(mc)}
                          title="View chronological history"
                        >
                          <History size={13} /> History
                        </button>
                        <button
                          type="button"
                          className="secondary-button compact"
                          onClick={() => setEditingMc({ ...mc })}
                        >
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!marketingCompanies.items.length && <tr><td colSpan={8}><small className="muted">No marketing companies match the current filter.</small></td></tr>}
              </tbody>
            </table>
          </div>
          {editingMc && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 1000 }}>
              <form className="panel" onSubmit={saveCompanyTracking} style={{ width: "100%", maxWidth: 680, padding: 20, borderRadius: 12, background: "var(--paper, #fff)" }}>
                <div className="form-heading" style={{ marginBottom: 12 }}>
                  <div>
                    <div className="section-kicker">EDIT MARKETING SNAPSHOT</div>
                    <h3 style={{ margin: 0 }}>{editingMc.company}</h3>
                    <small className="muted">Original Excel Status: {editingMc.raw_call_status || "—"}</small>
                  </div>
                  <button type="button" className="secondary-button compact" onClick={() => setEditingMc(null)}><X size={14} /> Close</button>
                </div>
                <div className="form-grid" style={{ gap: 10 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>Call Status</span>
                    <input value={editingMc.call_status || ""} onChange={(e) => setEditingMc({ ...editingMc, call_status: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>Sales Progress</span>
                    <select value={editingMc.sales_progress || "new"} onChange={(e) => setEditingMc({ ...editingMc, sales_progress: e.target.value })}>
                      {salesProgressOptions.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                    </select>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>Requirements</span>
                    <input value={editingMc.requirements || ""} onChange={(e) => setEditingMc({ ...editingMc, requirements: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>Follow-up Date</span>
                    <input type="date" value={editingMc.follow_up_date || ""} onChange={(e) => setEditingMc({ ...editingMc, follow_up_date: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>Details Sent</span>
                    <input value={editingMc.details_sent || ""} onChange={(e) => setEditingMc({ ...editingMc, details_sent: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>WhatsApp Status</span>
                    <input value={editingMc.whatsapp_status || ""} onChange={(e) => setEditingMc({ ...editingMc, whatsapp_status: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>Quotation Status</span>
                    <input value={editingMc.quotation_status || ""} onChange={(e) => setEditingMc({ ...editingMc, quotation_status: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span>Next Action</span>
                    <input value={editingMc.next_action || ""} onChange={(e) => setEditingMc({ ...editingMc, next_action: e.target.value })} />
                  </label>
                </div>
                <div className="button-row" style={{ marginTop: 14, justifyContent: "flex-end" }}>
                  <button type="button" className="secondary-button" onClick={() => setEditingMc(null)}>Cancel</button>
                  <button type="submit" className="primary-button" disabled={editBusy}>{editBusy ? "Saving..." : "Save Snapshot"}</button>
                </div>
              </form>
            </div>
          )}
          <div className="table-toolbar" style={{ justifyContent: "space-between", marginTop: 8 }}>
            <small className="muted">Showing {marketingCompanies.items.length} of {marketingCompanies.total}</small>
            <div className="button-row">
              <button
                className="secondary-button compact"
                disabled={mcOffset === 0}
                onClick={() => {
                  const next = Math.max(0, mcOffset - 50);
                  setMcOffset(next);
                  loadMarketingCompanies(mcFilters, next);
                }}
              >
                Prev
              </button>
              <button
                className="secondary-button compact"
                disabled={mcOffset + 50 >= marketingCompanies.total}
                onClick={() => {
                  const next = mcOffset + 50;
                  setMcOffset(next);
                  loadMarketingCompanies(mcFilters, next);
                }}
              >
                Next
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Action panel - contact-level actions */}
      {error && <div className="so-notice error" style={{ marginBottom: 14, marginTop: 14 }}>{error}</div>}

      {activityModal.open && (
        <DailyActivityModal
          initialCompany={activityModal.company}
          salesProgressOptions={salesProgressOptions}
          request={request}
          notify={notify}
          onClose={() => setActivityModal({ open: false, company: null })}
          onSaved={async () => {
            setActivityModal({ open: false, company: null });
            await Promise.all([loadMarketingCompanies(mcFilters, mcOffset), loadMarketingStats()]);
            if (historyState.company) openCompanyHistory(historyState.company);
          }}
        />
      )}

      {excelOpen && (
        <ExcelUploadWizard
          readToken={readToken}
          notify={notify}
          onClose={() => setExcelOpen(false)}
          onImported={async () => {
            await Promise.all([
              loadMarketingCompanies(mcFilters, mcOffset),
              loadMarketingStats(),
              loadImportHistory(),
            ]);
          }}
        />
      )}

      {historyState.company && (
        <CompanyHistoryDrawer
          company={historyState.company}
          historyData={historyState.data}
          loading={historyState.loading}
          onClose={() => setHistoryState({ company: null, data: null, loading: false })}
          onAddActivity={(mc) => setActivityModal({ open: true, company: mc })}
        />
      )}
    </div>
  );
}