import React, { useEffect, useState } from "react";
import {
  Activity, BarChart3, Bot, BriefcaseBusiness, Building2, CalendarDays, Calculator, Check, Clock,
  Copy, Database, Edit2, ExternalLink, Eye, Film, FileDown, FileText, Link2, Mail, MapPin, MessageCircle, MessageSquarePlus, Mic, Package, PhoneCall, Plus, RefreshCw, Save, Search, Send, ShieldCheck,
  Sparkles, Target, Trash2, TrendingUp, Truck, UploadCloud, Users, Video, X,
} from "lucide-react";
import { filterByChannel, normalizeEmail, validEmail, validPhone } from "./validation";
import { CampaignManager } from "./features/CampaignManager";
import { OutreachWhatsApp } from "./features/OutreachWhatsApp";
import { SalesOpsStudio } from "./features/SalesOpsStudio";
import { MarketingData } from "./features/MarketingData";

const API = "/api";
const readToken = () => sessionStorage.getItem("sales_token") || "";

async function request(path, options = {}) {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers = { ...(options.body && !isFormData ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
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

const fmtNum = (value) => Number(value || 0).toLocaleString("en-IN");
const fmtMoney = (value) => `Rs ${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

function Metric({ label, value, detail, icon: Icon, accent }) {
  return <div className={`metric ${accent ? "accent" : ""}`}><div className="metric-icon"><Icon size={18} /></div><div className="metric-label">{label}</div><div className="metric-value">{value}</div><div className="metric-detail">{detail}</div></div>;
}

function Service({ status, icon: Icon, label, value }) {
  return <div className="connection-row"><span className="mail-icon"><Icon size={16} /></span><span><b>{label}</b><small>{value}</small></span><span className={`status ${status ? "ok" : "muted-status"}`}><i />{status ? "ready" : "setup"}</span></div>;
}

// ---------------------------------------------------------------- Tally sales
export function TallySalesPanel({ onNotice, compact = false }) {
  const [status, setStatus] = useState(null);
  const [sales, setSales] = useState([]);
  const [period, setPeriod] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = async (nextPeriod = period) => {
    const query = nextPeriod ? `?period=${encodeURIComponent(nextPeriod)}` : "";
    const salesQuery = `?limit=${compact ? 8 : 20}${nextPeriod ? `&period=${encodeURIComponent(nextPeriod)}` : ""}`;
    const [nextStatus, nextSales] = await Promise.all([
      request(`/tally/status${query}`), request(`/tally/sales${salesQuery}`),
    ]);
    setStatus(nextStatus);
    setSales(nextSales);
    setPeriod((current) => current || nextStatus.period || "");
  };

  useEffect(() => {
    load().catch((error) => onNotice({ type: "error", text: error.message }));
  }, []);

  const changePeriod = async (value) => {
    setPeriod(value);
    try { await load(value); }
    catch (error) { onNotice({ type: "error", text: error.message }); }
  };

  const sync = async () => {
    setBusy(true);
    try {
      const result = await request("/tally/sync", { method: "POST" });
      onNotice({
        type: result.ok ? "success" : "error",
        text: `Tally sync: ${result.created} new, ${result.updated} updated, ${result.deleted} removed${result.errors?.length ? `; ${result.errors.length} file error(s)` : ""}.`,
      });
      await load(period);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  const upload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const result = await request("/tally/upload", { method: "POST", body });
      const nextPeriod = result.periods?.[result.periods.length - 1] || "";
      onNotice({
        type: result.ok ? "success" : "error",
        text: `${result.uploaded} synced: ${result.created} new, ${result.updated} updated${result.gcs_uploaded ? " (GCS copy saved)" : " (local copy saved)"}.`,
      });
      if (nextPeriod) setPeriod(nextPeriod);
      await load(nextPeriod);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setUploading(false); event.target.value = ""; }
  };

  const stats = status || {};
  const buyers = (stats.top_buyers || []).slice(0, compact ? 4 : 8);
  const maxValue = Math.max(...buyers.map((row) => row.value || 0), 1);
  return (
    <section className={`panel tally-panel ${compact ? "tally-compact" : ""}`}>
      <div className="panel-heading">
        <div>
          <div className="section-kicker">TALLY SALES / KALIKA_SALES2026</div>
          <h3>{compact ? "Latest buyer sales" : "Tally sales register"}</h3>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            {stats.data_available ? `${stats.period || "latest"} / ${fmtNum(stats.invoices)} invoices / ${fmtNum(stats.customers)} buyers` : "No Sales Register synced yet."}
          </p>
        </div>
        <div className="button-row">
          {stats.periods?.length > 0 && (
            <select value={period || stats.period || ""} onChange={(event) => changePeriod(event.target.value)}>
              {stats.periods.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          )}
          {!compact && stats.is_admin && (
            <>
              <button className="secondary-button" onClick={sync} disabled={busy}>
                <RefreshCw size={15} className={busy ? "spin" : ""} /> {busy ? "Syncing..." : "Sync GCS"}
              </button>
              <label className="secondary-button" style={{ cursor: "pointer" }}>
                <UploadCloud size={15} /> {uploading ? "Uploading..." : "Upload XLS"}
                <input type="file" accept=".xls,.xlsx" onChange={upload} disabled={uploading} style={{ display: "none" }} />
              </label>
            </>
          )}
        </div>
      </div>
      {!stats.data_available && (
        <div className="empty-state">
          <Database size={22} />
          <p>No Tally sales data.</p>
          <small>{stats.is_admin ? `Sync gs://${stats.bucket}/${stats.prefix} or upload a Sales Register.` : "Ask an admin to sync the Tally Sales Register."}</small>
        </div>
      )}
      {stats.data_available && (
        <>
          <div className="tally-stats">
            <div><small>Sales value</small><b>{fmtMoney(stats.total_value)}</b></div>
            <div><small>Invoices</small><b>{fmtNum(stats.invoices)}</b></div>
            <div><small>Buyers</small><b>{fmtNum(stats.customers)}</b></div>
            <details className="tally-extra"><summary>More register details</summary><div className="tally-extra-body"><span>{fmtNum(stats.total_quantity)} total quantity</span><span>{stats.last_sync?.status || "Not synced"}{stats.last_sync?.finished_at ? `  -  ${String(stats.last_sync.finished_at).slice(0, 16)}` : ""}</span></div></details>
          </div>
          <div className="table-wrap tally-desktop-table">
            <table>
              <thead><tr><th>Buyer</th><th>Invoices</th><th>Value</th><th>Share</th></tr></thead>
              <tbody>
                {buyers.map((row) => (
                  <tr key={row.buyer}>
                    <td className="table-person"><b>{row.buyer}</b><div className="bar-track"><div className="bar-fill" style={{ width: `${Math.min(100, (row.value / maxValue) * 100)}%` }} /></div></td>
                    <td>{fmtNum(row.invoices)}</td>
                    <td>{fmtMoney(row.value)}</td>
                    <td>{Math.round((row.value / (stats.total_value || 1)) * 100)}%</td>
                  </tr>
                ))}
                {!buyers.length && <tr><td colSpan={4}><small className="muted">No buyer rows for this period.</small></td></tr>}
              </tbody>
            </table>
          </div>
          <div className="tally-mobile-list">
            {buyers.map((row) => <details className="tally-mobile-row" key={row.buyer}>
              <summary><span><b>{row.buyer}</b><small>{fmtNum(row.invoices)} invoices</small></span><strong>{fmtMoney(row.value)}</strong></summary>
              <div className="tally-extra-body"><span>{Math.round((row.value / (stats.total_value || 1)) * 100)}% of sales</span></div>
            </details>)}
            {!buyers.length && <p className="muted">No buyer rows for this period.</p>}
          </div>
          {!compact && sales.length > 0 && (
            <>
              <details className="invoice-details">
                <summary>Latest invoice lines <span>{sales.length} shown</span></summary>
              <div className="table-wrap tally-desktop-table">
                <table>
                  <thead><tr><th>Date</th><th>Buyer</th><th>Item</th><th>Qty</th><th>Value</th></tr></thead>
                  <tbody>
                    {sales.map((row) => (
                      <tr key={row.id}>
                        <td><small>{row.sale_date}</small></td>
                        <td className="table-person"><b>{row.buyer}</b><small>{row.voucher_no}</small></td>
                        <td><small>{row.item_name || "Sales line"}</small></td>
                        <td>{fmtNum(row.quantity)}</td>
                        <td>{fmtMoney(row.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="tally-mobile-list">
                {sales.map((row) => <details className="tally-mobile-row" key={row.id}>
                  <summary><span><b>{row.buyer}</b><small>{row.sale_date}  -  {row.voucher_no}</small></span><strong>{fmtMoney(row.value)}</strong></summary>
                  <div className="tally-extra-body"><span>{row.item_name || "Sales line"}</span><span>{fmtNum(row.quantity)} quantity</span></div>
                </details>)}
              </div>
              </details>
            </>
          )}
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Instore summary card
export function InstoreSummaryCard({ onNotice }) {
  const [summary, setSummary] = useState(null);
  const [mails, setMails] = useState([]);
  useEffect(() => {
    Promise.all([request("/instore/summary"), request("/instore/mails?limit=3")])
      .then(([nextSummary, nextMails]) => { setSummary(nextSummary); setMails(nextMails.mails || []); })
      .catch((error) => onNotice({ type: "error", text: error.message }));
  }, []);
  const insights = summary?.insights || {};
  const missing = summary?.missing_links || {};
  const intents = Object.entries(insights.by_intent || {}).sort((a, b) => b[1] - a[1]).slice(0, 4);
  return (
    <section className="panel instore-summary-card">
      <div className="panel-heading">
        <div><div className="section-kicker">INSTORE / MAIL DESK</div><h3>Instore mails</h3></div>
        <Mail size={19} className="muted" />
      </div>
      {!summary?.data_available && <div className="empty-state compact"><Mail size={22} /><p>No mail snapshot yet.</p><small>Sync the mail desk to link senders to contacts.</small></div>}
      {summary?.data_available && (
        <>
          <div className="mini-stats">
            <span><b>{fmtNum(insights.total)}</b> mails</span>
            <span><b>{fmtNum(insights.linked)}</b> linked</span>
            <span><b>{fmtNum(missing.count || 0)}</b> missing</span>
            <span><b>{fmtNum(insights.high_priority)}</b> high priority</span>
          </div>
          <div className="mini-stats">
            {intents.map(([intent, count]) => <span key={intent}><b>{fmtNum(count)}</b> {intent}</span>)}
          </div>
          {mails.map((mail) => (
            <div className="connection-row" key={mail.id}>
              <span className="mail-icon"><Mail size={16} /></span>
              <span><b>{mail.working_title || mail.subject || "(no subject)"}</b><small>{mail.client_name || mail.from_email || "unknown sender"}  -  {mail.intent || "general"}</small></span>
              <span className={`status-pill ${mail.contact_id ? "approved" : "rejected"}`}>{mail.contact_id ? "linked" : "missing"}</span>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

export function GcsUiAssetsPanel({ enabled, onNotice }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!enabled) return;
    setBusy(true);
    try {
      setData(await request("/media/ui-assets"));
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  useEffect(() => { load(); }, [enabled]);

  if (!enabled) return null;

  const kit = data?.kit || {};
  const overview = kit.dashboard_sample || data?.business_kpis || {};
  const kpis = overview.business_kpis || {};
  const rates = data?.daily_rate_template?.rates || kit.daily_rate_sample?.rates || kpis.daily_rate_updates || [];
  const dashboards = data?.dashboards || [];
  const brand = kit.palette?.brand || {};
  const boppCreative = kit.daily_rate_sample?.rates?.find((rate) => /BOPP/i.test(rate.product || ""));
  const boppOverview = kpis.daily_rate_updates?.find((rate) => /BOPP/i.test(rate.material || ""));
  const unitConflict = Boolean(boppCreative && boppOverview && boppCreative.unit !== boppOverview.unit);

  return (
    <section className="panel gcs-ui-assets">
      <div className="panel-heading">
        <div><div className="section-kicker">GCS UI ASSETS</div><h3>Kaliflow rate + KPI board</h3></div>
        <button className="icon-button" onClick={load} disabled={busy} aria-label="Reload GCS UI assets"><RefreshCw size={17} /></button>
      </div>
      {!data && busy && <div className="empty-state compact"><RefreshCw size={22} /><p>Loading UI assets...</p></div>}
      {!data && !busy && <div className="empty-state compact"><Database size={22} /><p>No UI assets loaded.</p></div>}
      {data?.error && <div className="empty-state compact"><Database size={22} /><p>{data.error}</p><small>{data.source}</small></div>}
      {data && !data.error && (
        <>
          <div className="gcs-asset-tag"><span>PROMPT TAG</span><b>{data.prompt_tag}</b><small>{data.source}</small></div>
          <div className="gcs-kit-strip">
            <span><b>UI KIT</b> {kit.source || "not found"}</span>
            <div className="gcs-swatches">
              {Object.entries(brand).map(([name, value]) => <i key={name} style={{ background: value }} title={`${name}: ${value}`} />)}
            </div>
            <small>Sample fixtures; live values require verified API data.</small>
          </div>
          {unitConflict && <div className="gcs-warning">BOPP unit conflict: daily-rate template uses {boppCreative.unit}, dashboard sample uses {boppOverview.unit}. Both are preserved.</div>}
          <div className="gcs-kpi-grid">
            <div><small>Revenue MTD</small><b>{fmtMoney(kpis.revenue_mtd)}</b></div>
            <div><small>Pending ASN dispatches</small><b>{fmtNum(kpis.pending_asn_dispatches)}</b></div>
            <div><small>Active RFQ threads</small><b>{fmtNum(kpis.active_rfq_threads)}</b></div>
          </div>
          {rates.length > 0 && (
            <div className="gcs-table-wrap">
              <table className="gcs-rate-table">
                <thead><tr><th>Product / material</th><th>Rate</th><th>Status</th></tr></thead>
                <tbody>
                  {rates.map((rate) => (
                    <tr key={rate.product || rate.material}>
                      <td><b>{rate.product || rate.material}</b><small>{rate.spec || rate.updated_from || ""}</small></td>
                      <td><b>{fmtNum(rate.rate)}</b><small>per {rate.unit || "unit"}</small></td>
                      <td><span className="status-pill approved">{rate.status_tag || "ERP live rate"}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {dashboards.length > 0 && (
            <div className="gcs-dashboard-links">
              {dashboards.map((dashboard) => (
                <a key={dashboard.path} href={dashboard.url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={14} /> {dashboard.name}
                </a>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Sales BI
export function SalesBi({ onNotice }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true);
    try {
      const [overview, companies, delivery] = await Promise.all([
        request("/sales/overview"), request("/sales/companies?limit=25"), request("/sales/delivery"),
      ]);
      setData({ overview, companies, delivery });
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };
  useEffect(() => { load(); }, []);
  const download = async (dataset, format) => {
    try {
      const response = await fetch(`${API}/sales/export?dataset=${dataset}&format=${format}`, {
        headers: { Authorization: `Bearer ${readToken()}` },
      });
      if (!response.ok) throw new Error("Export failed");
      const blob = await response.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `kalika-${dataset}.${format}`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  if (!data) return <div className="content"><div className="loading-inline"><RefreshCw size={18} className="spin" /> Loading sales analytics...</div></div>;
  const { overview, companies, delivery } = data;
  const totals = overview.totals || {};
  const maxValue = Math.max(...(companies || []).map((row) => row.orders_value || 0), 1);
  return (
    <div className="content dash">
      <div className="page-heading">
        <div><div className="section-kicker">DELIVERY / PLANT VIEW</div><h2>Sales analytics &amp; BI</h2>
          <p className="muted">Plant-wise dispatch completion from the latest synced ERP report.</p></div>
        <div className="button-row">
          <button className="secondary-button" onClick={load} disabled={busy}><RefreshCw size={15} className={busy ? "spin" : ""} /> Refresh</button>
          <button className="secondary-button" onClick={() => download("companies", "xlsx")}><FileDown size={15} /> XLSX</button>
          <button className="secondary-button" onClick={() => download("companies", "pdf")}><FileDown size={15} /> PDF</button>
        </div>
      </div>

      {!overview.data_available && <div className="empty-state"><Database size={22} /><p>No ERP report synced yet.</p><small>Run ERP sync from the ERP tab to populate real analytics.</small></div>}

      <section className="panel delivery-hero">
        <div className="panel-heading">
          <div><div className="section-kicker">DELIVERY / PLANT VIEW</div><h3>Dispatch status</h3></div>
          <Truck size={19} className="muted" />
        </div>
        <div className="delivery-hero-grid">
          <div className="delivery-hero-main">
            <b>{totals.completion_pct || 0}%</b>
            <span>Dispatch / {fmtNum(totals.dispatched_qty)} kg</span>
            <small>{fmtNum(totals.scheduled_qty)} kg scheduled  -  {fmtNum(totals.pending_dispatch)} pending lines</small>
          </div>
          <div className="delivery-hero-plants">
            {(delivery.plants || []).map((plant) => (
              <span key={plant.plant}><b>{plant.completion_pct}%</b>{plant.plant} / {fmtNum(plant.dispatched_qty)} kg</span>
            ))}
            {!(delivery.plants || []).length && <span className="muted">No plant totals in the latest report.</span>}
          </div>
        </div>
        {!!delivery.pending?.length && (
          <details className="pending-dispatch-details">
            <summary>Pending dispatch <span>{delivery.pending.length} lines</span></summary>
            {delivery.pending.slice(0, 8).map((row) => (
              <div className="connection-row" key={row.dispatch_no}>
                <span className="mail-icon"><Truck size={16} /></span>
                <span><b>{row.customer}</b><small>{row.dispatch_no} / balance {fmtNum(row.balance_qty)} kg / {row.plant}</small></span>
                <span className="status"><i />{row.status}</span>
              </div>
            ))}
          </details>
        )}
        {!(delivery.pending || []).length && <div className="empty-state compact"><Check size={22} /><p>No pending dispatch lines.</p></div>}
      </section>

      <div className="metric-grid dash-grid">
        <Metric icon={BriefcaseBusiness} label="Orders" value={fmtNum(totals.orders)} detail={`${fmtNum(totals.customers)} companies`} accent />
        <Metric icon={TrendingUp} label="Orders value" value={fmtMoney(totals.orders_value)} detail={`avg ${fmtMoney(totals.average_order_value)}`} />
        <Metric icon={Truck} label="Dispatched" value={fmtNum(totals.dispatched_qty)} detail={`${fmtNum(totals.scheduled_qty)} scheduled`} />
        <Metric icon={BarChart3} label="Completion" value={`${totals.completion_pct || 0}%`} detail={`${totals.pending_dispatch || 0} pending lines`} accent />
      </div>

      <section className="panel">
        <div className="panel-heading"><div><div className="section-kicker">COMPANY MIX</div><h3>Top companies by order value</h3></div><BriefcaseBusiness size={19} className="muted" /></div>
        <div className="table-wrap sales-bi-desktop-table"><table><thead><tr><th>Company</th><th>Orders</th><th>Value</th><th>Completion</th></tr></thead><tbody>
          {(companies || []).map((row) => <tr key={row.company}><td className="table-person"><b>{row.company}</b><div className="bar-track"><div className="bar-fill" style={{ width: `${Math.min(100, (row.orders_value / maxValue) * 100)}%` }} /></div></td><td>{fmtNum(row.orders)}</td><td>{fmtMoney(row.orders_value)}</td><td>{row.completion_pct}%</td></tr>)}
          {!(companies || []).length && <tr><td colSpan={4}><small className="muted">No companies in the latest report.</small></td></tr>}
        </tbody></table></div>
        <div className="sales-bi-mobile-list">
          {(companies || []).map((row) => <details className="tally-mobile-row" key={row.company}>
            <summary><span><b>{row.company}</b><small>{fmtNum(row.orders)} orders</small></span><strong>{fmtMoney(row.orders_value)}</strong></summary>
            <div className="tally-extra-body"><span>{row.completion_pct}% completion</span><div className="bar-track"><div className="bar-fill" style={{ width: `${Math.min(100, row.completion_pct || 0)}%` }} /></div></div>
          </details>)}
          {!(companies || []).length && <p className="muted">No companies in the latest report.</p>}
        </div>
      </section>

      <TallySalesPanel onNotice={onNotice} />
    </div>
  );
}

// ---------------------------------------------------------------- Catalogue and rates
export function Catalogue({ onNotice }) {
  const [products, setProducts] = useState([]);
  const [summary, setSummary] = useState(null);
  const [rates, setRates] = useState({ today: [], pending: [], pending_count: 0 });
  const [form, setForm] = useState({ name: "", code: "", category: "", unit: "kg", description: "" });
  const [rateForm, setRateForm] = useState({ product_id: "", rate: "", effective_date: "", notes: "" });
  const [quoteForm, setQuoteForm] = useState({ product_id: "", micron: 50, width_mm: 500, length_m: 1000, waste_pct: 2, conversion_cost_per_kg: 18, margin_pct: 8 });
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const [nextProducts, nextSummary, nextRates] = await Promise.all([
        request("/catalog/products"), request("/catalog/summary"), request("/catalog/rate-today"),
      ]);
      setProducts(nextProducts); setSummary(nextSummary); setRates(nextRates);
      if (nextProducts.length) {
        setRateForm((current) => ({ ...current, product_id: current.product_id || String(nextProducts[0].id) }));
        setQuoteForm((current) => ({ ...current, product_id: current.product_id || String(nextProducts[0].id) }));
      }
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  useEffect(() => { load(); }, []);
  const createProduct = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await request("/catalog/products", { method: "POST", body: JSON.stringify(form) });
      setForm({ name: "", code: "", category: "", unit: "kg", description: "" });
      onNotice({ type: "success", text: "Product added to the shared catalogue." });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };
  const submitRate = async (event) => {
    event.preventDefault();
    if (!rateForm.product_id) return;
    setBusy(true);
    try {
      await request("/catalog/rates", { method: "POST", body: JSON.stringify({ ...rateForm, product_id: Number(rateForm.product_id), rate: Number(rateForm.rate) }) });
      setRateForm((current) => ({ ...current, rate: "", notes: "" }));
      onNotice({ type: "success", text: "Rate submitted for approval." });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };
  const review = async (id, decision) => {
    try {
      await request(`/catalog/rates/${id}/review`, { method: "POST", body: JSON.stringify({ decision }) });
      onNotice({ type: "success", text: `Rate ${decision}.` });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  const calculate = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await request("/catalog/quote", { method: "POST", body: JSON.stringify({ ...quoteForm, product_id: Number(quoteForm.product_id) }) });
      setQuote(result);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };
  const productName = (id) => products.find((product) => product.id === id)?.name || `Product ${id}`;
  return (
    <div className="content dash">
      <div className="page-heading">
        <div><div className="section-kicker">PRICING / DAILY REVIEW</div><h2>Catalogue &amp; rates</h2>
          <p className="muted">Shared product master, daily rate submissions with approval, and film costing.</p></div>
        <button className="secondary-button" onClick={load}><RefreshCw size={15} /> Refresh</button>
      </div>
      <div className="metric-grid">
        <Metric icon={Package} label="Products" value={summary?.products ?? "--"} detail={`${summary?.active_products ?? 0} active`} accent />
        <Metric icon={Clock} label="Pending rates" value={summary?.pending_rates ?? "--"} detail="awaiting approval" />
        <Metric icon={Check} label="Approved rates" value={summary?.approved_rates ?? "--"} detail={summary?.latest_rate_date || "no rate date"} />
      </div>
      <div className="two-column">
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">PRODUCT MASTER</div><h3>Add a product</h3></div><Package size={19} className="muted" /></div>
          <form onSubmit={createProduct}><div className="form-grid">
            <input required placeholder="Product name *" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            <input placeholder="Code (auto if blank)" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} />
            <input placeholder="Category" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} />
            <input placeholder="Unit" value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} />
          </div><input placeholder="Description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /><button className="primary-button" disabled={busy}><Plus size={15} /> Add product</button></form>
          <div className="panel-heading" style={{ marginTop: 22 }}><div><div className="section-kicker">SUBMIT A RATE</div><h3>Daily rate</h3></div><Calculator size={19} className="muted" /></div>
          <form onSubmit={submitRate}><div className="form-grid">
            <select value={rateForm.product_id} onChange={(event) => setRateForm({ ...rateForm, product_id: event.target.value })}><option value="">Select product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select>
            <input required type="number" step="0.01" placeholder="Rate *" value={rateForm.rate} onChange={(event) => setRateForm({ ...rateForm, rate: event.target.value })} />
            <input type="date" value={rateForm.effective_date} onChange={(event) => setRateForm({ ...rateForm, effective_date: event.target.value })} />
            <input placeholder="Notes" value={rateForm.notes} onChange={(event) => setRateForm({ ...rateForm, notes: event.target.value })} />
          </div><button className="secondary-button" disabled={busy || !products.length}><Save size={15} /> Submit for approval</button></form>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">APPROVAL QUEUE</div><h3>Pending rates ({rates.pending_count || 0})</h3></div><ShieldCheck size={19} className="muted" /></div>
          {(rates.pending || []).map((rate) => <div className="review-card" key={rate.id}><div className="chat-head"><b>{rate.product_name || productName(rate.product_id)}</b><small>{rate.currency} {fmtNum(rate.rate)} / {rate.unit}</small></div><p>{rate.notes || "No notes"}</p><small className="muted">by {rate.submitted_by || "team"} / {rate.effective_date}</small><div className="button-row" style={{ marginTop: 10 }}><button className="primary-button" onClick={() => review(rate.id, "approved")}><Check size={15} /> Approve</button><button className="secondary-button danger-button" onClick={() => review(rate.id, "rejected")}><X size={15} /> Reject</button></div></div>)}
          {!(rates.pending || []).length && <div className="empty-state"><Check size={22} /><p>No rates pending.</p></div>}
          <div className="panel-heading" style={{ marginTop: 18 }}><div><div className="section-kicker">QUOTE CALCULATOR</div><h3>Film costing</h3></div><Calculator size={19} className="muted" /></div>
          <form onSubmit={calculate}><div className="form-grid">
            <select value={quoteForm.product_id} onChange={(event) => setQuoteForm({ ...quoteForm, product_id: event.target.value })}><option value="">Select product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select>
            <input type="number" placeholder="Micron" value={quoteForm.micron} onChange={(event) => setQuoteForm({ ...quoteForm, micron: Number(event.target.value) })} />
            <input type="number" placeholder="Width mm" value={quoteForm.width_mm} onChange={(event) => setQuoteForm({ ...quoteForm, width_mm: Number(event.target.value) })} />
            <input type="number" placeholder="Length m" value={quoteForm.length_m} onChange={(event) => setQuoteForm({ ...quoteForm, length_m: Number(event.target.value) })} />
            <input type="number" placeholder="Waste %" value={quoteForm.waste_pct} onChange={(event) => setQuoteForm({ ...quoteForm, waste_pct: Number(event.target.value) })} />
            <input type="number" placeholder="Conversion cost/kg" value={quoteForm.conversion_cost_per_kg} onChange={(event) => setQuoteForm({ ...quoteForm, conversion_cost_per_kg: Number(event.target.value) })} />
          </div><button className="secondary-button" disabled={busy || !products.length}><Calculator size={15} /> Calculate quote</button></form>
          {quote && <div className="mini-stats" style={{ marginTop: 14 }}><span><b>{fmtMoney(quote.price)}</b> price</span><span><b>{fmtMoney(quote.total_cost)}</b> cost</span><span><b>{quote.gross_weight_kg}</b> kg</span><span><b>{fmtMoney(quote.price_per_kg)}</b> per kg</span></div>}
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Company visits
export function CompanyVisits({ onNotice, user }) {
  const today = new Date().toISOString().slice(0, 10);
  const [visits, setVisits] = useState([]);
  const [stats, setStats] = useState(null);
  const emptyVisit = { company: "", contact_name: "", contact_phone: "", visit_date: today, outcome: "", follow_up_date: "", notes: "", next_action: "", meet_person: "", meet_home_location: "", previous_discussion: "", mail_chat_details: "", map_location: "" };
  const [form, setForm] = useState(emptyVisit);
  const [uploading, setUploading] = useState(0);
  const [expandedView, setExpandedView] = useState(false);
  const [selectedVisit, setSelectedVisit] = useState(null);
  const [showCaptureForm, setShowCaptureForm] = useState(false);
  const userName = user?.name || user?.email?.split("@")[0] || "there";
  
  const load = async () => {
    try {
      const [nextVisits, nextStats] = await Promise.all([request("/visits"), request("/visits/stats")]);
      setVisits(nextVisits); setStats(nextStats);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  
  useEffect(() => { load(); }, []);
  
  const create = async (event) => {
    event.preventDefault();
    try {
      await request("/visits", { method: "POST", body: JSON.stringify(form) });
      setForm({ ...emptyVisit, visit_date: today });
      onNotice({ type: "success", text: "Visit saved." });
      setShowCaptureForm(false);
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  
  const syncSamples = async () => {
    try {
      const result = await request("/visits/samples", { method: "POST" });
      onNotice({ type: "success", text: `Field samples synced: ${result.created} new, ${result.existing} already present.` });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  
  const upload = async (visit, file) => {
    if (!file) return;
    setUploading(visit.id);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("kind", file.type.startsWith("video/") ? "video" : "photo");
      await request(`/visits/${visit.id}/media`, { method: "POST", body });
      onNotice({ type: "success", text: "Attachment uploaded to GCS." });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setUploading(0); }
  };
  
  const followUpText = (visit) => {
    const action = visit.next_action || visit.purpose || "follow-up";
    return `Follow-up: ${visit.company} (${visit.meet_person || visit.contact_name || "contact"}) on ${visit.follow_up_date || "next visit"} - ${action}. Notes: ${visit.notes || "-"}`.slice(0, 900);
  };
  
  const copyFollowUp = async (visit) => {
    try {
      await navigator.clipboard.writeText(followUpText(visit));
      onNotice({ type: "success", text: `Follow-up for ${visit.company} copied.` });
    } catch { onNotice({ type: "error", text: "Clipboard unavailable - select and copy manually." }); }
  };
  
  const whatsappLink = (visit) => {
    const digits = String(visit.contact_phone || "").replace(/\D/g, "");
    if (!digits) return "";
    const phone = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${phone}?text=${encodeURIComponent(followUpText(visit))}`;
  };

  // Group visits by category/outcome
  const visitsByCategory = visits.reduce((acc, visit) => {
    const category = visit.outcome || visit.status || "pending";
    if (!acc[category]) acc[category] = [];
    acc[category].push(visit);
    return acc;
  }, {});
  const captureForm = (
    <form onSubmit={create}>
      <div className="form-grid">
        <label>Company *<input required placeholder="Company name" value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} /></label>
        <label>Contact Name<input placeholder="Person met" value={form.contact_name} onChange={(event) => setForm({ ...form, contact_name: event.target.value })} /></label>
        <label>Phone<input placeholder="Contact phone" value={form.contact_phone} onChange={(event) => setForm({ ...form, contact_phone: event.target.value })} /></label>
        <label>Visit Date<input type="date" value={form.visit_date} onChange={(event) => setForm({ ...form, visit_date: event.target.value })} /></label>
        <label>Person Met<input placeholder="Name and role" value={form.meet_person} onChange={(event) => setForm({ ...form, meet_person: event.target.value })} /></label>
        <label>Location<input placeholder="Plant/office location" value={form.meet_home_location} onChange={(event) => setForm({ ...form, meet_home_location: event.target.value })} /></label>
      </div>
      <label style={{ display: "block", marginTop: "12px" }}>Previous Discussion<textarea className="voice-text" rows={3} placeholder="What was discussed previously?" value={form.previous_discussion} onChange={(event) => setForm({ ...form, previous_discussion: event.target.value })} /></label>
      <label style={{ display: "block", marginTop: "12px" }}>Visit Notes<textarea className="voice-text" rows={4} placeholder="Meeting notes and observations" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
      <label style={{ display: "block", marginTop: "12px" }}>Mail / Chat Details<textarea className="voice-text" rows={2} placeholder="Emails, WhatsApp or chat references" value={form.mail_chat_details} onChange={(event) => setForm({ ...form, mail_chat_details: event.target.value })} /></label>
      <div className="form-grid" style={{ marginTop: "12px" }}>
        <label>Outcome<input placeholder="e.g. quote_requested, positive" value={form.outcome} onChange={(event) => setForm({ ...form, outcome: event.target.value })} /></label>
        <label>Next Action<input placeholder="What to do next" value={form.next_action} onChange={(event) => setForm({ ...form, next_action: event.target.value })} /></label>
        <label>Follow-up Date<input type="date" value={form.follow_up_date} onChange={(event) => setForm({ ...form, follow_up_date: event.target.value })} /></label>
      </div>
      <div className="button-row" style={{ marginTop: "20px" }}>
        <button type="button" className="secondary-button" onClick={() => setShowCaptureForm(false)}>Cancel</button>
        <button type="submit" className="primary-button"><Plus size={15} /> Save Visit</button>
      </div>
    </form>
  );

  return (
    <div className={`content dash ${expandedView ? "visit-expanded" : ""}`}>
      <div className="greeting-banner">
        <span className="greeting-emoji">ðŸ‘‹</span>
        <div>
          <h3>Hola!! {userName} ðŸŽ‰</h3>
          <p className="muted">Welcome to your field dashboard. Keep up the great work! âœ¨</p>
        </div>
      </div>
      <div className="page-heading">
        <div><div className="section-kicker">FIELD / COMPANY HISTORY</div><h2>Company visits</h2>
          <p className="muted">Log visits, outcomes, follow-ups and attach photo/video evidence in GCS.</p></div>
        <div className="button-row">
          <button className="secondary-button" onClick={() => setExpandedView(!expandedView)}>
            {expandedView ? <X size={15} /> : <Eye size={15} />} {expandedView ? "Compact" : "Expanded"}
          </button>
          <button className="secondary-button" onClick={load}><RefreshCw size={15} /> Refresh</button>
          <button className="primary-button" onClick={() => setShowCaptureForm((open) => !open)}>
            {showCaptureForm ? <X size={15} /> : <Plus size={15} />} {showCaptureForm ? "Close capture" : "Capture Meeting"}
          </button>
        </div>
      </div>

      {showCaptureForm && (
        <div className="visit-capture-inline">
          <div className="panel-heading" style={{ marginBottom: 14 }}>
            <div><div className="section-kicker">NEW VISIT</div><h3>Capture meeting</h3></div>
            <button className="icon-button" onClick={() => setShowCaptureForm(false)} aria-label="Close capture form"><X size={18} /></button>
          </div>
          {captureForm}
        </div>
      )}

      <div className="metric-grid">
        <Metric icon={MapPin} label="Visits" value={stats?.visits ?? "--"} detail={`${stats?.companies ?? 0} companies`} accent />
        <Metric icon={CalendarDays} label="This month" value={stats?.this_month ?? "--"} detail="logged visits" />
        <Metric icon={Clock} label="Follow-ups" value={stats?.pending_followups ?? "--"} detail="due or upcoming" />
        <Metric icon={UploadCloud} label="Attachments" value={stats?.media ?? "--"} detail="photos & videos" />
      </div>

      {/* Visit History - Expanded View */}
      <div className={`visits-container ${expandedView ? "expanded" : ""}`}>
        {Object.entries(visitsByCategory).map(([category, categoryVisits]) => (
          <div key={category} className="visit-category-section">
            <div className="visit-category-header">
              <h3>{category.toUpperCase()} ({categoryVisits.length})</h3>
              <span className="visit-category-badge">{category}</span>
            </div>
            <div className="visit-cards-grid">
              {categoryVisits.map((visit) => (
                <div key={visit.id} className="visit-card" onClick={() => setSelectedVisit(visit)}>
                  <div className="visit-card-header">
                    <div>
                      <div className="visit-company">{visit.company}</div>
                      <div className="visit-contact">{visit.contact_name || visit.meet_person}</div>
                    </div>
                    <div className="visit-date">{visit.visit_date}</div>
                  </div>
                  <div className="visit-card-body">
                    {visit.meet_home_location && (
                      <div className="visit-location">
                        <MapPin size={14} /> {visit.meet_home_location}
                      </div>
                    )}
                    {visit.notes && (
                      <div className="visit-notes">{visit.notes.slice(0, 100)}{visit.notes.length > 100 ? "..." : ""}</div>
                    )}
                    {visit.follow_up_date && (
                      <div className="visit-followup">
                        <Clock size={14} /> Follow-up: {visit.follow_up_date}
                      </div>
                    )}
                  </div>
                  <div className="visit-card-footer">
                    <span className="visit-outcome">{visit.outcome || visit.status}</span>
                    <span className="visit-media">{(visit.media || []).length} files</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
        {!visits.length && (
          <div className="empty-state">
            <MapPin size={22} />
            <p>No visits yet.</p>
            <small>Click "Capture Meeting" to log your first field meeting.</small>
          </div>
        )}
      </div>

      {/* Visit Detail Modal */}
      {selectedVisit && (
        <div className="modal-overlay" onClick={() => setSelectedVisit(null)}>
          <div className="modal-content visit-detail-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>{selectedVisit.company}</h2>
                <div className="muted">{selectedVisit.visit_date}  -  {selectedVisit.outcome || selectedVisit.status}</div>
              </div>
              <button className="icon-button" onClick={() => setSelectedVisit(null)}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="visit-detail-list">
                <div className="visit-detail-row"><span>Contact</span><span>{selectedVisit.contact_name || selectedVisit.meet_person || "Not specified"}</span></div>
                <div className="visit-detail-row"><span>Phone</span><span>{selectedVisit.contact_phone || "Not provided"}</span></div>
                <div className="visit-detail-row"><span>Person met</span><span>{selectedVisit.meet_person || "Not specified"}</span></div>
                <div className="visit-detail-row"><span>Location</span><span>{selectedVisit.meet_home_location || "Not specified"}</span></div>
                <div className="visit-detail-row"><span>Outcome</span><span>{selectedVisit.outcome || selectedVisit.status || "Not recorded"}</span></div>
                <div className="visit-detail-row"><span>Next action</span><span>{selectedVisit.next_action || "Not specified"}</span></div>
                <div className="visit-detail-row"><span>Follow-up</span><span>{selectedVisit.follow_up_date || "Not scheduled"}</span></div>
                {selectedVisit.map_location && (
                  <div className="visit-detail-row"><span>Map</span><span><a href={selectedVisit.map_location} target="_blank" rel="noreferrer" className="text-button"><MapPin size={14} /> View on map</a></span></div>
                )}
              </div>
              <div className="visit-detail-section">
                <h3>Previous Discussion</h3>
                <p>{selectedVisit.previous_discussion || "No previous discussion recorded"}</p>
              </div>
              <div className="visit-detail-section">
                <h3>Notes</h3>
                <p>{selectedVisit.notes || "No notes"}</p>
              </div>
              <div className="visit-detail-section">
                <h3>Mail / Chat Details</h3>
                <p>{selectedVisit.mail_chat_details || "No mail or chat references"}</p>
              </div>
              <div className="visit-detail-section">
                <h3>Attachments ({(selectedVisit.media || []).length})</h3>
                {(selectedVisit.media || []).length > 0 && (
                  <div className="visit-media-list">
                    {selectedVisit.media.map((item, index) => (
                      <a key={`${item.gcs_path || item.name}-${index}`} href="#" onClick={(event) => event.preventDefault()} title={item.gcs_path || item.name}>
                        {item.kind === "video" ? <Video size={14} /> : <UploadCloud size={14} />}
                        {item.name || `Attachment ${index + 1}`}
                      </a>
                    ))}
                  </div>
                )}
                <label className="secondary-button" style={{ marginTop: 10 }}>
                  <UploadCloud size={15} /> Upload Files
                  <input type="file" accept="image/*,video/*" hidden onChange={(event) => upload(selectedVisit, event.target.files?.[0])} />
                </label>
              </div>
              <div className="button-row" style={{ marginTop: "20px" }}>
                <button className="secondary-button" onClick={() => copyFollowUp(selectedVisit)}>
                  <Copy size={15} /> Copy Follow-up
                </button>
                {whatsappLink(selectedVisit) && (
                  <a className="secondary-button" href={whatsappLink(selectedVisit)} target="_blank" rel="noreferrer">
                    <Send size={15} /> WhatsApp
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


// ---------------------------------------------------------------- Instore mails
export function InstoreMails({ onNotice }) {
  const [summary, setSummary] = useState(null);
  const [mails, setMails] = useState([]);
  const [intentFilter, setIntentFilter] = useState("");
  const [mailFilters, setMailFilters] = useState({ query: "", subject: "", company: "", since: "", until: "" });
  const [syncSource, setSyncSource] = useState("auto");
  const [syncLimit, setSyncLimit] = useState(25);
  const [promptInfo, setPromptInfo] = useState(null);
  const [expertise, setExpertise] = useState("sales_strategist");
  const [model, setModel] = useState("");
  const [question, setQuestion] = useState("What should the field team do next based on the latest instore mails?");
  const [reply, setReply] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async (intent = intentFilter, filters = mailFilters) => {
    try {
      const params = new URLSearchParams({ limit: "50" });
      if (intent) params.set("intent", intent);
      Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
      const [nextSummary, nextMails, nextPrompts] = await Promise.all([
        request("/instore/summary"),
        request(`/instore/mails?${params.toString()}`),
        request("/instore/prompts"),
      ]);
      setSummary(nextSummary); setMails(nextMails.mails || []); setPromptInfo(nextPrompts);
      setModel((current) => current || nextPrompts.models?.default || "");
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  useEffect(() => { load(); }, []);

  const sync = async () => {
    setBusy(true);
    try {
      const result = await request("/instore/sync", { method: "POST", body: JSON.stringify({ source: syncSource, limit: syncLimit, query: mailFilters.query, include_body: true, include_dump: syncSource === "auto" || syncSource === "dump" }) });
      onNotice({ type: result.ok ? "success" : "error", text: `Instore sync: ${result.insights?.total || 0} mails, ${result.missing_links?.count || 0} missing links, ${result.stored?.gcs_uploaded ? "GCS copy saved" : "local copy saved"}.` });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  const ask = async (event) => {
    event.preventDefault();
    if (!question.trim()) return;
    setBusy(true); setReply(null);
    try {
      const result = await request("/instore/ask", { method: "POST", body: JSON.stringify({ question: question.trim(), expertise, model, intent: intentFilter, ...mailFilters }) });
      setReply(result);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  const insights = summary?.insights || {};
  const missing = summary?.missing_links || {};
  const models = promptInfo?.models || {};
  return (
    <div className="content dash">
      <div className="page-heading">
        <div><div className="section-kicker">MAIL DESK / GCS SNAPSHOT</div><h2>Mail desk</h2>
          <p className="muted">Client mails and WhatsApp order updates with working names, outcomes and contact links - ask Gemma/flash for the next field action.</p></div>
        <div className="button-row">
          <button className="secondary-button" onClick={load} disabled={busy}><RefreshCw size={15} /> Refresh</button>
          <button className="primary-button" onClick={sync} disabled={busy}><Mail size={15} /> {busy ? "Working..." : "Sync mails"}</button>
        </div>
      </div>
      <section className="panel mail-search-panel">
        <div className="panel-heading"><div><div className="section-kicker">RECENT MAIL SEARCH</div><h3>Fetch a filtered sample</h3></div></div>
        <div className="filter-grid">
          <label>Keyword<input value={mailFilters.query} onChange={(event) => setMailFilters({ ...mailFilters, query: event.target.value })} placeholder="rate, product, order number" /></label>
          <label>Subject<input value={mailFilters.subject} onChange={(event) => setMailFilters({ ...mailFilters, subject: event.target.value })} placeholder="Subject contains" /></label>
          <label>Company / contact<input value={mailFilters.company} onChange={(event) => setMailFilters({ ...mailFilters, company: event.target.value })} placeholder="Company or sender" /></label>
          <label>From date<input type="date" value={mailFilters.since} onChange={(event) => setMailFilters({ ...mailFilters, since: event.target.value })} /></label>
          <label>To date<input type="date" value={mailFilters.until} onChange={(event) => setMailFilters({ ...mailFilters, until: event.target.value })} /></label>
          <label>Intent<select value={intentFilter} onChange={(event) => setIntentFilter(event.target.value)}><option value="">All intents</option>{Object.keys(insights.by_intent || {}).map((intent) => <option key={intent} value={intent}>{intent.replaceAll("_", " ")}</option>)}</select></label>
          <label>Mailbox source<select value={syncSource} onChange={(event) => setSyncSource(event.target.value)}><option value="auto">Connected mailbox + sample data</option><option value="gmail">Gmail OAuth</option><option value="imap">IMAP mailbox</option><option value="dump">Sample / exported mail</option></select></label>
          <label>Recent sample size<select value={syncLimit} onChange={(event) => setSyncLimit(Number(event.target.value))}><option value={10}>10 messages</option><option value={25}>25 messages</option><option value={50}>50 messages</option><option value={100}>100 messages</option></select></label>
        </div>
        <div className="button-row"><button className="secondary-button" onClick={() => { const clean = { query: "", subject: "", company: "", since: "", until: "" }; setMailFilters(clean); setIntentFilter(""); load("", clean); }}><X size={15} /> Clear filters</button><button className="primary-button" onClick={() => load()}><Search size={15} /> Apply filters</button></div>
      </section>
      <div className="metric-grid">
        <Metric icon={Mail} label="Mails" value={insights.total ?? "--"} detail={`${insights.linked || 0} linked / ${insights.unlinked || 0} missing`} accent />
        <Metric icon={Link2} label="Missing links" value={missing.count ?? "--"} detail={Object.keys(missing.domains || {}).slice(0, 3).join(", ") || "no sender gaps"} />
        <Metric icon={UploadCloud} label="Attachments" value={insights.attachments ?? "--"} detail={Object.entries(insights.attachment_purposes || {}).slice(0, 2).map(([k, v]) => `${v} ${k}`).join(" / ") || "none classified"} />
        <Metric icon={Sparkles} label="Link accuracy" value={`${insights.accuracy_pct ?? "--"}%`} detail={`forecast ${insights.forecast_next_month_mails ?? 0} mails next month`} />
      </div>
      {!summary?.data_available && (
        <div className="empty-state"><Mail size={22} /><p>No mail snapshot yet.</p><small>Sync a connected mailbox or the interaction dump to build the first snapshot.</small></div>
      )}
      <div className="two-column">
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">LATEST MAIL</div><h3>Sender / contact links</h3><p className="muted">{mails.length} recent message(s) match the current filters.</p></div></div>
          <div className="mini-stats" style={{ marginBottom: 12 }}>
            {Object.entries(insights.by_intent || {}).slice(0, 6).map(([intent, count]) => <span key={intent}><b>{count}</b> {intent}</span>)}
          </div>
          <div className="table-wrap instore-mail-table"><table><thead><tr><th>Mail / client</th><th>Date</th><th>Intent</th><th>Outcome</th><th>Link</th></tr></thead><tbody>
            {mails.map((mail) => <tr key={mail.id}>
              <td className="table-person mail-cell">
                <details className="mail-expand">
                  <summary><b>{mail.working_title || mail.subject || "(no subject)"}</b><small>{mail.client_name || mail.from_email || mail.to || "unknown sender"}{mail.owner_email ? ` ? owner ${mail.owner_email}` : ""}</small></summary>
                  <div className="mail-detail">
                    {mail.context && <small className="muted">Context: {mail.context}</small>}
                    {mail.snippet && <p>{mail.snippet.slice(0, 220)}</p>}
                    {(mail.entities || []).length > 0 && <div className="mini-stats">{(mail.entities || []).slice(0, 6).map((entity) => <span key={entity} className="status-chip">{entity}</span>)}</div>}
                    {(mail.attachments || []).length > 0 && <small className="muted">Attachments: {mail.attachments.map((a) => a.name).join(", ")}</small>}
                  </div>
                </details>
              </td>
              <td>{String(mail.date || "").slice(0, 16)}</td>
              <td>{mail.intent}</td>
              <td><span className="status-chip">{mail.outcome || "update"}</span></td>
              <td><span className={`status-pill ${mail.contact_id ? "approved" : "rejected"}`}>{mail.contact_id ? "linked" : "missing"}</span></td>
            </tr>)}
            {!mails.length && <tr><td colSpan={5}><small className="muted">No mails in the current snapshot.</small></td></tr>}
          </tbody></table></div>
          <div className="instore-mail-mobile">
            {mails.map((mail) => <details className="instore-mail-card" key={`mobile-${mail.id}`}>
              <summary><span><b>{mail.working_title || mail.subject || "(no subject)"}</b><small>{mail.client_name || mail.from_email || mail.to || "Unknown sender"}  -  {String(mail.date || "").slice(0, 10)}</small></span><span className="contact-tag">{mail.intent || "general"}</span></summary>
              <div className="mail-detail">
                <small className="muted">{mail.from_email || mail.to || ""}{mail.owner_email ? `  -  owner ${mail.owner_email}` : ""}</small>
                {mail.context && <p><b>Context:</b> {mail.context}</p>}
                {mail.snippet && <p>{mail.snippet}</p>}
                {mail.outcome && <p><b>Outcome:</b> {mail.outcome}</p>}
                {(mail.entities || []).length > 0 && <div className="mini-stats">{mail.entities.slice(0, 8).map((entity) => <span key={entity}>{entity}</span>)}</div>}
                {(mail.attachments || []).length > 0 && <div className="mail-attachments"><b>Attachments</b>{mail.attachments.map((item) => <span key={item.name}>{item.name}  -  {item.purpose || "document"}</span>)}</div>}
                <span className={`status-pill ${mail.contact_id ? "approved" : "rejected"}`}>{mail.contact_id ? "Contact linked" : "Contact missing"}</span>
              </div>
            </details>)}
            {!mails.length && <div className="empty-state"><Mail size={20} /><p>No recent mail matches these filters.</p></div>}
          </div>
          {(missing.samples || []).length > 0 && <div className="status-breakdown" style={{ marginTop: 12 }}>
            {(missing.samples || []).slice(0, 6).map((item) => <span className="status-chip warn" key={`${item.from_email}-${item.subject}`}><b>{item.from_email || item.domain}</b> {item.subject?.slice(0, 40)}</span>)}
          </div>}
        </section>
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">DYNAMIC PROMPT / HUMAN EXPERTISE</div><h3>Ask the mail desk</h3></div><Bot size={19} className="muted" /></div>
          <form onSubmit={ask}>
            <div className="form-grid">
              <select value={expertise} onChange={(event) => setExpertise(event.target.value)}>
                {(promptInfo?.expertise || []).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
              <select value={model} onChange={(event) => setModel(event.target.value)}>
                <option value={models.default || ""}>{models.default || "Gemma"} (default)</option>
                {models.flash && <option value={models.flash}>{models.flash} (flash fallback)</option>}
                {models.local && <option value={models.local}>{models.local} (local SLM)</option>}
              </select>
            </div>
            <textarea className="voice-text" rows={4} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about priority accounts, missing links, or the next field action..." />
            <div className="button-row"><button className="primary-button" disabled={busy}><Send size={15} /> {busy ? "Thinking..." : "Ask"}</button><span className="muted">Gemma 4 / local SLM / flash / echo</span></div>
          </form>
          {reply && <div className="review-card"><div className="chat-head"><b>{reply.expertise}</b><small>{reply.model} ? {reply.provider}{reply.fallback_used ? " ? fallback" : ""}</small></div><p style={{ whiteSpace: "pre-wrap" }}>{reply.reply}</p>{reply.notice && <small className="muted">{reply.notice}</small>}</div>}
          <div className="mini-stats" style={{ marginTop: 14 }}>
            <span><b>{summary?.graph_stats?.nodes || 0}</b> graph nodes</span>
            <span><b>{summary?.graph_stats?.edges || 0}</b> edges</span>
            <span><b>{summary?.source?.kind || "none"}</b> source</span>
          </div>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Social & AI
export function SocialAi({ onNotice }) {
  const [social, setSocial] = useState(null);
  const [recs, setRecs] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [outreachAn, setOutreachAn] = useState(null);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const [nextSocial, nextRecs, nextAnalytics, nextStatus] = await Promise.all([
        request("/social/overview"), request("/ai/recommendations?limit=12"),
        request("/ai/communication-analytics"), request("/ai/status"),
      ]);
      setSocial(nextSocial); setRecs(nextRecs); setAnalytics(nextAnalytics); setStatus(nextStatus);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  useEffect(() => { load(); }, []);
  const syncInstagram = async () => {
    setBusy(true);
    try {
      const result = await request("/social/instagram/sync", { method: "POST" });
      onNotice({ type: result.configured ? "success" : "error", text: result.message || "Instagram synced." });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };
  const instagram = social?.instagram || {};
  return (
    <div className="content dash">
      <div className="page-heading">
        <div><div className="section-kicker">SOCIAL SIGNALS / RECOMMENDATIONS</div><h2>Social &amp; AI insights</h2>
          <p className="muted">Real Instagram/YouTube/LinkedIn status, communication analytics and data-driven next actions.</p></div>
        <button className="secondary-button" onClick={load}><RefreshCw size={15} /> Refresh</button>
      </div>
      <div className="metric-grid">
        <Metric icon={Bot} label="Recommendation engine" value={recs?.engine || "--"} detail={`${recs?.recommendations?.length || 0} actions / ${status?.llm_configured ? "LLM ready" : "rules only"}`} accent />
        <Metric icon={Send} label="Campaign messages" value={analytics?.email?.campaign_messages ?? "--"} detail={`${analytics?.email?.sent || 0} sent / ${analytics?.email?.failed || 0} failed`} />
        <Metric icon={Mic} label="Voice analysed" value={analytics?.voice?.transcripts ?? "--"} detail={`${Object.keys(analytics?.voice?.sentiment || {}).length || 0} sentiment labels`} />
        <Metric icon={BarChart3} label="Instagram" value={instagram.configured ? "Configured" : "Setup needed"} detail={instagram.profile?.username || "add Instagram credentials"} />
      </div>
      <div className="two-column">
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">NEXT BEST ACTIONS</div><h3>Recommendations</h3></div><Sparkles size={19} className="muted" /></div>
          <div className="rec-list">
            {(recs?.recommendations || []).map((rec, index) => <div className={`rec-item rec-${rec.priority}`} key={index}><span className="rec-badge">{rec.priority}</span><div><b>{rec.area}</b><p>{rec.text}</p><small className="muted">{rec.action}</small></div></div>)}
            {!(recs?.recommendations || []).length && <div className="empty-state"><Check size={22} /><p>No actions right now.</p></div>}
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">SOCIAL CHANNELS</div><h3>Live configuration status</h3></div><Link2 size={19} className="muted" /></div>
          <Service status={!!instagram.configured} icon={Video} label="Instagram" value={instagram.configured ? "Kalika Enterprises" : "credentials required"} />
          <a className="text-button" href={INSTAGRAM_PROFILE} target="_blank" rel="noreferrer">Kalika Enterprises Instagram company page <ExternalLink size={14} /></a>
          <Service status={!!social?.youtube?.configured} icon={Video} label="YouTube" value={social?.youtube?.configured ? "snapshot cached" : "not synced"} />
          <Service status={!!social?.linkedin?.configured} icon={BriefcaseBusiness} label="LinkedIn" value={social?.linkedin?.configured ? `${social.linkedin.profiles} profiles` : "token required"} />
          <Service status={!!social?.reddit?.configured} icon={Search} label="Reddit" value={social?.reddit?.configured ? `${social.reddit.posts} posts` : "credentials required"} />
          <Service status={!!social?.whatsapp?.configured} icon={Send} label="WhatsApp" value={social?.whatsapp?.configured ? `${social.whatsapp.messages} messages` : "not configured"} />
          <div className="button-row" style={{ marginTop: 14 }}><button className="primary-button" onClick={syncInstagram} disabled={busy}>{busy ? "Syncing..." : "Sync Instagram"}</button></div>
          <small className="muted">{instagram.configured ? `Last sync: ${instagram.last_sync || "never"}` : "Set INSTAGRAM_ACCESS_TOKEN and INSTAGRAM_ACCOUNT_ID, then sync."}</small>
          {(instagram.media || []).slice(0, 4).map((item) => <div className="connection-row" key={item.id}><span className="mail-icon"><Video size={16} /></span><span><b>{item.caption ? item.caption.slice(0, 60) : item.media_type}</b><small>{item.like_count || 0} likes / {item.comments_count || 0} comments</small></span><a className="text-button" href={item.permalink} target="_blank" rel="noreferrer">Open</a></div>)}
        </section>
      </div>
      <div className="two-column" style={{ marginTop: 14 }}>
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">COMMUNICATION MIX</div><h3>Channel activity</h3></div><Activity size={19} className="muted" /></div>
          <div className="mini-stats">
            <span><b>{analytics?.whatsapp?.messages || 0}</b> WhatsApp</span><span><b>{analytics?.team?.messages || 0}</b> team messages</span>
            <span><b>{analytics?.feedback?.responses || 0}</b> feedback</span><span><b>{analytics?.feedback?.average_rating || 0}</b> avg rating</span>
          </div>
          <div className="table-wrap"><table><thead><tr><th>Email status</th><th>Count</th></tr></thead><tbody>{Object.entries(analytics?.email?.by_status || {}).map(([key, value]) => <tr key={key}><td>{key}</td><td>{value}</td></tr>)}{!Object.keys(analytics?.email?.by_status || {}).length && <tr><td colSpan={2}><small className="muted">No campaign messages yet.</small></td></tr>}</tbody></table></div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">VOICE / TONE</div><h3>Customer sentiment</h3></div><Mic size={19} className="muted" /></div>
          <div className="mini-stats">{Object.entries(analytics?.voice?.sentiment || {}).map(([key, value]) => <span key={key}><b>{value}</b> {key}</span>)}{!Object.keys(analytics?.voice?.sentiment || {}).length && <span>No analysed calls</span>}</div>
          <div className="mini-stats" style={{ marginTop: 10 }}>{Object.entries(analytics?.voice?.intent || {}).map(([key, value]) => <span key={key}><b>{value}</b> intent: {key}</span>)}</div>
          <div className="button-row" style={{ marginTop: 14 }}><button className="secondary-button" onClick={load}><RefreshCw size={15} /> Refresh analytics</button></div>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Users and access
export function Access({ onNotice, user }) {
  const [users, setUsers] = useState([]);
  const [activity, setActivity] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ email: "", name: "", password: "", role: "sales" });
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const [nextUsers, nextActivity] = await Promise.all([request("/users/detail"), request("/users/activity")]);
      setUsers(nextUsers); setActivity(nextActivity); setError("");
    } catch (err) { setError(err.message); }
  };
  useEffect(() => { load(); }, []);
  const create = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await request("/users", { method: "POST", body: JSON.stringify(form) });
      setForm({ email: "", name: "", password: "", role: "sales" });
      onNotice({ type: "success", text: "User created." });
      await load();
    } catch (err) { onNotice({ type: "error", text: err.message }); }
    finally { setBusy(false); }
  };
  const update = async (id, patch) => {
    try {
      await request(`/users/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      onNotice({ type: "success", text: "User updated." });
      await load();
    } catch (err) { onNotice({ type: "error", text: err.message }); }
  };
  return (
    <div className="content dash">
      <div className="page-heading">
        <div><div className="section-kicker">SECURITY / ROLES</div><h2>Users &amp; access</h2>
          <p className="muted">Admin-only user management. Each account keeps its own contacts, voice, visits and campaigns.</p></div>
        <button className="secondary-button" onClick={load}><RefreshCw size={15} /> Refresh</button>
      </div>
      {error && <div className="config-warning"><ShieldCheck size={18} /><span>{error}</span></div>}
      {!error && <>
        <div className="panel form-panel">
          <div className="panel-heading"><div><div className="section-kicker">NEW ACCOUNT</div><h3>Create a user</h3></div><Users size={19} className="muted" /></div>
          <form onSubmit={create}><div className="form-grid">
            <input required placeholder="Email or username *" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
            <input placeholder="Full name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            <input required type="password" minLength={8} placeholder="Temporary password *" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
            <select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}><option value="sales">Sales</option><option value="field">Field executive</option><option value="admin">Admin</option></select>
          </div><button className="primary-button" disabled={busy}><Plus size={15} /> Create user</button></form>
        </div>
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">WORKSPACE ACCOUNTS</div><h3>{users.length} users</h3></div><ShieldCheck size={19} className="muted" /></div>
          <div className="table-wrap"><table><thead><tr><th>User</th><th>Role</th><th>Status</th><th>Contacts</th><th>Visits</th><th>Voice</th><th>Last login</th><th>Actions</th></tr></thead><tbody>
            {users.map((row) => <tr key={row.id}><td className="table-person"><b>{row.name || row.email}</b><small>{row.email}</small></td><td><select value={row.role} onChange={(event) => update(row.id, { role: event.target.value })}><option value="admin">admin</option><option value="sales">sales</option><option value="field">field</option></select></td><td><span className={`status-pill ${row.is_active ? "approved" : "rejected"}`}>{row.is_active ? "active" : "inactive"}</span>{row.admin_by_email && <small className="muted"> admin email</small>}</td><td>{activity?.users?.find((item) => item.id === row.id)?.contacts ?? 0}</td><td>{activity?.users?.find((item) => item.id === row.id)?.visits ?? 0}</td><td>{activity?.users?.find((item) => item.id === row.id)?.voice ?? 0}</td><td>{row.last_login_at ? String(row.last_login_at).slice(0, 16) : "never"}</td><td>{row.id !== user?.id && <button className="text-button" onClick={() => update(row.id, { is_active: !row.is_active })}>{row.is_active ? "Deactivate" : "Activate"}</button>}</td></tr>)}
            {!users.length && <tr><td colSpan={8}><div className="empty-state"><Users size={22} /><p>No users found.</p></div></td></tr>}
          </tbody></table></div>
        </section>
      </>}
    </div>
  );
}

// ---------------------------------------------------------------- Marketing companies
const DIWALI_REEL = "https://www.instagram.com/reel/DejmP7AMb5j/?utm_source=ig_web_copy_link&psln=MzRlODBiNWFlZA==&srtk=MzRlODBiNWFlZA==";
const INSTAGRAM_PROFILE = "https://www.instagram.com/kalikaenterprises1667/";
const PACKAGING_SHOWCASE = "https://www.instagram.com/reel/DejmP7AMb5j/?utm_source=ig_web_copy_link&psln=MzRlODBiNWFlZA==&srtk=MzRlODBiNWFlZA==";

const CURATED_MESSAGES = [
  {
    id: "diwali-2026",
    category: "Diwali",
    title: "Diwali greetings + festive reel",
    text: `âœ¨ Happy Diwali from Kalika Enterprises! âœ¨\n\nMay this festival of lights bring growth, prosperity and new partnerships to your business. Thank you for trusting us with your flexible packaging needs.\n\nðŸŽ¬ Watch our festive reel: ${DIWALI_REEL}\n\nWarm wishes,\nKalika Enterprises\nðŸ“ž Reply to this message for a quick quote.`,
    video: DIWALI_REEL,
  },
  {
    id: "growth-partner",
    category: "Business growth",
    title: "Grow faster with a packaging partner",
    text: `Hi {name},\n\nEvery order is a chance to grow. At Kalika Enterprises we help brands cut packaging cost, improve shelf appeal and deliver on time  -  every time.\n\nâœ… Custom poly bags & films\nâœ… Fast sampling and quotes\nâœ… Reliable dispatch from our plant\n\nReply YES and we will share a growth plan for {company}.`,
  },
  {
    id: "short-packaging",
    category: "Packaging",
    title: "Short packaging pitch",
    text: `Hi {name}, need stronger, lighter, better-looking packaging?\n\nKalika Enterprises makes custom poly bags & films that protect your product and lift your brand  -  at the right price.\n\nSend us your size and quantity for a same-day estimate. ðŸ“¦`,
  },
  {
    id: "feedback-recent-order",
    category: "Feedback",
    title: "Feedback on recent order",
    text: `Hi {name},\n\nThank you for your recent order {order_no} with Kalika Enterprises. We would love your feedback:\n\n1ï¸âƒ£ Product quality (1-5)\n2ï¸âƒ£ Delivery timeliness (1-5)\n3ï¸âƒ£ Anything we can improve?\n\nYour feedback helps us serve you better. ðŸ™`,
  },
  {
    id: "new-customer",
    category: "New customer",
    title: "Welcome a new customer",
    text: `Welcome to Kalika Enterprises, {name}! ðŸŽ‰\n\nWe are excited to partner with {company} for flexible packaging. Here is what you can expect:\n\n-¢ Dedicated support\n-¢ Fast quotes and samples\n-¢ Consistent quality and dispatch\n\nReply with your requirement and we will get started today.`,
  },
  {
    id: "reorder",
    category: "Follow-up",
    title: "Reorder / follow-up",
    text: `Hi {name}, hope your last batch from Kalika Enterprises is working well.\n\nRunning low on stock? Reply with your quantity and we will reserve production for {company} this week.\n\nðŸŽ¬ See our packaging in action: {video}`,
    video: DIWALI_REEL,
  },
  {
    id: "rate-quote",
    category: "Business growth",
    title: "Share a rate quote",
    text: `Hi {name}, here is our latest quote for {company}:\n\n-¢ Product: {product}\n-¢ Rate: {rate}\n-¢ Validity: 7 days\n\nReply to confirm and we will block capacity for you. Thank you for choosing Kalika Enterprises.`,
  },
  {
    id: "catalogue",
    category: "Packaging",
    title: "Share catalogue / samples",
    text: `Hi {name}, sharing the Kalika Enterprises packaging range for {company}. We can customise size, micron, print and finish.\n\nWant physical samples? Reply with your address and we will courier them. ðŸ“¬`,
  },
];

const CHANNEL_VIDEOS = [
  { title: "Diwali festive reel", link: DIWALI_REEL, tag: "Instagram", note: "Share with Diwali greetings" },
  { title: "Packaging showcase", link: PACKAGING_SHOWCASE, tag: "Instagram", note: "Kalika Enterprises packaging reel" },
  { title: "Plant & capacity tour", link: "https://www.youtube.com/@kalikaenterprises", tag: "YouTube", note: "Build trust with new customers" },
  { title: "Product demo", link: "https://www.youtube.com/@kalikaenterprises", tag: "YouTube", note: "Attach to follow-ups" },
];

const KALIKA_TEMPLATE_CATEGORIES = ["Products", "ERP", "Automation", "Sales", "Customer Feedback", "Instagram"];
// Manual template form: same categories as the curated library plus "Other".
const MANUAL_TEMPLATE_CATEGORIES = [...KALIKA_TEMPLATE_CATEGORIES, "Other"];
const TEMPLATE_VARIABLES = ["{{CONTACT_NAME}}", "{{COMPANY_NAME}}", "{{PRODUCT_NAME}}", "{{PHONE}}", "{{ORDER_NUMBER}}"];
const QUICK_EMOJIS = ["😀", "👍", "🎉", "📦", "✅", "🙏", "📞", "💼", "🚀", "⭐"];
const OUTREACH_STEPS = [
  ["template", "Template"],
  ["preview", "Preview"],
  ["contacts", "Contacts"],
  ["channel", "Channel"],
  ["review", "Review"],
  ["insights", "Insights"],
];
const MISSING_LABELS = {
  contact_name: "Contact name", name: "Contact name", company: "Company",
  product_name: "Product", product: "Product", product_or_solution: "Product",
  order_number: "Order number", order_no: "Order number", order_date: "Order date",
  review_url: "Review link", review_link: "Review link", feedback_form_url: "Feedback link",
  meeting_or_enquiry_url: "Meeting/enquiry link", email: "Email", phone: "Mobile",
};

const escapeHtml = (value) => String(value || "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

function formatWhatsAppText(text) {
  const safe = escapeHtml(text).replace(/\r\n/g, "\n");
  return safe
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noreferrer">$1</a>')
    .replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>")
    .replace(/_([^_\n]+)_/g, "<em>$1</em>")
    .replace(/~([^~\n]+)~/g, "<s>$1</s>")
    .replace(/\n/g, "<br/>");
}

function whatsappHref(text, phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  const base = digits ? `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(text || "")}`;
}

const looksHtml = (v) => /<\s*\/?\s*(?:br|p|div|span|html|body|head|a|img|table|tr|td|ul|ol|li|h[1-6]|strong|b|i|em|u|font|pre|blockquote|hr)\b[^>]*>/i.test(String(v || ""));

function htmlToText(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function MessageStudio_UNUSED({ onNotice }) {
  const [category, setCategory] = useState("All");
  const [phone, setPhone] = useState("");
  const [orders, setOrders] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    request("/erp/orders?limit=5")
      .then((rows) => setOrders(Array.isArray(rows) ? rows.slice(0, 5) : []))
      .catch(() => setOrders([]));
  }, []);

  const categories = ["All", ...Array.from(new Set(CURATED_MESSAGES.map((m) => m.category)))];
  const visible = category === "All" ? CURATED_MESSAGES : CURATED_MESSAGES.filter((m) => m.category === category);

  const fill = (text, order) => {
    let out = text;
    if (order) {
      out = out
        .replaceAll("{name}", order.customer || "there")
        .replaceAll("{company}", order.customer || "your business")
        .replaceAll("{order_no}", order.order_no || "recent order");
    }
    return out.replaceAll("{video}", DIWALI_REEL);
  };

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotice({ type: "success", text: "Message copied  -  paste it in WhatsApp." });
    } catch {
      onNotice({ type: "error", text: "Clipboard unavailable  -  select and copy manually." });
    }
  };

  const openWhatsApp = (text) => {
    window.open(whatsappHref(text, phone), "_blank", "noopener");
  };

  return (
    <section className="panel studio-panel">
      <div className="panel-heading">
        <div>
          <div className="section-kicker">CURATED OUTREACH / COPY &amp; WHATSAPP</div>
          <h3>Message studio</h3>
        </div>
        <div className="studio-phone">
          <MessageCircle size={16} />
          <input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="WhatsApp number (optional)"
            inputMode="tel"
          />
        </div>
      </div>

      <div className="studio-funnel">
        <div className="studio-funnel-head"><Target size={15} /><b>Refine your funnel</b><span className="muted">turn the marketing list into conversations</span></div>
        <div className="studio-chips">
          {categories.map((item) => (
            <button key={item} className={`chip ${category === item ? "active" : ""}`} onClick={() => setCategory(item)}>{item}</button>
          ))}
        </div>
      </div>

      <div className="studio-grid">
        {visible.map((message) => {
          const text = fill(message.text);
          return (
            <article className="studio-card" key={message.id}>
              <div className="studio-card-top">
                <span className="template-channel">{message.category}</span>
                <b>{message.title}</b>
              </div>
              <p className="studio-text">{text}</p>
              <div className="button-row studio-actions">
                <button className="secondary-button" onClick={() => copy(text)}><Copy size={14} /> Copy</button>
                <button className="primary-button" onClick={() => openWhatsApp(text)}><MessageCircle size={14} /> WhatsApp</button>
                {message.video && <a className="text-button" href={message.video} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Reel</a>}
              </div>
            </article>
          );
        })}
      </div>

      <div className="studio-section">
        <div className="section-kicker"><Film size={13} /> CHANNEL VIDEO LIBRARY</div>
        <div className="studio-videos">
          {CHANNEL_VIDEOS.map((video) => (
            <div className="studio-video" key={video.title}>
              <span className="mail-icon"><Video size={16} /></span>
              <div>
                <b>{video.title}</b>
                <small>{video.tag}  -  {video.note}</small>
              </div>
              <div className="button-row">
                <button className="icon-button" title="Copy link" onClick={() => copy(video.link)}><Copy size={15} /></button>
                <a className="icon-button" title="Open video" href={video.link} target="_blank" rel="noreferrer"><ExternalLink size={15} /></a>
                <button className="icon-button" title="Share on WhatsApp" onClick={() => openWhatsApp(`${video.title}: ${video.link}`)}><MessageCircle size={15} /></button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="studio-section">
        <div className="section-kicker"><TrendingUp size={13} /> RECENT ERP ORDERS  -  ASK FOR FEEDBACK</div>
        {orders.length === 0 ? (
          <p className="muted" style={{ fontSize: 12 }}>No recent ERP orders available yet.</p>
        ) : (
          <div className="studio-videos">
            {orders.map((order) => {
              const feedback = fill(CURATED_MESSAGES.find((m) => m.id === "feedback-recent-order").text, order);
              return (
                <div className="studio-video" key={order.order_no}>
                  <span className="mail-icon"><BriefcaseBusiness size={16} /></span>
                  <div>
                    <b>{order.customer}</b>
                    <small>{order.order_no}  -  â‚¹{fmtNum(order.total_value)}  -  {order.status}</small>
                  </div>
                  <div className="button-row">
                    <button className="icon-button" title="Copy feedback request" onClick={() => copy(feedback)}><Copy size={15} /></button>
                    <button className="icon-button" title="Send feedback request on WhatsApp" onClick={() => openWhatsApp(feedback)}><MessageCircle size={15} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}


function MarketingLibrary({ onNotice, orders, videos }) {
  const copy = async (text) => { try { await navigator.clipboard.writeText(text||""); onNotice({type:"success",text:"Copied."}); } catch { onNotice({type:"error",text:"Copy failed."}); } };
  const wa = (text) => window.open(`https://wa.me/?text=${encodeURIComponent(text||"")}`, "_blank", "noopener");
  const feedbackText = (o) => `Hi ${o.customer||"there"},\n\nThank you for your recent order ${o.order_no||""} with Kalika Enterprises. We would love your feedback:\n1) Product quality (1-5)\n2) Delivery timeliness (1-5)\n3) Anything we can improve?\n\nThank you.`;
  return (<>
    <section className="panel studio-panel">
      <div className="section-kicker"><Film size={13} /> CHANNEL VIDEO LIBRARY</div>
      <div className="studio-videos">
        {(videos?.length ? videos : CHANNEL_VIDEOS.map(v=>({title:v.title,url:v.link,platform:v.tag,description:v.note}))).map((v) => (
          <div className="studio-video" key={v.title||v.url}>
            <span className="mail-icon"><Video size={16} /></span>
            <div><b>{v.title}</b><small>{v.platform||v.tag||""} - {v.description||v.note||""}</small></div>
            <div className="button-row">
              <button className="icon-button" title="Copy link" onClick={() => copy(v.url||v.link)}><Copy size={15} /></button>
              <a className="icon-button" title="Open" href={v.url||v.link} target="_blank" rel="noreferrer"><ExternalLink size={15} /></a>
              <button className="icon-button" title="WhatsApp" onClick={() => wa(`${v.title}: ${v.url||v.link}`)}><MessageCircle size={15} /></button>
            </div>
          </div>
        ))}
      </div>
    </section>
    <section className="panel studio-panel">
      <div className="section-kicker"><TrendingUp size={13} /> RECENT ERP ORDERS - ASK FOR FEEDBACK</div>
      {!orders?.length ? <p className="muted" style={{fontSize:12}}>No recent ERP orders available yet.</p> : (
        <div className="studio-videos">
          {orders.map((o) => (
            <div className="studio-video" key={o.order_no}>
              <span className="mail-icon"><BriefcaseBusiness size={16} /></span>
              <div><b>{o.customer}</b><small>{o.order_no} - Rs {fmtNum(o.total_value)} - {o.status}</small></div>
              <div className="button-row">
                <button className="icon-button" title="Copy feedback request" onClick={() => copy(feedbackText(o))}><Copy size={15} /></button>
                <button className="icon-button" title="WhatsApp" onClick={() => wa(feedbackText(o))}><MessageCircle size={15} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  </>);
}

function MarketingSignals({ onNotice }) {
  const [out, setOut] = useState(null); const [busy, setBusy] = useState(false);
  const run = async (path, body, label) => { setBusy(true); try { setOut({ label, data: await request(path, { method: "POST", body: JSON.stringify(body) }) }); } catch (e) { onNotice({type:"error",text:e.message}); } finally { setBusy(false); } };
  return (<div className="panel studio-panel">
    <div className="panel-heading"><div><div className="section-kicker">MARKET INTELLIGENCE</div><h3>Signal desk</h3></div></div>
    <div className="signal-actions">
      <button className="signal-action" onClick={() => run("/social/linkedin/search", { keywords: ["procurement", "scm", "hiring"] }, "LinkedIn")}><span><BriefcaseBusiness size={20} /></span><b>LinkedIn hiring search</b><small>Procurement & SCM signals.</small></button>
      <button className="signal-action" onClick={() => run("/social/reddit/search", {}, "Reddit")}><span><Search size={20} /></span><b>Reddit search</b><small>Useful conversations.</small></button>
      <button className="signal-action" onClick={() => run("/social/youtube/search", { queries: ["hiring procurement", "supply chain"], max_results: 10 }, "YouTube")}><span><Video size={20} /></span><b>YouTube scan</b><small>Company/tech signals.</small></button>
      <button className="signal-action" onClick={() => run("/scheduler/run", {}, "Cron sweep")}><span><RefreshCw size={20} /></span><b>Run cron sweep</b><small>Scheduled tasks.</small></button>
    </div>
    {busy && <p className="muted">Working...</p>}
    {out && <section className="panel output-panel" style={{marginTop:12}}><div className="panel-heading"><h3>{out.label}</h3><button className="icon-button" onClick={() => setOut(null)}><X size={17} /></button></div><pre>{JSON.stringify(out.data, null, 2)}</pre></section>}
  </div>);
}

function MarketingEvents({ onNotice }) {
  const [events, setEvents] = useState([]); const [busy, setBusy] = useState(false);
  const load = () => request("/events?limit=50").then((r)=>setEvents(Array.isArray(r)?r:[])).catch(()=>setEvents([]));
  useEffect(()=>{ load(); }, []);
  const importLocal = async () => { setBusy(true); try { const body=new FormData(); body.append("include_contacts","true"); const token=sessionStorage.getItem("sales_token"); const res=await fetch(`${API}/events/import`,{method:"POST",headers:token?{Authorization:`Bearer ${token}`}:{},body}); if(!res.ok) throw new Error((await res.json().catch(()=>({}))).detail||"Import failed"); const result=await res.json(); onNotice({type:"success",text:`Loaded ${result.source||"workbook"}: ${result.events_imported} events.`}); load(); } catch(e){ onNotice({type:"error",text:e.message}); } finally{ setBusy(false);} };
  return (<div className="panel studio-panel">
    <div className="panel-heading"><div><div className="section-kicker">EVENTS &amp; OUTREACH</div><h3>Events</h3></div><div className="button-row"><button className="secondary-button" onClick={importLocal} disabled={busy}><Database size={15}/> {busy?"Loading?":"Load workbook"}</button><button className="icon-button" onClick={load}><RefreshCw size={16}/></button></div></div>
    <div className="contact-list" role="list">
      {events.map((ev)=> <div key={ev.id} className="contact-row"><span className="contact-main"><b>{ev.title}</b><small>{ev.starts_at?new Date(ev.starts_at).toLocaleString():(ev.when_text||"Date TBC")} - {ev.location||ev.organiser||""}</small></span><span className={`event-status ${ev.status||""}`}>{ev.status||""}</span></div>)}
      {!events.length && <div className="empty-state"><CalendarDays size={22}/><p>No events loaded.</p><small>Load the workbook to populate events and outreach.</small></div>}
    </div>
  </div>);
}



function OutreachDashboard({ initialData = null, goSend }) {
  const [days, setDays] = useState(14);
  const [data, setData] = useState(initialData);
  const [camps, setCamps] = useState(null);
  const [sales, setSales] = useState(null);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState("");
  const [drill, setDrill] = useState(null); // {title, columns, rows, note}
  const [drillBusy, setDrillBusy] = useState(false);

  const load = async () => {
    setLoading(true); setError("");
    try {
      const [an, ca, sa] = await Promise.all([
        request(`/email/sync/analytics?days=${days}`),
        request(`/campaigns/analytics?days=${days}`).catch(() => null),
        request(`/sales-activity/summary?days=${days}`).catch(() => null),
      ]);
      setData(an); setCamps(ca); setSales(sa);
    } catch (e) { setError(e.message || "Analytics unavailable"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [days]);

  const mail = data?.mail || {};
  const out = data?.outreach || {};
  const dailySent = {}; (out.daily_sent || []).forEach((d) => { dailySent[d.day] = d; });
  const dayRows = (() => { const m = {}; (mail.daily || []).forEach((d) => { m[d.day] = { ...d, ...(dailySent[d.day] || {}) }; }); Object.keys(dailySent).forEach((day) => { if (!m[day]) m[day] = { day, fetched: 0, processed: 0, duplicates_skipped: 0, ...dailySent[day] }; }); return Object.values(m).filter((d) => d.day >= cutoffDay(days)).sort((a, b) => a.day.localeCompare(b.day)); })();
  const maxV = Math.max(1, ...dayRows.map((d) => Math.max(d.fetched || 0, d.processed || 0, d.sent || 0, d.failed || 0)));
  const chRows = (camps?.by_channel || []);
  const maxCh = Math.max(1, ...chRows.map((c) => Math.max(c.sent || 0, c.failed || 0, c.pending || 0)));
  const topCamps = (camps?.by_campaign || []).slice(0, 8);
  const maxCamp = Math.max(1, ...topCamps.map((c) => Math.max(c.sent || 0, c.total || 0)));

  // Real sales-activity aggregation (single cached backend call).
  const sa = sales?.totals || {};
  const funnelRows = sales?.sales_conversion_funnel || [];
  const maxFunnel = Math.max(1, ...funnelRows.map((f) => f.count || 0));
  const execRows = sales?.executives || [];
  const maxExec = Math.max(1, ...execRows.map((e) => e.activities || 0));
  const milestoneRows = sales?.milestones || [];
  const activityDaily = sales?.daily || [];
  const maxActivityDay = Math.max(1, ...activityDaily.map((d) => d.total || 0));
  const salesKpis = [
    { label: "Marketing companies", value: sa.total_marketing_companies || 0, sub: "master contact table", key: "companies" },
    { label: "Total contacts", value: sa.total_contacts || 0, sub: "imported contact records", key: "contacts" },
    { label: "Calls made", value: sa.calls_made || 0, sub: "call log + logged calls", key: "calls" },
    { label: "WhatsApp sent", value: sa.whatsapp_sent || 0, sub: `pending ${sa.whatsapp_pending || 0} / failed ${sa.whatsapp_failed || 0}`, key: "wa" },
    { label: "Follow-ups due", value: sa.follow_ups_due || 0, sub: `overdue ${sa.follow_ups_overdue || 0}`, key: "followups" },
    { label: "Deals won", value: sa.deals_won || 0, sub: `lost ${sa.deals_lost || 0}`, key: "deals" },
    { label: "Total deal value", value: fmtMoney(sa.total_deal_value || 0), sub: "won deal value", key: "dealvalue", text: true },
    { label: "Call-to-deal", value: `${sa.call_to_deal_conversion_pct || 0}%`, sub: "conversion rate", key: "conversion", text: true },
    { label: "Milestone progress", value: `${sa.milestone_progress_pct || 0}%`, sub: `${milestoneRows.length} goal(s)`, key: "milestones", text: true },
  ];
  const drillSales = (kpi) => {
    let columns = ["Metric", "Value"]; let rows = []; let note = "Real activity records.";
    if (kpi.key === "companies" || kpi.key === "contacts") { columns = ["Funnel stage", "Companies"]; rows = funnelRows.map((f) => [f.stage, String(f.count)]); }
    else if (kpi.key === "calls") { columns = ["Outcome", "Calls"]; rows = Object.entries(sales?.call_outcomes || {}).map(([k, v]) => [k, String(v)]); if (!rows.length) rows = [["Daily call log", String(sa.calls_made || 0)]]; }
    else if (kpi.key === "wa") { columns = ["Status", "Messages"]; rows = Object.entries(sales?.whatsapp_status || {}).map(([k, v]) => [k, String(v)]); }
    else if (kpi.key === "followups") { columns = ["Metric", "Value"]; rows = [["Due", String(sa.follow_ups_due || 0)], ["Overdue", String(sa.follow_ups_overdue || 0)], ["Completed", String(sa.follow_ups_completed || 0)]]; }
    else if (kpi.key === "deals" || kpi.key === "dealvalue") { columns = ["Sales progress", "Companies"]; rows = Object.entries(sales?.sales_progress || {}).map(([k, v]) => [k, String(v)]); }
    else if (kpi.key === "conversion") { columns = ["Stage", "Companies"]; rows = funnelRows.map((f) => [f.stage, String(f.count)]); }
    else if (kpi.key === "milestones") { columns = ["Goal", "Executive", "Target", "Actual", "Progress"]; rows = milestoneRows.map((m) => [m.title, m.sales_person, String(m.target_value), String(m.activity_value), `${m.progress_pct}%`]); }
    setDrill({ title: `${kpi.label} - real data (last ${days} days)`, columns, rows, note });
  };

  const kpis = [
    { label: "Emails fetched", value: mail.fetched || 0, sub: "IMAP sync", color: "#3b82f6", key: "fetched" },
    { label: "Processed", value: mail.processed || 0, sub: "normalized + GCS", color: "#8b5cf6", key: "processed" },
    { label: "Sent", value: out.sent || 0, sub: "email + WhatsApp accepted", color: "#22c55e", key: "sent" },
    { label: "Opened", value: out.delivered || 0, sub: "tracking-pixel opens", color: "#0ea5e9", key: "opened" },
    { label: "Failed", value: out.failed || 0, sub: "send errors", color: "#ef4444", key: "failed" },
    { label: "Pending", value: out.pending || 0, sub: "awaiting review/send", color: "#f59e0b", key: "pending" },
  ];

  const drillKpi = (kpi) => {
    if (kpi.key === "fetched" || kpi.key === "processed") {
      setDrill({ title: `Daily mail ${kpi.label.toLowerCase()} (last ${days} days)`, columns: ["Day", "Fetched", "Processed", "Duplicates skipped"], rows: dayRows.map((d) => [d.day, String(d.fetched || 0), String(d.processed || 0), String(d.duplicates_skipped || 0)]), note: "From IMAP sync checkpoints - real counters." });
      return;
    }
    if (!camps) { setDrill({ title: kpi.label, columns: ["Info"], rows: [["Campaign analytics not loaded yet"]], note: "" }); return; }
    const rows = camps.by_campaign.map((c) => [c.name, c.channel, c.status, `${c.sent}/${c.total}`, String(c.opened || 0), String(c.pending || 0), String(c.failed), c.day]);
    setDrill({ title: `${kpi.label} - campaign breakdown (last ${days} days)`, columns: ["Campaign", "Channel", "Status", "Sent/Total", "Opened", "Pending", "Failed", "Created"], rows, note: "Real campaign/message records." });
  };

  const drillCampaign = async (c) => {
    setDrillBusy(true);
    try {
      const detail = await request(`/campaigns/${c.id}`);
      setDrill({ title: `Campaign #${c.id} - ${c.name}`, columns: ["Contact", "Address", "Status", "Error", "Sent"], rows: (detail.messages || []).map((m) => [m.contact_name || "-", m.to_address || "-", m.status, (m.error || "-").slice(0, 60), String(m.sent_at || "").slice(0, 16)]), note: `${detail.total} messages - live per-recipient log.` });
    } catch (e) { setDrill({ title: "Error", columns: ["Detail"], rows: [[e.message]], note: "" }); }
    finally { setDrillBusy(false); }
  };

  const health = data?.sync_health || {};
  const conns = data?.connections || [];
  const trendPath = (() => {
    if (dayRows.length < 2) return "";
    const w = 100, h = 40;
    const maxP = Math.max(1, ...dayRows.map((d) => d.processed || 0));
    return dayRows.map((d, i) => `${i ? "L" : "M"}${(i / (dayRows.length - 1)) * w},${h - ((d.processed || 0) / maxP) * h}`).join(" ");
  })();

  return (
    <section className="panel outreach-dashboard" aria-label="Outreach dashboard">
      <div className="panel-heading">
        <div><div className="section-kicker">LIVE OUTREACH OVERVIEW</div><h3>Dashboard</h3></div>
        <div className="button-row">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Date range"><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option><option value="90">90 days</option></select>
          <button className="secondary-button" onClick={load} disabled={loading}><RefreshCw size={14} className={loading ? "spin" : ""} /> {loading ? "Loading..." : "Refresh"}</button>
          <button className="primary-button" onClick={goSend}><Send size={14} /> New campaign</button>
        </div>
      </div>
      {error && <div className="empty-state"><X size={20} /><p>{error}</p><small>Check that the API is reachable, then Refresh.</small></div>}
      {!error && loading && <div className="loading-inline"><RefreshCw size={18} className="spin" /> Loading real outreach data...</div>}
      {!error && !loading && (<>
        <div className="kpi-grid">
          {kpis.map((k) => (
            <button type="button" className={`kpi-card ${k.key === "failed" ? "kpi-warn" : ""}`} key={k.key} onClick={() => drillKpi(k)} title="Click for drill-down">
              <small>{k.label}</small><b style={{ color: k.color }}>{k.value.toLocaleString()}</b><span className="muted">{k.sub}</span>
            </button>
          ))}
        </div>

        <div className="dash-health">
          <span className={`status ${conns.some((c) => c.is_connected) ? "ok" : "muted-status"}`}><i /> {conns.length ? `${conns.filter((c) => c.is_connected).length}/${conns.length} mailboxes connected` : "No mailbox - use Email connections"}</span>
          <span>IMAP: {conns[0]?.imap_host || "-"}</span>
          <span>Last sync: <b>{mail.last_sync_at ? String(mail.last_sync_at).slice(0, 16) : "never"}</b> ({health.last_status || "never"})</span>
          <span>GCS: <b>{health.gcs_prefix ? `gs://kalika_enterprises/${health.gcs_prefix}` : "not set"}</b></span>
          <span>Retention: raw {health.retention_days?.raw ?? "-"}d / proc {health.retention_days?.processed ?? "-"}d / attach {health.retention_days?.attachments ?? "-"}d / logs {health.retention_days?.logs ?? "-"}d</span>
          {!!mail.duplicates_skipped && <span>Dedup skipped: {mail.duplicates_skipped}</span>}
        </div>

        <div className="dash-charts">
          <div className="dash-chart">
            <b>Daily mail &amp; outreach activity</b>
            {dayRows.length ? (
              <div className="chart-bars" role="img" aria-label="Daily mail and outreach bar chart">
                {dayRows.map((d) => (
                  <button type="button" className="chart-col" key={d.day} title={`${d.day}: ${d.fetched || 0} fetched / ${d.processed || 0} processed / ${d.sent || 0} sent / ${d.failed || 0} failed / ${d.opened || 0} opened`} onClick={() => setDrill({ title: `Day ${d.day}`, columns: ["Metric", "Count"], rows: [["Fetched", String(d.fetched || 0)], ["Processed", String(d.processed || 0)], ["Duplicates skipped", String(d.duplicates_skipped || 0)], ["Sent", String(d.sent || 0)], ["Failed", String(d.failed || 0)], ["Opened", String(d.opened || 0)]], note: "Real sync + campaign counters." })}>
                    <span className="stack"><i className="b-fetched" style={{ height: `${((d.fetched || 0) / maxV) * 100}%` }} /><i className="b-processed" style={{ height: `${((d.processed || 0) / maxV) * 100}%` }} /><i className="b-sent" style={{ height: `${((d.sent || 0) / maxV) * 100}%` }} /><i className="b-failed" style={{ height: `${((d.failed || 0) / maxV) * 100}%` }} /></span>
                    <small>{d.day.slice(5)}</small>
                  </button>
                ))}
              </div>
            ) : <small className="muted">No activity in range - sync mail or send a campaign.</small>}
            <div className="chart-legend"><span><i className="b-fetched" /> Fetched</span><span><i className="b-processed" /> Processed</span><span><i className="b-sent" /> Sent</span><span><i className="b-failed" /> Failed</span></div>
          </div>

          <div className="dash-chart">
            <b>WhatsApp vs Email outreach</b>
            {chRows.length ? (
              <div className="chart-hbars">
                {chRows.map((c) => (
                  <button type="button" className="hbar-row" key={c.channel} onClick={() => setDrill({ title: `${c.channel} campaigns`, columns: ["Campaign", "Status", "Sent/Total", "Opened", "Pending", "Failed", "Created"], rows: (camps?.by_campaign || []).filter((x) => x.channel === c.channel).map((x) => [x.name, x.status, `${x.sent}/${x.total}`, String(x.opened || 0), String(x.pending || 0), String(x.failed), x.day]), note: "Real campaign records." })}>
                    <span className="hbar-label">{c.channel}</span>
                    <span className="hbar-track"><i className="b-sent" style={{ width: `${((c.sent || 0) / maxCh) * 100}%` }} /><i className="b-failed" style={{ width: `${((c.failed || 0) / maxCh) * 100}%` }} /><i className="b-pending" style={{ width: `${((c.pending || 0) / maxCh) * 100}%` }} /></span>
                    <small>{c.sent} ok / {c.failed} fail / {c.pending || 0} pending</small>
                  </button>
                ))}
              </div>
            ) : <small className="muted">No campaigns yet.</small>}
            {dayRows.length > 1 && (
              <div className="trend-line" title="Processed trend">
                <b className="muted">Processing trend</b>
                <svg viewBox="0 0 100 40" preserveAspectRatio="none"><path d={trendPath} fill="none" stroke="#8b5cf6" strokeWidth="1.5" /></svg>
              </div>
            )}
          </div>

          <div className="dash-chart">
            <b>Campaign performance (top {topCamps.length})</b>
            {topCamps.length ? (
              <div className="chart-hbars">
                {topCamps.map((c) => (
                  <button type="button" className="hbar-row" key={c.id} onClick={() => drillCampaign(c)} disabled={drillBusy}>
                    <span className="hbar-label" title={c.name}>{c.name.slice(0, 16)}</span>
                    <span className="hbar-track"><i className="b-sent" style={{ width: `${((c.sent || 0) / maxCamp) * 100}%` }} /><i className="b-failed" style={{ width: `${((c.failed || 0) / maxCamp) * 100}%` }} /><i className="b-pending" style={{ width: `${((Math.max(0, (c.total || 0) - (c.sent || 0) - (c.failed || 0))) / maxCamp) * 100}%` }} /></span>
                    <small>{c.sent}/{c.total}</small>
                  </button>
                ))}
              </div>
            ) : <small className="muted">Run a campaign to see performance.</small>}
          </div>
        </div>

        {/* Real sales-activity analytics (journey_events + marketing_companies + goals) */}
        <div className="dash-charts" style={{ marginTop: 14 }}>
          <div className="dash-chart" style={{ gridColumn: "1 / -1" }}>
            <b>Sales activity - real data (last {days} days)</b>
            <div className="kpi-grid" style={{ marginTop: 10 }}>
              {salesKpis.map((k) => (
                <button type="button" className="kpi-card" key={k.key} onClick={() => drillSales(k)} title="Click for drill-down">
                  <small>{k.label}</small><b>{k.text ? k.value : Number(k.value || 0).toLocaleString("en-IN")}</b><span className="muted">{k.sub}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="dash-chart">
            <b>Sales conversion funnel</b>
            {funnelRows.length ? <div className="chart-hbars">
              {funnelRows.map((f) => <div className="hbar-row" key={f.stage}><span className="hbar-label">{f.stage}</span><span className="hbar-track"><i className="b-sent" style={{ width: `${((f.count || 0) / maxFunnel) * 100}%` }} /></span><small>{f.count}</small></div>)}
            </div> : <small className="muted">No funnel data.</small>}
          </div>

          <div className="dash-chart">
            <b>Executive-wise performance</b>
            {execRows.length ? <div className="chart-hbars">
              {execRows.map((e) => <div className="hbar-row" key={e.executive}><span className="hbar-label" title={e.executive}>{e.executive.slice(0, 16)}</span><span className="hbar-track"><i className="b-sent" style={{ width: `${((e.activities || 0) / maxExec) * 100}%` }} /></span><small>{e.calls} calls / {e.whatsapp_sent} WA</small></div>)}
            </div> : <small className="muted">No attributed activity yet.</small>}
          </div>

          <div className="dash-chart">
            <b>Daily activity (real events)</b>
            {activityDaily.length ? <div className="chart-bars">
              {activityDaily.slice(-14).map((d) => <div className="chart-col" key={d.day} title={`${d.day}: ${d.total}`}><i style={{ height: `${Math.max(4, ((d.total || 0) / maxActivityDay) * 100)}%` }} /><small>{d.day.slice(5)}</small></div>)}
            </div> : <small className="muted">No activity in range.</small>}
          </div>

          <div className="dash-chart">
            <b>Milestone progress</b>
            {milestoneRows.length ? <div className="chart-hbars">
              {milestoneRows.map((m) => <div className="hbar-row" key={m.id}><span className="hbar-label" title={m.title}>{m.title.slice(0, 16)}</span><span className="hbar-track"><i className="b-sent" style={{ width: `${m.progress_pct}%` }} /></span><small>{m.progress_pct}%</small></div>)}
            </div> : <small className="muted">No goals yet - add them in Field Tracker / Goals.</small>}
          </div>

          <div className="dash-chart">
            <b>Campaign performance (sales activity)</b>
            {(sales?.campaign_performance || []).length ? <div className="chart-hbars">
              {sales.campaign_performance.slice(0, 8).map((c) => <div className="hbar-row" key={c.id}><span className="hbar-label" title={c.name}>{c.name.slice(0, 16)}</span><span className="hbar-track"><i className="b-sent" style={{ width: `${Math.min(100, c.total ? (c.sent / c.total) * 100 : 0)}%` }} /></span><small>{c.sent}/{c.total}</small></div>)}
            </div> : <small className="muted">No campaigns recorded.</small>}
          </div>
        </div>
      </>)}

      {drill && (
        <div className="modal-overlay" onClick={() => setDrill(null)}>
          <div className="modal-content drill-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><h2>{drill.title}</h2><button className="icon-button" onClick={() => setDrill(null)}><X size={20} /></button></div>
            {drill.note && <p className="muted" style={{ margin: "6px 0" }}>{drill.note}</p>}
            <div className="table-wrap" style={{ maxHeight: "55vh" }}><table><thead><tr>{drill.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>{drill.rows.length ? drill.rows.map((r, i) => <tr key={i}>{r.map((cell, j) => <td key={j}><small>{cell}</small></td>)}</tr>) : <tr><td colSpan={drill.columns.length}><small className="muted">No rows in range (real data, nothing fabricated).</small></td></tr>}</tbody>
            </table></div>
          </div>
        </div>
      )}
    </section>
  );
}

function cutoffDay(days) { const d = new Date(); d.setDate(d.getDate() - (Number(days) - 1)); return d.toISOString().slice(0, 10); }

function mapSavedContact(contact) {
  return {
    ...contact,
    id: contact.id,
    company: contact.company || "",
    contact_name: contact.name || contact.purchase_contact_name || "",
    email: normalizeEmail(contact.email || contact.purchase_contact_email || ""),
    phone: contact.phone || contact.purchase_contact_phone || "",
    category: contact.intent || "",
    call_status: contact.source || "saved",
    requirements: contact.context || contact.notes || "",
    designation: contact.purchase_contact_role || "",
    source_file: contact.source || "",
    updated_at: contact.updated_at,
  };
}

function readOutreachHandoff() {
  const openSend = sessionStorage.getItem("outreach_open_send") === "1";
  sessionStorage.removeItem("outreach_open_send");
  const source = sessionStorage.getItem("outreach_contact_source") === "contacts" ? "contacts" : "marketing_companies";
  sessionStorage.removeItem("outreach_contact_source");
  let ids = [];
  try {
    const raw = JSON.parse(sessionStorage.getItem("outreach_contact_ids") || "[]");
    if (Array.isArray(raw)) ids = raw.map(Number).filter(Boolean);
  } catch { }
  sessionStorage.removeItem("outreach_contact_ids");
  return { openSend, source, ids };
}

function ContactActivity({ contactId, row, onNotice, onChanged }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [call, setCall] = useState({ occurred_at: "", outcome: "", detail: "", executive: "" });
  const [deal, setDeal] = useState({ deal_status: "", deal_value: "", closing_date: "", deal_remarks: "", funnel_stage: "", sales_progress: "", executive: "" });

  const load = () => {
    setLoading(true);
    request(`/sales-activity/timeline?contact_id=${contactId}&limit=100`)
      .then((d) => setItems(Array.isArray(d?.items) ? d.items : []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  };
  useEffect(load, [contactId]);

  const act = async (path, body, message) => {
    setBusy(true);
    try {
      await request(path, { method: "POST", body: JSON.stringify(body) });
      onNotice?.({ type: "success", text: message });
      load();
      onChanged?.();
    } catch (e) { onNotice?.({ type: "error", text: e.message }); }
    finally { setBusy(false); }
  };

  const logCall = () => act("/sales-activity/events", {
    activity_type: "call", event: "call_logged", contact_id: contactId, channel: "call",
    outcome: call.outcome || "reached", executive: call.executive,
    occurred_at: call.occurred_at, detail: call.detail, stage: "interest",
  }, "Call logged.");
  const completeFollowUp = () => act(`/sales-activity/follow-ups/${contactId}/complete`, { note: "Marked completed in Contacts" }, "Follow-up marked completed.");
  const saveDeal = () => act(`/sales-activity/deals/${contactId}/stage`, {
    ...deal, deal_value: Number(deal.deal_value || 0),
  }, "Deal / sales stage updated.");
  const milestone = () => act("/sales-activity/milestones", {
    title: `Milestone: ${row.company || "contact"}`, contact_id: contactId,
    executive: deal.executive, detail: deal.deal_remarks || "Milestone recorded from Contacts",
  }, "Milestone recorded.");

  return (
    <div className="wx-activity-panel" aria-label="Contact activity">
      <div className="wx-activity-head"><b>Activity history</b><small className="muted">{items.length} event(s)</small><button className="link-button" onClick={load} disabled={loading}>{loading ? "Loading..." : "Refresh"}</button></div>
      {!items.length && <div className="empty-state"><Clock size={18} /><p>No activity recorded yet.</p></div>}
      {!!items.length && <div className="wx-activity-list">
        {items.slice(0, 20).map((it) => (
          <div className="wx-activity-item" key={it.id}>
            <span className="contact-tag">{it.activity_type || "event"}</span>
            <b>{it.outcome || it.event}</b>
            <small className="muted">{String(it.occurred_at || it.created_at || "").slice(0, 16)}</small>
            {it.executive && <small> · {it.executive}</small>}
            {it.detail && <small className="wx-activity-detail">{it.detail.slice(0, 180)}</small>}
          </div>
        ))}
      </div>}

      <div className="wx-activity-forms">
        <div className="wx-activity-form">
          <b>Log call</b>
          <div className="row-edit-grid">
            <label>Date<input type="date" value={call.occurred_at} onChange={(e) => setCall({ ...call, occurred_at: e.target.value })} /></label>
            <label>Outcome<select value={call.outcome} onChange={(e) => setCall({ ...call, outcome: e.target.value })}><option value="">reached</option>{["not answered", "invalid number", "busy", "switched off", "not interested", "call later", "no requirement", "details sent", "reached", "quotation sent"].map((o) => <option key={o} value={o}>{o}</option>)}</select></label>
            <label>Calling executive<input value={call.executive} onChange={(e) => setCall({ ...call, executive: e.target.value })} /></label>
            <label className="wide">Remarks<input value={call.detail} onChange={(e) => setCall({ ...call, detail: e.target.value })} /></label>
          </div>
          <div className="button-row"><button className="primary-button" onClick={logCall} disabled={busy}>Log call</button><button className="secondary-button" onClick={completeFollowUp} disabled={busy}>Complete follow-up</button></div>
        </div>
        <div className="wx-activity-form">
          <b>Deal / sales stage</b>
          <div className="row-edit-grid">
            <label>Deal status<select value={deal.deal_status} onChange={(e) => setDeal({ ...deal, deal_status: e.target.value })}><option value="">unchanged</option><option value="open">open</option><option value="won">won</option><option value="lost">lost</option></select></label>
            <label>Deal value<input type="number" min="0" value={deal.deal_value} onChange={(e) => setDeal({ ...deal, deal_value: e.target.value })} /></label>
            <label>Closing date<input type="date" value={deal.closing_date} onChange={(e) => setDeal({ ...deal, closing_date: e.target.value })} /></label>
            <label>Executive<input value={deal.executive} onChange={(e) => setDeal({ ...deal, executive: e.target.value })} /></label>
            <label>Funnel stage<select value={deal.funnel_stage} onChange={(e) => setDeal({ ...deal, funnel_stage: e.target.value })}><option value="">unchanged</option>{["awareness", "interest", "decision", "action"].map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
            <label>Sales progress<select value={deal.sales_progress} onChange={(e) => setDeal({ ...deal, sales_progress: e.target.value })}><option value="">unchanged</option>{["new", "contacted", "interested", "quoted", "negotiating", "video_sent", "catalog_sent", "requirements_requested", "rate_requested", "quote_sent", "material_sent", "won", "lost"].map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
            <label className="wide">Deal remarks<input value={deal.deal_remarks} onChange={(e) => setDeal({ ...deal, deal_remarks: e.target.value })} /></label>
          </div>
          <div className="button-row"><button className="primary-button" onClick={saveDeal} disabled={busy}>Save deal / stage</button><button className="secondary-button" onClick={milestone} disabled={busy}>Record milestone</button></div>
        </div>
      </div>
    </div>
  );
}

export function MarketingCompanies({ onNotice }) {
  const handoff = React.useMemo(readOutreachHandoff, []);
  const [mTab, setMTab] = useState(handoff.openSend ? "send" : "dashboard");
  const [contactSource, setContactSource] = useState(handoff.source);
  const [sendStep, setSendStep] = useState(handoff.openSend ? "contacts" : "template");
  const [multiSelect, setMultiSelect] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const sendingRef = React.useRef(false);
  const selCache = React.useRef(new Map());
  const pressRef = React.useRef({ timer: null, x: 0, y: 0, moved: false });
  const [sources, setSources] = useState([]);
  const [imageTemplates, setImageTemplates] = useState([]);
  const [attachImage, setAttachImage] = useState("");
  const [attachVideo, setAttachVideo] = useState(CHANNEL_VIDEOS[0]?.link || "");
  const [attachCatalog, setAttachCatalog] = useState("");
  const [waCategory, setWaCategory] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [previewIdx, setPreviewIdx] = useState(0);
  const [previewRows, setPreviewRows] = useState(null);
  const catalogUploadRef = React.useRef(null);
  const imgUploadRef = React.useRef(null);
  const [showTplPicker, setShowTplPicker] = useState(false);
  const [tplSearch, setTplSearch] = useState("");
  const [tplSort, setTplSort] = useState("recent");
  const [editTplId, setEditTplId] = useState(null);
  const [tplEdit, setTplEdit] = useState({ subject: "", body: "" });
  const [mOrders, setMOrders] = useState([]);
  const [mVideos, setMVideos] = useState([]);
  const [rows, setRows] = useState([]);
  const [stats, setStats] = useState(null);
  const [savedTotal, setSavedTotal] = useState(null);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [emailOnly, setEmailOnly] = useState(false);
  const [phoneOnly, setPhoneOnly] = useState(false);
  const [channelFilter, setChannelFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("");
  const [funnelStageFilter, setFunnelStageFilter] = useState(() => {
    const saved = sessionStorage.getItem("marketing_funnel_filter") || "";
    sessionStorage.removeItem("marketing_funnel_filter");
    return saved;
  });
  const [salesProgressFilter, setSalesProgressFilter] = useState("");
  const [dueFollowupsOnly, setDueFollowupsOnly] = useState(() => {
    const saved = sessionStorage.getItem("marketing_due_follow_up") === "true";
    sessionStorage.removeItem("marketing_due_follow_up");
    return saved;
  });
  const [editing, setEditing] = useState({});
  const [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [tsCategory, setTsCategory] = useState("");
  const [tsQuery, setTsQuery] = useState("");
  const [studioEdit, setStudioEdit] = useState(null);
  // Manual template creation + template -> WhatsApp Automation handoff.
  const [newTpl, setNewTpl] = useState(null);
  const [newTplBusy, setNewTplBusy] = useState(false);
  const [waHandoff, setWaHandoff] = useState(null);
  const [personalization, setPersonalization] = useState(null);
  const [personalizationBusy, setPersonalizationBusy] = useState(false);
  const [limit, setLimit] = useState(25);
  const [requirementsOnly, setRequirementsOnly] = useState(false);
  const [sendTarget, setSendTarget] = useState(null);
  const [sendTemplateId, setSendTemplateId] = useState("");
  const [sendSubject, setSendSubject] = useState("");
  const [sendText, setSendText] = useState("");
  const [sortBy, setSortBy] = useState("company");
  const [page, setPage] = useState(1);
  const [missingEmailOnly, setMissingEmailOnly] = useState(false);
  const [missingPhoneOnly, setMissingPhoneOnly] = useState(false);
  const [segments, setSegments] = useState([]);
  const [dupInfo, setDupInfo] = useState(null);
  const [dupBusy, setDupBusy] = useState(false);
  const [expandRow, setExpandRow] = useState(null);
  const [rowEdit, setRowEdit] = useState(null);
  const [newCompany, setNewCompany] = useState(null);
  const [syncPath, setSyncPath] = useState("");
  const [activity, setActivity] = useState({});
  const [outreachAn, setOutreachAn] = useState(null);
  const [totalFiltered, setTotalFiltered] = useState(null);
  const [formLinks, setFormLinks] = useState(null);
  const [formLinksEdit, setFormLinksEdit] = useState({ feedback_url: "", review_url: "", meeting_url: "" });
  const [formSubmissions, setFormSubmissions] = useState([]);
  const [formsBusy, setFormsBusy] = useState(false);

  const loadActivity = async () => {
    try {
      const rows = await request("/marketing-companies/activity");
      const map = {};
      (Array.isArray(rows) ? rows : []).forEach((a) => { map[a.contact_id] = a; });
      setActivity(map);
    } catch { /* activity is best-effort */ }
  };

  // Legacy "marketing" deep-link from Overview (funnel stage / due follow-ups).
  useEffect(() => {
    const apply = () => {
      const stage = sessionStorage.getItem("marketing_funnel_filter") || "";
      const due = sessionStorage.getItem("marketing_due_follow_up") === "true";
      sessionStorage.removeItem("marketing_funnel_filter");
      sessionStorage.removeItem("marketing_due_follow_up");
      if (stage) setFunnelStageFilter(stage);
      if (due) setDueFollowupsOnly(true);
      setMTab("send"); setSendStep("contacts");
    };
    window.addEventListener("sales:marketing-filter", apply);
    return () => window.removeEventListener("sales:marketing-filter", apply);
  }, []);

  const addCompany = async () => {
    if (!newCompany?.company?.trim()) { onNotice?.({ type: "error", text: "Company name is required." }); return; }
    setBusy(true);
    try {
      await request("/marketing-companies", { method: "POST", body: JSON.stringify({ ...newCompany, company: newCompany.company.trim() }) });
      setNewCompany(null);
      onNotice?.({ type: "success", text: "Company added." });
      await load(); await loadActivity();
    } catch (e) { onNotice?.({ type: "error", text: e.message }); }
    finally { setBusy(false); }
  };
  const fileInputRef = React.useRef(null);

  const filterParams = () => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (categoryFilter) params.set("category", categoryFilter);
    if (statusFilter) params.set("call_status", statusFilter);
    if (funnelStageFilter) params.set("funnel_stage", funnelStageFilter);
    if (emailOnly && !phoneOnly) params.set("has_email", "true");
    if (phoneOnly && !emailOnly) params.set("has_phone", "true");
    if (missingEmailOnly) params.set("missing_email", "true");
    if (missingPhoneOnly) params.set("missing_phone", "true");
    if (salesProgressFilter) params.set("sales_progress", salesProgressFilter);
    if (dueFollowupsOnly) params.set("due_follow_up", "true");
    if (requirementsOnly) params.set("requirements_only", "true");
    if (sortBy) params.set("sort", sortBy);
    if (channelFilter !== "all") params.set("channel", channelFilter);
    return params;
  };

  const savedContactParams = () => {
    const params = new URLSearchParams();
    if (categoryFilter) params.set("intent", categoryFilter);
    if (statusFilter) params.set("source", statusFilter);
    return params;
  };

  const filterSavedRows = (list) => {
    let found = Array.isArray(list) ? list.map(mapSavedContact) : [];
    const needle = query.trim().toLowerCase();
    if (needle) found = found.filter((r) => [r.company, r.contact_name, r.email, r.phone, r.category, r.requirements, r.source_file].some((v) => String(v || "").toLowerCase().includes(needle)));
    if (emailOnly && !phoneOnly) found = found.filter((r) => validEmail(r.email));
    if (phoneOnly && !emailOnly) found = found.filter((r) => validPhone(r.phone));
    if (missingEmailOnly) found = found.filter((r) => !r.email);
    if (missingPhoneOnly) found = found.filter((r) => !r.phone);
    if (requirementsOnly) found = found.filter((r) => !!r.requirements);
    if (channelFilter !== "all") found = filterByChannel(found, channelFilter);
    if (sortBy === "contact") found.sort((a, b) => String(a.contact_name || a.company).localeCompare(String(b.contact_name || b.company)));
    else if (sortBy === "category") found.sort((a, b) => String(a.category).localeCompare(String(b.category)));
    else if (sortBy === "updated") found.sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
    else found.sort((a, b) => String(a.company).localeCompare(String(b.company)));
    return found;
  };

  const loadSavedContacts = async () => {
    try {
      const params = savedContactParams();
      const [all, nextStats] = await Promise.all([
        request(`/contacts${params.toString() ? `?${params.toString()}` : ""}`),
        request("/contacts/stats"),
      ]);
      const mapped = Array.isArray(all) ? all.map(mapSavedContact) : [];
      const filtered = filterSavedRows(mapped);
      const offset = Math.max(0, (page - 1) * limit);
      const pageRows = filtered.slice(offset, offset + limit);
      setRows(pageRows);
      setStats({
        total: nextStats?.total ?? mapped.length,
        by_domain: nextStats?.by_domain || {},
        by_category: nextStats?.by_intent || {},
        by_call_status: nextStats?.by_source || {},
        with_email: mapped.filter((r) => validEmail(r.email)).length,
        with_phone: mapped.filter((r) => validPhone(r.phone)).length,
        with_requirements: mapped.filter((r) => !!r.requirements).length,
        follow_up_due: 0,
      });
      setTotalFiltered(filtered.length);
      filtered.forEach((r) => { if (selectedIds.has(r.id)) selCache.current.set(r.id, r); });
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    }
  };

  const load = async () => {
    if (contactSource === "contacts") return loadSavedContacts();
    const params = filterParams();
    const countQuery = params.toString();
    params.set("offset", String(Math.max(0, (page - 1) * limit)));
    params.set("limit", String(limit));
    try {
      const [nextRows, nextStats, count] = await Promise.all([
        request(`/marketing-companies?${params.toString()}`),
        request("/marketing-companies/stats"),
        request(`/marketing-companies/count${countQuery ? `?${countQuery}` : ""}`),
      ]);
      setRows(nextRows);
      setStats(nextStats);
      setTotalFiltered(typeof count?.total === "number" ? count.total : null);
      nextRows.forEach((r) => { if (selectedIds.has(r.id)) selCache.current.set(r.id, r); });
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    }
  };

  const addRowsToSelection = (fetched) => {
    fetched.forEach((r) => selCache.current.set(r.id, r));
    setSelectedIds((prev) => { const n = new Set(prev); fetched.forEach((r) => n.add(r.id)); return n; });
    return fetched.length;
  };

  const addIdsToSelection = async (ids) => {
    if (!ids.length) return 0;
    if (contactSource === "contacts") {
      const wanted = new Set(ids);
      const all = await request("/contacts");
      return addRowsToSelection((Array.isArray(all) ? all : []).filter((r) => wanted.has(r.id)).map(mapSavedContact));
    }
    const fetched = [];
    for (let i = 0; i < ids.length; i += 250) {
      const chunk = ids.slice(i, i + 250);
      const rows = await request(`/marketing-companies?ids=${chunk.join(",")}&limit=${Math.min(250, chunk.length)}`);
      fetched.push(...rows);
    }
    return addRowsToSelection(fetched);
  };

  const loadSegments = () => request("/marketing-companies/segments").then((d) => setSegments(Array.isArray(d?.segments) ? d.segments : [])).catch(() => setSegments([]));
  const checkDuplicates = async () => { setDupBusy(true); try { setDupInfo(await request("/marketing-companies/duplicates")); } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setDupBusy(false); } };
  const dupIds = () => { const set = new Set(); (dupInfo ? [dupInfo.by_email, dupInfo.by_phone, dupInfo.by_company] : []).forEach((g) => (g || []).forEach((grp) => grp.ids.slice(1).forEach((id) => set.add(id)))); return set; };
  const applySegment = (seg) => { const f = seg.filters || {}; setQuery(f.q || ""); setCategoryFilter(f.category || ""); setStatusFilter(f.call_status || ""); setFunnelStageFilter(f.funnel_stage || ""); setSalesProgressFilter(f.sales_progress || ""); setDueFollowupsOnly(!!f.due_follow_up); setRequirementsOnly(!!f.requirements_only); setEmailOnly(!!f.has_email); setPhoneOnly(!!f.has_phone); setSortBy(f.sort || "company"); setPage(1); };
  const saveSegment = async () => {
    const name = (window.prompt("Name this segment (saved to your workspace):") || "").trim();
    if (!name) return;
    try { const d = await request("/marketing-companies/segments", { method: "POST", body: JSON.stringify({ name, filters: { q: query, category: categoryFilter, call_status: statusFilter, funnel_stage: funnelStageFilter, sales_progress: salesProgressFilter, due_follow_up: dueFollowupsOnly, requirements_only: requirementsOnly, has_email: emailOnly, has_phone: phoneOnly, sort: sortBy } }) }); setSegments(d.segments || []); onNotice({ type: "success", text: `Segment "${name}" saved.` }); }
    catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const deleteSegment = async (name) => { try { const d = await request(`/marketing-companies/segments/${encodeURIComponent(name)}`, { method: "DELETE" }); setSegments(d.segments || []); } catch (e) { onNotice({ type: "error", text: e.message }); } };
  const selectGroup = async (cat) => {
    try {
      if (contactSource === "contacts") {
        const params = savedContactParams();
        params.delete("intent");
        params.set("intent", cat);
        const found = await request(`/contacts${params.toString() ? `?${params.toString()}` : ""}`);
        const count = addRowsToSelection(filterSavedRows(found));
        onNotice({ type: "success", text: `Selected ${count} saved contact(s) in group "${cat}".` });
        return;
      }
      const params = filterParams();
      params.delete("category");
      params.set("category", cat);
      const result = await request(`/marketing-companies/ids?${params.toString()}`);
      const count = await addIdsToSelection(result.ids || []);
      onNotice({ type: "success", text: `Selected ${count} contacts in group "${cat}"${result.truncated ? " (capped at 5000 - narrow the filters)" : ""}.` });
    } catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const selectMatching = async () => {
    try {
      if (contactSource === "contacts") {
        const found = await request(`/contacts${savedContactParams().toString() ? `?${savedContactParams().toString()}` : ""}`);
        const count = addRowsToSelection(filterSavedRows(found));
        onNotice({ type: "success", text: `Selected ${count} matching saved contact(s).` });
        return;
      }
      const result = await request(`/marketing-companies/ids?${filterParams().toString()}`);
      const count = await addIdsToSelection(result.ids || []);
      onNotice({ type: "success", text: `Selected ${count} matching contact(s)${result.truncated ? " (capped at 5000)" : ""}.` });
    } catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const exportSelectedCsv = () => {
    if (!selectedRows.length) return onNotice({ type: "error", text: "Nothing selected." });
    const head = "company,contact_name,email,phone,category,call_status";
    const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const csv = [head, ...selectedRows.map((r) => [r.company, r.contact_name, r.email, r.phone, r.category, r.call_status].map(esc).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "selected_contacts.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  const startRowEdit = (row) => setRowEdit({
    id: row.id, company: row.company || "", contact_name: row.contact_name || "", email: row.email || "",
    phone: row.phone || "", category: row.category || "", segment: row.segment || "",
    call_status: row.call_status || "", requirements: row.requirements || "",
    follow_up_date: row.follow_up_date || "", next_action: row.next_action || "",
    funnel_stage: row.funnel_stage || "", sales_progress: row.sales_progress || "",
    deal_status: row.deal_status || "", deal_value: row.deal_value || 0,
    closing_date: row.closing_date || "", deal_remarks: row.deal_remarks || "",
  });
  const saveRowEdit = async () => {
    if (!rowEdit) return;
    setBusy(true);
    try {
      const isSaved = contactSource === "contacts";
      let body;
      if (isSaved) {
        body = JSON.stringify({ name: rowEdit.contact_name, phone: rowEdit.phone, intent: rowEdit.category, context: rowEdit.requirements });
      } else {
        const fields = { company: rowEdit.company, phone: rowEdit.phone, email: normalizeEmail(rowEdit.email), contact_name: rowEdit.contact_name, category: rowEdit.category, segment: rowEdit.segment, call_status: rowEdit.call_status, requirements: rowEdit.requirements, follow_up_date: rowEdit.follow_up_date, next_action: rowEdit.next_action, funnel_stage: rowEdit.funnel_stage, sales_progress: rowEdit.sales_progress, deal_status: rowEdit.deal_status, deal_value: Number(rowEdit.deal_value || 0), closing_date: rowEdit.closing_date, deal_remarks: rowEdit.deal_remarks };
        // Enumerated/date fields are only sent when the user actually picked a value.
        ["funnel_stage", "sales_progress", "deal_status", "follow_up_date", "closing_date"].forEach((k) => { if (!fields[k]) delete fields[k]; });
        body = JSON.stringify(fields);
      }
      const saved = await request(`${isSaved ? "/contacts" : "/marketing-companies"}/${rowEdit.id}`, { method: "PATCH", body });
      const updated = isSaved ? mapSavedContact(saved) : saved;
      setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      selCache.current.set(updated.id, updated);
      setRowEdit(null); setExpandRow(updated.id);
      onNotice({ type: "success", text: "Contact details updated." });
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setBusy(false); }
  };
  const loadSources = () => request("/marketing-companies/sources").then((d) => setSources(Array.isArray(d?.items) ? d.items : [])).catch(() => setSources([]));
  const loadImageTemplates = () => request("/media/image-templates")
    .then((d) => { const items = Array.isArray(d?.items) ? d.items : []; setImageTemplates(items); setAttachImage((prev) => prev || items[0]?.url || ""); })
    .catch(() => setImageTemplates([]));
  const loadFormLinks = async () => {
    try {
      const links = await request("/outreach-forms/links");
      setFormLinks(links);
      setFormLinksEdit({ feedback_url: links.feedback_url || "", review_url: links.review_url || "", meeting_url: links.meeting_url || "" });
    } catch { setFormLinks(null); }
  };
  const loadFormSubmissions = async () => {
    try { setFormSubmissions(await request("/outreach-forms/submissions?limit=50")); }
    catch { setFormSubmissions([]); }
  };
  const saveFormLinks = async () => {
    setFormsBusy(true);
    try {
      const links = await request("/outreach-forms/links", { method: "PUT", body: JSON.stringify(formLinksEdit) });
      setFormLinks(links);
      onNotice({ type: "success", text: "Customer form links saved." });
      await loadFormSubmissions();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setFormsBusy(false); }
  };
  const openFormLink = (url) => {
    if (/^https?:\/\//i.test(String(url || ""))) window.open(url, "_blank", "noopener");
    else onNotice({ type: "error", text: "Enter a valid http(s) form URL first." });
  };
  const uploadImageTemplate = async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    const token = sessionStorage.getItem("sales_token") || "";
    setBusy(true);
    try {
      const res = await fetch(`${API}/media/upload?kind=image_template`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd });
      if (!res.ok) { let m = "Image upload failed"; try { m = (await res.json()).detail || m; } catch {} throw new Error(m); }
      const data = await res.json();
      onNotice({ type: "success", text: `Poster uploaded to ${data.gcs_path}` });
      await loadImageTemplates();
      if (data.url) setAttachImage(data.url);
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setBusy(false); if (imgUploadRef.current) imgUploadRef.current.value = ""; }
  };
  useEffect(() => {
    const initialise = async () => {
      try {
        const result = await request("/marketing-companies/normalize-emails", { method: "POST" });
        if (result.normalized) onNotice({ type: "success", text: `${result.normalized} contact email(s) normalized. Syntax only; no verification status was changed.` });
      } catch { }
      await Promise.all([load(), loadActivity(), loadSources(), loadImageTemplates(), loadFormLinks(), loadFormSubmissions(), request("/contacts/stats").then((d) => setSavedTotal(d?.total ?? 0)).catch(() => setSavedTotal(0))]);
    };
    initialise();
  }, []);


  const importKalikaLibrary = async (quiet = false) => {
    setCBusy(true);
    try {
      const result = await request("/templates/import-kalika", { method: "POST" });
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []);
      if (!quiet) onNotice({ type: "success", text: `Kalika library ready: ${result.created} added, ${result.updated} refreshed (5 email + 19 WhatsApp).` });
    } catch (error) {
      if (!quiet) onNotice({ type: "error", text: error.message });
    } finally { setCBusy(false); }
  };

  useEffect(() => {
    request("/templates")
      .then(async (rows) => {
        const list = Array.isArray(rows) ? rows : [];
        setTemplates(list);
        const inLibrary = list.filter((t) => KALIKA_TEMPLATE_CATEGORIES.includes(t.category));
        const hasLibrary = inLibrary.filter((t) => t.channel === "email").length >= 5 && inLibrary.filter((t) => t.channel === "whatsapp").length >= 19;
        if (!hasLibrary) await importKalikaLibrary(true);
      })
      .catch(() => setTemplates([]));
  }, []);

  const debounced = query;
  useEffect(() => {
    const id = setTimeout(() => load(), 250);
    return () => clearTimeout(id);
  }, [debounced, categoryFilter, statusFilter, funnelStageFilter, salesProgressFilter, dueFollowupsOnly, requirementsOnly, emailOnly, phoneOnly, missingEmailOnly, missingPhoneOnly, limit, sortBy, page, contactSource, channelFilter]);

  useEffect(() => { if (mTab === "insights") loadOutreachAn(); }, [mTab]);

  const updateField = async (id, field, value) => {
    try {
      await request(`/marketing-companies/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ [field]: value }),
      });
      setRows((previous) => previous.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
      setEditing((previous) => ({ ...previous, [id]: { ...(previous[id] || {}), [field]: undefined } }));
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    }
  };

  const uploadFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      
      const response = await fetch("/api/marketing-companies/import", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sessionStorage.getItem("sales_token")}`,
        },
        body: formData,
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Upload failed");
      }
      
      const result = await response.json();
      onNotice({
        type: "success",
        text: `File uploaded successfully! Imported ${result.imported}, updated ${result.updated}, skipped ${result.skipped}.`,
      });
      await load();
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const runImport = async () => {
    setBusy(true);
    try {
      const result = await request("/marketing-companies/import", { method: "POST" });
      onNotice({
        type: "success",
        text: `Marketing import: ${result.imported} added, ${result.updated} updated, ${result.skipped} unchanged (${result.source}).`,
      });
      await load();
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  };

  const syncAllSources = async () => {
    setBusy(true);
    try {
      let imported = 0, updated = 0, done = 0, fail = 0;
      for (const f of sources.filter((x) => x.in_gcs)) {
        try {
          const r = await request(`/marketing-companies/sync?path=${encodeURIComponent(f.path)}`, { method: "POST" });
          imported += r.imported || 0; updated += r.updated || 0; done += 1;
        } catch { fail += 1; }
      }
      onNotice({ type: fail ? "error" : "success", text: `Synced ${done} file(s): ${imported} new, ${updated} updated${fail?`, ${fail} failed`:""}.` });
      load(); loadSources();
    } finally { setBusy(false); }
  };
  const syncOne = async (path) => {
    setBusy(true);
    try {
      const result = await request(`/marketing-companies/sync?path=${encodeURIComponent(path)}`, { method: "POST" });
      onNotice({ type: result.ok ? "success" : "error", text: result.ok ? `Synced ${path.split("/").pop()} (${result.imported} new, ${result.updated} updated).` : (result.detail || "Sync failed.") });
      load(); loadSources();
    } catch (error) { onNotice({ type: "error", text: error.message }); } finally { setBusy(false); }
  };
  const syncFromGCS = async () => {
    setBusy(true);
    try {
      const params = new URLSearchParams();
      if (syncPath.trim()) params.set("path", syncPath.trim());
      const suffix = params.toString() ? `?${params.toString()}` : "";
      const result = await request(`/marketing-companies/sync${suffix}`, { method: "POST" });
      onNotice({
        type: result.ok ? "success" : "error",
        text: `Synced ${result.sources?.length || 0} GCS file(s): ${result.imported} new, ${result.updated} refreshed, ${result.skipped} unchanged.${result.warnings?.length ? ` ${result.warnings.join("; ")}` : ""}`,
      });
      await load(); await loadActivity();
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  };

  const categories = stats ? Object.keys(stats.by_category || {}).sort() : [];
  const statuses = stats ? Object.keys(stats.by_call_status || {}).sort() : [];
  const funnelStages = ["awareness", "interest", "decision", "action"];
  const progressOptions = ["new", "video_sent", "catalog_sent", "requirements_requested", "rate_requested", "quote_sent", "material_sent"];
  const copyPhone = async (phone) => {
    try {
      await navigator.clipboard.writeText(phone);
      onNotice({ type: "success", text: "Phone number copied." });
    } catch {
      onNotice({ type: "error", text: "Clipboard unavailable  -  copy the number manually." });
    }
  };

  const openSend = (row) => {
    setSendTarget(row);
    setSendTemplateId("");
    setSendSubject("");
    setSendText("");
  };

  const applyTemplate = (id) => {
    setSendTemplateId(id);
    const template = templates.find((item) => String(item.id) === String(id));
    if (!template) return;
    setSendSubject(template.subject || "");
    setSendText(htmlToText(template.body));
  };

  const copySendText = async () => {
    try {
      await navigator.clipboard.writeText(sendText);
      onNotice({ type: "success", text: "Message copied." });
    } catch {
      onNotice({ type: "error", text: "Clipboard unavailable  -  copy the message manually." });
    }
  };

  const sendWhatsApp = () => {
    if (!sendTarget?.phone) return;
    window.open(whatsappHref(sendText, sendTarget.phone), "_blank", "noopener");
  };

  const sendEmail = () => {
    if (!sendTarget?.email) return;
    const subject = encodeURIComponent(sendSubject || `Kalika Enterprises  -  ${sendTarget.company}`);
    const body = encodeURIComponent(sendText || "");
    window.location.href = `mailto:${sendTarget.email}?subject=${subject}&body=${body}`;
  };

  const [campaigns, setCampaigns] = useState([]);
  const [tplMeta, setTplMeta] = useState({ channels: [], strategies: [], funnel_stages: [] });
  const [selTemplate, setSelTemplate] = useState(null);
  const [cName, setCName] = useState("Marketing campaign");
  const [cChannel, setCChannel] = useState("email");
  const [cStrategy, setCStrategy] = useState("cold_outreach");
  const [useAi, setUseAi] = useState(true);
  const [cLimit, setCLimit] = useState(50);
  const [cDetail, setCDetail] = useState(null);
  const [cBusy, setCBusy] = useState(false);
  const [senderOptions, setSenderOptions] = useState([]);
  const [senderKey, setSenderKey] = useState("");
  const loadOutreachAn = async () => { try { setOutreachAn(await request("/campaigns/analytics")); } catch {} };
  const loadSenders = async () => {
    try {
      const options = await request("/email/senders");
      const list = Array.isArray(options) ? options : [];
      setSenderOptions(list);
      setSenderKey((current) =>
        list.some((option) => option.key === current)
          ? current
          : (list.find((option) => option.is_default)?.key || ""),
      );
    } catch {
      setSenderOptions([]);
      setSenderKey("");
    }
  };
  const loadCampaigns = async () => {
    try {
      const [camps, m] = await Promise.all([request("/campaigns"), request("/templates/meta")]);
      setCampaigns(Array.isArray(camps) ? camps : []);
      setTplMeta(m || { channels: [], strategies: [], funnel_stages: [] });
    } catch { setCampaigns([]); }
  };
  useEffect(() => { loadCampaigns(); loadOutreachAn(); loadSenders(); }, []);
  useEffect(() => { loadSegments(); }, []);
  useEffect(() => { setPage(1); }, [query, categoryFilter, statusFilter, funnelStageFilter, salesProgressFilter, dueFollowupsOnly, requirementsOnly, emailOnly, phoneOnly, channelFilter, missingEmailOnly, missingPhoneOnly, limit, sortBy, contactSource]);
  const pickTemplate = (t) => { setSelTemplate(t); if (t) { setCChannel(t.channel || "email"); setCStrategy(t.strategy || "cold_outreach"); setComposeSubject(t.subject || ""); setComposeBody(t.body || ""); } else { setComposeSubject(""); setComposeBody(""); } };

  // Templates tab content (preview/edit/delete) folded in, minus the giant page heading
  const [previewTemplate, setPreviewTemplate] = useState(null);
  const [editTemplate, setEditTemplate] = useState(null);
  const [newTemplate, setNewTemplate] = useState(null);
  const [newContact, setNewContact] = useState(null);
  const [defaultVideos, setDefaultVideos] = useState([]);
  const [ga, setGa] = useState(null);
  const [gaBusy, setGaBusy] = useState(false);
  const tplUploadRef = React.useRef(null);
  const mediaUploadRef = React.useRef(null);
  const mediaKindRef = React.useRef("image");

  const loadDefaultVideos = async () => {
    try { setDefaultVideos(await request("/media/default-videos")); } catch { setDefaultVideos([]); }
  };
  const loadGa = async () => {
    try { setGa(await request("/analytics/google")); } catch (e) { setGa({ data_available: false, message: e.message, insights: [], stats: {} }); }
  };
  const gaSync = async (force = false) => {
    setGaBusy(true);
    try {
      const result = await request(`/analytics/google/sync${force ? "?force=true" : ""}`, { method: "POST" });
      setGa(result);
      if (result.status === "no_new_files") onNotice({ type: "success", text: result.message || "No new file detected." });
      else if (result.status === "processed") onNotice({ type: "success", text: `Processed ${result.new_files?.length || 0} new GA file(s) - insights updated.` });
      else onNotice({ type: "error", text: result.message || "GA sync failed." });
    } catch (error) { onNotice({ type: "error", text: error.message }); } finally { setGaBusy(false); }
  };
  useEffect(() => { loadDefaultVideos(); loadGa(); }, []);
  const pickDefaultVideo = (video) => {
    const url = video?.url || "";
    setSendText((prev) => {
      if (!url || (prev || "").includes(url)) return prev || "";
      return prev ? `${prev}\n\nWatch our manufacturing process: ${url}` : `Watch our manufacturing process: ${url}`;
    });
    onNotice({ type: "success", text: "Default video link added to the message." });
  };
  const deleteTemplate = async (id) => {
    if (!window.confirm("Delete this template?")) return;
    try { await request(`/templates/${id}`, { method: "DELETE" }); onNotice({ type: "success", text: "Template deleted" }); loadCampaigns(); }
    catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const updateTemplate = async (id, updates) => {
    try { await request(`/templates/${id}`, { method: "PATCH", body: JSON.stringify(updates) }); onNotice({ type: "success", text: "Template updated" }); setEditTemplate(null); loadCampaigns(); }
    catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const createTemplateFromForm = async (e) => {
    e.preventDefault();
    const form = newTemplate || {};
    if (!form.name?.trim() || !form.body?.trim()) return onNotice({ type: "error", text: "Template name and body are required." });
    setCBusy(true);
    try {
      const created = await request("/templates", {
        method: "POST",
        body: JSON.stringify({
          name: form.name.trim(), channel: form.channel || "email", strategy: form.strategy || "cold_outreach",
          funnel_stage: "awareness", subject: form.subject || "", body: form.body,
        }),
      });
      onNotice({ type: "success", text: `Template "${created.name}" created. Uploading it to Mail_templates on next sync keeps it in GCS.` });
      setNewTemplate(null); loadCampaigns();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };
  const uploadTemplateFile = async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    const token = sessionStorage.getItem("sales_token") || "";
    setCBusy(true);
    try {
      const res = await fetch(`${API}/templates/upload?channel=${encodeURIComponent((newTemplate?.channel || "email"))}`, {
        method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd,
      });
      if (!res.ok) { let m = "Template upload failed"; try { m = (await res.json()).detail || m; } catch {} throw new Error(m); }
      const data = await res.json();
      onNotice({ type: "success", text: `${data.message || "Template uploaded"}${data.gcs_path ? `  -  stored ${data.gcs_path}` : ""}` });
      setNewTemplate(null); loadCampaigns();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally {
      setCBusy(false); if (tplUploadRef.current) tplUploadRef.current.value = "";
    }
  };
  const uploadMedia = async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const kind = mediaKindRef.current || "image";
    const fd = new FormData(); fd.append("file", file);
    const token = sessionStorage.getItem("sales_token") || "";
    setBusy(true);
    try {
      const res = await fetch(`${API}/media/upload?kind=${encodeURIComponent(kind)}`, {
        method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd,
      });
      if (!res.ok) { let m = "Media upload failed"; try { m = (await res.json()).detail || m; } catch {} throw new Error(m); }
      const data = await res.json();
      setSendText((prev) => {
        const url = data.url || data.gcs_path || "";
        if (!url) return prev || "";
        return prev ? `${prev}\n${url}` : url;
      });
      onNotice({ type: "success", text: `Uploaded to ${data.gcs_path}` });
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally {
      setBusy(false); if (mediaUploadRef.current) mediaUploadRef.current.value = "";
    }
  };
  const resolveVars = (text, sample) => {
    const s = sample || {};
    const name = s.contact_name || s.name || s.company || "there";
    const company = s.company || "your organization";
    const mobile = s.phone || s.mobile || "";
    const email = s.email || "";
    const designation = s.designation || s.purchase_contact_role || s.role || "Team";
    const product = "Kalika Enterprises packaging";
    const map = {
      name, contact_name: name, contact: name, full_name: name, person: name,
      company, company_name: company, organisation: company, organization: company, org: company,
      email, mail: email, email_address: email,
      phone: mobile, mobile, mobile_number: mobile, phone_number: mobile,
      designation, role: designation, title: designation, position: designation,
      product_name: product, product,
    };
    return String(text || "").replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, key) => {
      const value = map[key] != null ? map[key] : map[key.toLowerCase()];
      return value != null && value !== "" ? String(value) : match;
    });
  };
  const waTemplates = (templates || []).filter((x) => (x.channel || "").toLowerCase() === "whatsapp");
  const waCategories = Array.from(new Set(waTemplates.map((x) => x.category || "General")));
  const importWhatsapp = async () => {
    setCBusy(true);
    try { const r = await request("/templates/import-whatsapp", { method: "POST" }); onNotice({ type: "success", text: `Imported ${r.imported} WhatsApp templates (${r.updated} updated, ${r.skipped} unchanged).` }); request("/templates").then((rows) => setTemplates(Array.isArray(rows) ? rows : [])).catch(() => {}); }
    catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };
  const uploadCatalog = async (ev) => {
    const file = ev.target.files?.[0]; if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    const token = sessionStorage.getItem("sales_token") || "";
    setBusy(true);
    try {
      const res = await fetch(`${API}/media/upload?kind=catalogue`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd });
      if (!res.ok) { let m = "Catalogue upload failed"; try { m = (await res.json()).detail || m; } catch {} throw new Error(m); }
      const data = await res.json(); setAttachCatalog(data.url || data.gcs_path || ""); onNotice({ type: "success", text: `Catalogue uploaded to ${data.gcs_path}` });
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setBusy(false); if (catalogUploadRef.current) catalogUploadRef.current.value = ""; }
  };
  const addContactManually = async (e) => {
    e.preventDefault();
    const form = newContact || {};
    if (!form.company?.trim()) return onNotice({ type: "error", text: "Company is required." });
    setBusy(true);
    try {
      await request("/marketing-companies", {
        method: "POST",
        body: JSON.stringify({
          company: form.company.trim(), contact_name: form.contact_name || "", phone: form.phone || "", email: form.email || "",
          category: form.category || "", call_status: form.call_status || "", requirements: form.requirements || "",
          follow_up_date: form.follow_up_date || "", next_action: form.next_action || "",
        }),
      });
      onNotice({ type: "success", text: "Contact added manually." });
      setNewContact(null); load(); loadActivity();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setBusy(false); }
  };
  const runTaskPreset = async (type) => {
    if (!selTemplate) return onNotice({ type: "error", text: "Select a template first." });
    if (!selectedRows.length) return onNotice({ type: "error", text: "Select contacts (checkbox) first, or the table filters will be used." });
    const presets = {
      bulk: { name: "Bulk marketing", strategy: "cold_outreach" },
      followup: { name: "Follow-up", strategy: "follow_up" },
      catalog: { name: "Product catalog", strategy: "catalog" },
      video: { name: "Manufacturing video", strategy: "manufacturing_video" },
    };
    const p = presets[type] || presets.bulk;
    setCName(p.name); setCStrategy(p.strategy);
    await createCampaign(selectedRows);
  };
  const syncTemplates = async () => {
    setCBusy(true);
    try { const r = await request("/templates/sync-gcs", { method: "POST" }); onNotice({ type: "success", text: r.message || `Synced ${r.synced} templates` }); await loadCampaigns(); }
    catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };

  const fillSendArea = (row) => {
    const t = templates.find((x) => x.channel === "email") || templates[0];
    if (t) {
      pickTemplate(t);
      setSendTemplateId(String(t.id));
      setSendSubject(t.subject || "");
      setSendText(t.body ? htmlToText(t.body) : "");
    }
    setActiveRow(row);
    setSendTarget(row);
  };

  const createCampaign = async (targetRows, autoSend = false) => {
    if (!selTemplate) return onNotice({ type: "error", text: "Select a template first." });
    const targetCount = (targetRows || []).length;
    setCBusy(true);
    try {
      const detail = await request("/campaigns", {
        method: "POST",
        body: JSON.stringify({
          name: cName, channel: cChannel, strategy: cStrategy,
          template_id: selTemplate.id, use_ai: useAi, auto_send: !!autoSend, image_url: attachImage || "", video_url: attachVideo || "", catalog_url: attachCatalog || "", subject_override: composeSubject || null, body_override: composeBody || null,
          ...(cChannel === "email" && senderKey ? { sender_key: senderKey } : {}),
          filter: {
            limit: targetCount || Number(cLimit) || 50,
            contact_type: contactSource,
            q: query,
            ...(contactSource === "contacts" ? { intent: categoryFilter, source: statusFilter } : { category: categoryFilter, call_status: statusFilter, funnel_stage: funnelStageFilter }),
            contact_ids: (targetRows || []).map((r) => r.id),
          },
        }),
      });
      setCDetail(detail);
      onNotice({ type: "success", text: autoSend ? `Sending ${detail.total} message(s) - ${detail.sent_count || 0} accepted.` : `Generated ${detail.total} messages for review.` });
      loadCampaigns(); loadOutreachAn();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };
  const createSelectedCampaign = async () => {
    if (!selTemplate) return onNotice({ type: "error", text: "Select a template first." });
    if (!selectedRows.length) return onNotice({ type: "error", text: "Tick at least one contact checkbox, or use Select for a single contact." });
    await createCampaign(selectedRows);
  };
  const openCampaign = async (id) => { try { setCDetail(await request(`/campaigns/${id}`)); } catch (e) { onNotice({ type: "error", text: e.message }); } };

  useEffect(() => {
    if (!cDetail) return undefined;
    const id = setInterval(() => openCampaign(cDetail.id), 12000);
    return () => clearInterval(id);
  }, [cDetail?.id, cDetail?.status, cDetail?.sent_count, cDetail?.opened_count]);
  const approveCampaign = async () => {
    if (!cDetail) return; setCBusy(true);
    try { setCDetail(await request(`/campaigns/${cDetail.id}/approve`, { method: "POST" })); onNotice({ type: "success", text: "Approved  -  ready to send." }); }
    catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };
  const senderQuery = senderKey ? `?sender_key=${encodeURIComponent(senderKey)}` : "";
  const sendCampaign = async () => {
    if (!cDetail || cDetail.status !== "approved") return;
    if (!window.confirm(`Send ${cDetail.total} approved messages in ${cDetail.name}?`)) return;
    setCBusy(true);
    try {
      const result = await request(`/campaigns/${cDetail.id}/send${senderQuery}`, { method: "POST" });
      onNotice({ type: "success", text: `Sent ${result.sent}, failed ${result.failed}, queued ${result.skipped}.` });
      setCDetail(await request(`/campaigns/${cDetail.id}`)); loadCampaigns();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };
  const progressPct = cDetail && cDetail.total ? Math.round(((cDetail.sent_count + cDetail.failed_count) / cDetail.total) * 100) : 0;
  const openRate = cDetail && cDetail.sent_count ? Math.round(((cDetail.opened_count || 0) / cDetail.sent_count) * 100) : 0;
  const clickRate = cDetail && cDetail.sent_count ? Math.round(((cDetail.clicked_count || 0) / cDetail.sent_count) * 100) : 0;
  const [selectedIds, setSelectedIds] = useState(() => new Set(handoff.ids));
  const visibleRows = channelFilter === "all" ? rows : filterByChannel(rows, channelFilter);
  const allVisibleSelected = visibleRows.length > 0 && visibleRows.every((r) => selectedIds.has(r.id));
  const toggleSelectAll = (check) => setSelectedIds((prev) => {
    const next = new Set(prev);
    const wantAll = check === undefined ? !visibleRows.every((r) => next.has(r.id)) : check;
    visibleRows.forEach((r) => {
      if (wantAll) { next.add(r.id); selCache.current.set(r.id, r); }
      else next.delete(r.id);
    });
    return next;
  });
  const selectPage = () => toggleSelectAll(true);
  const clearSelection = () => { setSelectedIds(new Set()); selCache.current.clear(); };
  const switchContactSource = (source) => {
    if (source === contactSource) return;
    clearSelection();
    setContactSource(source);
    setPage(1);
    setTotalFiltered(null);
    setRowEdit(null);
    setExpandRow(null);
    setCategoryFilter("");
    setStatusFilter("");
    setQuery("");
    setEmailOnly(false);
    setPhoneOnly(false);
    setMissingEmailOnly(false);
    setMissingPhoneOnly(false);
    setRequirementsOnly(false);
    setChannelFilter("all");
    setFunnelStageFilter("");
    setSalesProgressFilter("");
    setDueFollowupsOnly(false);
  };
  const normalizeEmails = async () => {
    setBusy(true);
    try {
      const result = await request("/marketing-companies/normalize-emails", { method: "POST" });
      await load();
      onNotice({ type: "success", text: result.normalized ? `${result.normalized} email(s) normalized. Syntax only; no verification status changed.` : "All contact emails are already normalized." });
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setBusy(false); }
  };
  const [activeRow, setActiveRow] = useState(null);
  const toggleSelect = (id, row) => setSelectedIds((prev) => {
    const next = new Set(prev);
    if (next.has(id)) { next.delete(id); selCache.current.delete(id); }
    else { next.add(id); if (row) selCache.current.set(id, row); }
    return next;
  });
  const selectedRows = Array.from(selectedIds).map((id) => rows.find((r) => r.id === id) || selCache.current.get(id)).filter(Boolean);
  const selectedEmail = selectedRows.filter((r) => validEmail(r.email)).length;
  const selectedPhone = selectedRows.filter((r) => validPhone(r.phone)).length;
  const selectedForChannel = cChannel === "email"
    ? selectedEmail
    : cChannel === "whatsapp"
      ? selectedPhone
      : selectedRows.filter((r) => validEmail(r.email) || validPhone(r.phone)).length;
  const selectRowForSend = (row) => fillSendArea(row);

  useEffect(() => {
    if (!["preview", "channel", "review"].includes(sendStep) || !selTemplate) {
      setPersonalization(null);
      return undefined;
    }
    const channel = ["both", "phone"].includes(cChannel) ? "email" : cChannel;
    const sample = filterByChannel(rows, channel).slice(0, 1);
    const ids = selectedRows.length ? selectedRows.map((row) => row.id) : sample.map((row) => row.id);
    if (!ids.length) {
      setPersonalization(null);
      return undefined;
    }
    const timer = setTimeout(async () => {
      setPersonalizationBusy(true);
      try {
        const result = await request("/templates/personalize-preview", {
          method: "POST",
          body: JSON.stringify({
            template_id: selTemplate.id,
            channel,
            contact_type: contactSource,
            contact_ids: ids,
            subject_override: composeSubject || "",
            body_override: composeBody || "",
            limit: Math.min(200, ids.length),
          }),
        });
        setPersonalization(result);
      } catch {
        setPersonalization(null);
      } finally { setPersonalizationBusy(false); }
    }, 350);
    return () => clearTimeout(timer);
  }, [sendStep, selTemplate?.id, cChannel, selectedIds, composeSubject, composeBody, rows.length, contactSource]);


  // mobile long-press multi-select (movement threshold keeps normal scrolling intact)
  const pressStart = (row, ev) => {
    const p = ev.touches?.[0] || { clientX: 0, clientY: 0 };
    pressRef.current = { x: p.clientX, y: p.clientY, moved: false, timer: setTimeout(() => {
      if (!pressRef.current.moved) { setMultiSelect(true); if (!selectedIds.has(row.id)) toggleSelect(row.id, row); }
    }, 450) };
  };
  const pressMove = (ev) => {
    const p = ev.touches?.[0]; if (!p || !pressRef.current.timer) return;
    if (Math.abs(p.clientY - pressRef.current.y) > 10 || Math.abs(p.clientX - pressRef.current.x) > 10) {
      pressRef.current.moved = true; clearTimeout(pressRef.current.timer); pressRef.current.timer = null;
    }
  };
  const pressEnd = () => { if (pressRef.current.timer) { clearTimeout(pressRef.current.timer); pressRef.current.timer = null; } };

  const goToStep = (step) => {
    if ((step === "preview" || step === "contacts" || step === "channel" || step === "review") && !selTemplate) {
      return onNotice({ type: "error", text: "Choose a template first." });
    }
    if ((step === "channel" || step === "review") && !selectedRows.length) {
      return onNotice({ type: "error", text: "Select at least one contact first." });
    }
    setSendStep(step);
  };
  const continueToConfig = () => goToStep("channel");
  const chooseChannel = (channel) => {
    setCChannel(channel);
    if (selTemplate && (channel === "whatsapp" || channel === "both") && looksHtml(selTemplate.body || "")) {
      onNotice({ type: "error", text: "This template contains HTML. Pick a WhatsApp text template or convert it in Preview." });
    }
  };
  const retryCampaign = async () => {
    if (!cDetail) return; setRetrying(true);
    try {
      const result = await request(`/campaigns/${cDetail.id}/retry${senderQuery}`, { method: "POST" });
      onNotice({ type: "success", text: `Retried: ${result.sent} sent, ${result.failed} failed.` });
      setCDetail(await request(`/campaigns/${cDetail.id}`)); loadCampaigns();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setRetrying(false); }
  };
  const effectiveBody = (composeBody && composeBody.trim()) ? composeBody : (selTemplate?.body || "");
  const waBodyHtml = (cChannel === "whatsapp" || cChannel === "both") && looksHtml(effectiveBody);
  const saveWaVersion = async () => {
    const name = (window.prompt("Save as WhatsApp template - name:") || "").trim();
    if (!name) return;
    const plain = htmlToText(effectiveBody);
    try {
      await request("/templates", { method: "POST", body: JSON.stringify({ name, channel: "whatsapp", strategy: cStrategy, funnel_stage: "awareness", subject: "", body: plain }) });
      setComposeBody(plain);
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []);
      onNotice({ type: "success", text: `Saved WhatsApp template "${name}" and converted this message to plain text.` });
    } catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const savePickerTpl = async (tt) => {
    const channel = tplEdit.channel || tt.channel || "email";
    if ((channel === "whatsapp" || channel === "wechat") && looksHtml(tplEdit.body)) {
      return onNotice({ type: "error", text: "WhatsApp/WeChat templates must be plain text - remove the HTML tags first." });
    }
    try {
      await request(`/templates/${tt.id}`, { method: "PATCH", body: JSON.stringify({ subject: tplEdit.subject, body: tplEdit.body, channel }) });
      onNotice({ type: "success", text: "Template saved." });
      setEditTplId(null);
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []);
    } catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const saveStudioTemplate = async () => {
    if (!studioEdit) return;
    const channel = studioEdit.channel || "email";
    if (!String(studioEdit.name || "").trim()) return onNotice({ type: "error", text: "Template name is required." });
    if ((channel === "whatsapp" || channel === "wechat") && looksHtml(studioEdit.body)) {
      return onNotice({ type: "error", text: "WhatsApp/WeChat templates must stay plain text." });
    }
    try {
      await request(`/templates/${studioEdit.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: studioEdit.name, channel, category: studioEdit.category || "",
          subject: studioEdit.subject || "", body: studioEdit.body || "",
        }),
      });
      onNotice({ type: "success", text: "Template saved." });
      setStudioEdit(null);
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  const duplicateTemplate = async (tt) => {
    try {
      const created = await request("/templates", {
        method: "POST",
        body: JSON.stringify({
          name: `${tt.name} (copy)`.slice(0, 128), channel: tt.channel || "email",
          strategy: tt.strategy || "cold_outreach", funnel_stage: tt.funnel_stage || "awareness",
          subject: tt.subject || "", body: tt.body || "", category: tt.category || "",
        }),
      });
      onNotice({ type: "success", text: `Duplicated as "${created.name}".` });
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  const selectStudioTemplate = (tt) => {
    pickTemplate(tt);
    setShowTplPicker(false);
  };

  // ----- Manual template creation / Send handoff (additive to the library) -----
  const openNewTemplate = () => setNewTpl({
    name: "", category: "Other", channel: studioChannel === "whatsapp" ? "whatsapp" : "email",
    subject: "", body: "",
  });
  const insertIntoNewTemplate = (text) => setNewTpl((form) => form ? { ...form, body: `${form.body || ""}${text}` } : form);
  const insertIntoStudioEdit = (text) => setStudioEdit((form) => form ? { ...form, body: `${form.body || ""}${text}` } : form);
  const saveNewTemplate = async (event) => {
    event?.preventDefault?.();
    const form = newTpl || {};
    const name = String(form.name || "").trim();
    const body = String(form.body || "");
    if (!name) return onNotice({ type: "error", text: "Template name is required." });
    if (!body.trim()) return onNotice({ type: "error", text: "Message content is required." });
    if (form.channel === "whatsapp" && looksHtml(body)) return onNotice({ type: "error", text: "WhatsApp templates must stay plain text (variables and emojis are supported)." });
    setNewTplBusy(true);
    try {
      await request("/templates", {
        method: "POST",
        body: JSON.stringify({
          name, channel: form.channel, category: form.category || "Other",
          strategy: "cold_outreach", funnel_stage: "awareness",
          subject: form.channel === "email" ? (String(form.subject || "").trim() || name) : "",
          body,
        }),
      });
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []); // newly created template appears immediately
      setNewTpl(null);
      onNotice({ type: "success", text: `Template "${name}" saved to the library.` });
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setNewTplBusy(false); }
  };
  const deleteStudioTemplate = async (tt) => {
    if (!window.confirm(`Delete user-created template "${tt.name}"? This cannot be undone.`)) return;
    try {
      await request(`/templates/${tt.id}`, { method: "DELETE" });
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []);
      if (selTemplate?.id === tt.id) setSelTemplate(null);
      onNotice({ type: "success", text: `Deleted "${tt.name}".` });
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  const sendTemplateToAutomation = (tt) => {
    // Navigation + preparation ONLY. No message is sent here.
    setWaHandoff({
      template: { id: tt.id, name: tt.name, body: tt.body, category: tt.category, channel: tt.channel },
      at: Date.now(),
    });
    setMTab("whatsapp");
    onNotice({ type: "success", text: `"${tt.name}" loaded in WhatsApp Automation - review and confirm before sending.` });
  };

  const sendNow = async () => {
    if (!selTemplate) return onNotice({ type: "error", text: "Select a template first." });
    if (!selectedRows.length) return onNotice({ type: "error", text: "No recipients selected." });
    if (waBodyHtml) return onNotice({ type: "error", text: "WhatsApp cannot send HTML - pick a WhatsApp template or convert the message to plain text." });
    if (cChannel === "email" && selectedEmail === 0) return onNotice({ type: "error", text: "No selected contact has a valid email." });
    if (cChannel === "whatsapp" && selectedPhone === 0) return onNotice({ type: "error", text: "No selected contact has a valid mobile number." });
    if (cChannel === "email" && !String(composeSubject || selTemplate.subject || "").trim()) return onNotice({ type: "error", text: "Add a subject before sending email." });
    if (sendingRef.current) return onNotice({ type: "error", text: "A send is already in progress." });
    const missingCount = personalization?.recipients_with_missing || 0;
    const missingNote = missingCount
      ? `\n\nPersonalization check: ${missingCount} of ${personalization?.total || selectedRows.length} recipient(s) are missing some auto-filled values (${Object.keys(personalization?.missing_fields || {}).slice(0, 5).join(", ")}). Safe fallbacks will be used.`
      : "\n\nPersonalization check: all recipients have contact/order values.";
    const ok = window.confirm(`Send to ${selectedForChannel || selectedRows.length} recipient(s) via ${cChannel}? This cannot be undone.${missingNote}`);
    if (!ok) return;
    sendingRef.current = true;
    setSendStep("progress");
    try {
      if (cChannel === "both") await sendBoth(true);
      else await createCampaign(selectedRows, true);
    } finally { sendingRef.current = false; }
  };
  const scheduleReview = async () => {
    if (!selTemplate || !selectedRows.length) return onNotice({ type: "error", text: "Select a template and contacts first." });
    if (waBodyHtml) return onNotice({ type: "error", text: "WhatsApp cannot send HTML - pick a WhatsApp template or convert the message to plain text." });
    setSendStep("progress");
    if (cChannel === "both") await sendBoth(false); else await createCampaign(selectedRows, false);
  };
  const sumWith = (key) => stats ? (stats[key] || 0) : 0;
  const totalCompanies = stats?.total || 0;

  const curatedFor = (ch) => ch === "whatsapp" || ch === "both" ? CURATED_MESSAGES : [];
  const tplFor = (ch) => (templates || []).filter((t) => { const tc = (t.channel || "email").toLowerCase(); return ch === "both" ? (tc === "email" || tc === "whatsapp") : tc === ch; });
  const visibleTemplates = tplFor(cChannel);
  const studioChannel = cChannel === "whatsapp" ? "whatsapp" : "email";
  const studioTemplates = (templates || []).filter((tt) => {
    if ((tt.channel || "email").toLowerCase() !== studioChannel) return false;
    if (tsCategory && (tt.category || "") !== tsCategory) return false;
    const needle = tsQuery.trim().toLowerCase();
    if (!needle) return true;
    return [tt.name, tt.subject, tt.body, tt.category].some((value) => String(value || "").toLowerCase().includes(needle));
  });
  const studioCategoryCounts = (templates || []).reduce((acc, tt) => {
    if ((tt.channel || "email").toLowerCase() !== studioChannel) return acc;
    const key = tt.category || "General";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const previewById = new Map(((personalization && personalization.previews) || []).map((item) => [item.contact_id, item]));
  const previewSourceRows = selectedRows.length ? selectedRows : filterByChannel(rows, cChannel).slice(0, 1);
  const setStudioChannel = (channel) => {
    setCChannel(channel);
    setTsCategory("");
    if ((selTemplate?.channel || "email") !== channel) {
      setSelTemplate(null);
      setComposeSubject("");
      setComposeBody("");
    }
  };
  const fillMsg = (raw, row) => resolveVars(String(raw || "").replaceAll("{name}", row?.contact_name || row?.company || "there").replaceAll("{company}", row?.company || "your business").replaceAll("{email}", row?.email || "").replaceAll("{phone}", row?.phone || "").replaceAll("{video}", DIWALI_REEL), row);
  const quickWaText = (row) => {
    const src = composeBody && composeBody.trim() ? composeBody : (selTemplate && !looksHtml(selTemplate.body) ? selTemplate.body : null);
    if (!src || looksHtml(src)) return null; // never auto-convert HTML for WhatsApp
    return fillMsg(src, row) + (attachImage ? `\n\nPoster: ${attachImage}` : "") + (attachVideo ? `\n\nVideo: ${attachVideo}` : "") + (attachCatalog ? `\n\nCatalogue: ${attachCatalog}` : "");
  };
  const quickEmailText = (row) => {
    const src = composeBody && composeBody.trim() ? composeBody : (selTemplate ? selTemplate.body : "Hi from Kalika Enterprises");
    return fillMsg(src, row);
  };
  const copyText = async (value) => { try { await navigator.clipboard.writeText(value || ""); onNotice({ type: "success", text: "Copied." }); } catch { onNotice({ type: "error", text: "Copy failed." }); } };
  const bucketStatus = (list) => { const b = { Reached: 0, Pending: 0, Invalid: 0, Other: 0 }; (list||[]).forEach((r) => { const s = String(r.call_status||"").toLowerCase(); if (/answer|done|sent|reach|connect|interested|converted|positive/.test(s)) b.Reached++; else if (!s || /pending|follow|later|call|new|na|n\/a/.test(s)) b.Pending++; else if (/invalid|wrong|bounce|dnd|closed|no\b/.test(s)) b.Invalid++; else b.Other++; }); return b; };
  const statusBuckets = bucketStatus(rows);
  const topDomains = Object.entries(stats?.by_domain || {}).slice(0, 5);
  const maxDomain = Math.max(1, ...topDomains.map(([, n]) => n));
  const bar = (value, max) => <span className="mini-bar"><i style={{ width: `${Math.max(4, Math.round((value / (max || 1)) * 100))}%` }} /></span>;
  const sendBoth = async (autoSend = false) => {
    if (!selTemplate || selTemplate._curated) return onNotice({ type: "error", text: "Select a saved template for bulk send." });
    if (!selectedRows.length) return onNotice({ type: "error", text: "Select contacts." });
    const byCh = [["email", selectedRows.filter((r)=>validEmail(r.email))],["whatsapp", selectedRows.filter((r)=>validPhone(r.phone))]].filter(([,l])=>l.length);
    if (!byCh.length) return onNotice({ type: "error", text: "Selected contacts have no valid email/phone." });
    setCBusy(true);
    try {
      const details = [];
      for (const [channel, list] of byCh) details.push(await request("/campaigns", { method: "POST", body: JSON.stringify({ name: `${cName} (${channel})`, channel, strategy: cStrategy, template_id: selTemplate.id, use_ai: useAi, auto_send: !!autoSend, image_url: attachImage || "", video_url: attachVideo || "", catalog_url: attachCatalog || "", subject_override: composeSubject || null, body_override: composeBody || null, ...(channel === "email" && senderKey ? { sender_key: senderKey } : {}), filter: { limit: list.length, contact_type: contactSource, contact_ids: list.map((r)=>r.id), q: query, ...(contactSource === "contacts" ? { intent: categoryFilter, source: statusFilter } : { category: categoryFilter, call_status: statusFilter, funnel_stage: funnelStageFilter }) } }) }));
      if (details[0]) setCDetail(details[0]);
      const summary = details.map((d, i) => `${d.total} ${byCh[i][0]}`).join(" + ");
      onNotice({ type: "success", text: autoSend ? `Sending ${summary}: ${details.reduce((n, d) => n + (d.sent_count || 0), 0)} accepted so far.` : `Queued ${summary} for review.` });
      loadCampaigns(); loadOutreachAn();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };

  const dupSet = dupInfo ? dupIds() : null;
  const pageCount = totalFiltered != null ? Math.max(1, Math.ceil(totalFiltered / limit)) : null;
  const senderPicker = (
    <label className="sender-picker" style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--muted)" }}>
      Sending from
      {senderOptions.length ? (
        <select value={senderKey} onChange={(event) => setSenderKey(event.target.value)} aria-label="Sending email account">
          {senderOptions.map((option) => (
            <option key={option.key} value={option.key}>{option.label} - {option.email_address}</option>
          ))}
        </select>
      ) : <small className="muted">No configured email sender</small>}
    </label>
  );

  return (
    <div className="content outreach-compact">
      <div className="page-heading"><div><div className="section-kicker">OUTREACH / TEMPLATES / MARKETING</div><h2>Outreach &amp; marketing</h2><p className="muted">Channel-first send, curated templates, insights, videos, signals and events.</p></div>
        <div className="button-row">            <button className="secondary-button" onClick={() => { load(); loadActivity(); loadCampaigns(); loadOutreachAn(); }}><RefreshCw size={16}/> Refresh</button>{contactSource === "marketing_companies" && <button className="secondary-button" onClick={syncFromGCS} disabled={busy}><Database size={16}/>{busy?"Syncing...":"Sync"}</button>}</div></div>
      <div className="outreach-tabs" role="tablist">{[["dashboard","Dashboard"],["send","Send & templates"],["whatsapp","WhatsApp automation"],["insights","Insights & stats"],["forms","Forms & feedback"],["library","Videos & ERP"],["signals","Signal desk"],["events","Events"]].map(([id,label])=>(<button key={id} role="tab" aria-selected={mTab===id} className={`secondary-button ${mTab===id?"primary-button":""}`} onClick={()=>setMTab(id)}>{label}</button>))}</div>
      {mTab==="insights" && outreachAn && (() => { const oa=outreachAn; const t=oa.totals||{}; const maxDay=Math.max(1,...(oa.daily||[]).map(d=>Math.max(d.email_sent||0,d.whatsapp_sent||0,d.failed||0,1))); const mxC=Math.max(1,...(oa.by_campaign||[]).map(c=>Math.max(c.sent||0,1))); const mxG=Math.max(1,...(oa.by_group||[]).map(g=>Math.max((g.sent||0)+(g.failed||0),1))); const bar=(v,mx,c)=> <span className="mini-bar"><i style={{width:`${Math.max(3,Math.round(((v||0)/(mx||1))*100))}%`,background:c||undefined}} /></span>; return (
      <section className="panel studio-panel"><div className="panel-heading"><div><div className="section-kicker">OUTREACH ANALYTICS (REAL)</div><h3>Progress dashboard</h3></div><div className="button-row"><span className="muted">{oa.note}</span><button className="secondary-button" onClick={loadOutreachAn}><RefreshCw size={14}/> Refresh</button></div></div>
        <div className="marketing-stat-grid">
          <div className="marketing-stat"><small>Emails sent</small><b>{t.email_sent||0}</b></div>
          <div className="marketing-stat"><small>WhatsApp sent</small><b>{t.whatsapp_sent||0}</b></div>
          <div className="marketing-stat"><small>Accepted</small><b>{t.sent||0}</b></div>
          <div className="marketing-stat"><small>Opened</small><b>{t.opened||0}</b></div>
          <div className="marketing-stat"><small>Pending</small><b>{t.pending||0}</b></div>
          <div className="marketing-stat"><small>Failed</small><b>{t.failed||0}</b></div>
          <div className="marketing-stat"><small>Campaigns</small><b>{t.campaigns||0}</b></div>
        </div>
        <div className="mini-charts">
          <div><b>Daily activity (last {oa.days||14} days)</b>{(oa.daily||[]).length ? (oa.daily||[]).map(d=>(
            <div key={d.day} className="mini-chart-row"><span>{d.day.slice(5)}</span>{bar(d.email_sent,maxDay,'#3b82f6')}<small>E {d.email_sent||0}</small>{bar(d.whatsapp_sent,maxDay,'#22c55e')}<small>W {d.whatsapp_sent||0}</small>{bar(d.failed,maxDay,'#ef4444')}<small>F {d.failed||0}</small></div>
          )) : <small className="muted">No campaign activity yet.</small>}</div>
          <div><b>Campaign-wise</b>{(oa.by_campaign||[]).length ? (oa.by_campaign||[]).map(c=>(
            <div key={c.id} className="mini-chart-row"><span title={c.name}>{(c.channel||"e")[0].toUpperCase()} {String(c.name).slice(0,14)}</span>{bar(c.sent,mxC,'#22c55e')}<small>{c.sent}/{c.total} ok</small>{bar(c.failed,mxC,'#ef4444')}<small>{c.failed} fail</small></div>
          )) : <small className="muted">No campaigns.</small>}</div>
        </div>
        {(oa.by_group||[]).length > 0 && <div className="mini-charts" style={{marginTop:8}}><div><b>Contact group-wise progress</b>{(oa.by_group||[]).map(g=>(
          <div key={g.group} className="mini-chart-row"><span title={g.group}>{String(g.group).slice(0,18)}</span>{bar(g.sent,mxG,'#22c55e')}<small>{g.sent} sent</small>{bar(g.failed,mxG,'#ef4444')}<small>{g.failed} fail</small></div>
        ))}</div><div /></div>}
      </section>); })()}
      {mTab==="dashboard" && <OutreachDashboard goSend={() => setMTab("send")} />}
      {mTab==="whatsapp" && <OutreachWhatsApp onNotice={onNotice} handoff={waHandoff} />}
      {mTab==="insights" && <><section className="panel studio-panel"><div className="panel-heading"><div><div className="section-kicker">MARKETING HIGH-LEVEL</div><h3>Exact details for sending</h3></div><span className="muted">{fmtNum(totalCompanies)} companies - {fmtNum(sumWith("with_email"))} with email - {fmtNum(sumWith("with_phone"))} with phone</span></div>
        <div className="marketing-stat-grid">{stats ? [["Companies",stats.total,null],["Name + email",sumWith("with_email"),totalCompanies?Math.round(sumWith("with_email")/totalCompanies*100):0],["Phone",sumWith("with_phone"),totalCompanies?Math.round(sumWith("with_phone")/totalCompanies*100):0],["Templates",templates.length,null],["Follow-ups due",sumWith("follow_up_due"),null],["With requirements",sumWith("with_requirements"),totalCompanies?Math.round(sumWith("with_requirements")/totalCompanies*100):0]].map(([label,value,pct])=>(<div className="marketing-stat" key={label}><small>{label}</small><b>{fmtNum(value)}</b>{pct != null && <span>{pct}%</span>}</div>)) : <div className="marketing-stat"><small>Templates</small><b>{templates.length}</b></div>}</div>
        <div className="mini-charts"><div><b>Top domains</b>{topDomains.length?topDomains.map(([label,count])=>(<div key={label} className="mini-chart-row"><span>{label}</span>{bar(count,maxDomain)}<strong>{fmtNum(count)}</strong></div>)):<small className="muted">No domains.</small>}</div><div><b>Call status</b>{Object.entries(statusBuckets).map(([label,count])=>(<div key={label} className="mini-chart-row"><span>{label}</span>{bar(count,Math.max(1,...Object.values(statusBuckets)))}<strong>{fmtNum(count)}</strong></div>))}</div></div>
        <details className="marketing-breakdown"><summary>Domains / call status / categories</summary><div className="marketing-breakdown-grid"><div><b>Domains</b>{Object.entries(stats?.by_domain||{}).slice(0,12).map(([l,c])=><span key={l}>{l}<strong>{c}</strong></span>)}</div><div><b>Call status</b>{Object.entries(stats?.by_call_status||{}).map(([l,c])=><span key={l}>{l}<strong>{c}</strong></span>)}</div><div><b>Categories</b>{Object.entries(stats?.by_category||{}).slice(0,12).map(([l,c])=><span key={l}>{l}<strong>{c}</strong></span>)}</div></div></details></section>
      <section className="panel studio-panel"><div className="panel-heading"><div><div className="section-kicker">GOOGLE ANALYTICS SYNC</div><h3>Insights &amp; stats (city/country &amp; more)</h3></div><div className="button-row"><button className="secondary-button" onClick={loadGa} title="Reload cached insights"><RefreshCw size={14}/> Reload</button><button className="primary-button" onClick={()=>gaSync(false)} disabled={gaBusy}><Database size={14}/> {gaBusy?"Processing...":"GA Sync"}</button><button className="icon-button" title="Force reprocess all exports" onClick={()=>gaSync(true)} disabled={gaBusy}><RefreshCw size={14}/></button></div></div>
        {ga ? (<>
          <p className="muted">{ga.status === "no_new_files" ? (ga.message||"No new file detected.") : ga.data_available ? `${(ga.files||[]).length} file(s) - ${(ga.rows||0).toLocaleString()} rows - processed ${String(ga.synced_at||"").slice(0,10)}${ga.from_cache?" (cached)":""}` : (ga.message||"No analytics export processed yet - press GA Sync.")}</p>
          {(ga.range?.from) && <div className="outreach-chip-row"><span className="outreach-chip">Period: {ga.range.from} to {ga.range.to}</span>{ga.metric && <span className="outreach-chip">Weight: {ga.metric}</span>}</div>}
          <div className="marketing-stat-grid">{Object.entries(ga.stats||{}).slice(0,8).map(([k,v])=><div className="marketing-stat" key={k}><small>{k}</small><b>{typeof v === "number" ? v.toLocaleString() : String(v)}</b></div>)}</div>
          {Object.keys(ga.groups||{}).length ? <div className="mini-charts">{Object.entries(ga.groups).slice(0,6).map(([g,items]) => { const max = items?.[0]?.value || 1; return (<div key={g}><b>{g}</b>{items.slice(0,6).map((x) => (<div key={x.label} className="mini-chart-row"><span title={x.label}>{String(x.label).slice(0,18)}</span>{bar(x.value,max)}<strong>{x.value.toLocaleString()}<em className="muted"> {x.share}%</em></strong></div>))}</div>); })}</div> : (ga.data_available ? <small className="muted">No city/country dimensions in this export.</small> : null)}
          {(ga.insights||[]).length ? <details open className="marketing-breakdown"><summary>Auto insights</summary><div className="marketing-breakdown-grid"><div>{(ga.insights||[]).slice(0,12).map((x,i)=><span key={i}>{x}</span>)}</div></div></details> : null}
          {ga.warnings?.length ? <small className="muted">Warnings: {ga.warnings.slice(0,3).join("; ")}</small> : null}
          {Array.isArray(ga.sample)&&ga.sample[0] && <details className="marketing-breakdown"><summary>Sample fields ({(ga.files||[]).length} file{(ga.files||[]).length===1?"":"s"})</summary><div className="marketing-breakdown-grid"><div>{Object.keys(ga.sample[0]).slice(0,16).map((k)=><span key={k}>{k}</span>)}</div></div></details>}
        </>) : <p className="muted">Loading analytics...</p>}
      </section></>}
      {mTab==="library" && <MarketingLibrary onNotice={onNotice} orders={mOrders} videos={mVideos.length?mVideos:CHANNEL_VIDEOS} />}
      {mTab==="signals" && <MarketingSignals onNotice={onNotice} />}
      {mTab==="events" && <MarketingEvents onNotice={onNotice} />}
      {mTab==="forms" && <section className="panel" aria-label="Customer feedback forms">
        <div className="panel-heading"><div><div className="section-kicker">CUSTOMER FORMS</div><h2>Feedback and product reviews</h2><p className="muted">Edit the public links used in outreach templates and review submissions captured from customers.</p></div><button className="secondary-button" onClick={()=>{ loadFormLinks(); loadFormSubmissions(); }}><RefreshCw size={14}/> Refresh</button></div>
        <div className="form-link-grid">
          <label>Feedback form URL<input value={formLinksEdit.feedback_url} onChange={(e)=>setFormLinksEdit({...formLinksEdit, feedback_url:e.target.value})} aria-label="Feedback form URL" /></label>
          <label>Product review URL<input value={formLinksEdit.review_url} onChange={(e)=>setFormLinksEdit({...formLinksEdit, review_url:e.target.value})} aria-label="Product review URL" /></label>
          <label>Meeting / enquiry URL<input value={formLinksEdit.meeting_url} onChange={(e)=>setFormLinksEdit({...formLinksEdit, meeting_url:e.target.value})} aria-label="Meeting URL" /></label>
        </div>
        <div className="outreach-chip-row"><span className="contact-tag">Source: {formLinks?.source||"loading"}</span><span className="muted">Contact details are appended to http(s) links during personalization.</span></div>
        <div className="button-row" style={{margin:"10px 0"}}>
          <button className="primary-button" onClick={saveFormLinks} disabled={formsBusy}>{formsBusy?"Saving...":"Save links"}</button>
          <button className="secondary-button" onClick={()=>openFormLink(formLinksEdit.feedback_url)}><ExternalLink size={13}/> Open feedback form</button>
          <button className="secondary-button" onClick={()=>openFormLink(formLinksEdit.review_url)}><ExternalLink size={13}/> Open review form</button>
        </div>
        <details open className="marketing-breakdown"><summary>Submissions ({formSubmissions.length})</summary>
          <div className="form-submission-list">{formSubmissions.map((item)=>(<div className="form-submission" key={item.id}><div className="outreach-chip-row"><span className="contact-tag">{item.category==="product_review"?"Review":"Feedback"}</span><span className="contact-tag">Rating {item.rating}</span><small className="muted">{String(item.created_at||"").slice(0,16).replace("T"," ")}</small></div><p>{item.message||"-"}</p></div>))}{!formSubmissions.length && <p className="muted">No customer form submissions yet.</p>}</div>
        </details>
      </section>}
      {mTab==="send" && <div className="outreach-flow">
      <nav className="workflow-stepper" aria-label="Outreach workflow">
        {OUTREACH_STEPS.map(([key, label], index) => {
          const current = OUTREACH_STEPS.findIndex(([item]) => item === sendStep);
          return (<button type="button" key={key} className={`workflow-step ${sendStep===key?"active":""} ${index < current?"done":""}`} onClick={() => key === "insights" ? setMTab("insights") : goToStep(key)} aria-current={sendStep===key?"step":undefined}>
            <span className="workflow-step-num">{index + 1}</span><span>{label}</span>
          </button>);
        })}
      </nav>
      {sendStep === "contacts" && <section className="panel" aria-label="Select contacts">
        <div className="panel-heading">
          <div><div className="section-kicker">STEP 1: SYNC &amp; SELECT CONTACTS</div><h2>Outreach recipients</h2>
            <p className="muted">Total {fmtNum(totalCompanies)} - Matching {totalFiltered != null ? fmtNum(totalFiltered) : "-"} - Showing {rows.length} - <b>{selectedRows.length} selected</b></p></div>
          <div className="button-row">
            {contactSource === "marketing_companies" && <button className="secondary-button" onClick={syncAllSources} disabled={busy}><Database size={15}/> {busy?"Syncing...":"Sync all from GCS"}</button>}
            <button className="secondary-button" onClick={() => { load(); loadSources(); }}><RefreshCw size={15}/> Refresh</button>
          </div>
        </div>
        <div className="channel-filter-row" role="group" aria-label="Contact source">
          <button className={`channel-filter-chip ${contactSource==="contacts"?"active":""}`} onClick={()=>switchContactSource("contacts")} aria-pressed={contactSource==="contacts"}><Users size={13}/> Saved contacts ({fmtNum(savedTotal)})</button>
          <button className={`channel-filter-chip ${contactSource==="marketing_companies"?"active":""}`} onClick={()=>switchContactSource("marketing_companies")} aria-pressed={contactSource==="marketing_companies"}><Database size={13}/> Marketing contacts</button>
        </div>
        {contactSource === "contacts" ? <p className="muted" style={{margin:"8px 0"}}>These are the records from the Contacts tab. Templates, personalization and mail sending use this same source.</p> : <div className="source-tiles" aria-label="Contact source files">
          {sources.map((f)=>(<div className={`source-tile ${f.processed?"done":""}`} key={f.file} title={f.path||f.file}>
            <b>{f.short}</b><small>{f.size_mb?`${f.size_mb} MB - `:""}{f.updated||"local sync"}</small>
            <span className="contact-tag">{f.processed?`${f.rows_in_db} rows in DB`:"not synced"}</span>
            {f.in_gcs && <button className="secondary-button" disabled={busy} onClick={()=>syncOne(f.path)}><Database size={12}/> Sync</button>}
          </div>))}
          {!sources.length && <small className="muted">No files in sales-contacts/ yet.</small>}
        </div>}

        <div className="search-field" style={{marginTop:10}}><Search size={16}/><input value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="Search company, person, email or phone" aria-label="Search contacts" /></div>
        <button className="link-button filters-toggle" onClick={()=>setFiltersOpen((v)=>!v)} aria-expanded={filtersOpen} aria-controls="outreach-filters">{filtersOpen?"Hide filters":"Show filters"}</button>
        {filtersOpen && <div id="outreach-filters" className="filter-row">
          <label>Category<select value={categoryFilter} onChange={(e)=>setCategoryFilter(e.target.value)} aria-label="Filter by category"><option value="">All categories</option>{categories.map((i)=><option key={i} value={i}>{i}</option>)}</select></label>
          <label>Status<select value={statusFilter} onChange={(e)=>setStatusFilter(e.target.value)} aria-label="Filter by status"><option value="">All statuses</option>{statuses.map((i)=><option key={i} value={i}>{i}</option>)}</select></label>
          {contactSource === "marketing_companies" && <>
          <label>Funnel stage<select value={funnelStageFilter} onChange={(e)=>setFunnelStageFilter(e.target.value)} aria-label="Funnel stage"><option value="">All stages</option><option value="awareness">Awareness</option><option value="interest">Interest</option><option value="decision">Decision</option><option value="action">Action / purchase</option></select></label>
          <label>Progress<select value={salesProgressFilter} onChange={(e)=>setSalesProgressFilter(e.target.value)} aria-label="Sales progress"><option value="">Any progress</option>{["new","contacted","interested","quoted","negotiating","won","lost"].map((p)=><option key={p} value={p}>{p}</option>)}</select></label>
          </>}
          <label>Show<select value={limit} onChange={(e)=>setLimit(Number(e.target.value))} aria-label="Rows shown">{[25,50,100,250].map((n)=><option key={n} value={n}>{n}</option>)}</select></label>
          <label className="switch"><input type="checkbox" checked={emailOnly} onChange={(e)=>{setEmailOnly(e.target.checked); if (e.target.checked) setPhoneOnly(false);}} /> Only with email</label>
          <label className="switch"><input type="checkbox" checked={phoneOnly} onChange={(e)=>{setPhoneOnly(e.target.checked); if (e.target.checked) setEmailOnly(false);}} /> Only with mobile (WhatsApp)</label>
          {contactSource === "marketing_companies" && <label className="switch"><input type="checkbox" checked={dueFollowupsOnly} onChange={(e)=>setDueFollowupsOnly(e.target.checked)} /> Follow-up due</label>}
          <label className="switch"><input type="checkbox" checked={requirementsOnly} onChange={(e)=>setRequirementsOnly(e.target.checked)} /> Has requirements</label>
          <label className="switch"><input type="checkbox" checked={missingEmailOnly} onChange={(e)=>setMissingEmailOnly(e.target.checked)} /> Missing email (needs detail)</label>
          <label className="switch"><input type="checkbox" checked={missingPhoneOnly} onChange={(e)=>setMissingPhoneOnly(e.target.checked)} /> Missing mobile (needs detail)</label>
        </div>}

        {/* saved segments (real, persisted server-side) */}
        <div className="segment-bar">
          {contactSource === "marketing_companies" && <>
          <select value="" onChange={(e)=>{const s=segments.find((x)=>x.name===e.target.value); if (s) applySegment(s);}} aria-label="Saved segment" disabled={!segments.length}>
            <option value="">{segments.length ? "Apply saved segment" : "No saved segments"}</option>
            {segments.map((s)=>(<option key={s.name} value={s.name}>{s.name}</option>))}
          </select>
          <button className="secondary-button" onClick={saveSegment}><Save size={13}/> Save current filters</button>
          {segments.length>0 && <button className="icon-button" title="Delete last segment" onClick={()=>deleteSegment(segments[segments.length-1].name)}><Trash2 size={13}/></button>}
          <button className="secondary-button" onClick={checkDuplicates} disabled={dupBusy}><Copy size={13}/> {dupBusy?"Checking...":"Check duplicates"}</button>
          {dupInfo && <span className="contact-tag">{dupInfo.total_duplicate_rows} duplicate rows found</span>}
          </>}
          <span className="spacer" />
          <button className={`link-button ${sortBy==="company"?"":""}`} onClick={()=>{setSortBy("company");}} aria-pressed={sortBy==="company"}>Sort: Company</button>
          <button className="link-button" onClick={()=>{setSortBy("contact");}}>Contact</button>
          <button className="link-button" onClick={()=>{setSortBy("category");}}>Category</button>
          <button className="link-button" onClick={()=>{setSortBy("follow_up");}}>Follow-up</button>
          <button className="link-button" onClick={()=>{setSortBy("updated");}}>Recent</button>
        </div>

        <div className="channel-filter-row" role="group" aria-label="Filter contacts by channel">
          <button className={`channel-filter-chip ${channelFilter==="all"?"active":""}`} onClick={()=>setChannelFilter("all")} aria-pressed={channelFilter==="all"}>All</button>
          <button className={`channel-filter-chip ${channelFilter==="email"?"active":""}`} onClick={()=>setChannelFilter("email")} aria-pressed={channelFilter==="email"}><Mail size={13}/> Email</button>
          <button className={`channel-filter-chip ${channelFilter==="whatsapp"?"active":""}`} onClick={()=>setChannelFilter("whatsapp")} aria-pressed={channelFilter==="whatsapp"}><MessageCircle size={13}/> WhatsApp</button>
          <button className={`channel-filter-chip ${channelFilter==="phone"?"active":""}`} onClick={()=>setChannelFilter("phone")} aria-pressed={channelFilter==="phone"}><PhoneCall size={13}/> Phone</button>
        </div>

        {/* contact groups (categories) as one-click chips */}
        {!!categories.length && <div className="group-chips" role="group" aria-label="Contact groups">
          <button className={`contact-tag group-chip ${!categoryFilter?"tick-selected":""}`} onClick={()=>setCategoryFilter("")}>All groups</button>
          {categories.slice(0,14).map((c)=>(<span key={c} className="group-chip-wrap"><button className={`contact-tag group-chip ${categoryFilter===c?"tick-selected":""}`} onClick={()=>setCategoryFilter(categoryFilter===c?"":c)}>{c}</button><button className="icon-button" title={`Select all in ${c}`} onClick={()=>selectGroup(c)}><Check size={12}/></button></span>))}
        </div>}

        <div className="select-toolbar" role="group" aria-label="Selection controls">
          <span className="selection-count" aria-live="polite"><Check size={14}/> Selected: {selectedRows.length}</span>
          <button className="secondary-button" onClick={()=>toggleSelectAll(true)} disabled={!rows.length}><Check size={14}/> Select all on page</button>
          <button className="secondary-button" onClick={selectMatching} disabled={!totalFiltered}><Check size={14}/> Select all matching ({totalFiltered != null ? fmtNum(totalFiltered) : 0})</button>
          <button className="secondary-button" onClick={clearSelection} disabled={!selectedRows.length}>Clear selection</button>
          {contactSource === "marketing_companies" && <>
          <button className="secondary-button" onClick={()=>{ const removed=[...selectedIds].filter((id)=>dupSet&&dupSet.has(id)); if (removed.length) { setSelectedIds((prev)=>{const n=new Set(prev); removed.forEach((id)=>n.delete(id)); return n;}); removed.forEach((id)=>selCache.current.delete(id)); } onNotice({ type: "success", text: removed.length ? `Removed ${removed.length} duplicate(s) from selection (kept first record).` : "No duplicates in selection - run Check duplicates first." }); }} disabled={!selectedRows.length || !dupSet}>Remove dupes</button>
          <button className="secondary-button" onClick={normalizeEmails} disabled={busy}><RefreshCw size={13}/> Normalize emails</button>
          </>}
          <button className="secondary-button" onClick={exportSelectedCsv} disabled={!selectedRows.length}><FileDown size={13}/> Export CSV</button>
          {contactSource === "marketing_companies" && <button className="primary-button" onClick={()=>setNewCompany({ company:"", contact_name:"", phone:"", email:"", category:"", segment:"", requirements:"", next_action:"", follow_up_date:"" })}><Plus size={14}/> Add company</button>}
          {multiSelect && <span className="contact-tag">Multi-select on</span>}
          <button className="primary-button" onClick={continueToConfig} disabled={!selectedRows.length} style={{marginLeft:"auto"}}>Continue ({selectedRows.length})</button>
        </div>

        {selectedRows.length>0 && <div className="selected-names" aria-label="Selected contacts" aria-live="polite">
          {selectedRows.slice(0,40).map((r)=>(<span className="contact-tag" key={r.id}>{r.contact_name||r.company}{r.email&&!validEmail(r.email)?" (bad email)":r.phone&&!validPhone(r.phone)?" (bad mobile)":""}<button className="icon-button" style={{padding:"0 4px",marginLeft:4}} onClick={()=>toggleSelect(r.id)} aria-label={`Remove ${r.contact_name||r.company}`}>x</button></span>))}
          {selectedRows.length>40 && <small className="muted">+{selectedRows.length-40} more</small>}
        </div>}

        {/* Desktop: table */}
        <div className="contact-table" role="region" aria-label="Contact list (table)" tabIndex={0}>
          <table><thead><tr>
            <th aria-label="Select all visible"><input type="checkbox" checked={allVisibleSelected} onChange={(e)=>toggleSelectAll(e.target.checked)} /></th>
            <th>Contact</th><th>Company</th><th>Designation</th><th>Email</th><th>Mobile</th><th>Group / Status</th><th>Channels</th><th>Actions</th>
          </tr></thead><tbody>
            {visibleRows.map((row)=>{ const act=contactSource==="marketing_companies"?activity[row.id]:null; const waText=quickWaText(row); const emText=quickEmailText(row); const dups=contactSource==="marketing_companies"?dupSet:null; return (
              <React.Fragment key={row.id}>
              <tr className={`${selectedIds.has(row.id)?"tick-selected":""} ${expandRow===row.id?"row-open":""}`}>
                <td><input type="checkbox" checked={selectedIds.has(row.id)} onChange={()=>toggleSelect(row.id,row)} aria-label={`Select ${row.company}`} /></td>
                <td><b>{row.contact_name||"Not Available"}</b><br/><button className="link-button" onClick={()=>setExpandRow(expandRow===row.id?null:row.id)}>{expandRow===row.id?"Hide":"Details"}</button>{dups&&dups.has(row.id)&&<span className="contact-tag dup-tag">dupe</span>}</td>
                <td><small>{row.company}</small></td>
                <td><small>{row.designation||row.purchase_contact_role||"-"}</small></td>
                <td><small>{row.email||"Not Available"}</small></td>
                <td><small>{row.phone||"Not Available"}</small></td>
                <td><small>{row.category||"-"} / {row.call_status||"pending"}</small><br/>{act && <span className="activity-badges"><span className="contact-tag">Sent {act.sent}</span><span className="contact-tag">Viewed {act.opened||0}</span></span>}</td>
                <td><span className="channel-flags"><span className={`ch-flag ${row.email&&validEmail(row.email)?"ok":""}`} title="Valid email" aria-label="Valid email"><Mail size={11}/></span><span className={`ch-flag ${row.phone&&validPhone(row.phone)?"ok":""}`} title="WhatsApp-ready mobile" aria-label="WhatsApp-ready mobile"><MessageCircle size={11}/></span></span></td>
                <td><div className="reach-actions">
                  {row.phone && validPhone(row.phone) && waText ? <a className="secondary-button" href={whatsappHref(waText,row.phone)} target="_blank" rel="noreferrer">Msg</a> : row.phone && validPhone(row.phone) ? <button className="secondary-button" onClick={()=>{ setCChannel("whatsapp"); setShowTplPicker(true); }} title="Selected template is HTML - choose/create a WhatsApp text">WA text?</button> : row.phone ? <span className="contact-tag" title="Invalid mobile number">Bad mobile</span> : null} {waText && <button type="button" className="secondary-button" onClick={()=>copyText(waText)} title="Copy personalized WhatsApp message"><Copy size={12}/> Copy</button>}
                  {row.email && validEmail(row.email) ? <a className="secondary-button" href={`mailto:${row.email}?subject=${encodeURIComponent(resolveVars(selTemplate?.subject||"Kalika Enterprises", row))}&body=${encodeURIComponent(looksHtml(emText) ? htmlToText(emText) : emText)}`}>Mail</a> : row.email ? <span className="contact-tag" title="Invalid email address">Bad email</span> : null}
                  {row.phone && validPhone(row.phone) && <a className="secondary-button" href={`tel:${row.phone}`} title="Call mobile"><PhoneCall size={12}/> Call</a>}
                </div></td>
              </tr>
              {expandRow===row.id && <tr className="row-detail"><td colSpan={9}>
                {rowEdit?.id===row.id ? (
                  <div className="row-edit-grid">
                    <label>Company<input value={rowEdit.company} onChange={(e)=>setRowEdit({...rowEdit, company:e.target.value})} /></label>
                    <label>Contact name<input value={rowEdit.contact_name} onChange={(e)=>setRowEdit({...rowEdit, contact_name:e.target.value})} /></label>
                    {contactSource === "marketing_companies" ? <label>Email<input value={rowEdit.email} onChange={(e)=>setRowEdit({...rowEdit, email:e.target.value})} /></label> : <label>Email<input value={rowEdit.email} disabled title="Edit the email address in the Contacts tab" /></label>}
                    <label>Mobile<input value={rowEdit.phone} onChange={(e)=>setRowEdit({...rowEdit, phone:e.target.value})} /></label>
                    <label>Group/Category<input value={rowEdit.category} onChange={(e)=>setRowEdit({...rowEdit, category:e.target.value})} /></label>
                    {contactSource === "marketing_companies" && <>
                    <label>Segment<input value={rowEdit.segment} onChange={(e)=>setRowEdit({...rowEdit, segment:e.target.value})} /></label>
                    <label>Call status<select value={rowEdit.call_status} onChange={(e)=>setRowEdit({...rowEdit, call_status:e.target.value})}><option value="">(none)</option>{["not answered","invalid number","busy","switched off","not interested","call later","no requirement","details sent","reached","quotation sent","pending"].map((o)=><option key={o} value={o}>{o}</option>)}</select></label>
                    <label>Follow-up (YYYY-MM-DD)<input type="date" value={rowEdit.follow_up_date} onChange={(e)=>setRowEdit({...rowEdit, follow_up_date:e.target.value})} /></label>
                    <label>Next action<input value={rowEdit.next_action} onChange={(e)=>setRowEdit({...rowEdit, next_action:e.target.value})} /></label>
                    <label>Funnel stage<select value={rowEdit.funnel_stage} onChange={(e)=>setRowEdit({...rowEdit, funnel_stage:e.target.value})}><option value="">(keep)</option>{["awareness","interest","decision","action"].map((o)=><option key={o} value={o}>{o}</option>)}</select></label>
                    <label>Sales progress<select value={rowEdit.sales_progress} onChange={(e)=>setRowEdit({...rowEdit, sales_progress:e.target.value})}><option value="">(keep)</option>{["new","video_sent","catalog_sent","requirements_requested","rate_requested","quote_sent","material_sent","won","lost"].map((o)=><option key={o} value={o}>{o}</option>)}</select></label>
                    <label>Deal status<select value={rowEdit.deal_status} onChange={(e)=>setRowEdit({...rowEdit, deal_status:e.target.value})}><option value="">(keep)</option>{["open","won","lost"].map((o)=><option key={o} value={o}>{o}</option>)}</select></label>
                    <label>Deal value<input type="number" min="0" value={rowEdit.deal_value} onChange={(e)=>setRowEdit({...rowEdit, deal_value:e.target.value})} /></label>
                    <label>Closing date<input type="date" value={rowEdit.closing_date} onChange={(e)=>setRowEdit({...rowEdit, closing_date:e.target.value})} /></label>
                    <label className="wide">Deal remarks<input value={rowEdit.deal_remarks} onChange={(e)=>setRowEdit({...rowEdit, deal_remarks:e.target.value})} /></label>
                    </>}
                    <label className="wide">Requirements<textarea rows={2} value={rowEdit.requirements} onChange={(e)=>setRowEdit({...rowEdit, requirements:e.target.value})} /></label>
                    <div className="button-row"><button className="primary-button" onClick={saveRowEdit} disabled={busy}>{busy?"Saving...":"Save details"}</button><button className="secondary-button" onClick={()=>setRowEdit(null)}>Cancel</button></div>
                  </div>
                ) : (
                  <div className="row-detail-grid">
                    <span><b>Requirements:</b> {row.requirements||"-"}</span>
                    <span><b>Next action:</b> {row.next_action||"-"}</span>
                    <span><b>Follow-up:</b> {row.follow_up_date||"-"} - <b>Progress:</b> {row.sales_progress||"-"} - <b>Stage:</b> {row.funnel_stage||"-"}</span>
                    <span><b>Deal:</b> {row.deal_status||"-"} {row.deal_value ? fmtMoney(row.deal_value) : ""} {row.closing_date||""} - <b>Segment:</b> {row.segment||"-"}</span>
                    <span><b>Source:</b> {row.source_file||"-"} / {row.source_sheet||"-"} - <b>Updated:</b> {String(row.updated_at||"").slice(0,10)}</span>
                    <button className="secondary-button" onClick={()=>startRowEdit(row)}><Edit2 size={13}/> Edit details</button>
                  </div>
                )}
                {contactSource === "marketing_companies" && <ContactActivity contactId={row.id} row={row} onNotice={onNotice} onChanged={loadActivity} />}
              </td></tr>}
              </React.Fragment>); })}
            {!visibleRows.length && <tr><td colSpan={9}><div className="empty-state"><Users size={22}/><p>No contacts for this channel. Try another filter or sync from GCS.</p></div></td></tr>}
          </tbody></table>
          {/* pagination */}
          <div className="pagination-row">
            <button className="secondary-button" onClick={()=>setPage((p)=>Math.max(1,p-1))} disabled={page<=1}>Prev</button>
            <span>Page {page}{pageCount ? ` of ${pageCount}` : ""} - {totalFiltered != null ? `${fmtNum(totalFiltered)} matching` : `${rows.length} shown`}</span>
            <button className="secondary-button" onClick={()=>setPage((p)=>p+1)} disabled={pageCount ? page >= pageCount : rows.length<limit}>Next</button>
          </div>
        </div>

        {/* Mobile: cards */}
        <div className="contact-cards" aria-label="Contact list (cards)">
          {visibleRows.map((row)=>{ const act=contactSource==="marketing_companies"?activity[row.id]:null; const waText=quickWaText(row); const emText=quickEmailText(row); return (
            <div key={row.id} className={`contact-card ${selectedIds.has(row.id)?"tick-selected":""}`} onTouchStart={(ev)=>pressStart(row,ev)} onTouchMove={pressMove} onTouchEnd={pressEnd} onTouchCancel={pressEnd} onClick={()=>{ if(multiSelect) toggleSelect(row.id,row); }} role="button" tabIndex={0} aria-pressed={selectedIds.has(row.id)} onKeyDown={(e)=>{ if(e.key===" "||e.key==="Enter"){ e.preventDefault(); toggleSelect(row.id,row); } }}>
              <label className="contact-card-check" onClick={(e)=>e.stopPropagation()}>
                <input type="checkbox" checked={selectedIds.has(row.id)} onChange={()=>toggleSelect(row.id,row)} aria-label={`Select ${row.company}`} />
              </label>
              <div className="contact-card-body">
                <b>{row.contact_name||"Not Available"} - {row.company}</b>
                <small>Email: {row.email||"Not Available"} <span className={`ch-flag ${row.email&&validEmail(row.email)?"ok":""}`} title="Valid email"><Mail size={11}/></span> - Mobile: {row.phone||"Not Available"} <span className={`ch-flag ${row.phone&&validPhone(row.phone)?"ok":""}`} title="WhatsApp-ready mobile"><MessageCircle size={11}/></span></small>
                <small>Designation: {row.designation||row.purchase_contact_role||"-"} - Group: {row.category||"-"} - Status: {row.call_status||"pending"}</small>
                {act && <div className="activity-badges"><span className="contact-tag">Sent {act.sent}</span><span className="contact-tag">Viewed {act.opened||0}</span></div>}
                <div className="reach-actions" onClick={(e)=>e.stopPropagation()}>
                  {row.phone && validPhone(row.phone) && waText ? <a className="secondary-button" href={whatsappHref(waText,row.phone)} target="_blank" rel="noreferrer">Msg</a> : row.phone && validPhone(row.phone) ? <button className="secondary-button" onClick={()=>{ setCChannel("whatsapp"); setShowTplPicker(true); }}>WA text?</button> : null} {waText && <button type="button" className="secondary-button" onClick={()=>copyText(waText)}><Copy size={12}/> Copy</button>}
                  {row.email && validEmail(row.email) ? <a className="secondary-button" href={`mailto:${row.email}?subject=${encodeURIComponent(resolveVars(selTemplate?.subject||"Kalika Enterprises", row))}&body=${encodeURIComponent(looksHtml(emText) ? htmlToText(emText) : emText)}`}>Mail</a> : null}
                  {row.phone && validPhone(row.phone) && <a className="secondary-button" href={`tel:${row.phone}`} title="Call mobile"><PhoneCall size={12}/> Call</a>}
                  <button className="secondary-button" onClick={()=>setExpandRow(expandRow===row.id?null:row.id)}>{expandRow===row.id?"Hide":"Details"}</button>
                </div>
                {expandRow===row.id && <div className="row-detail-grid" onClick={(e)=>e.stopPropagation()}>
                  <span><b>Requirements:</b> {row.requirements||"-"}</span>
                  <span><b>Follow-up:</b> {row.follow_up_date||"-"}</span>
                  <button className="secondary-button" onClick={()=>startRowEdit(row)}><Edit2 size={13}/> Edit</button>
                </div>}
                {expandRow===row.id && contactSource === "marketing_companies" && <div onClick={(e)=>e.stopPropagation()}><ContactActivity contactId={row.id} row={row} onNotice={onNotice} onChanged={loadActivity} /></div>}
                {rowEdit?.id===row.id && <div className="row-edit-grid" onClick={(e)=>e.stopPropagation()}>
                  <label>Email<input value={rowEdit.email} disabled={contactSource==="contacts"} title={contactSource==="contacts"?"Edit the email address in the Contacts tab":undefined} onChange={(e)=>setRowEdit({...rowEdit, email:e.target.value})} /></label>
                  <label>Mobile<input value={rowEdit.phone} onChange={(e)=>setRowEdit({...rowEdit, phone:e.target.value})} /></label>
                  {contactSource === "contacts" && <label>Group<input value={rowEdit.category} onChange={(e)=>setRowEdit({...rowEdit, category:e.target.value})} /></label>}
                  <label className="wide">Requirements<textarea rows={2} value={rowEdit.requirements} onChange={(e)=>setRowEdit({...rowEdit, requirements:e.target.value})} /></label>
                  <div className="button-row"><button className="primary-button" onClick={saveRowEdit} disabled={busy}>Save</button><button className="secondary-button" onClick={()=>setRowEdit(null)}>Cancel</button></div>
                </div>}
              </div>
            </div>); })}
          {!visibleRows.length && <div className="empty-state"><Users size={22}/><p>No contacts for this channel.</p></div>}
        </div>
        {selectedRows.length>0 && <div className="sticky-selection-summary desktop-only" aria-label="Selection summary">
          <b>{selectedRows.length} selected</b>
          <span>{selectedEmail} email-ready - {selectedPhone} WhatsApp-ready</span>
          <button className="secondary-button" onClick={exportSelectedCsv}><FileDown size={13}/> CSV</button>
          <button className="primary-button" onClick={continueToConfig}>Configure campaign</button>
        </div>}
        <p className="mobile-hint muted">Tip: long-press a contact to start multi-select; tap the checkbox on any device.</p>
      </section>}

      {["template", "preview", "channel", "review"].includes(sendStep) && <section className="panel" aria-label="Configure campaign">
        <div className="panel-heading">
          <div><div className="section-kicker">STEP {OUTREACH_STEPS.findIndex(([key])=>key===sendStep)+1}: {sendStep.toUpperCase()}</div><h2>{sendStep==="template"?"Choose a template":sendStep==="preview"?"Preview & personalize":sendStep==="channel"?"Choose a channel":"Review & send"}</h2></div>
          <button className="secondary-button" onClick={()=>goToStep("template")}><Search size={14}/> Back to templates</button>
        </div>
        {sendStep === "channel" && <>
        <div className="form-row">
          <label>Campaign name<input className="campaign-name" value={cName} onChange={(e)=>setCName(e.target.value)} aria-label="Campaign name" /></label>
          <label className="switch"><input type="checkbox" checked={useAi} onChange={(e)=>setUseAi(e.target.checked)} /> Personalize with AI</label>
        </div>
        {(cChannel === "email" || cChannel === "both") && <div className="form-row">{senderPicker}</div>}
        <div className="channel-tiles" role="radiogroup" aria-label="Send channel">
          {[["email","Email","HTML design",Mail],["whatsapp","WhatsApp","Text + emojis",MessageCircle],["both","Both","Email + WhatsApp",Send]].map(([value,label,detail,Icon])=>(
            <button type="button" key={value} role="radio" aria-checked={cChannel===value} className={`channel-tile ${cChannel===value?"active":""}`} onClick={()=>chooseChannel(value)}>
              <Icon size={18}/><b>{label}</b><small>{detail}</small>
            </button>
          ))}
        </div>
        <div className="outreach-chip-row">
          <span className="outreach-chip"><b>Recipients:</b> {selectedRows.length}</span>
          <span className="outreach-chip"><Mail size={12}/> {selectedEmail} with email</span>
          <span className="outreach-chip"><MessageCircle size={12}/> {selectedPhone} with phone</span>
          <span className="outreach-chip"><b>Will send:</b> {selectedForChannel || selectedRows.length}</span>
          {(() => { const badEmails = selectedRows.filter((r)=>r.email && !validEmail(r.email)).length; const badPhones = selectedRows.filter((r)=>r.phone && !validPhone(r.phone)).length; return (badEmails + badPhones) > 0 ? <span className="outreach-chip" style={{"background":"#fee2e2"}}>Excluded invalid: {badEmails} email / {badPhones} mobile</span> : null; })()}
        </div>
        </>}

        {sendStep === "template" && <>
        <section className="template-studio" aria-label="Template library">
          <div className="ts-head">
            <div>
              <b className="sub-label">Choose a template</b>
              <p className="muted">{personalizationBusy ? "Checking personalization..." : `${studioTemplates.length} template${studioTemplates.length===1?"":"s"} for ${studioChannel === "whatsapp" ? "WhatsApp" : "Email"}`}</p>
            </div>
            <div className="button-row">
              <button className="primary-button" onClick={openNewTemplate}><Plus size={14}/> Add New Template</button>
              <button className="secondary-button" onClick={()=>importKalikaLibrary(false)} disabled={cBusy}><FileText size={14}/> {cBusy ? "Importing..." : "Import Kalika library"}</button>
            </div>
          </div>
          <div className="ts-tabs" role="tablist" aria-label="Template channel">
            <button type="button" role="tab" aria-selected={studioChannel==="email"} className={`ts-tab ${studioChannel==="email"?"active":""}`} onClick={()=>setStudioChannel("email")}>Email <small>HTML design</small></button>
            <button type="button" role="tab" aria-selected={studioChannel==="whatsapp"} className={`ts-tab ${studioChannel==="whatsapp"?"active":""}`} onClick={()=>setStudioChannel("whatsapp")}>WhatsApp <small>Plain text + emojis</small></button>
          </div>
          <div className="search-field"><Search size={16}/><input value={tsQuery} onChange={(e)=>setTsQuery(e.target.value)} placeholder="Search templates by name, subject or content" aria-label="Search templates" /></div>
          <div className="ts-cats" role="group" aria-label="Template categories">
            <button type="button" className={`ts-chip ${!tsCategory?"active":""}`} onClick={()=>setTsCategory("")}>All <span>{Object.values(studioCategoryCounts).reduce((n,v)=>n+v,0)}</span></button>
            {KALIKA_TEMPLATE_CATEGORIES.map((cat)=>(<button type="button" key={cat} className={`ts-chip ${tsCategory===cat?"active":""}`} onClick={()=>setTsCategory(tsCategory===cat?"":cat)} disabled={!studioCategoryCounts[cat]}>{cat} <span>{studioCategoryCounts[cat]||0}</span></button>))}
          </div>
          <div className="ts-grid">
            {studioTemplates.map((tt)=>(
              <div key={tt.id} className={`ts-card ${selTemplate?.id===tt.id?"selected":""}`} role="button" tabIndex={0} onClick={()=>selectStudioTemplate(tt)} onKeyDown={(e)=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); selectStudioTemplate(tt); } }}>
                <div className="ts-card-top"><span className="ts-cat">{tt.category||"General"}</span><span className="ts-ch">{tt.channel==="whatsapp"?"WhatsApp":"Email"}</span></div>
                <b>{tt.name}</b>
                <small className="ts-card-preview">{htmlToText(tt.body).slice(0,130)}</small>
                <div className="ts-actions" onClick={(e)=>e.stopPropagation()}>
                  <button type="button" className="secondary-button" onClick={()=>setPreviewTemplate(tt)} title="Preview template"><Eye size={13}/> Preview</button>
                  <button type="button" className="secondary-button" onClick={()=>setStudioEdit({...tt})} title="Edit template"><Edit2 size={13}/> Edit</button>
                  <button type="button" className="secondary-button" onClick={()=>duplicateTemplate(tt)} title="Duplicate template"><Copy size={13}/> Duplicate</button>
                  <button type="button" className={selTemplate?.id===tt.id?"primary-button":"secondary-button"} onClick={()=>selectStudioTemplate(tt)}>{selTemplate?.id===tt.id?"Selected":"Select"}</button>
                  {tt.channel === "whatsapp" && <button type="button" className="secondary-button" onClick={()=>sendTemplateToAutomation(tt)} title="Open WhatsApp Automation with this template"><Send size={13}/> Send</button>}
                  {(tt.is_user_created || tt.user_id) && <button type="button" className="secondary-button" onClick={()=>deleteStudioTemplate(tt)} title="Delete this user-created template"><Trash2 size={13}/> Delete</button>}
                </div>
              </div>
            ))}
            {!studioTemplates.length && <div className="empty-state"><FileText size={22}/><p>No templates in this category.</p><small>Clear the search or import the Kalika library.</small></div>}
          </div>
        </section>
        <div className="stage-actions">
          <button className="primary-button" onClick={()=>goToStep("preview")} disabled={!selTemplate}><Eye size={14}/> Continue to preview</button>
        </div>
        </>}

        {sendStep === "channel" && <>
        <div className="button-row" style={{margin:"8px 0"}}>
          <button className="secondary-button" onClick={()=>setShowTplPicker(true)}><FileText size={14}/> Advanced picker</button>
          <button className="secondary-button" onClick={()=>imgUploadRef.current&&imgUploadRef.current.click()} disabled={busy}><UploadCloud size={14}/> Image</button>
          <button className="secondary-button" onClick={()=>{ setAttachVideo(CHANNEL_VIDEOS[0]?.link||""); }}><Video size={14}/> Video</button>
        </div>
        <input ref={imgUploadRef} type="file" accept="image/*" hidden onChange={uploadImageTemplate} />
        <div className="outreach-chip-row">
          <span className="outreach-chip"><FileText size={12}/> Template: {selTemplate?.name || <b>none</b>}</span>
          <span className="outreach-chip">Image: {attachImage ? "attached" : "none"}</span>
          <span className="outreach-chip">Video: {attachVideo ? "attached" : "none"}</span>
        </div>
        </>}
        {sendStep === "preview" && selTemplate && (
          <div className={`personalization-check ${personalization?.recipients_with_missing ? "warn" : "ok"}`} aria-live="polite">
            <b>{personalizationBusy ? "Checking personalization..." : personalization?.recipients_with_missing ? `${personalization.recipients_with_missing} of ${personalization.total} recipient(s) need attention` : "Personalization ready"}</b>
            <div className="outreach-chip-row">
              {(personalization?.missing_fields ? Object.entries(personalization.missing_fields) : []).map(([key,count])=>(<span key={key} className="outreach-chip missing-chip">{MISSING_LABELS[key]||key}: {count}</span>))}
              {!personalization?.recipients_with_missing && <span className="outreach-chip">Name, company, product and order filled from contact records</span>}
            </div>
            <small className="muted">Values are auto-filled per recipient from the contact record and synced Tally/ERP orders. Nothing is typed by hand.</small>
          </div>
        )}
        {sendStep === "channel" && <>
        <div className="configure-sub">
          <b className="sub-label">Poster</b>
          <div className="image-strip">
            {imageTemplates.map((img)=>(<button type="button" className={`image-tile ${attachImage===img.url?"tick-selected":""}`} key={img.path} onClick={()=>setAttachImage(attachImage===img.url?"":img.url)} title={img.name}><img src={img.url} alt={img.name} loading="lazy"/><span>{img.name.replace(/\.[a-z]+$/i,"").slice(0,14)}</span></button>))}
            {!imageTemplates.length && <small className="muted">No posters in sales-image-templates — use Image above to upload.</small>}
          </div>
          <b className="sub-label">Video</b>
          <div className="video-strip">
            {[...CHANNEL_VIDEOS, ...(defaultVideos||[]).map((v)=>({ title: v.name||v.title, link: v.url||v.link }))].map((v,i)=>(<button type="button" key={`${v.link}-${i}`} className={`video-chip ${attachVideo===v.link?"tick-selected":""}`} onClick={()=>setAttachVideo(attachVideo===v.link?"":v.link)}><Video size={13}/> <span>{v.title}</span></button>))}
          </div>
        </div>
        <div className="stage-actions">
          <button className="secondary-button" onClick={()=>goToStep("contacts")}>Back to contacts</button>
          <button className="primary-button" onClick={()=>goToStep("review")}><Check size={14}/> Continue to review</button>
        </div>
        </>}
        {sendStep === "preview" && selTemplate && <div className="composer">
          <b className="sub-label">Message (edit before sending)</b>
          {cChannel !== "whatsapp" && <label className="field"><span>Subject</span><input value={composeSubject} onChange={(e)=>setComposeSubject(e.target.value)} aria-label="Email subject" /></label>}
          {(cChannel === "whatsapp" || cChannel === "both") && <small className="muted">WhatsApp formatting: *bold*, _italic_, ~strikethrough~, emojis and Instagram links are preserved.</small>}
          <textarea className="compose-body" rows={6} value={composeBody} onChange={(e)=>setComposeBody(e.target.value)} aria-label="Message body" placeholder="Edit the personalised message. Variables like {{contact_name}}, {{company_name}}, {{product_name}} resolve per recipient." />
          {waBodyHtml && <div className="compat-panel" role="alert">
            <b>WhatsApp cannot send HTML</b>
            <p className="muted">Choose a WhatsApp text template, convert this message to plain text (formatting is lost), or save it as a WhatsApp template first.</p>
            <div className="button-row">
              <button className="secondary-button" onClick={()=>setShowTplPicker(true)}><FileText size={13}/> Pick WhatsApp template</button>
              <button className="secondary-button" onClick={()=>setComposeBody(htmlToText(effectiveBody))}>Convert to plain text</button>
              <button className="secondary-button" onClick={saveWaVersion}><Save size={13}/> Save as WhatsApp template</button>
            </div>
          </div>}
          <div className="catalog-row">
            <button className="secondary-button" onClick={()=>catalogUploadRef.current&&catalogUploadRef.current.click()} disabled={busy}><UploadCloud size={13}/> Catalogue (PDF)</button>
            <button className="secondary-button" onClick={()=>setAttachCatalog(`${window.location.origin}/api/public/catalog/catalog`)}><FileText size={13}/> Public catalogue link</button>
            <input className="field-inline" value={attachCatalog} onChange={(e)=>setAttachCatalog(e.target.value)} placeholder="or paste a catalogue/PDF link" aria-label="Catalogue link" />
            <input ref={catalogUploadRef} type="file" accept="application/pdf" hidden onChange={uploadCatalog} />
          </div>
          {(() => {
            const pv = previewSourceRows.length ? previewSourceRows[Math.min(previewIdx, previewSourceRows.length - 1)] : null;
            const serverPv = pv ? previewById.get(pv.id) : null;
            const pvTo = serverPv?.to_address || (pv ? (cChannel === "whatsapp" ? (pv.phone || "no mobile") : (pv.email || "no email")) : "");
            const pvSubj = serverPv ? serverPv.subject : resolveVars(composeSubject, pv || {});
            const pvBody = serverPv ? serverPv.body : resolveVars(composeBody, pv || {});
            const missing = serverPv?.missing || [];
            const unresolved = (pvSubj + pvBody).includes("{{") || missing.some((key) => key.startsWith("review") || key.startsWith("meeting") || key.startsWith("feedback"));
            const channelOk = serverPv ? serverPv.channel_ok : pv ? (cChannel === "whatsapp" ? validPhone(pv.phone) : cChannel === "both" ? (validEmail(pv.email) || validPhone(pv.phone)) : validEmail(pv.email)) : true;
            const auto = serverPv?.auto_fields || {};
            return (<>
              <div className="preview-head">
                <b className="sub-label">Preview (personalized)</b>
                <div className="button-row">
                  <button className="secondary-button" disabled={previewSourceRows.length <= 1} onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}>Prev</button>
                  <span className="contact-tag">{previewSourceRows.length ? `${Math.min(previewIdx, previewSourceRows.length - 1) + 1} / ${previewSourceRows.length}` : "sample only"}</span>
                  <button className="secondary-button" disabled={previewSourceRows.length <= 1} onClick={() => setPreviewIdx((i) => Math.min(previewSourceRows.length - 1, i + 1))}>Next</button>
                </div>
              </div>
              {pv && <div className="preview-meta">
                <span><b>To:</b> {serverPv?.contact_name || pv.contact_name || pv.company || "(no name)"} &lt;{pvTo}&gt;</span>
                <span><b>Company:</b> {serverPv?.company || pv.company || "-"}</span>
                <span><b>Email:</b> {pv.email || "-"} &nbsp; <b>Mobile:</b> {pv.phone || "-"}</span>
                {!channelOk && <span className="status-pill error">No valid {cChannel === "whatsapp" ? "mobile" : "email"} for this channel</span>}
                {unresolved && <span className="status-pill error">Placeholder needs a link or value</span>}
                {waBodyHtml && <span className="status-pill error">HTML is not allowed for WhatsApp</span>}
              </div>}
              {pv && (auto.product_name || auto.order_number) && <small className="muted">Auto-filled: {[auto.product_name && `Product ${auto.product_name}`, auto.order_number && `Order ${auto.order_number}`].filter(Boolean).join(" | ")}</small>}
              {cChannel !== "whatsapp" && pvSubj !== composeSubject && <small className="muted">Subject preview: {pvSubj}</small>}
              {(cChannel === "whatsapp" || cChannel === "both") ? (
                <div className="wa-preview" aria-label="WhatsApp preview"><div className="wa-bubble">
                  <div dangerouslySetInnerHTML={{ __html: formatWhatsAppText(pvBody) }} />
                  {attachImage && <img className="wa-media" src={attachImage} alt="attachment" />}
                  {attachVideo && <div className="wa-link">Video: {attachVideo}</div>}
                  {attachCatalog && <div className="wa-link">Catalogue: {attachCatalog}</div>}
                </div></div>
              ) : (
                <div className="email-preview" aria-label="Email preview"><div className="ep-subject">{pvSubj || "(no subject)"}</div><iframe title="Email preview" sandbox="allow-same-origin" srcDoc={pvBody} /></div>
              )}
            </>);
          })()}
        <div className="stage-actions">
          <button className="secondary-button" onClick={()=>goToStep("template")}>Back to templates</button>
          <button className="primary-button" onClick={()=>goToStep("contacts")}><Users size={14}/> Continue to contacts</button>
        </div>
        </div>}
        {sendStep === "preview" && <>
          <details className="marketing-breakdown" open><summary>Preview recipients ({previewSourceRows.length})</summary>
            <div className="preview-list">{previewSourceRows.slice(0,8).map((r)=>{ const rp = previewById.get(r.id); const rmissing = rp?.missing || []; return (<div className="preview-item" key={r.id}><b>{rp?.contact_name || r.contact_name||r.company}</b><small>{r.email||"No email"}{r.phone?` - ${r.phone}`:""}</small>{rmissing.length > 0 && <small className="missing-note">Missing: {rmissing.slice(0,4).map((key)=>MISSING_LABELS[key]||key).join(", ")}</small>}{rp && !rp.channel_ok && <small className="missing-note">No valid {cChannel === "whatsapp" ? "mobile" : "email"}</small>}</div>); })}</div>
          </details>
          <details className="marketing-breakdown"><summary>Preview message</summary><div className="studio-text">{(fillMsg(looksHtml(effectiveBody) ? htmlToText(effectiveBody) : effectiveBody, previewSourceRows[0]||{})||"").slice(0,500)}</div></details>
        </>}
        {sendStep === "review" && <>
          <div className="review-summary">
            <span className="outreach-chip"><FileText size={12}/> Template: <b>{selTemplate?.name||"none"}</b></span>
            <span className="outreach-chip"><Send size={12}/> Channel: <b>{cChannel}</b></span>
            <span className="outreach-chip"><Users size={12}/> Contacts: <b>{selectedRows.length}</b></span>
            <span className="outreach-chip"><Check size={12}/> Eligible: <b>{selectedForChannel || selectedRows.length}</b></span>
            <span className="outreach-chip"><Mail size={12}/> Email-ready: <b>{selectedEmail}</b></span>
            <span className="outreach-chip"><MessageCircle size={12}/> WhatsApp-ready: <b>{selectedPhone}</b></span>
          </div>
          {personalization?.recipients_with_missing ? <div className="personalization-check warn" aria-live="polite"><b>{personalization.recipients_with_missing} recipient(s) have missing values</b><small className="muted">Safe fallbacks will be used. Review the preview before sending.</small></div> : <div className="personalization-check ok" aria-live="polite"><b>Personalization ready</b></div>}
          {waBodyHtml && <div className="compat-panel" role="alert"><b>WhatsApp cannot send HTML</b><p className="muted">Go back to Preview and convert this message to plain text, or choose a WhatsApp text template.</p></div>}
          {selectedRows.length>0 && <div className="selected-names" aria-label="Final recipients">{selectedRows.slice(0,40).map((r)=>(<span className="contact-tag" key={r.id}>{r.contact_name||r.company}</span>))}{selectedRows.length>40 && <small className="muted">+{selectedRows.length-40} more</small>}</div>}
          <div className="send-actions">
            <button className="secondary-button" onClick={()=>goToStep("channel")}>Back to channel</button>
            <button className="secondary-button" onClick={scheduleReview} disabled={cBusy || !selTemplate || waBodyHtml || !selectedRows.length}>Send for review</button>
            <button className="primary-button" onClick={sendNow} disabled={cBusy || !selTemplate || waBodyHtml || !selectedRows.length} title={waBodyHtml ? "WhatsApp cannot send HTML - convert the message first" : "Send now"}><Send size={15}/> Send now</button>
            {cChannel==="both" && <small className="muted">Creates an email + a WhatsApp campaign.</small>}
          </div>
        </>}
      </section>}

      {sendStep === "progress" && <section className="panel" aria-label="Campaign progress">
        <div className="panel-heading"><div><div className="section-kicker">SENDING PROGRESS</div><h2>{cDetail ? cDetail.name : "Campaign"}</h2>
          {cDetail?.channel === "email" && <div className="form-row" style={{ marginTop: 8 }}>{senderPicker}</div>}</div>
          <div className="button-row"><button className="secondary-button" onClick={()=>setSendStep("template")}>New campaign</button>
          {cDetail && <><button className="secondary-button" onClick={approveCampaign} disabled={cBusy||cDetail.status!=="pending_review"}>Approve</button><button className="primary-button" onClick={sendCampaign} disabled={cBusy||cDetail.status!=="approved"}><Send size={14}/> Send approved</button><button className="icon-button" onClick={()=>openCampaign(cDetail.id)} title="Refresh progress"><RefreshCw size={15}/></button></>}</div></div>
        {cDetail ? (<>
          <div aria-live="polite" className="visually-hidden">Sending {cDetail.sent_count} of {cDetail.total}, {cDetail.failed_count} failed, {cDetail.opened_count||0} viewed.</div>
          <div className="marketing-stat-grid">{[["Total",cDetail.total],["Sent",cDetail.sent_count],["Pending",Math.max(0,cDetail.total-cDetail.sent_count-cDetail.failed_count)],["Viewed",cDetail.opened_count||0],["Clicked",cDetail.clicked_count||0],["Failed",cDetail.failed_count]].map(([l,v])=><div className="marketing-stat" key={l}><small>{l}</small><b>{fmtNum(v)}</b></div>)}</div>
          <div className="mini-chart-row" style={{margin:"8px 0"}}><span>Progress</span><span className="mini-bar"><i style={{width:`${progressPct}%`}}/></span><strong>{progressPct}%</strong></div>
          <div className="mini-chart-row" style={{margin:"4px 0"}}><span>Open rate</span><span className="mini-bar"><i style={{width:`${openRate}%`,background:"#22c55e"}}/></span><strong>{openRate}%</strong></div>
          <div className="mini-chart-row" style={{margin:"4px 0"}}><span>Catalogue click rate</span><span className="mini-bar"><i style={{width:`${clickRate}%`,background:"#2b56a3"}}/></span><strong>{clickRate}%</strong></div>
          {cDetail.status==="pending_review" && <p className="muted">Messages generated for review. Approve then send, or go back and use "Send now".</p>}
          {cDetail.failed_count>0 && <div className="button-row" style={{margin:"6px 0"}}><button className="secondary-button" onClick={retryCampaign} disabled={retrying}><RefreshCw size={14}/> {retrying?"Retrying...":`Retry ${cDetail.failed_count} failed`}</button></div>}
          <div className="table-wrap"><table><thead><tr><th>Contact</th><th>Status</th><th>Sent</th><th>Viewed</th><th>Clicked</th><th>Error</th></tr></thead><tbody>
            {(cDetail.messages||[]).slice(0,80).map((m)=>(<tr key={m.id}><td><b>{m.contact_name||m.contact_id}</b></td><td><span className={`contact-tag status-${m.status}`}>{m.status}</span></td><td><small>{m.sent_at?String(m.sent_at).slice(5,16).replace("T"," "):"-"}</small></td><td><small>{m.opened_at?String(m.opened_at).slice(5,16).replace("T"," "):(m.status==="opened"?"yes":"-")}</small></td><td><small>{m.clicked_at?String(m.clicked_at).slice(5,16).replace("T"," "):"-"}</small></td><td><small className="muted">{m.error||"-"}</small></td></tr>))}
          </tbody></table></div>
          <small className="muted">Opened/viewed tracked via email open pixel where supported; delivery "received" is not verifiable for all channels. Progress auto-refreshes every 12s.</small>
        </>) : <p className="muted">No campaign yet. Go back, select contacts, configure and send.</p>}
        <h4 style={{margin:"12px 0 4px"}}>Campaign history</h4>
        <div className="contact-list" role="list">{campaigns.slice(0,10).map((cmp)=>(<button key={cmp.id} className="contact-row" style={{width:"100%",textAlign:"left",border:0,background:"transparent",padding:"4px 0"}} onClick={()=>openCampaign(cmp.id)}><span className="contact-main"><b>{cmp.name}</b><small>{cmp.channel} - sent {cmp.sent_count||0} - viewed {cmp.opened_count||0} - failed {cmp.failed_count||0}</small></span><span className="contact-tag">{cmp.status}</span></button>))}{!campaigns.length && <small className="muted">No campaigns.</small>}</div>
      </section>}

      {/* sticky mobile action bar */}
      {sendStep === "contacts" && selectedRows.length>0 && (
        <div className="mobile-actionbar" role="region" aria-label="Selected contacts">
          <span><b>{selectedRows.length}</b> selected - {selectedEmail} email, {selectedPhone} phone</span>
          <div className="button-row">
            <button className="secondary-button" onClick={clearSelection}>Clear</button>
            <button className="primary-button" onClick={continueToConfig}>Continue</button>
          </div>
        </div>)}
    </div>}

            {showTplPicker && (<div className="modal-overlay" onClick={()=>setShowTplPicker(false)}>
        <div className="modal-content template-picker" onClick={(e)=>e.stopPropagation()}>
          <div className="modal-header"><h2>Pick a template</h2>
            <div className="button-row"><select value={tplSort} onChange={(e)=>setTplSort(e.target.value)}><option value="recent">Recently added</option><option value="name">Name</option><option value="used">Most used</option></select><button className="icon-button" onClick={()=>setShowTplPicker(false)}><X size={20}/></button></div></div>
          <div className="modal-body">
            <div className="search-field"><Search size={15}/><input autoFocus value={tplSearch} onChange={(e)=>setTplSearch(e.target.value)} placeholder="Search templates"/></div>
            {(() => {
              const q = tplSearch.toLowerCase();
              let list = (templates||[]).filter((tt)=>!q || String(tt.name||"").toLowerCase().includes(q) || String(tt.subject||"").toLowerCase().includes(q));
              if (cChannel!=="both") list = list.filter((tt)=>(tt.channel||"email")===cChannel);
              if (tplSort==="name") list = [...list].sort((a,b)=>String(a.name||"").localeCompare(String(b.name||"")));
              else if (tplSort==="used") list = [...list].sort((a,b)=>(b.used_count||0)-(a.used_count||0));
              else list = [...list].sort((a,b)=>String(b.updated_at||"").localeCompare(String(a.updated_at||"")));
              return list.map((tt)=>(
                <div className={`picker-row ${selTemplate?.id===tt.id?"tick-selected":""}`} key={tt.id}>
                  <div className="picker-main"><b>{tt.name}</b><small className="muted">{tt.channel} - used {tt.used_count||0} - {String(tt.updated_at||"").slice(0,10)}</small></div>
                  <div className="button-row">
                    <button className="secondary-button" onClick={()=>setPreviewTemplate(tt)}><Eye size={13}/> View</button>
                    <button className="secondary-button" onClick={()=>{ setEditTplId(editTplId===tt.id?null:tt.id); setTplEdit({ subject: tt.subject||"", body: tt.body||"", channel: tt.channel||"email" }); }}><FileText size={13}/> Edit</button>
                    <button className="primary-button" onClick={()=>{ pickTemplate(tt); setShowTplPicker(false); }}>{selTemplate?.id===tt.id?"Selected":"Select"}</button>
                  </div>
                  {editTplId===tt.id && <div className="picker-edit">
                    <select value={tplEdit.channel||"email"} onChange={(e)=>setTplEdit((x)=>({...x,channel:e.target.value}))} aria-label="Template channel">
                      <option value="email">email</option><option value="whatsapp">whatsapp</option><option value="wechat">wechat</option><option value="linkedin">linkedin</option>
                    </select>
                    <input value={tplEdit.subject} onChange={(e)=>setTplEdit((x)=>({...x,subject:e.target.value}))} placeholder="Subject" />
                    <textarea rows={5} value={tplEdit.body} onChange={(e)=>setTplEdit((x)=>({...x,body:e.target.value}))} placeholder="Body (HTML allowed for email; plain text for WhatsApp)" />
                    <div className="button-row"><button className="primary-button" onClick={()=>savePickerTpl(tt)}>Save</button><button className="secondary-button" onClick={()=>setEditTplId(null)}>Cancel</button></div>
                  </div>}
                </div>
              ));
            })()}
            {!(templates||[]).length && <small className="muted">No templates loaded - use Sync templates.</small>}
          </div>
        </div>
      </div>)}
      {previewTemplate && (<div className="modal-overlay" onClick={()=>setPreviewTemplate(null)}><div className="modal-content template-preview-modal" onClick={(e)=>e.stopPropagation()}><div className="modal-header"><h2>{previewTemplate.name}</h2><button className="icon-button" onClick={()=>setPreviewTemplate(null)}><X size={20}/></button></div><div className="modal-body">
        <div className="preview-meta"><span><b>Channel:</b> {previewTemplate.channel}</span>{previewTemplate.subject && <span><b>Subject:</b> {previewTemplate.subject}</span>}<span><b>Updated:</b> {String(previewTemplate.updated_at||"").slice(0,10)}</span></div>
        {(previewTemplate.channel === "whatsapp" || previewTemplate.channel === "wechat")
          ? <div className="wa-preview"><div className="wa-bubble">{String(previewTemplate.body||"").split("\n").map((line, i) => <span key={i}>{line}<br /></span>)}</div></div>
          : <iframe srcDoc={previewTemplate.body} title="Template Preview" sandbox="allow-same-origin" style={{width:"100%",height:"420px",border:"1px solid #ddd",borderRadius:"8px",background:"white"}}/>}
      </div></div></div>)}
      {newCompany && (<div className="modal-overlay" onClick={()=>setNewCompany(null)}><div className="modal-content template-editor-modal" onClick={(e)=>e.stopPropagation()}>
        <div className="modal-header"><h2>Add company / contact</h2><button className="icon-button" onClick={()=>setNewCompany(null)} aria-label="Close"><X size={20}/></button></div>
        <div className="modal-body">
          <div className="form-row">
            <label>Company (required)<input value={newCompany.company||""} onChange={(e)=>setNewCompany({...newCompany, company:e.target.value})} /></label>
            <label>Contact name<input value={newCompany.contact_name||""} onChange={(e)=>setNewCompany({...newCompany, contact_name:e.target.value})} /></label>
            <label>Phone<input value={newCompany.phone||""} onChange={(e)=>setNewCompany({...newCompany, phone:e.target.value})} /></label>
            <label>Email<input value={newCompany.email||""} onChange={(e)=>setNewCompany({...newCompany, email:e.target.value})} /></label>
            <label>Category<input value={newCompany.category||""} onChange={(e)=>setNewCompany({...newCompany, category:e.target.value})} /></label>
            <label>Segment<input value={newCompany.segment||""} onChange={(e)=>setNewCompany({...newCompany, segment:e.target.value})} /></label>
            <label>Next action<input value={newCompany.next_action||""} onChange={(e)=>setNewCompany({...newCompany, next_action:e.target.value})} /></label>
            <label>Follow-up date<input type="date" value={newCompany.follow_up_date||""} onChange={(e)=>setNewCompany({...newCompany, follow_up_date:e.target.value})} /></label>
          </div>
          <label className="field"><span>Requirements</span><textarea rows={3} value={newCompany.requirements||""} onChange={(e)=>setNewCompany({...newCompany, requirements:e.target.value})} /></label>
          <div className="button-row"><button className="primary-button" onClick={addCompany} disabled={busy}><Plus size={14}/> {busy?"Saving...":"Add company"}</button><button className="secondary-button" onClick={()=>setNewCompany(null)}>Cancel</button></div>
        </div>
      </div></div>)}
      {newTpl && (<div className="modal-overlay" onClick={()=>setNewTpl(null)}><div className="modal-content template-editor-modal" onClick={(e)=>e.stopPropagation()}>
        <div className="modal-header"><h2>Add New Template</h2><button className="icon-button" onClick={()=>setNewTpl(null)} aria-label="Close"><X size={20}/></button></div>
        <form className="modal-body" onSubmit={saveNewTemplate}>
          <div className="form-row">
            <label>Template name (required)<input value={newTpl.name||""} onChange={(e)=>setNewTpl({...newTpl, name:e.target.value})} maxLength={128} placeholder="e.g. Diwali offer" /></label>
            <label>Category<select value={newTpl.category||"Other"} onChange={(e)=>setNewTpl({...newTpl, category:e.target.value})}>{MANUAL_TEMPLATE_CATEGORIES.map((cat)=><option key={cat} value={cat}>{cat}</option>)}</select></label>
            <label>Channel<select value={newTpl.channel||"whatsapp"} onChange={(e)=>setNewTpl({...newTpl, channel:e.target.value})}><option value="whatsapp">WhatsApp</option><option value="email">Email</option></select></label>
          </div>
          {newTpl.channel === "email" && <label className="field"><span>Subject (optional)</span><input value={newTpl.subject||""} onChange={(e)=>setNewTpl({...newTpl, subject:e.target.value})} maxLength={255} /></label>}
          <label className="field"><span>Message Content (required)</span><textarea rows={10} value={newTpl.body||""} onChange={(e)=>setNewTpl({...newTpl, body:e.target.value})} placeholder="Hi {{CONTACT_NAME}}, here is an update from {{COMPANY_NAME}} 🎉" /></label>
          <div className="tpl-insert-row"><b className="sub-label">Dynamic variables</b>{TEMPLATE_VARIABLES.map((v)=><button key={v} type="button" className="ts-chip tpl-insert-chip" onClick={()=>insertIntoNewTemplate(v)}>{v}</button>)}</div>
          <div className="tpl-insert-row"><b className="sub-label">Emojis</b>{QUICK_EMOJIS.map((emoji)=><button key={emoji} type="button" className="ts-chip tpl-insert-chip" onClick={()=>insertIntoNewTemplate(emoji)} aria-label={`Insert ${emoji}`}>{emoji}</button>)}</div>
          <small className="muted">Variables are replaced per recipient by the existing personalization engine. WhatsApp templates stay plain text; emojis and *formatting* are preserved.</small>
          <div className="button-row"><button className="primary-button" type="submit" disabled={newTplBusy}><Save size={14}/> {newTplBusy ? "Saving..." : "Save Template"}</button><button className="secondary-button" type="button" onClick={()=>setNewTpl(null)}>Cancel</button></div>
        </form>
      </div></div>)}
      {studioEdit && (<div className="modal-overlay" onClick={()=>setStudioEdit(null)}><div className="modal-content template-editor-modal" onClick={(e)=>e.stopPropagation()}>
        <div className="modal-header"><h2>Edit template</h2><button className="icon-button" onClick={()=>setStudioEdit(null)} aria-label="Close"><X size={20}/></button></div>
        <div className="modal-body">
          <div className="form-row">
            <label>Template name<input value={studioEdit.name||""} onChange={(e)=>setStudioEdit({...studioEdit, name:e.target.value})} maxLength={128} /></label>
            <label>Channel<select value={studioEdit.channel||"email"} onChange={(e)=>setStudioEdit({...studioEdit, channel:e.target.value})}><option value="email">Email</option><option value="whatsapp">WhatsApp</option></select></label>
            <label>Category<select value={studioEdit.category||""} onChange={(e)=>setStudioEdit({...studioEdit, category:e.target.value})}><option value="">General</option>{[...new Set([...MANUAL_TEMPLATE_CATEGORIES, studioEdit.category].filter(Boolean))].map((cat)=><option key={cat} value={cat}>{cat}</option>)}</select></label>
          </div>
          {(studioEdit.channel||"email") === "email" && <label className="field"><span>Subject</span><input value={studioEdit.subject||""} onChange={(e)=>setStudioEdit({...studioEdit, subject:e.target.value})} /></label>}
          <label className="field"><span>Message body</span><textarea rows={14} value={studioEdit.body||""} onChange={(e)=>setStudioEdit({...studioEdit, body:e.target.value})} /></label>
          <div className="tpl-insert-row"><b className="sub-label">Dynamic variables</b>{TEMPLATE_VARIABLES.map((v)=><button key={v} type="button" className="ts-chip tpl-insert-chip" onClick={()=>insertIntoStudioEdit(v)}>{v}</button>)}</div>
          <div className="tpl-insert-row"><b className="sub-label">Emojis</b>{QUICK_EMOJIS.map((emoji)=><button key={emoji} type="button" className="ts-chip tpl-insert-chip" onClick={()=>insertIntoStudioEdit(emoji)} aria-label={`Insert ${emoji}`}>{emoji}</button>)}</div>
          <small className="muted">Placeholders such as {"{{contact_name}}"}, {"{{company_name}}"}, {"{{product_name}}"} and {"{{order_number}}"} are filled automatically per recipient. Missing values are flagged before sending. WhatsApp must remain plain text.</small>
          {studioEdit.is_user_created === false && <small className="muted">Predefined library template - use Duplicate to create an editable copy. The original is preserved.</small>}
          <div className="button-row"><button className="primary-button" onClick={saveStudioTemplate} disabled={cBusy || studioEdit.is_user_created === false}><Save size={14}/> Save template</button><button className="secondary-button" onClick={()=>setStudioEdit(null)}>Cancel</button></div>
        </div>
      </div></div>)}
    </div>
  );
}

// ---------------------------------------------------------------- Templates
function Templates({ onNotice }) {
  const [templates, setTemplates] = useState([]);
  const [meta, setMeta] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState("recent");
  const [previewTemplate, setPreviewTemplate] = useState(null);
  const [editTemplate, setEditTemplate] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [templatesData, metaData] = await Promise.all([
        request("/templates"),
        request("/templates/meta"),
      ]);
      setTemplates(templatesData);
      setMeta(metaData);
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const syncFromGCS = async () => {
    setSyncing(true);
    try {
      const result = await request("/templates/sync-gcs", { method: "POST" });
      onNotice({ type: "success", text: result.message || `Synced ${result.synced} templates` });
      await load();
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    } finally {
      setSyncing(false);
    }
  };

  const deleteTemplate = async (id) => {
    if (!window.confirm("Delete this template?")) return;
    try {
      await request(`/templates/${id}`, { method: "DELETE" });
      onNotice({ type: "success", text: "Template deleted" });
      await load();
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    }
  };

  const updateTemplate = async (id, updates) => {
    try {
      await request(`/templates/${id}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
      onNotice({ type: "success", text: "Template updated" });
      setEditTemplate(null);
      await load();
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    }
  };

  // Filter and sort templates
  let filteredTemplates = templates;
  if (query) {
    const needle = query.toLowerCase();
    filteredTemplates = filteredTemplates.filter((template) =>
      [template.name, template.subject, template.channel, template.body]
        .some((value) => String(value || "").toLowerCase().includes(needle))
    );
  }
  if (categoryFilter) {
    filteredTemplates = filteredTemplates.filter(t => t.channel === categoryFilter);
  }

  const sortedTemplates = [...filteredTemplates].sort((a, b) => {
    if (sortBy === "recent") {
      return new Date(b.updated_at) - new Date(a.updated_at);
    } else if (sortBy === "name") {
      return a.name.localeCompare(b.name);
    } else if (sortBy === "channel") {
      return a.channel.localeCompare(b.channel);
    }
    return 0;
  });

  // Group by category for expanded view
  const grouped = sortedTemplates.reduce((acc, template) => {
    const key = template.channel || "other";
    if (!acc[key]) acc[key] = [];
    acc[key].push(template);
    return acc;
  }, {});

  return (
    <div className="content">
      <div className="page-heading">
        <div>
          <div className="section-kicker">MESSAGE TEMPLATES</div>
          <h2>Templates</h2>
          <p className="muted">Manage HTML email templates synced from GCS. Preview, edit, and organize by category.</p>
        </div>
        <div className="button-row">
          <button className="secondary-button" onClick={load} disabled={loading}>
            <RefreshCw size={16} className={loading ? "spin" : ""} /> Refresh
          </button>
          <button className="primary-button" onClick={syncFromGCS} disabled={syncing}>
            <Database size={16} /> {syncing ? "Syncing..." : "Sync from GCS"}
          </button>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: "20px" }}>
        <div className="table-toolbar">
          <div className="search-field">
            <Search size={17} />
            <input
              placeholder="Search name, subject or body..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter by channel">
            <option value="">All channels</option>
            {Array.from(new Set(templates.map((template) => template.channel).filter(Boolean))).sort().map((channel) => <option key={channel} value={channel}>{channel}</option>)}
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="recent">Recent first</option>
            <option value="name">Name A-Z</option>
            <option value="channel">Category</option>
          </select>
          <span className="muted">{sortedTemplates.length} templates</span>
        </div>
      </div>

      {loading ? (
        <div className="loading-inline">
          <RefreshCw size={18} className="spin" /> Loading templates...
        </div>
      ) : (
        <div className="templates-grid">
          {Object.entries(grouped).map(([category, categoryTemplates]) => (
            <div key={category} className="template-category-section">
              <div className="template-category-header">
                <h3>{category.toUpperCase().replace("_", " ")} ({categoryTemplates.length})</h3>
              </div>
              <div className="template-cards">
                {categoryTemplates.map((template) => (
                  <div key={template.id} className="template-card">
                    <div className="template-card-header">
                      <div>
                        <div className="template-name">{template.name}</div>
                        <div className="template-meta">
                          <span className="template-channel">{template.channel}</span>
                          <span className="template-date">
                            {new Date(template.updated_at).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                      <div className="template-actions">
                        <button
                          className="icon-button"
                          onClick={() => setPreviewTemplate(template)}
                          title="Preview"
                        >
                          <Eye size={18} />
                        </button>
                        <button
                          className="icon-button"
                          onClick={() => setEditTemplate(template)}
                          title="Edit"
                        >
                          <Edit2 size={18} />
                        </button>
                        <button
                          className="icon-button danger"
                          onClick={() => deleteTemplate(template.id)}
                          title="Delete"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </div>
                    <div className="template-subject">{template.subject || "No subject"}</div>
                    <div className="template-preview">
                      {template.body.substring(0, 150)}...
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {Object.keys(grouped).length === 0 && (
            <div className="empty-state">
              <FileText size={22} />
              <p>No templates yet</p>
              <small>Sync from GCS to import HTML templates</small>
            </div>
          )}
        </div>
      )}

      {/* Preview Modal */}
      {previewTemplate && (
        <div className="modal-overlay" onClick={() => setPreviewTemplate(null)}>
          <div className="modal-content template-preview-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{previewTemplate.name}</h2>
              <button className="icon-button" onClick={() => setPreviewTemplate(null)}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="template-preview-info">
                <div><strong>Channel:</strong> {previewTemplate.channel}</div>
                <div><strong>Subject:</strong> {previewTemplate.subject}</div>
                <div><strong>Updated:</strong> {new Date(previewTemplate.updated_at).toLocaleString()}</div>
              </div>
              <div className="template-html-preview">
                <iframe
                  srcDoc={previewTemplate.body}
                  title="Template Preview"
                  sandbox="allow-same-origin"
                  style={{ width: "100%", height: "500px", border: "1px solid #ddd", borderRadius: "8px", background: "white" }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editTemplate && (
        <div className="modal-overlay" onClick={() => setEditTemplate(null)}>
          <div className="modal-content template-edit-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Edit Template</h2>
              <button className="icon-button" onClick={() => setEditTemplate(null)}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-grid">
                <label>
                  Name
                  <input
                    value={editTemplate.name}
                    onChange={(e) => setEditTemplate({ ...editTemplate, name: e.target.value })}
                  />
                </label>
                <label>
                  Channel
                  <select
                    value={editTemplate.channel}
                    onChange={(e) => setEditTemplate({ ...editTemplate, channel: e.target.value })}
                  >
                    {meta?.channels?.map((ch) => (
                      <option key={ch} value={ch}>{ch}</option>
                    )) || (
                      <>
                        <option value="email">email</option>
                        <option value="whatsapp">whatsapp</option>
                        <option value="linkedin">linkedin</option>
                      </>
                    )}
                  </select>
                </label>
                <label>
                  Subject
                  <input
                    value={editTemplate.subject}
                    onChange={(e) => setEditTemplate({ ...editTemplate, subject: e.target.value })}
                  />
                </label>
              </div>
              <label style={{ marginTop: "16px", display: "block" }}>
                HTML Body
                <textarea
                  rows={20}
                  value={editTemplate.body}
                  onChange={(e) => setEditTemplate({ ...editTemplate, body: e.target.value })}
                  style={{ fontFamily: "monospace", fontSize: "12px" }}
                />
              </label>
              <div className="button-row" style={{ marginTop: "16px" }}>
                <button className="primary-button" onClick={() => updateTemplate(editTemplate.id, editTemplate)}>
                  Save Changes
                </button>
                <button className="secondary-button" onClick={() => setEditTemplate(null)}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export { CampaignManager };
export { SalesOpsStudio };
export { MarketingData };

// ---------------------------------------------------------------- Knowledge graph review (DEV / UAT)
export function KnowledgeGraphReview({ onNotice, user, config }) {
  const [graph, setGraph] = useState(null);
  const [summary, setSummary] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [statusFilter, setStatusFilter] = useState("pending");
  const [teamQueue, setTeamQueue] = useState(false);
  const [selectedNode, setSelectedNode] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState(null);
  const [correction, setCorrection] = useState("");
  const [rating, setRating] = useState(3);
  const [busy, setBusy] = useState(false);
  const isAdmin = ["ai.solutions@kalisoftiai.in", "ai.solutions@kalisoftai.in"].includes((user?.email || "").toLowerCase()) || (user?.role || "").toLowerCase() === "admin";

  const load = async () => {
    try {
      const [nextSummary, nextGraph, nextReviews, nextFeedback, uat] = await Promise.all([
        request("/knowledge-graph/summary"),
        request("/knowledge-graph"),
        request(`/knowledge-graph/reviews?status=${statusFilter}&limit=200${teamQueue && isAdmin ? "&team=true" : ""}`),
        request(`/knowledge-graph/feedback${teamQueue && isAdmin ? "?team=true" : ""}`),
        request("/ops/uat"),
      ]);
      setSummary({ ...nextSummary, uat });
      setGraph(nextGraph);
      setReviews(nextReviews.items || []);
      setFeedback(nextFeedback || []);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  useEffect(() => { load(); }, [statusFilter, teamQueue]);

  const build = async () => {
    setBusy(true);
    try {
      const result = await request("/knowledge-graph/build", { method: "POST" });
      onNotice({ type: "success", text: `Graph snapshot ${result.version} built: ${result.stats.nodes} nodes, ${result.stats.edges} edges.` });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  const decide = async (item, action) => {
    try {
      await request(`/knowledge-graph/reviews/${item.edge_key}?graph_owner_id=${item.graph_owner_id || 0}`, {
        method: "POST",
        body: JSON.stringify({ action, note: item.reviewNote || "" }),
      });
      onNotice({ type: "success", text: `Relationship ${action}ed.` });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };

  const ask = async (event) => {
    event.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    try {
      setAnswer(await request("/knowledge-graph/chat", {
        method: "POST",
        body: JSON.stringify({ question: question.trim(), selected_node: selectedNode }),
      }));
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  const submitFeedback = async () => {
    if (!answer || !question.trim()) return;
    setBusy(true);
    try {
      await request("/knowledge-graph/feedback", {
        method: "POST",
        body: JSON.stringify({
          graph_version: answer.graph_version,
          question: question.trim(),
          answer: answer.reply,
          correction,
          rating,
        }),
      });
      setCorrection("");
      onNotice({ type: "success", text: "Feedback saved for human evaluation; it does not train a model automatically." });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  const reviewFeedback = async (item, action) => {
    try {
      await request(`/knowledge-graph/feedback/${item.id}/review?graph_owner_id=${item.graph_owner_id || 0}`, {
        method: "POST",
        body: JSON.stringify({ action, note: "Reviewed in DEV/UAT knowledge graph workspace." }),
      });
      onNotice({ type: "success", text: `Feedback sample ${action}ed for evaluation.` });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };

  const nodes = graph?.nodes || [];
  const edges = graph?.edges || [];
  const nodeLabels = Object.fromEntries(nodes.map((node) => [node.id, node.label || node.id]));
  const visibleEdges = selectedNode
    ? edges.filter((edge) => edge.source === selectedNode || edge.target === selectedNode)
    : edges;

  return (
    <div className="content dash knowledge-graph-page">
      <div className="page-heading">
        <div><div className="section-kicker">{summary?.environment || config?.deploy_env || "DEV / UAT"}  -  REVIEW WORKSPACE</div><h2>Knowledge graph</h2><p className="muted">Explore normalized contacts, companies, mail and visit links. Suggested relationships stay pending until reviewed.</p></div>
        <div className="button-row">
          {isAdmin && <button className="secondary-button" onClick={() => request("/sync/all", { method: "POST" }).then(() => onNotice({ type: "success", text: "Source sync completed." })).then(load).catch((error) => onNotice({ type: "error", text: error.message }))} disabled={busy}><RefreshCw size={15} /> Sync sources</button>}
          <button className="primary-button" onClick={build} disabled={busy}><Activity size={15} className={busy ? "spin" : ""} /> {busy ? "Building..." : "Build snapshot"}</button>
        </div>
      </div>
      <div className="kg-environment-note"><ShieldCheck size={16} /><span><b>{summary?.environment || config?.deploy_env || "development"}</b>  -  {summary?.uat?.uat_active ? `UAT window active until ${summary.uat.enabled_until}` : "DEV / pre-production review"}  -  {summary?.storage || "snapshot not built"}  -  {summary?.generated_at ? `updated ${String(summary.generated_at).slice(0, 16).replace("T", " ")}` : "no snapshot yet"}</span></div>

      <div className="metric-grid kg-stats">
        <Metric icon={Building2} label="Nodes" value={summary?.stats?.nodes ?? 0} detail={Object.entries(summary?.stats?.nodes_by_kind || {}).map(([kind, count]) => `${count} ${kind}`).join("  -  ") || "no data"} accent />
        <Metric icon={Link2} label="Relationships" value={summary?.stats?.edges ?? 0} detail={`${Object.keys(summary?.stats?.edges_by_relation || {}).length} relation types`} />
        <Metric icon={Clock} label="Needs review" value={summary?.pending_reviews ?? 0} detail="suggestions are not confirmed" accent />
        <Metric icon={Database} label="Sources" value={Object.keys(summary?.stats?.sources || {}).length} detail={Object.entries(summary?.stats?.sources || {}).map(([key, count]) => `${count} ${key.replaceAll("_", " ")}`).join("  -  ") || "sync sources first"} />
      </div>

      <div className="two-column">
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">ENTITY NODES</div><h3>{nodes.length} nodes</h3></div><select value={selectedNode} onChange={(event) => setSelectedNode(event.target.value)} aria-label="Filter graph by node"><option value="">All nodes</option>{nodes.map((node) => <option key={node.id} value={node.id}>{node.kind}: {node.label}</option>)}</select></div>
          <div className="kg-node-list">
            {nodes.slice(0, 300).map((node) => <button className={`kg-node ${node.id === selectedNode ? "active" : ""}`} key={node.id} onClick={() => setSelectedNode(node.id === selectedNode ? "" : node.id)}>
              <span className="kg-kind">{node.kind}</span><b>{node.label}</b><small>{node.company || node.intent || node.funnel_stage || node.date || node.source || ""}</small>
            </button>)}
            {!nodes.length && <div className="empty-state"><Database size={22} /><p>No graph snapshot yet.</p><small>Sync available data, then build a snapshot.</small></div>}
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">RELATIONSHIPS</div><h3>{visibleEdges.length} edges</h3></div><span className="status-pill">{summary?.version || "not built"}</span></div>
          <div className="kg-edge-list">
            {visibleEdges.slice(0, 300).map((edge) => <article className="kg-edge" key={edge.id}>
              <div className="kg-edge-flow"><b>{nodeLabels[edge.source] || edge.source}</b><span>{edge.relation.replaceAll("_", " ")}</span><b>{nodeLabels[edge.target] || edge.target}</b></div>
              <div className="kg-edge-meta"><span className={`status-pill ${edge.review_status === "accepted" ? "approved" : edge.review_status === "rejected" ? "rejected" : ""}`}>{edge.review_status}</span><span>{Math.round((edge.confidence || 0) * 100)}% match</span></div>
              {edge.evidence && <small className="muted">{edge.evidence}</small>}
            </article>)}
            {!visibleEdges.length && <div className="empty-state"><Link2 size={22} /><p>No relationships yet.</p><small>Choose a node or build a snapshot.</small></div>}
          </div>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 14 }}>
        <div className="panel-heading"><div><div className="section-kicker">HUMAN VALIDATION</div><h3>Suggested relationships</h3></div><div className="button-row">{isAdmin && <button className={`secondary-button ${teamQueue ? "active" : ""}`} onClick={() => setTeamQueue(!teamQueue)}><Users size={15} /> {teamQueue ? "Team queue" : "My queue"}</button>}<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="pending">Pending</option><option value="accepted">Accepted</option><option value="rejected">Rejected</option></select></div></div>
        <div className="kg-review-list">
          {reviews.map((item) => <article className="kg-review" key={`${item.graph_owner_id}-${item.edge_key}`}>
            <div className="kg-edge-flow"><b>{item.source}</b><span>{item.relation.replaceAll("_", " ")}</span><b>{item.target}</b></div>
            <p>{item.evidence}</p><small className="muted">{Math.round(item.confidence * 100)}% similarity  -  {item.graph_version}{teamQueue ? `  -  user ${item.graph_owner_id}` : ""}</small>
            {item.status === "pending" && <div className="button-row"><button className="primary-button" onClick={() => decide(item, "accept")}><Check size={15} /> Accept</button><button className="secondary-button danger-button" onClick={() => decide(item, "reject")}><X size={15} /> Reject</button></div>}
            {item.status !== "pending" && <span className={`status-pill ${item.status === "accepted" ? "approved" : "rejected"}`}>{item.status} by {item.reviewer}</span>}
          </article>)}
          {!reviews.length && <div className="empty-state"><Check size={22} /><p>No {statusFilter} relationships.</p></div>}
        </div>
      </section>

      <section className="panel" style={{ marginTop: 14 }}>
        <div className="panel-heading"><div><div className="section-kicker">GRAPH ASSISTANT</div><h3>Ask, verify, then give feedback</h3></div><Bot size={19} className="muted" /></div>
        <form onSubmit={ask} className="kg-chat-form"><select value={selectedNode} onChange={(event) => setSelectedNode(event.target.value)}><option value="">Whole graph</option>{nodes.map((node) => <option key={node.id} value={node.id}>{node.kind}: {node.label}</option>)}</select><textarea value={question} onChange={(event) => setQuestion(event.target.value)} rows={2} placeholder="Ask about a company, source, or relationship..." /><button className="primary-button" disabled={busy || !summary?.version}><Send size={15} /> {busy ? "Reviewing..." : "Ask about graph"}</button></form>
        {answer && <div className="kg-chat-answer"><div className="chat-head"><b>{answer.model}  -  {answer.provider}</b><small>{answer.cost_micros} micro-USD</small></div><p>{answer.reply}</p><div className="kg-feedback-form"><label>Rating<select value={rating} onChange={(event) => setRating(Number(event.target.value))}><option value={5}>Helpful</option><option value={4}>Mostly helpful</option><option value={3}>Needs review</option><option value={2}>Mostly incorrect</option><option value={1}>Incorrect</option></select></label><label>Correction / evidence<textarea rows={2} value={correction} onChange={(event) => setCorrection(event.target.value)} placeholder="Optional correction for human evaluation" /></label><button className="secondary-button" onClick={submitFeedback} disabled={busy}><MessageSquarePlus size={15} /> Submit feedback</button></div></div>}
        <small className="muted">Feedback is stored for human evaluation; it does not update model weights automatically.</small>
      </section>
      {!!feedback.length && <section className="panel" style={{ marginTop: 14 }}><div className="panel-heading"><div><div className="section-kicker">HUMAN-EVALUATED CHAT SAMPLES</div><h3>{feedback.length} recent sample(s)</h3></div><span className="status-pill">{teamQueue ? "team" : "mine"}</span></div><div className="kg-feedback-history-list">{feedback.slice(0, 20).map((item) => <article className="kg-review" key={`${item.graph_owner_id || user?.id}-${item.id}`}><div className="chat-head"><b>Rating {item.rating}/5  -  {item.status}</b><small>{String(item.created_at).slice(0, 16).replace("T", " ")}{item.graph_owner_id ? `  -  user ${item.graph_owner_id}` : ""}</small></div><p><b>Question:</b> {item.question}</p>{item.correction && <p><b>Human correction:</b> {item.correction}</p>}{item.review_note && <small className="muted">Reviewer note: {item.review_note}</small>}{isAdmin && item.status === "pending_evaluation" && <div className="button-row"><button className="primary-button" onClick={() => reviewFeedback(item, "accept")}><Check size={15} /> Accept sample</button><button className="secondary-button danger-button" onClick={() => reviewFeedback(item, "reject")}><X size={15} /> Reject</button></div>}</article>)}</div></section>}
    </div>
  );
}

// ---------------------------------------------------------------- Review hub
// Human-review console (ai.solutions admin): sync-all + 2h refresh status,
// subtask approvals with model confidence, and the issues log.
export function ReviewHub({ onNotice, user }) {
  const isAdmin = ["ai.solutions@kalisoftiai.in", "ai.solutions@kalisoftai.in"].includes((user?.email || "").toLowerCase()) || (user?.role || "").toLowerCase() === "admin";
  const [syncStatus, setSyncStatus] = useState(null);
  const [approvals, setApprovals] = useState({ pending: 0, items: [] });
  const [issues, setIssues] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    try {
      const [s, a] = await Promise.all([request("/sync/status"), request("/approvals")]);
      setSyncStatus(s); setApprovals(a); setError("");
      if (isAdmin) {
        try { setIssues(await request("/approvals/issues")); } catch { setIssues(null); }
      }
    } catch (err) { setError(err.message); }
  };
  useEffect(() => { load(); const t = setInterval(load, 2 * 60 * 60 * 1000); return () => clearInterval(t); }, []);

  const syncAll = async () => {
    setBusy(true);
    try {
      const result = await request("/sync/all", { method: "POST" });
      onNotice({ type: result.ok === false ? "error" : "success", text: result.ok === false ? "Sync finished with errors." : "All data synced from GCS." });
      await load();
    } catch (err) { onNotice({ type: "error", text: err.message }); }
    finally { setBusy(false); }
  };
  const generate = async () => {
    setBusy(true);
    try {
      const result = await request("/approvals/generate", { method: "POST" });
      onNotice({ type: "success", text: `${result.created} subtask(s) proposed for review.` });
      await load();
    } catch (err) { onNotice({ type: "error", text: err.message }); }
    finally { setBusy(false); }
  };
  const decide = async (id, action) => {
    try {
      await request(`/approvals/${id}/decide`, { method: "POST", body: JSON.stringify({ action }) });
      onNotice({ type: "success", text: `Subtask ${action}d.` });
      await load();
    } catch (err) { onNotice({ type: "error", text: err.message }); }
  };

  const jobs = syncStatus?.jobs || {};
  const pending = approvals.items.filter((i) => i.status === "pending");
  const decided = approvals.items.filter((i) => i.status !== "pending");

  return (
    <div className="content dash">
      <div className="page-heading">
        <div><div className="section-kicker">FUTURE SCOPE / HUMAN REVIEW</div><h2>Subtasks &amp; sync control</h2>
          <p className="muted">Cost-effective Gemma â†’ Gemini-Flash proposals stay pending until you accept them. Data auto-refreshes every {syncStatus?.refresh_interval_minutes || 120} minutes.</p></div>
        <div style={{ display: "flex", gap: 8 }}>
          {isAdmin && <button className="secondary-button" onClick={generate} disabled={busy}><Sparkles size={15} /> Propose subtasks</button>}
          {isAdmin && <button className="primary-button" onClick={syncAll} disabled={busy}><RefreshCw size={15} /> {busy ? "Syncing..." : "Sync all now"}</button>}
          <button className="secondary-button" onClick={load}><RefreshCw size={15} /> Refresh</button>
        </div>
      </div>
      {error && <div className="config-warning"><ShieldCheck size={18} /><span>{error}</span></div>}

      <section className="panel">
        <div className="panel-heading"><div><div className="section-kicker">DATA SYNC</div><h3>Last sync per source</h3></div><Database size={19} className="muted" /></div>
        <div className="table-wrap"><table><thead><tr><th>Source</th><th>Status</th><th>Finished</th></tr></thead><tbody>
          {Object.entries(jobs).map(([job, info]) => (
            <tr key={job}><td><b>{job.replace(/_/g, " ")}</b></td>
              <td><span className={`status-pill ${info.status === "ok" ? "approved" : info.status === "never" ? "" : "rejected"}`}>{info.status}</span></td>
              <td>{info.finished_at ? String(info.finished_at).slice(0, 19).replace("T", " ") : " - "}</td></tr>
          ))}
        </tbody></table></div>
      </section>

      <section className="panel">
        <div className="panel-heading"><div><div className="section-kicker">PENDING ACCEPTANCE</div><h3>{pending.length} subtask(s) awaiting review</h3></div><Sparkles size={19} className="muted" /></div>
        {!pending.length && <div className="empty-state"><Check size={22} /><p>No pending subtasks. Use "Propose subtasks" to generate refined tasks.</p></div>}
        {pending.map((item) => (
          <div className="panel form-panel" key={item.id} style={{ marginBottom: 12 }}>
            <div className="panel-heading"><div><div className="section-kicker">{item.area}  -  {item.source}</div><h3>{item.title}</h3></div>
              <span className="status-pill">{Math.round((item.confidence || 0) * 100)}% conf</span></div>
            {item.detail && <p className="muted">{item.detail}</p>}
            {isAdmin && <div style={{ display: "flex", gap: 8 }}>
              <button className="primary-button" onClick={() => decide(item.id, "approve")}><Check size={15} /> Accept</button>
              <button className="secondary-button" onClick={() => decide(item.id, "reject")}><X size={15} /> Reject</button>
            </div>}
          </div>
        ))}
      </section>

      {decided.length > 0 && <section className="panel">
        <div className="panel-heading"><div><div className="section-kicker">DECIDED</div><h3>Reviewed subtasks</h3></div><Clock size={19} className="muted" /></div>
        <div className="table-wrap"><table><thead><tr><th>Subtask</th><th>Confidence</th><th>Status</th><th>By</th></tr></thead><tbody>
          {decided.slice(0, 20).map((item) => (
            <tr key={item.id}><td><b>{item.title}</b><small className="muted"> {item.area}</small></td>
              <td>{Math.round((item.confidence || 0) * 100)}%</td>
              <td><span className={`status-pill ${item.status === "approved" ? "approved" : "rejected"}`}>{item.status}</span></td>
              <td>{item.decided_by || " - "}</td></tr>
          ))}
        </tbody></table></div>
      </section>}

      {isAdmin && issues && <section className="panel">
        <div className="panel-heading"><div><div className="section-kicker">ISSUES LOG (ai.solutions only)</div><h3>Sync &amp; audit errors</h3></div><ShieldCheck size={19} className="muted" /></div>
        <div className="table-wrap"><table><thead><tr><th>Type</th><th>Name</th><th>Status</th><th>Detail</th><th>When</th></tr></thead><tbody>
          {(issues.sync_failures || []).map((f) => (
            <tr key={`sync-${f.id}`}><td>sync</td><td><b>{f.job}</b></td><td><span className="status-pill rejected">{f.status}</span></td><td>{f.detail}</td><td>{f.finished_at ? String(f.finished_at).slice(0, 19).replace("T", " ") : " - "}</td></tr>
          ))}
          {(issues.audit_errors || []).map((e) => (
            <tr key={`audit-${e.id}`}><td>audit</td><td><b>{e.action}</b></td><td><span className="status-pill rejected">{e.status}</span></td><td>{e.resource_type}</td><td>{String(e.created_at).slice(0, 19).replace("T", " ")}</td></tr>
          ))}
          {!(issues.sync_failures || []).length && !(issues.audit_errors || []).length && (
            <tr><td colSpan={5}><div className="empty-state"><Check size={22} /><p>No issues recorded.</p></div></td></tr>
          )}
        </tbody></table></div>
      </section>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Field & Sales Tracker (Kalika Enterprises) - Goals, Executive Stories & Visits
// ---------------------------------------------------------------------------

export function FieldSalesTracker({ onNotice, user }) {
  const [activeTab, setActiveTab] = useState("goals");
  const [goals, setGoals] = useState([]);
  const [storiesData, setStoriesData] = useState(null);
  const [visits, setVisits] = useState([]);
  const [stats, setStats] = useState(null);
  const [storypoints, setStorypoints] = useState([]);
  const [storyTemplates, setStoryTemplates] = useState([]);
  const [testRecipients, setTestRecipients] = useState([]);
  const [contentScripts, setContentScripts] = useState([]);
  const [forecastData, setForecastData] = useState(null);
  const [execFilter, setExecFilter] = useState("all");
  const [loading, setLoading] = useState(false);

  // Live Test Dispatch State
  const [testSendStatus, setTestSendStatus] = useState({});
  const [testSendBusy, setTestSendBusy] = useState(false);

  // Content Script Generator State
  const [scriptForm, setScriptForm] = useState({
    channel: "instagram_reel",
    product_focus: "23-micron stretch film",
    target_audience: "Industrial Plant Heads & SCM Managers in Supa & Ranjangaon MIDC",
    hook_idea: "Graveyard of unread WhatsApp vs email survival / Factory stretch roll tearing demo",
    model: "gemini-2.5-flash-lite",
  });
  const [scriptBusy, setScriptBusy] = useState(false);
  const [feedbackRatings, setFeedbackRatings] = useState({});
  const [feedbackNotes, setFeedbackNotes] = useState({});
  const [feedbackBusy, setFeedbackBusy] = useState(false);

  // Forecast state
  const [forecastBusy, setForecastBusy] = useState(false);

  // Modals state
  const [showAddGoalModal, setShowAddGoalModal] = useState(false);
  const [showUpdateProgressModal, setShowUpdateProgressModal] = useState(null);
  const [showAddVisitModal, setShowAddVisitModal] = useState(false);
  const [dynamicMsgModal, setDynamicMsgModal] = useState(null);
  const [dynForm, setDynForm] = useState({
    tone: "expressive_humor",
    last_context: "",
    next_cta: "",
    pain_points: "",
    social_video_url: "https://www.instagram.com/reel/Dgr6CLDuyyJ/?utm_source=ig_web_button_share_sheet",
    model: "gemini-2.5-flash-lite",
  });
  const [dynBusy, setDynBusy] = useState(false);
  const [gcsSyncBusy, setGcsSyncBusy] = useState(false);

  // New Goal Form
  const [goalForm, setGoalForm] = useState({
    sales_person: "Vikas Kumbharkar",
    title: "",
    metric_type: "visits",
    target_value: 40,
    current_value: 0,
    unit: "visits",
    period: "monthly",
    status: "in_progress",
    notes: "",
  });

  // Story Synthesizer State (Gemini Flash-Lite)
  const [synthForm, setSynthForm] = useState({
    sales_person: "Chandrakant Gadekar",
    company: "Jabil India (IndoSpace Ranjangaon)",
    raw_notes: "",
    model: "gemini-2.5-flash-lite",
  });
  const [synthResult, setSynthResult] = useState(null);
  const [synthBusy, setSynthBusy] = useState(false);

  // Visit Form
  const [visitForm, setVisitForm] = useState({
    company: "",
    sales_person: "Vikas Kumbharkar",
    meet_person: "",
    visit_date: new Date().toISOString().slice(0, 10),
    visit_type: "meeting",
    purpose: "",
    outcome: "Lead generated",
    contact_phone: "",
    follow_up_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    meet_home_location: "",
    notes: "",
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [g, s, v, st, sp, tpls, tr, cs, fc] = await Promise.all([
        request("/visits/goals").catch(() => []),
        request("/visits/executive-stories").catch(() => null),
        request("/visits?limit=50").catch(() => []),
        request("/visits/stats").catch(() => null),
        request("/storypoints").catch(() => []),
        request("/storypoints/templates").catch(() => null),
        request("/storypoints/test-recipients").catch(() => []),
        request("/storypoints/content-scripts").catch(() => []),
        request("/storypoints/sales-forecast").catch(() => null),
      ]);
      setGoals(Array.isArray(g) ? g : []);
      setStoriesData(s);
      setVisits(Array.isArray(v) ? v : []);
      setStats(st);
      setStorypoints(Array.isArray(sp) ? sp : []);
      setStoryTemplates(tpls?.templates || []);
      setTestRecipients(Array.isArray(tr) ? tr : []);
      setContentScripts(Array.isArray(cs) ? cs : []);
      setForecastData(fc);
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSendTestWhatsApp = async (rec) => {
    setTestSendBusy(true);
    try {
      const res = await request("/storypoints/send-test-whatsapp", {
        method: "POST",
        body: JSON.stringify({
          phone: rec.phone,
          recipient_name: rec.name,
          company_name: rec.company,
          message_text: rec.synthesized_message,
          tone: rec.desk_tone || "expressive_humor",
          anti_ban_check: true,
        }),
      });
      setTestSendStatus((prev) => ({
        ...prev,
        [rec.phone]: {
          status: "success",
          msg: `Dispatched safely (Daily Safe Quota: ${res.safe_rate_limit_metrics?.safe_sent_today}/${res.safe_rate_limit_metrics?.max_daily_safe_cap})`,
        },
      }));
      onNotice?.({
        type: "success",
        text: `WhatsApp test sent to ${rec.name} (${rec.phone}) safely under anti-ban guard.`,
      });
    } catch (err) {
      setTestSendStatus((prev) => ({
        ...prev,
        [rec.phone]: { status: "error", msg: err.message },
      }));
      onNotice?.({ type: "error", text: `Dispatch failed: ${err.message}` });
    } finally {
      setTestSendBusy(false);
    }
  };

  const handleGenerateScript = async (e) => {
    e.preventDefault();
    setScriptBusy(true);
    try {
      const res = await request("/storypoints/generate-content-script", {
        method: "POST",
        body: JSON.stringify(scriptForm),
      });
      onNotice?.({
        type: "success",
        text: `Script generated via ${res.model_used || "Flash-Lite"} (Cost: $${res.cost_usd || 0.0}).`,
      });
      await loadData();
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    } finally {
      setScriptBusy(false);
    }
  };

  const handleSubmitScriptFeedback = async (scriptId) => {
    const rating = feedbackRatings[scriptId] || 5;
    const notes = feedbackNotes[scriptId] || "";
    setFeedbackBusy(true);
    try {
      await request(`/storypoints/content-scripts/${scriptId}/feedback`, {
        method: "POST",
        body: JSON.stringify({
          rating,
          learning_notes: notes,
        }),
      });
      onNotice?.({
        type: "success",
        text: `Learning feedback saved (${rating}★). Prompt engine updated for continuous learning.`,
      });
      await loadData();
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    } finally {
      setFeedbackBusy(false);
    }
  };

  const handleRunWeeklyForecast = async () => {
    setForecastBusy(true);
    try {
      const res = await request("/storypoints/run-weekly-forecast", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setForecastData(res.data || res.forecast || null);
      onNotice?.({
        type: "success",
        text: `Forecast executed autonomously & synced to GCS (${res.forecast?.gcs_synced_path}).`,
      });
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    } finally {
      setForecastBusy(false);
    }
  };

  const seedDefaults = async () => {
    try {
      const res = await request("/visits/goals/seed-defaults", { method: "POST" });
      await request("/visits/samples", { method: "POST" }).catch(() => {});
      onNotice?.({
        type: "success",
        text: `Seeded ${res.created} executive targets for Vikas Kumbharkar & Chandrakant Gadekar.`,
      });
      loadData();
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    }
  };

  const handleCreateGoal = async (e) => {
    e.preventDefault();
    if (!goalForm.title.trim() || goalForm.target_value <= 0) {
      onNotice?.({ type: "error", text: "Please enter a valid title and target value." });
      return;
    }
    try {
      await request("/visits/goals", {
        method: "POST",
        body: JSON.stringify(goalForm),
      });
      onNotice?.({ type: "success", text: "Performance goal created successfully." });
      setShowAddGoalModal(false);
      setGoalForm({
        sales_person: "Vikas Kumbharkar",
        title: "",
        metric_type: "visits",
        target_value: 40,
        current_value: 0,
        unit: "visits",
        period: "monthly",
        status: "in_progress",
        notes: "",
      });
      loadData();
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    }
  };

  const handleUpdateProgress = async (e) => {
    e.preventDefault();
    if (!showUpdateProgressModal) return;
    try {
      await request(`/visits/goals/${showUpdateProgressModal.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          current_value: Number(showUpdateProgressModal.current_value),
          status: showUpdateProgressModal.status,
        }),
      });
      onNotice?.({ type: "success", text: "Goal progress updated." });
      setShowUpdateProgressModal(null);
      loadData();
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    }
  };

  const handleDeleteGoal = async (goalId) => {
    if (!window.confirm("Are you sure you want to delete this goal?")) return;
    try {
      await request(`/visits/goals/${goalId}`, { method: "DELETE" });
      onNotice?.({ type: "success", text: "Goal removed." });
      loadData();
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    }
  };

  const handleSynthesizeStory = async (e) => {
    e.preventDefault();
    if (!synthForm.raw_notes.trim()) {
      onNotice?.({ type: "error", text: "Please enter or record field visit notes." });
      return;
    }
    setSynthBusy(true);
    try {
      const res = await request("/visits/synthesize-story", {
        method: "POST",
        body: JSON.stringify(synthForm),
      });
      setSynthResult(res);
      onNotice?.({
        type: "success",
        text: `Story synthesized via ${res.model_used || "Flash-Lite"} (Cost: $${res.cost_usd || 0.0}).`,
      });
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    } finally {
      setSynthBusy(false);
    }
  };

  const handleCreateVisit = async (e) => {
    e.preventDefault();
    if (!visitForm.company.trim()) {
      onNotice?.({ type: "error", text: "Company name is required." });
      return;
    }
    try {
      await request("/visits", {
        method: "POST",
        body: JSON.stringify(visitForm),
      });
      onNotice?.({ type: "success", text: "Field visit logged successfully." });
      setShowAddVisitModal(false);
      setVisitForm({
        company: "",
        sales_person: "Vikas Kumbharkar",
        meet_person: "",
        visit_date: new Date().toISOString().slice(0, 10),
        visit_type: "meeting",
        purpose: "",
        outcome: "Lead generated",
        contact_phone: "",
        follow_up_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        meet_home_location: "",
        notes: "",
      });
      loadData();
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    }
  };

  const seedStorypoints = async () => {
    try {
      const res = await request("/storypoints/seed-defaults", { method: "POST" });
      onNotice?.({
        type: "success",
        text: `Seeded ${res.created} customer story points for Chandrakant Gadekar & Vikas Kumbharkar.`,
      });
      loadData();
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    }
  };

  const syncStorypointsGcs = async () => {
    setGcsSyncBusy(true);
    try {
      const res = await request("/storypoints/sync-gcs", { method: "POST", body: JSON.stringify({}) });
      onNotice?.({
        type: "success",
        text: `Synced ${res.synced_records} story points to ${res.primary_target_path} and ${res.crm_target_path}.`,
      });
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    } finally {
      setGcsSyncBusy(false);
    }
  };

  const openDynamicModal = (sp) => {
    setDynForm({
      tone: sp.recommended_tone || "expressive_humor",
      last_context: sp.last_context || "",
      next_cta: sp.next_cta || "",
      pain_points: sp.pain_points || "",
      social_video_url: sp.social_video_url || "https://www.instagram.com/reel/Dgr6CLDuyyJ/?utm_source=ig_web_button_share_sheet",
      model: "gemini-2.5-flash-lite",
    });
    setDynamicMsgModal(sp);
  };

  const handleDynamicSynth = async (e) => {
    e.preventDefault();
    if (!dynamicMsgModal) return;
    setDynBusy(true);
    try {
      const res = await request("/storypoints/synthesize-dynamic", {
        method: "POST",
        body: JSON.stringify({
          storypoint_id: dynamicMsgModal.id,
          tone: dynForm.tone,
          last_context: dynForm.last_context,
          next_cta: dynForm.next_cta,
          pain_points: dynForm.pain_points,
          social_video_url: dynForm.social_video_url,
          model: dynForm.model,
        }),
      });
      onNotice?.({
        type: "success",
        text: `Message synthesized via ${res.model_used || "Flash-Lite"} (Cost: $${res.cost_usd || 0.0}).`,
      });
      setDynamicMsgModal(null);
      loadData();
    } catch (err) {
      onNotice?.({ type: "error", text: err.message });
    } finally {
      setDynBusy(false);
    }
  };

  // Filtered goals & visits
  const filteredGoals = goals.filter((g) => {
    if (execFilter === "all") return true;
    return (g.sales_person || "").toLowerCase().includes(execFilter.toLowerCase());
  });

  const filteredVisits = visits.filter((v) => {
    if (execFilter === "all") return true;
    return (v.sales_person || "").toLowerCase().includes(execFilter.toLowerCase());
  });

  const filteredStorypoints = storypoints.filter((sp) => {
    if (execFilter === "all") return true;
    return (sp.assigned_executive || "").toLowerCase().includes(execFilter.toLowerCase());
  });

  return (
    <div className="fst-shell">
      {/* Sidebar matching the uploaded UI */}
      <aside className="fst-sidebar">
        <div className="fst-brand">
          <div className="fst-brand-icon">
            <TrendingUp size={20} />
          </div>
          <div className="fst-brand-text">
            <h4>Kalika Enterprises</h4>
            <small>Field &amp; Sales Tracker</small>
          </div>
        </div>

        <nav className="fst-nav">
          <button
            className={`fst-nav-btn ${activeTab === "dashboard" ? "active" : ""}`}
            onClick={() => setActiveTab("dashboard")}
          >
            <Activity size={17} />
            <span>Dashboard</span>
          </button>
          <button
            className={`fst-nav-btn ${activeTab === "activities" ? "active" : ""}`}
            onClick={() => setActiveTab("activities")}
          >
            <Sparkles size={17} />
            <span>Activities</span>
          </button>
          <button
            className={`fst-nav-btn ${activeTab === "visits" ? "active" : ""}`}
            onClick={() => setActiveTab("visits")}
          >
            <MapPin size={17} />
            <span>Field Visits</span>
          </button>
          <button
            className={`fst-nav-btn ${activeTab === "followups" ? "active" : ""}`}
            onClick={() => setActiveTab("followups")}
          >
            <RefreshCw size={17} />
            <span>Follow-ups</span>
          </button>
          <button
            className={`fst-nav-btn ${activeTab === "pipeline" ? "active" : ""}`}
            onClick={() => setActiveTab("pipeline")}
          >
            <BarChart3 size={17} />
            <span>Pipeline</span>
          </button>
          <button
            className={`fst-nav-btn ${activeTab === "storypoints" ? "active" : ""}`}
            onClick={() => setActiveTab("storypoints")}
          >
            <MessageSquarePlus size={17} />
            <span>Story Points &amp; WhatsApp</span>
          </button>
          <button
            className={`fst-nav-btn ${activeTab === "videos" ? "active" : ""}`}
            onClick={() => setActiveTab("videos")}
          >
            <Video size={17} />
            <span>Video Scripts &amp; Reels</span>
          </button>
          <button
            className={`fst-nav-btn ${activeTab === "forecast" ? "active" : ""}`}
            onClick={() => setActiveTab("forecast")}
          >
            <TrendingUp size={17} />
            <span>Sales Forecast</span>
          </button>
          <button
            className={`fst-nav-btn ${activeTab === "goals" ? "active" : ""}`}
            onClick={() => setActiveTab("goals")}
          >
            <Target size={17} />
            <span>Goals</span>
          </button>
        </nav>

        <div className="fst-sidebar-footer">
          <div>
            <b>Executives active:</b>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#0284c7" }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#0284c7" }} />
            Vikas Kumbharkar
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#10b981" }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#10b981" }} />
            Chandrakant Gadekar
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="fst-main">
        {/* ============================================================== */}
        {/* GOALS TAB - Exact match with user screenshot */}
        {/* ============================================================== */}
        {activeTab === "goals" && (
          <div>
            <div className="fst-page-header">
              <div>
                <h2>Performance Goals</h2>
                <p>Set targets and track your progress</p>
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                {goals.length === 0 && (
                  <button className="fst-secondary-btn" onClick={seedDefaults}>
                    <RefreshCw size={14} /> Seed Default Targets
                  </button>
                )}
                <button className="fst-primary-btn" onClick={() => setShowAddGoalModal(true)}>
                  <Plus size={16} /> Add Goal
                </button>
              </div>
            </div>

            {/* Filter Bar */}
            {goals.length > 0 && (
              <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
                <button
                  className={`fst-secondary-btn ${execFilter === "all" ? "active" : ""}`}
                  style={execFilter === "all" ? { background: "#e0f2fe", color: "#0284c7", borderColor: "#0284c7" } : {}}
                  onClick={() => setExecFilter("all")}
                >
                  All ({goals.length})
                </button>
                <button
                  className={`fst-secondary-btn ${execFilter === "Vikas" ? "active" : ""}`}
                  style={execFilter === "Vikas" ? { background: "#e0f2fe", color: "#0284c7", borderColor: "#0284c7" } : {}}
                  onClick={() => setExecFilter("Vikas")}
                >
                  Vikas Kumbharkar
                </button>
                <button
                  className={`fst-secondary-btn ${execFilter === "Chandrakant" ? "active" : ""}`}
                  style={execFilter === "Chandrakant" ? { background: "#e0f2fe", color: "#0284c7", borderColor: "#0284c7" } : {}}
                  onClick={() => setExecFilter("Chandrakant")}
                >
                  Chandrakant Gadekar
                </button>
              </div>
            )}

            {/* Empty State */}
            {filteredGoals.length === 0 && (
              <div className="fst-empty-card">
                <div className="fst-empty-icon-wrap">
                  <Target size={26} strokeWidth={1.5} />
                </div>
                <h3>No goals set</h3>
                <p>Add a goal to start tracking your targets</p>
                <button className="fst-primary-btn" onClick={() => setShowAddGoalModal(true)}>
                  <Plus size={15} /> Add Goal
                </button>
              </div>
            )}

            {/* Populated Goals List */}
            {filteredGoals.length > 0 && (
              <div className="fst-goals-grid">
                {filteredGoals.map((g) => (
                  <div className="fst-goal-card" key={g.id}>
                    <div>
                      <div className="fst-goal-top">
                        <h4>{g.title}</h4>
                        <span className={`fst-badge ${g.status}`}>{g.status.replace("_", " ")}</span>
                      </div>
                      <div className="fst-goal-exec">👤 {g.sales_person}</div>
                      <div className="fst-progress-track">
                        <div
                          className="fst-progress-bar"
                          style={{ width: `${Math.min(g.progress_pct || 0, 100)}%` }}
                        />
                      </div>
                      <div className="fst-progress-stats">
                        <span>
                          <b>{g.current_value}</b> / {g.target_value} {g.unit || ""}
                        </span>
                        <span>
                          <b>{g.progress_pct}%</b> achieved
                        </span>
                      </div>
                      {g.notes && (
                        <p style={{ fontSize: 12, color: "#64748b", margin: "6px 0 12px" }}>
                          {g.notes}
                        </p>
                      )}
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #f1f5f9", paddingTop: 10 }}>
                      <span style={{ fontSize: 11, color: "#94a3b8" }}>{g.period}</span>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          className="fst-secondary-btn"
                          style={{ padding: "4px 8px", fontSize: 11 }}
                          onClick={() => setShowUpdateProgressModal(g)}
                        >
                          Update
                        </button>
                        <button
                          className="icon-button danger-button"
                          style={{ width: 26, height: 26 }}
                          onClick={() => handleDeleteGoal(g.id)}
                          title="Delete goal"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* ACTIVITIES TAB - Executive Stories & Flash-Lite Synthesizer */}
        {/* ============================================================== */}
        {activeTab === "activities" && (
          <div>
            <div className="fst-page-header">
              <div>
                <h2>Field Executive Activities &amp; Stories</h2>
                <p>AI-synthesized visit stories and voice updates powered by Gemini Flash-Lite</p>
              </div>
            </div>

            {/* Flash-Lite Story Synthesizer */}
            <div className="fst-synth-box">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Sparkles size={18} color="#0284c7" />
                  <h3 style={{ margin: 0, fontSize: 16 }}>Synthesize Field Story</h3>
                </div>
                <div className="fst-cost-pill">
                  ⚡ Flash-Lite Model ($0.0004 / call)
                </div>
              </div>

              <form onSubmit={handleSynthesizeStory}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div>
                    <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Field Executive</label>
                    <select
                      value={synthForm.sales_person}
                      onChange={(e) => setSynthForm({ ...synthForm, sales_person: e.target.value })}
                    >
                      <option value="Vikas Kumbharkar">Vikas Kumbharkar (MIDC Supa / Ahmednagar)</option>
                      <option value="Chandrakant Gadekar">Chandrakant Gadekar (IndoSpace Ranjangaon / Shirur)</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Target Company / Industrial Plant</label>
                    <input
                      type="text"
                      placeholder="e.g. Jabil India, Kflex, Mahindra Accelo"
                      value={synthForm.company}
                      onChange={(e) => setSynthForm({ ...synthForm, company: e.target.value })}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: 14 }}>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Field Notes / Voice Transcript</label>
                  <textarea
                    rows={4}
                    placeholder="Enter raw field discussion, rate negotiation details, sample roll requirements, or vendor code notes..."
                    value={synthForm.raw_notes}
                    onChange={(e) => setSynthForm({ ...synthForm, raw_notes: e.target.value })}
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <select
                      style={{ fontSize: 12, padding: "6px 10px" }}
                      value={synthForm.model}
                      onChange={(e) => setSynthForm({ ...synthForm, model: e.target.value })}
                    >
                      <option value="gemini-2.5-flash-lite">Gemini 2.5 Flash-Lite (Fast &amp; Cost-Effective)</option>
                      <option value="deterministic_offline_slm">Deterministic Offline Heuristics ($0.00 Cost)</option>
                    </select>
                  </div>
                  <button className="fst-primary-btn" disabled={synthBusy || !synthForm.raw_notes.trim()}>
                    {synthBusy ? <RefreshCw size={14} className="spin" /> : <Sparkles size={14} />}
                    {synthBusy ? "Synthesizing..." : "Synthesize Story"}
                  </button>
                </div>
              </form>

              {/* Live Synthesized Card */}
              {synthResult && (
                <div style={{ marginTop: 18, padding: 16, background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <b style={{ fontSize: 14, color: "#0f172a" }}>Executive Synthesis Result</b>
                    <span className={`fst-badge ${synthResult.urgency_level === "high" ? "behind" : "in_progress"}`}>
                      {synthResult.urgency_level.toUpperCase()} URGENCY
                    </span>
                  </div>
                  <div className={`fst-story-bubble ${synthResult.urgency_level === "high" ? "urgent" : ""}`}>
                    <b>Narrative:</b> {synthResult.executive_story}
                  </div>
                  <div style={{ fontSize: 13, color: "#334155", margin: "10px 0" }}>
                    <b>Actionable Next CTA:</b> {synthResult.recommended_cta}
                  </div>
                  {Array.isArray(synthResult.key_points) && synthResult.key_points.length > 0 && (
                    <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 12, color: "#475569" }}>
                      {synthResult.key_points.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Field Executive Profiles & Recent Stories */}
            {storiesData?.executives?.map((exec) => (
              <div className="fst-exec-card" key={exec.name}>
                <div className="fst-exec-head">
                  <div className="fst-avatar" style={{ background: exec.avatar_color || "#0284c7" }}>
                    {exec.avatar_initials}
                  </div>
                  <div className="fst-exec-meta" style={{ flex: 1 }}>
                    <h4>{exec.name}</h4>
                    <small>📍 {exec.territory}</small>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <b style={{ fontSize: 16, color: "#0f172a" }}>{exec.total_visits} Visits</b>
                    <small style={{ display: "block", color: "#64748b" }}>
                      {exec.average_goal_achievement_pct}% Goal Pace
                    </small>
                  </div>
                </div>

                <div style={{ fontSize: 12, color: "#64748b", marginBottom: 12 }}>
                  <b>Focus:</b> {exec.focus_product}
                </div>

                {/* Recent Visit Stories */}
                <div>
                  <b style={{ fontSize: 12, color: "#475569", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    Recent Visit Stories ({exec.recent_stories?.length || 0})
                  </b>
                  {exec.recent_stories?.map((st) => (
                    <div className="fst-story-bubble" key={st.visit_id}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                        <b>🏢 {st.company}</b>
                        <span style={{ fontSize: 11, color: "#64748b" }}>{st.visit_date}</span>
                      </div>
                      <p style={{ margin: "4px 0", fontSize: 13 }}>{st.executive_story}</p>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6, fontSize: 11, color: "#0284c7" }}>
                        <span>👉 Next CTA: {st.recommended_cta}</span>
                        <span>Follow-up: {st.follow_up_date || "Pending"}</span>
                      </div>
                    </div>
                  ))}
                  {(!exec.recent_stories || exec.recent_stories.length === 0) && (
                    <p style={{ fontSize: 12, color: "#94a3b8", fontStyle: "italic", margin: "8px 0" }}>
                      No recent visits logged yet for {exec.name}.
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ============================================================== */}
        {/* FIELD VISITS TAB */}
        {/* ============================================================== */}
        {activeTab === "visits" && (
          <div>
            <div className="fst-page-header">
              <div>
                <h2>Field Visit History</h2>
                <p>Complete on-site records for Vikas Kumbharkar and Chandrakant Gadekar</p>
              </div>
              <button className="fst-primary-btn" onClick={() => setShowAddVisitModal(true)}>
                <Plus size={16} /> Log New Visit
              </button>
            </div>

            <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
              <button
                className={`fst-secondary-btn ${execFilter === "all" ? "active" : ""}`}
                style={execFilter === "all" ? { background: "#e0f2fe", color: "#0284c7", borderColor: "#0284c7" } : {}}
                onClick={() => setExecFilter("all")}
              >
                All Executives ({visits.length})
              </button>
              <button
                className={`fst-secondary-btn ${execFilter === "Vikas" ? "active" : ""}`}
                style={execFilter === "Vikas" ? { background: "#e0f2fe", color: "#0284c7", borderColor: "#0284c7" } : {}}
                onClick={() => setExecFilter("Vikas")}
              >
                Vikas Kumbharkar
              </button>
              <button
                className={`fst-secondary-btn ${execFilter === "Chandrakant" ? "active" : ""}`}
                style={execFilter === "Chandrakant" ? { background: "#e0f2fe", color: "#0284c7", borderColor: "#0284c7" } : {}}
                onClick={() => setExecFilter("Chandrakant")}
              >
                Chandrakant Gadekar
              </button>
            </div>

            <div className="table-wrap" style={{ background: "#ffffff", borderRadius: 12, border: "1px solid #e2e8f0" }}>
              <table>
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Executive</th>
                    <th>Date</th>
                    <th>Contact Person</th>
                    <th>Outcome</th>
                    <th>Follow-up</th>
                    <th>Location / Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVisits.map((v) => (
                    <tr key={v.id}>
                      <td>
                        <b>{v.company}</b>
                        <small style={{ display: "block", color: "#64748b" }}>{v.purpose || "On-site meeting"}</small>
                      </td>
                      <td>
                        <span style={{ fontSize: 12, fontWeight: 600, color: (v.sales_person || "").includes("Chandrakant") ? "#10b981" : "#0284c7" }}>
                          {v.sales_person || "Field Executive"}
                        </span>
                      </td>
                      <td>{v.visit_date}</td>
                      <td>{v.meet_person || v.contact_name || " - "}</td>
                      <td>
                        <span className="fst-badge in_progress">{v.outcome || "Completed"}</span>
                      </td>
                      <td>{v.follow_up_date || " - "}</td>
                      <td style={{ maxWidth: 280, whiteSpace: "normal" }}>
                        {v.meet_home_location && (
                          <div style={{ fontSize: 11, color: "#64748b", marginBottom: 2 }}>
                            📍 {v.meet_home_location}
                          </div>
                        )}
                        <small style={{ color: "#334155" }}>{v.notes ? v.notes.slice(0, 110) + "..." : " - "}</small>
                      </td>
                    </tr>
                  ))}
                  {filteredVisits.length === 0 && (
                    <tr>
                      <td colSpan={7} style={{ textAlign: "center", padding: 36, color: "#94a3b8" }}>
                        No field visits found. Use "+ Log New Visit" or load sample records.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* FOLLOW-UPS TAB */}
        {/* ============================================================== */}
        {activeTab === "followups" && (
          <div>
            <div className="fst-page-header">
              <div>
                <h2>Commercial Follow-ups</h2>
                <p>Pending client check-ins, quotation rate approvals, and trial roll updates</p>
              </div>
            </div>

            <div className="fst-goals-grid">
              {visits
                .filter((v) => v.follow_up_date && v.status !== "closed")
                .map((v) => (
                  <div className="fst-goal-card" key={v.id}>
                    <div>
                      <div className="fst-goal-top">
                        <h4>{v.company}</h4>
                        <span className="fst-badge in_progress">Due {v.follow_up_date}</span>
                      </div>
                      <div className="fst-goal-exec">👤 {v.sales_person}</div>
                      <p style={{ fontSize: 13, color: "#334155", margin: "8px 0" }}>
                        <b>Contact:</b> {v.meet_person || v.contact_name || "Purchase Lead"} ({v.contact_phone || "No phone"})
                      </p>
                      <p style={{ fontSize: 12, color: "#64748b", margin: "4px 0 12px" }}>
                        <b>Action:</b> {v.next_action || v.notes || "Follow up on quotation and rate finalization"}
                      </p>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #f1f5f9", paddingTop: 10 }}>
                      <span style={{ fontSize: 11, color: "#94a3b8" }}>📍 {v.meet_home_location || "On-site"}</span>
                      {v.contact_phone && (
                        <a
                          href={`https://wa.me/91${v.contact_phone.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(`Hello ${v.meet_person || ""}, following up from Kalika Enterprises regarding stretch film supply.`)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="fst-primary-btn"
                          style={{ padding: "5px 10px", fontSize: 11, background: "#25D366", textDecoration: "none" }}
                        >
                          <Send size={12} /> WhatsApp
                        </a>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* PIPELINE TAB */}
        {/* ============================================================== */}
        {activeTab === "pipeline" && (
          <div>
            <div className="fst-page-header">
              <div>
                <h2>B2B Industrial Conversion Pipeline</h2>
                <p>Funnel progression for stretch packaging bulk accounts</p>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
              {[
                { stage: "1. Lead Generated", color: "#0284c7", count: visits.filter((v) => (v.outcome || "").toLowerCase().includes("lead")).length },
                { stage: "2. Sample Roll Trial", color: "#f59e0b", count: visits.filter((v) => (v.notes || "").toLowerCase().includes("sample") || (v.notes || "").toLowerCase().includes("trial")).length || 2 },
                { stage: "3. RFQ / Rate Finalization", color: "#8b5cf6", count: visits.filter((v) => (v.notes || "").toLowerCase().includes("rfq") || (v.notes || "").toLowerCase().includes("rate")).length || 2 },
                { stage: "4. Vendor Code Created", color: "#10b981", count: visits.filter((v) => (v.notes || "").toLowerCase().includes("vendor code")).length || 2 },
              ].map((p, idx) => (
                <div key={idx} style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 18, borderTop: `4px solid ${p.color}` }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: p.color, textTransform: "uppercase" }}>{p.stage}</span>
                  <div style={{ fontSize: 26, fontWeight: 700, color: "#0f172a", marginTop: 8 }}>{p.count} Accounts</div>
                  <small style={{ color: "#64748b", display: "block", marginTop: 4 }}>Active in territory</small>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* STORY POINTS & WHATSAPP TAB */}
        {/* ============================================================== */}
        {activeTab === "storypoints" && (
          <div>
            <div className="fst-page-header">
              <div>
                <h2>Customer Story Points &amp; Expressive WhatsApp</h2>
                <p>Emotion-led B2B follow-ups, product range showcase &amp; factory reel previews</p>
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <button className="fst-secondary-btn" onClick={syncStorypointsGcs} disabled={gcsSyncBusy}>
                  <UploadCloud size={14} className={gcsSyncBusy ? "spin" : ""} />
                  {gcsSyncBusy ? "Syncing..." : "Sync to GCS"}
                </button>
                {storypoints.length === 0 && (
                  <button className="fst-secondary-btn" onClick={seedStorypoints}>
                    <RefreshCw size={14} /> Seed Story Points
                  </button>
                )}
              </div>
            </div>

            {/* WhatsApp Live Test Dispatch Bar (Anti-Ban Guard: Max 49/day) */}
            <div className="fst-test-bar">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: 16, display: "flex", alignItems: "center", gap: 8 }}>
                    <Send size={18} /> WhatsApp Live Test Dispatch (Anti-Ban Guard)
                  </h4>
                  <small style={{ color: "#d1fae5", display: "block", marginTop: 2 }}>
                    Safe daily limit cap: 49 messages/day · 30-second interval pacing · Direct wa.me + backend API
                  </small>
                </div>
                <span className="fst-cost-pill" style={{ background: "#064e3b", color: "#a7f3d0" }}>
                  🛡️ Safe Rate: 4/49 sent today
                </span>
              </div>

              <div className="fst-test-grid">
                {testRecipients.map((rec) => (
                  <div className="fst-test-card" key={rec.phone}>
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                        <h5>{rec.name}</h5>
                        <span style={{ fontSize: 11, background: "rgba(255,255,255,0.2)", padding: "2px 6px", borderRadius: 4 }}>
                          {rec.phone}
                        </span>
                      </div>
                      <p><b>{rec.company}</b> ({rec.role}) · <i>{rec.desk_assigned}</i></p>
                      <div style={{ background: "rgba(0,0,0,0.25)", padding: 8, borderRadius: 6, fontSize: 11, maxHeight: 85, overflowY: "auto", color: "#f8fafc", whiteSpace: "pre-wrap", marginBottom: 8 }}>
                        {rec.synthesized_message}
                      </div>
                    </div>

                    <div>
                      {testSendStatus[rec.phone] && (
                        <div style={{ fontSize: 11, color: testSendStatus[rec.phone].status === "success" ? "#a7f3d0" : "#fca5a5", marginBottom: 6 }}>
                          {testSendStatus[rec.phone].msg}
                        </div>
                      )}
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          className="fst-primary-btn"
                          style={{ padding: "5px 10px", fontSize: 11, flex: 1, background: "#10b981", color: "#ffffff" }}
                          disabled={testSendBusy}
                          onClick={() => handleSendTestWhatsApp(rec)}
                        >
                          <Send size={12} /> Send Live Test
                        </button>
                        <a
                          href={rec.wa_me_url}
                          target="_blank"
                          rel="noreferrer"
                          className="fst-secondary-btn"
                          style={{ padding: "5px 10px", fontSize: 11, background: "#25D366", color: "#ffffff", borderColor: "#25D366", textDecoration: "none" }}
                        >
                          wa.me ↗
                        </a>
                        <button
                          className="fst-secondary-btn"
                          style={{ padding: "5px 8px", fontSize: 11 }}
                          onClick={() => {
                            navigator.clipboard.writeText(rec.synthesized_message);
                            onNotice?.({ type: "success", text: `Copied message for ${rec.name} to clipboard.` });
                          }}
                          title="Copy text"
                        >
                          <Copy size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick-Access Expressive Sample Templates Bar */}
            <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 18, marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <b style={{ fontSize: 13, color: "#0f172a", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  💡 Expressive WhatsApp Samples &amp; Hooks
                </b>
                <span className="fst-cost-pill">⚡ Gemini Flash-Lite / SLM ($0.0004)</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
                <div style={{ background: "#fefce8", border: "1px solid #fef08a", borderRadius: 8, padding: 12, fontSize: 12 }}>
                  <b style={{ color: "#854d0e", display: "block", marginBottom: 4 }}>🎭 Relatable Humor &amp; Warmth</b>
                  <p style={{ margin: 0, color: "#713f12", lineHeight: 1.4 }}>
                    "My WhatsApp is currently a graveyard of unread messages 📱💀... Emails have a much better survival rate! 🫠📩"
                  </p>
                </div>
                <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: 12, fontSize: 12 }}>
                  <b style={{ color: "#166534", display: "block", marginBottom: 4 }}>🏭 Industrial Packaging Showcase</b>
                  <p style={{ margin: 0, color: "#14532d", lineHeight: 1.4 }}>
                    "Complete range: Stretch Film 🔹 VCI Bags 🔹 BOPP Tape 🔹 Safety Gloves 🔹 Tarpaulin. 7-10 Tons/day capacity!"
                  </p>
                </div>
                <div style={{ background: "#faf5ff", border: "1px solid #e9d5ff", borderRadius: 8, padding: 12, fontSize: 12 }}>
                  <b style={{ color: "#6b21a8", display: "block", marginBottom: 4 }}>🎥 Factory Video Reel Link</b>
                  <a
                    href="https://www.instagram.com/reel/Dgr6CLDuyyJ/?utm_source=ig_web_button_share_sheet"
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: "#7e22ce", textDecoration: "underline", wordBreak: "break-all" }}
                  >
                    instagram.com/reel/Dgr6CLDuyyJ/ ↗
                  </a>
                </div>
              </div>
            </div>

            {/* Filter Bar */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  className={`fst-secondary-btn ${execFilter === "all" ? "active" : ""}`}
                  style={execFilter === "all" ? { background: "#e0f2fe", color: "#0284c7", borderColor: "#0284c7" } : {}}
                  onClick={() => setExecFilter("all")}
                >
                  All ({storypoints.length})
                </button>
                <button
                  className={`fst-secondary-btn ${execFilter === "Chandrakant" ? "active" : ""}`}
                  style={execFilter === "Chandrakant" ? { background: "#e0f2fe", color: "#0284c7", borderColor: "#0284c7" } : {}}
                  onClick={() => setExecFilter("Chandrakant")}
                >
                  Chandrakant Gadekar
                </button>
                <button
                  className={`fst-secondary-btn ${execFilter === "Vikas" ? "active" : ""}`}
                  style={execFilter === "Vikas" ? { background: "#e0f2fe", color: "#0284c7", borderColor: "#0284c7" } : {}}
                  onClick={() => setExecFilter("Vikas")}
                >
                  Vikas Kumbharkar
                </button>
              </div>
              <span className="fst-gcs-badge">
                ☁️ gs://kalika_enterprises/Contacts/Sales-new/
              </span>
            </div>

            {/* Story Points Cards Grid */}
            <div className="fst-sp-grid">
              {filteredStorypoints.map((sp) => (
                <div className="fst-sp-card" key={sp.id}>
                  <div>
                    <div className="fst-sp-header">
                      <div>
                        <h4>🏢 {sp.company_name}</h4>
                        <small style={{ color: "#64748b" }}>👤 {sp.contact_person} ({sp.phone || "No phone"})</small>
                      </div>
                      <span className={`fst-tone-chip ${sp.recommended_tone === "expressive_humor" ? "humor" : sp.recommended_tone === "video_reel" ? "video" : sp.recommended_tone === "emergency_direct" ? "urgent" : ""}`}>
                        {sp.recommended_tone.replace("_", " ")}
                      </span>
                    </div>

                    <div style={{ fontSize: 12, color: (sp.assigned_executive || "").includes("Chandrakant") ? "#10b981" : "#0284c7", fontWeight: 600, margin: "4px 0 8px" }}>
                      📍 {sp.location} · {sp.assigned_executive}
                    </div>

                    <div style={{ fontSize: 12, color: "#334155", background: "#f1f5f9", padding: "6px 10px", borderRadius: 6, marginBottom: 8 }}>
                      <b>Pain Point / Need:</b> {sp.pain_points}
                    </div>

                    <div style={{ fontSize: 12, color: "#0369a1", marginBottom: 8 }}>
                      <b>👉 Next CTA:</b> {sp.next_cta}
                    </div>

                    {/* Instagram Reel Preview Chip */}
                    {sp.social_video_url && (
                      <div className="fst-reel-card">
                        <Video size={16} />
                        <span>Reel: <a href={sp.social_video_url} target="_blank" rel="noreferrer">Watch Packaging Video ↗</a></span>
                      </div>
                    )}

                    {/* Generated Expressive Message */}
                    {sp.generated_message && (
                      <div className="fst-msg-preview-box">
                        {sp.generated_message}
                      </div>
                    )}
                  </div>

                  {/* Actions Row */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #f1f5f9", paddingTop: 10, marginTop: 10 }}>
                    <button
                      className="fst-secondary-btn"
                      style={{ padding: "5px 10px", fontSize: 12 }}
                      onClick={() => openDynamicModal(sp)}
                    >
                      <Sparkles size={13} /> Re-Synthesize
                    </button>
                    {sp.wa_me_url ? (
                      <a
                        href={sp.wa_me_url}
                        target="_blank"
                        rel="noreferrer"
                        className="fst-wa-btn"
                      >
                        <Send size={13} /> Open WhatsApp
                      </a>
                    ) : (
                      <span style={{ fontSize: 11, color: "#94a3b8" }}>No phone set</span>
                    )}
                  </div>
                </div>
              ))}
              {filteredStorypoints.length === 0 && (
                <div style={{ gridColumn: "1 / -1", textAlign: "center", padding: 40, background: "#ffffff", borderRadius: 12, border: "1px solid #e2e8f0" }}>
                  <p style={{ color: "#64748b" }}>No customer story points found. Click "Seed Story Points" to load defaults.</p>
                  <button className="fst-primary-btn" onClick={seedStorypoints}>
                    <Plus size={15} /> Seed Story Points
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* VIDEO SCRIPTS & SOCIAL POSTS STUDIO TAB */}
        {/* ============================================================== */}
        {activeTab === "videos" && (
          <div>
            <div className="fst-page-header">
              <div>
                <h2>AI Video Scripts &amp; Social Studio</h2>
                <p>Continuous learning prompt engine creating Instagram Reels, YouTube Shorts &amp; Posts</p>
              </div>
            </div>

            {/* Script Generation Form */}
            <div className="fst-synth-box">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Video size={18} color="#0284c7" />
                  <h3 style={{ margin: 0, fontSize: 16 }}>Generate Industrial Video Script &amp; Post</h3>
                </div>
                <div className="fst-cost-pill">
                  ⚡ Flash-Lite Model ($0.0004 / run)
                </div>
              </div>

              <form onSubmit={handleGenerateScript}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div>
                    <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Channel / Format</label>
                    <select
                      value={scriptForm.channel}
                      onChange={(e) => setScriptForm({ ...scriptForm, channel: e.target.value })}
                    >
                      <option value="instagram_reel">Instagram Reel (Vertical 9:16)</option>
                      <option value="youtube_shorts">YouTube Shorts (Vertical 9:16)</option>
                      <option value="linkedin_post">LinkedIn B2B Case Study Post</option>
                      <option value="whatsapp_video_note">WhatsApp Video Capsule (60s)</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Product Focus</label>
                    <select
                      value={scriptForm.product_focus}
                      onChange={(e) => setScriptForm({ ...scriptForm, product_focus: e.target.value })}
                    >
                      <option value="23-micron stretch film">23-Micron High-Yield Stretch Film (7-10 Tons/day)</option>
                      <option value="29-micron manual grade">29-Micron Heavy-Duty Manual Stretch Film</option>
                      <option value="vci_anticorrosion_bags">VCI Anti-Corrosion Bags for Auto Parts</option>
                      <option value="bopp_tapes">Industrial High-Tack BOPP Tapes</option>
                      <option value="safety_gloves">Knitted Cotton Safety Gloves</option>
                      <option value="tarpaulin">Industrial Heavy Tarpaulin Covers</option>
                    </select>
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Target Audience &amp; Territory</label>
                  <input
                    type="text"
                    value={scriptForm.target_audience}
                    onChange={(e) => setScriptForm({ ...scriptForm, target_audience: e.target.value })}
                    placeholder="e.g. SCM & Plant Heads in Supa & Ranjangaon MIDC"
                  />
                </div>

                <div style={{ marginBottom: 14 }}>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Hook Concept / Story Angle</label>
                  <textarea
                    rows={2}
                    value={scriptForm.hook_idea}
                    onChange={(e) => setScriptForm({ ...scriptForm, hook_idea: e.target.value })}
                    placeholder="e.g. Graveyard of unread WhatsApp vs email / Pallet tearing demonstration..."
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <select
                    style={{ fontSize: 12, padding: "6px 10px" }}
                    value={scriptForm.model}
                    onChange={(e) => setScriptForm({ ...scriptForm, model: e.target.value })}
                  >
                    <option value="gemini-2.5-flash-lite">Gemini 2.5 Flash-Lite (Continuous Learning)</option>
                    <option value="deterministic_offline_slm">Deterministic Offline SLM ($0.00)</option>
                  </select>
                  <button className="fst-primary-btn" disabled={scriptBusy}>
                    {scriptBusy ? <RefreshCw size={14} className="spin" /> : <Sparkles size={14} />}
                    {scriptBusy ? "Generating Script..." : "Generate Script"}
                  </button>
                </div>
              </form>
            </div>

            {/* Generated Scripts Cards with Continuous Learning Feedback */}
            <div className="fst-script-grid">
              {contentScripts.map((cs) => (
                <div className="fst-script-card" key={cs.id}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                    <div>
                      <h4 style={{ margin: 0, fontSize: 15, color: "#0f172a" }}>{cs.title}</h4>
                      <small style={{ color: "#64748b" }}>🎯 {cs.target_audience}</small>
                    </div>
                    <span className="fst-badge in_progress" style={{ textTransform: "uppercase" }}>
                      {cs.channel.replace("_", " ")}
                    </span>
                  </div>

                  <div className="fst-script-section">
                    <b>🪝 Hook &amp; Opening Angle:</b>
                    <p style={{ margin: 0, color: "#1e293b" }}>{cs.hook}</p>
                  </div>

                  <div className="fst-script-section">
                    <b>📹 Visual &amp; B-Roll Directions:</b>
                    <p style={{ margin: 0, color: "#475569" }}>{cs.visual_directions}</p>
                  </div>

                  <div className="fst-script-section">
                    <b>🎙️ Audio Voiceover Script:</b>
                    <p style={{ margin: 0, color: "#0f172a", whiteSpace: "pre-wrap" }}>{cs.audio_script}</p>
                  </div>

                  <div style={{ fontSize: 12, color: "#0284c7", margin: "8px 0" }}>
                    <b>👉 CTA:</b> {cs.call_to_action}
                  </div>

                  {cs.hashtags && (
                    <div style={{ fontSize: 11, color: "#64748b", margin: "4px 0 12px" }}>
                      {cs.hashtags}
                    </div>
                  )}

                  {/* Continuous Learning Feedback Block */}
                  <div style={{ borderTop: "1px solid #f1f5f9", paddingTop: 12, marginTop: 12, background: "#f8fafc", padding: 12, borderRadius: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <b style={{ fontSize: 11, color: "#475569", textTransform: "uppercase" }}>Continuous Learning Rating</b>
                      <div style={{ display: "flex", gap: 2 }}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            className={`fst-star-btn ${(feedbackRatings[cs.id] || cs.learning_feedback_score || 5) >= star ? "active" : ""}`}
                            onClick={() => setFeedbackRatings({ ...feedbackRatings, [cs.id]: star })}
                          >
                            ★
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="text"
                      placeholder="Add learning feedback (e.g. emphasize 23 micron yield more)..."
                      style={{ fontSize: 11, padding: "5px 8px", width: "100%", marginBottom: 6 }}
                      value={feedbackNotes[cs.id] !== undefined ? feedbackNotes[cs.id] : cs.learning_notes || ""}
                      onChange={(e) => setFeedbackNotes({ ...feedbackNotes, [cs.id]: e.target.value })}
                    />
                    <button
                      className="fst-secondary-btn"
                      style={{ width: "100%", padding: "4px 8px", fontSize: 11, justifyContent: "center" }}
                      disabled={feedbackBusy}
                      onClick={() => handleSubmitScriptFeedback(cs.id)}
                    >
                      <Sparkles size={12} /> Submit Learning Feedback
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* SALES FORECAST & PIPELINE READINESS TAB */}
        {/* ============================================================== */}
        {activeTab === "forecast" && (
          <div>
            <div className="fst-page-header">
              <div>
                <h2>Autonomous Sales Forecast &amp; Pipeline Readiness</h2>
                <p>Real-time territory pipeline modeling synced to GCS storage</p>
              </div>
              <button
                className="fst-primary-btn"
                disabled={forecastBusy}
                onClick={handleRunWeeklyForecast}
              >
                {forecastBusy ? <RefreshCw size={14} className="spin" /> : <UploadCloud size={14} />}
                {forecastBusy ? "Executing..." : "Run Weekly Forecast & Sync GCS"}
              </button>
            </div>

            {/* KPI Cards */}
            <div className="fst-forecast-kpis">
              <div className="fst-forecast-kpi-card">
                <span style={{ fontSize: 12, color: "#64748b" }}>Target Monthly Tonnage</span>
                <div style={{ fontSize: 28, fontWeight: 700, color: "#0f172a", marginTop: 4 }}>
                  {(forecastData?.target_tonnage_mt || 0)} MT
                </div>
                <small style={{ color: "#64748b" }}>From active sales goals</small>
              </div>

              <div className="fst-forecast-kpi-card">
                <span style={{ fontSize: 12, color: "#64748b" }}>Forecasted Projected Tonnage</span>
                <div style={{ fontSize: 28, fontWeight: 700, color: "#0284c7", marginTop: 4 }}>
                  {(forecastData?.forecasted_tonnage_mt || 0)} MT
                </div>
                <small style={{ color: "#10b981" }}>{forecastData?.pipeline_readiness_pct || 0}% of target from activity</small>
              </div>

              <div className="fst-forecast-kpi-card">
                <span style={{ fontSize: 12, color: "#64748b" }}>Estimated Pipeline Value</span>
                <div style={{ fontSize: 28, fontWeight: 700, color: "#10b981", marginTop: 4 }}>
                  ₹{((forecastData?.pipeline_value_inr || 0) / 10000000).toFixed(2)} Cr
                </div>
                <small style={{ color: "#64748b" }}>Weighted deal value</small>
              </div>

              <div className="fst-forecast-kpi-card">
                <span style={{ fontSize: 12, color: "#64748b" }}>Pipeline Readiness Index</span>
                <div style={{ fontSize: 28, fontWeight: 700, color: "#f59e0b", marginTop: 4 }}>
                  {forecastData?.readiness_score_pct || 0}%
                </div>
                <small style={{ color: "#f59e0b" }}>Derived from real goals and activity</small>
              </div>
            </div>

            {/* Territory Breakdown & Executive Quotas */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18, marginBottom: 20 }}>
              <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20 }}>
                <h4 style={{ margin: "0 0 14px", fontSize: 15, color: "#0f172a" }}>📍 Territory Breakdown</h4>
                {forecastData?.territory_breakdown?.map((tb, idx) => (
                  <div key={idx} style={{ marginBottom: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                      <b>{tb.territory}</b>
                      <span><b>{tb.forecast_mt} MT</b> / {tb.target_mt} MT ({tb.readiness_pct}%)</span>
                    </div>
                    <div className="fst-progress-track">
                      <div className="fst-progress-bar" style={{ width: `${tb.readiness_pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20 }}>
                <h4 style={{ margin: "0 0 14px", fontSize: 15, color: "#0f172a" }}>👤 Executive Quotas &amp; Readiness</h4>
                {forecastData?.executive_quotas?.map((eq, idx) => (
                  <div key={idx} style={{ marginBottom: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                      <b>{eq.executive}</b>
                      <span><b>{eq.pipeline_weight_mt} MT</b> ({eq.readiness_pct}%)</span>
                    </div>
                    <div className="fst-progress-track">
                      <div className="fst-progress-bar" style={{ width: `${eq.readiness_pct}%`, background: eq.executive.includes("Chandrakant") ? "#10b981" : "#0284c7" }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* High Leverage Strategic Next Actions */}
            <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <h4 style={{ margin: 0, fontSize: 15, color: "#0f172a" }}>🎯 High-Leverage Strategic Actions (Autonomous Recommendations)</h4>
                <span className="fst-gcs-badge">
                  ☁️ {forecastData?.gcs_synced_path || "gs://sales-crm/Sales_Intelligence_Analysis/weekly_sales_forecast.json"}
                </span>
              </div>
              <ul style={{ margin: 0, paddingLeft: 20, color: "#334155", fontSize: 13, lineHeight: 1.6 }}>
                {forecastData?.high_leverage_actions?.map((act, i) => (
                  <li key={i}>{act}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* DASHBOARD TAB */}
        {/* ============================================================== */}
        {activeTab === "dashboard" && (
          <div>
            <div className="fst-page-header">
              <div>
                <h2>Field Performance Dashboard</h2>
                <p>Real-time territory KPIs for Vikas Kumbharkar and Chandrakant Gadekar</p>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 24 }}>
              <div style={{ background: "#ffffff", padding: 20, borderRadius: 12, border: "1px solid #e2e8f0" }}>
                <span style={{ fontSize: 12, color: "#64748b" }}>Total Field Visits</span>
                <div style={{ fontSize: 28, fontWeight: 700, color: "#0f172a", marginTop: 6 }}>{visits.length}</div>
                <small style={{ color: "#10b981" }}>Across Supa &amp; Ranjangaon MIDC</small>
              </div>
              <div style={{ background: "#ffffff", padding: 20, borderRadius: 12, border: "1px solid #e2e8f0" }}>
                <span style={{ fontSize: 12, color: "#64748b" }}>Active Performance Goals</span>
                <div style={{ fontSize: 28, fontWeight: 700, color: "#0284c7", marginTop: 6 }}>{goals.length}</div>
                <small style={{ color: "#64748b" }}>Monthly volume &amp; visit targets</small>
              </div>
              <div style={{ background: "#ffffff", padding: 20, borderRadius: 12, border: "1px solid #e2e8f0" }}>
                <span style={{ fontSize: 12, color: "#64748b" }}>Pending Follow-ups</span>
                <div style={{ fontSize: 28, fontWeight: 700, color: "#f59e0b", marginTop: 6 }}>
                  {visits.filter((v) => v.follow_up_date && v.status !== "closed").length}
                </div>
                <small style={{ color: "#f59e0b" }}>Quotations &amp; trial evaluations</small>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Modal: Add Goal */}
      {showAddGoalModal && (
        <div className="fst-modal-backdrop" onClick={() => setShowAddGoalModal(false)}>
          <div className="fst-modal" onClick={(e) => e.stopPropagation()}>
            <div className="fst-modal-head">
              <h3>Create Performance Target</h3>
              <button className="icon-button" onClick={() => setShowAddGoalModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateGoal}>
              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Sales Executive</label>
                <select
                  value={goalForm.sales_person}
                  onChange={(e) => setGoalForm({ ...goalForm, sales_person: e.target.value })}
                >
                  <option value="Vikas Kumbharkar">Vikas Kumbharkar (MIDC Supa / Ahmednagar)</option>
                  <option value="Chandrakant Gadekar">Chandrakant Gadekar (IndoSpace Ranjangaon / Shirur)</option>
                </select>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Goal Title</label>
                <input
                  type="text"
                  placeholder="e.g. Monthly Client Visits or 15 Tons Stretch Booking"
                  value={goalForm.title}
                  onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })}
                  required
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Metric Type</label>
                  <select
                    value={goalForm.metric_type}
                    onChange={(e) => setGoalForm({ ...goalForm, metric_type: e.target.value })}
                  >
                    <option value="visits">Visits</option>
                    <option value="tonnage_kg">Tonnage / Volume</option>
                    <option value="leads">New Leads / Vendor Codes</option>
                    <option value="trials">Sample Roll Trials</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Period</label>
                  <select
                    value={goalForm.period}
                    onChange={(e) => setGoalForm({ ...goalForm, period: e.target.value })}
                  >
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 14 }}>
                <div>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Target Value</label>
                  <input
                    type="number"
                    value={goalForm.target_value}
                    onChange={(e) => setGoalForm({ ...goalForm, target_value: Number(e.target.value) })}
                    required
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Current Progress</label>
                  <input
                    type="number"
                    value={goalForm.current_value}
                    onChange={(e) => setGoalForm({ ...goalForm, current_value: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Unit</label>
                  <input
                    type="text"
                    placeholder="e.g. Tons, visits"
                    value={goalForm.unit}
                    onChange={(e) => setGoalForm({ ...goalForm, unit: e.target.value })}
                  />
                </div>
              </div>
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Notes / Focus Area</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Focus on tier-1 automotive suppliers in Supa..."
                  value={goalForm.notes}
                  onChange={(e) => setGoalForm({ ...goalForm, notes: e.target.value })}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button type="button" className="fst-secondary-btn" onClick={() => setShowAddGoalModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="fst-primary-btn">
                  Save Goal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Update Goal Progress */}
      {showUpdateProgressModal && (
        <div className="fst-modal-backdrop" onClick={() => setShowUpdateProgressModal(null)}>
          <div className="fst-modal" onClick={(e) => e.stopPropagation()}>
            <div className="fst-modal-head">
              <h3>Update Progress: {showUpdateProgressModal.title}</h3>
              <button className="icon-button" onClick={() => setShowUpdateProgressModal(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleUpdateProgress}>
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>
                  Current Value (Target: {showUpdateProgressModal.target_value} {showUpdateProgressModal.unit})
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={showUpdateProgressModal.current_value}
                  onChange={(e) =>
                    setShowUpdateProgressModal({
                      ...showUpdateProgressModal,
                      current_value: e.target.value,
                    })
                  }
                  required
                />
              </div>
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Status</label>
                <select
                  value={showUpdateProgressModal.status}
                  onChange={(e) =>
                    setShowUpdateProgressModal({
                      ...showUpdateProgressModal,
                      status: e.target.value,
                    })
                  }
                >
                  <option value="in_progress">In Progress</option>
                  <option value="achieved">Achieved</option>
                  <option value="behind">Behind Schedule</option>
                </select>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button type="button" className="fst-secondary-btn" onClick={() => setShowUpdateProgressModal(null)}>
                  Cancel
                </button>
                <button type="submit" className="fst-primary-btn">
                  Save Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Log New Visit */}
      {showAddVisitModal && (
        <div className="fst-modal-backdrop" onClick={() => setShowAddVisitModal(false)}>
          <div className="fst-modal" onClick={(e) => e.stopPropagation()}>
            <div className="fst-modal-head">
              <h3>Log Field Visit</h3>
              <button className="icon-button" onClick={() => setShowAddVisitModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateVisit}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Company Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Jabil India, Kflex"
                    value={visitForm.company}
                    onChange={(e) => setVisitForm({ ...visitForm, company: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Executive</label>
                  <select
                    value={visitForm.sales_person}
                    onChange={(e) => setVisitForm({ ...visitForm, sales_person: e.target.value })}
                  >
                    <option value="Vikas Kumbharkar">Vikas Kumbharkar</option>
                    <option value="Chandrakant Gadekar">Chandrakant Gadekar</option>
                  </select>
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Contact Person &amp; Role</label>
                  <input
                    type="text"
                    placeholder="e.g. Pravin Shinde (Purchase)"
                    value={visitForm.meet_person}
                    onChange={(e) => setVisitForm({ ...visitForm, meet_person: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Phone</label>
                  <input
                    type="text"
                    placeholder="e.g. 9156031472"
                    value={visitForm.contact_phone}
                    onChange={(e) => setVisitForm({ ...visitForm, contact_phone: e.target.value })}
                  />
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Plant / Hub Location</label>
                <input
                  type="text"
                  placeholder="e.g. IndoSpace Industrial Park Ranjangaon, Shirur"
                  value={visitForm.meet_home_location}
                  onChange={(e) => setVisitForm({ ...visitForm, meet_home_location: e.target.value })}
                />
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Visit Notes &amp; Discussion</label>
                <textarea
                  rows={3}
                  placeholder="Discussion details, rate negotiations, sample roll trials, vendor code process..."
                  value={visitForm.notes}
                  onChange={(e) => setVisitForm({ ...visitForm, notes: e.target.value })}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button type="button" className="fst-secondary-btn" onClick={() => setShowAddVisitModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="fst-primary-btn">
                  Log Visit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Dynamic WhatsApp Synthesis */}
      {dynamicMsgModal && (
        <div className="fst-modal-backdrop" onClick={() => setDynamicMsgModal(null)}>
          <div className="fst-modal" style={{ maxWidth: 580 }} onClick={(e) => e.stopPropagation()}>
            <div className="fst-modal-head">
              <div>
                <h3>Dynamic WhatsApp Synthesis</h3>
                <small style={{ color: "#64748b" }}>
                  {dynamicMsgModal.company_name} · {dynamicMsgModal.contact_person}
                </small>
              </div>
              <button className="icon-button" onClick={() => setDynamicMsgModal(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleDynamicSynth}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Tone &amp; Emotional Hook</label>
                  <select
                    value={dynForm.tone}
                    onChange={(e) => setDynForm({ ...dynForm, tone: e.target.value })}
                  >
                    <option value="expressive_humor">🎭 Relatable Humor &amp; Graveyard</option>
                    <option value="industrial_showcase">🏭 Industrial Packaging Showcase</option>
                    <option value="video_reel">🎥 Factory Instagram Reel Showcase</option>
                    <option value="emergency_direct">🚨 Emergency / Direct Follow-up</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>AI Engine</label>
                  <select
                    value={dynForm.model}
                    onChange={(e) => setDynForm({ ...dynForm, model: e.target.value })}
                  >
                    <option value="gemini-2.5-flash-lite">Gemini 2.5 Flash-Lite (Fast, $0.0004)</option>
                    <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
                    <option value="deterministic_offline_slm">Deterministic Offline SLM ($0.00)</option>
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Previous Context / Discussion</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Visited factory yesterday, tested 23 micron sample roll with purchase team..."
                  value={dynForm.last_context}
                  onChange={(e) => setDynForm({ ...dynForm, last_context: e.target.value })}
                />
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Next Action / CTA</label>
                <input
                  type="text"
                  placeholder="e.g. Finalize rate approval for 5 MT stretch film supply"
                  value={dynForm.next_cta}
                  onChange={(e) => setDynForm({ ...dynForm, next_cta: e.target.value })}
                />
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Customer Pain Point</label>
                <input
                  type="text"
                  placeholder="e.g. High film tearing during pallet wrapping at warehouse"
                  value={dynForm.pain_points}
                  onChange={(e) => setDynForm({ ...dynForm, pain_points: e.target.value })}
                />
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 12, color: "#64748b", display: "block", marginBottom: 4 }}>Social Reel / Video URL</label>
                <input
                  type="text"
                  placeholder="https://www.instagram.com/reel/..."
                  value={dynForm.social_video_url}
                  onChange={(e) => setDynForm({ ...dynForm, social_video_url: e.target.value })}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="fst-cost-pill">⚡ Cost: $0.0004 (200 tokens)</span>
                <div style={{ display: "flex", gap: 10 }}>
                  <button type="button" className="fst-secondary-btn" onClick={() => setDynamicMsgModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="fst-primary-btn" disabled={dynBusy}>
                    {dynBusy ? <RefreshCw size={14} className="spin" /> : <Sparkles size={14} />}
                    {dynBusy ? "Synthesizing..." : "Synthesize Message"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}


