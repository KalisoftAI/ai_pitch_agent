import React, { useCallback, useEffect, useState } from "react";
import {
  Check, Database, Download, FileText, RefreshCw, Search, ShieldCheck, TrendingUp, Users,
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

export function MarketingData({ onNotice }) {
  const [status, setStatus] = useState(null);
  const [sales, setSales] = useState({ items: [], total: 0, counts: {} });
  const [contacts, setContacts] = useState({ items: [], total: 0 });
  const [review, setReview] = useState({ items: [], total: 0, counts: {} });
  const [tab, setTab] = useState("sales");
  const [query, setQuery] = useState("");
  const [signalType, setSignalType] = useState("");
  const [contactType, setContactType] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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

  const loadAll = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      await loadStatus();
      await Promise.all([loadSales(), loadContacts(), loadReview()]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }, [loadStatus, loadSales, loadContacts, loadReview]);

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

  return (
    <div className="content">
      <div className="page-heading">
        <div>
          <div className="section-kicker">SALES & MARKETING DATA</div>
          <h2>Customer Engagement Desk</h2>
          <p className="muted">Review-only metadata from the six Sales-new WhatsApp archives. Production data is unchanged until approval.</p>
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
        {[["sales", "Sales signals"], ["contacts", "Contacts"], ["review", "Review queue"], ["archives", "Archives"]].map(([value, label]) => (
          <button key={value} role="tab" aria-selected={tab === value} className={tab === value ? "active" : ""} onClick={() => setTab(value)}>{label}</button>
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
            <table>
              <thead><tr><th>Archive</th><th>Status</th><th>Raw messages</th><th>New</th><th>Duplicates</th><th>Bytes</th></tr></thead>
              <tbody>
                {archives.map((archive) => (
                  <tr key={archive.id || archive.filename}>
                    <td><b>{archive.filename}</b><br /><small>{archive.sha256?.slice(0, 16)}</small></td>
                    <td><Pill tone={archive.processing_status === "processed" ? "approved" : "rejected"}>{archive.processing_status}</Pill></td>
                    <td>{archive.raw_messages}</td>
                    <td>{archive.new_messages}</td>
                    <td>{archive.duplicate_messages}</td>
                    <td>{archive.bytes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
