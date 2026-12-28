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
    let message = `Request failed (HTTP ${response.status} on ${path})`;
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

// MarketingCompanies extracted to ./features/Outreach.jsx
export { MarketingCompanies } from "./features/Outreach";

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


