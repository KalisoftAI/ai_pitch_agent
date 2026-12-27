import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, AlertCircle, ArrowRight, BarChart3, Check, CheckCircle, ChevronDown, Clock, Copy, Database,
  Edit2, Eye, FileText, Link2, Loader2, Mail, MessageCircle, Phone, PlugZap, Plus, QrCode, RefreshCw,
  Search, Send, Settings2, ShieldCheck, Smartphone, Trash2, UploadCloud, Users, Wifi, WifiOff, X,
} from "lucide-react";
import QRCode from "qrcode";
import { normalizePhone } from "../validation";

const API = "/api/outreach-whatsapp";
const WA_API = "/api/whatsapp";
const readToken = () => sessionStorage.getItem("sales_token") || "";

async function request(path, options = {}, base = API) {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers = { ...(options.body && !isFormData ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
  const token = readToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${base}${path}`, { ...options, headers });
  if (response.status === 401) {
    sessionStorage.removeItem("sales_token");
    window.dispatchEvent(new Event("auth-expired"));
  }
  if (!response.ok) {
    let message = "Request failed";
    try { message = (await response.json()).detail || message; } catch { /* response may not be JSON */ }
    throw new Error(typeof message === "string" ? message : JSON.stringify(message));
  }
  return response.status === 204 ? null : response.json();
}
const wa = (path, options = {}) => request(path, options, WA_API);
const api = (path, options = {}) => request(path, options, "/api");

const emptyTemplate = { name: "", category: "general", body: "", variables: [] };
const emptyTplForm = { name: "", category: "Sales", channel: "whatsapp", body: "", subject: "" };
const MEDIA_TYPES = ["text", "image", "document", "video", "audio"];
const FLOW_STEPS = [
  ["template", "Select template"], ["contacts", "Select contacts"],
  ["connection", "WhatsApp connection"], ["review", "Message review"], ["results", "Sending results"],
];
const FLOW_VARIABLES = ["{{CONTACT_NAME}}", "{{COMPANY_NAME}}", "{{PRODUCT_NAME}}", "{{PHONE}}", "{{ORDER_NUMBER}}"];
const FLOW_EMOJIS = ["😀", "👍", "🎉", "📦", "✅", "🙏", "📞", "💼", "🚀", "⭐"];
const TPL_CATEGORIES = ["Products", "ERP", "Automation", "Sales", "Customer Feedback", "Instagram", "Other"];
const TABS = [
  ["overview", "Overview", Activity], ["send", "Send Message", Send], ["campaigns", "Campaigns", BarChart3],
  ["templates", "Templates", FileText], ["contacts", "Contacts", Users], ["connection", "WhatsApp Connection", PlugZap],
  ["resources", "Sales Resources", Database],
];

function Badge({ tone = "neutral", children }) {
  return <span className={`wa-badge ${tone}`}>{children}</span>;
}

function SectionHead({ title, sub, action }) {
  return (
    <div className="wx-section-head">
      <div><h3>{title}</h3>{sub && <p className="muted">{sub}</p>}</div>
      {action}
    </div>
  );
}

function EmptyState({ icon: Icon = MessageCircle, title, hint, action }) {
  return (
    <div className="empty-state wx-empty"><Icon size={22} /><p>{title}</p>{hint && <small>{hint}</small>}{action}</div>
  );
}

export function OutreachWhatsApp({ onNotice, handoff }) {
  // ---- navigation / shared UI state ----
  const [tab, setTab] = useState("overview");
  const [confirm, setConfirm] = useState(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [smartTemplatesOpen, setSmartTemplatesOpen] = useState(false);

  // ---- existing data state (unchanged contracts) ----
  const [status, setStatus] = useState(null);
  const [waStatus, setWaStatus] = useState(null);
  const [flowQuota, setFlowQuota] = useState(null);
  const [integration, setIntegration] = useState("existing");
  const [integrationBusy, setIntegrationBusy] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [rates, setRates] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [pendingContacts, setPendingContacts] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [waMessages, setWaMessages] = useState([]);
  const [templateForm, setTemplateForm] = useState(emptyTemplate);
  const [editingTemplate, setEditingTemplate] = useState(0);
  const [preview, setPreview] = useState(null);
  const [rateForm, setRateForm] = useState({ product_id: "", rate: "", effective_date: "", unit: "kg", notes: "" });
  const [campaignForm, setCampaignForm] = useState({ name: "", template_id: "", contact_ids: [], rate_ids: [] });
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);

  // Baileys / composer state
  const [baileysStatus, setBaileysStatus] = useState(null);
  const [qrData, setQrData] = useState(null);
  const [qrImage, setQrImage] = useState("");
  const [qrBusy, setQrBusy] = useState(false);
  const [composer, setComposer] = useState({ to: "", type: "text", message: "", caption: "", mediaName: "", mediaMime: "", mediaData: "" });
  const [composerPreviewOpen, setComposerPreviewOpen] = useState(false);
  const [sendBusy, setSendBusy] = useState(false);
  const [sendResult, setSendResult] = useState(null);
  const [checkBusy, setCheckBusy] = useState(false);
  const [checkResult, setCheckResult] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkResult, setBulkResult] = useState(null);
  const [bulkJob, setBulkJob] = useState(null);
  const [bulkForm, setBulkForm] = useState({ contacts: "", message: "", delayMs: 3000 });
  const pollRef = useRef(null);

  // Guided campaign workflow state
  const [flowStep, setFlowStep] = useState("template");
  const [flowTemplate, setFlowTemplate] = useState(null);
  const [flowMessage, setFlowMessage] = useState("");
  const [flowTemplates, setFlowTemplates] = useState([]);
  const [flowContacts, setFlowContacts] = useState([]);
  const [flowSelected, setFlowSelected] = useState(() => new Set());
  const [flowManual, setFlowManual] = useState("");
  const [flowGroup, setFlowGroup] = useState("");
  const [flowBusy, setFlowBusy] = useState(false);
  const [flowError, setFlowError] = useState("");
  const [flowDispatch, setFlowDispatch] = useState(null);
  const [flowPreviewOpen, setFlowPreviewOpen] = useState(false);

  // Template management state
  const [tplSearch, setTplSearch] = useState("");
  const [tplCategory, setTplCategory] = useState("");
  const [tplForm, setTplForm] = useState(null);
  const [tplPreview, setTplPreview] = useState(null);
  const [tplBusy, setTplBusy] = useState(false);

  // Contact management state
  const [contactSearch, setContactSearch] = useState("");
  const [contactFiles, setContactFiles] = useState([]);
  const [contactBusy, setContactBusy] = useState(false);

  const notifyError = (error) => onNotice?.({ type: "error", text: error?.message || "WhatsApp action failed" });
  const notifySuccess = (text) => onNotice?.({ type: "success", text });
  const askConfirm = (opts) => setConfirm(opts);
  const runConfirm = async () => {
    const action = confirm?.onConfirm;
    setConfirm(null);
    if (action) await action();
  };

  const loadAll = async () => {
    setBusy(true);
    try {
      const [s, t, r, c, p, camp, dash, waS, integ, msgs, fQuota] = await Promise.all([
        request("/status").catch(() => null),
        request("/templates"),
        request("/rates"),
        request("/contacts?approved_only=true"),
        request("/contacts?approved_only=false"),
        request("/campaigns"),
        request("/dashboard"),
        wa("/status").catch(() => null),
        wa("/integration").catch(() => null),
        wa("/messages?limit=12").catch(() => []),
        request("/whatsapp-flow/status").catch(() => null),
      ]);
      setStatus(s);
      setFlowQuota(fQuota?.quota || null);
      setTemplates(Array.isArray(t) ? t : []);
      setRates(Array.isArray(r?.items) ? r.items : Array.isArray(r) ? r : []);
      setContacts(Array.isArray(c) ? c : []);
      setPendingContacts(Array.isArray(p) ? p : []);
      setCampaigns(Array.isArray(camp) ? camp : []);
      setDashboard(dash || null);
      setWaStatus(waS || null);
      setWaMessages(Array.isArray(msgs) ? msgs : []);
      const selected = integ?.integration || waS?.selected_integration || s?.selected_integration || "existing";
      setIntegration(selected);
      setCampaignForm((form) => ({ ...form, template_id: form.template_id || String((Array.isArray(t) ? t : []).find((row) => row.status === "approved")?.id || "") }));
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  const refreshBaileys = async (showQr = false) => {
    try {
      const [s, q] = await Promise.all([
        wa("/baileys/status").catch((e) => ({ error: e.message, connected: false })),
        showQr ? wa("/baileys/qr").catch((e) => ({ qr: null, message: e.message })) : Promise.resolve(null),
      ]);
      setBaileysStatus(s || null);
      if (q !== null) setQrData(q || null);
      return { s, q };
    } catch (error) {
      setBaileysStatus({ error: error.message, connected: false });
      return { s: null, q: null };
    }
  };

  useEffect(() => { loadAll(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let active = true;
    const makeQr = async () => {
      const value = qrData?.qr;
      if (!value) { if (active) setQrImage(""); return; }
      try {
        const url = await QRCode.toDataURL(value, { margin: 1, width: 280, color: { dark: "#163d24", light: "#ffffff" } });
        if (active) setQrImage(url);
      } catch {
        if (active) setQrImage("");
      }
    };
    makeQr();
    return () => { active = false; };
  }, [qrData?.qr]);

  useEffect(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    if (integration !== "baileys") return undefined;
    refreshBaileys(true);
    pollRef.current = setInterval(async () => {
      const { s } = await refreshBaileys(false);
      const connected = Boolean(s?.connected);
      if (!connected) await refreshBaileys(true);
    }, 5000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [integration]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!bulkJob?.id || !["queued", "running", "cancelling"].includes(bulkJob.status)) return undefined;
    const t = setInterval(async () => {
      try {
        const job = await wa(`/baileys/jobs/${bulkJob.id}`);
        setBulkJob(job);
      } catch { /* keep last state */ }
    }, 3000);
    return () => clearInterval(t);
  }, [bulkJob?.id, bulkJob?.status]);

  const selectIntegration = async (next) => {
    if (next === integration) return;
    setIntegrationBusy(true);
    try {
      await wa("/integration", { method: "POST", body: JSON.stringify({ integration: next }) });
      setIntegration(next);
      const latest = await wa("/status").catch(() => null);
      if (latest) setWaStatus(latest);
      notifySuccess(`Active integration set to ${next === "baileys" ? "WhatsApp Web (Baileys)" : "Existing WhatsApp"}`);
    } catch (error) {
      notifyError(error);
    } finally {
      setIntegrationBusy(false);
    }
  };

  const approvedTemplates = useMemo(() => templates.filter((row) => row.status === "approved"), [templates]);
  const approvedRates = useMemo(() => rates.filter((row) => row.status === "approved"), [rates]);
  const selectedRateIds = useMemo(() => (campaignForm.rate_ids || []).map(Number).filter(Boolean), [campaignForm.rate_ids]);
  const selectedContactIds = useMemo(() => (campaignForm.contact_ids || []).map(Number).filter(Boolean), [campaignForm.contact_ids]);

  const saveTemplate = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const path = editingTemplate ? `/templates/${editingTemplate}` : "/templates";
      const method = editingTemplate ? "PATCH" : "POST";
      await request(path, { method, body: JSON.stringify(templateForm) });
      setTemplateForm(emptyTemplate);
      setEditingTemplate(0);
      notifySuccess(editingTemplate ? "Template updated" : "Template saved");
      await loadAll();
    } catch (error) { notifyError(error); } finally { setBusy(false); }
  };

  const editTemplate = (template) => { setEditingTemplate(template.id); setTemplateForm({ name: template.name, category: template.category || "general", body: template.body, variables: template.variables || [] }); };
  const approveTemplate = async (id) => { try { await request(`/templates/${id}/approve`, { method: "POST" }); notifySuccess("Template approved"); await loadAll(); } catch (error) { notifyError(error); } };
  const previewTemplate = async (id) => {
    try { setPreview(await request("/templates/preview", { method: "POST", body: JSON.stringify({ template_id: id, rate_ids: selectedRateIds }) })); }
    catch (error) { notifyError(error); }
  };

  const submitRate = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      await request("/rates", { method: "POST", body: JSON.stringify({ ...rateForm, product_id: Number(rateForm.product_id), rate: Number(rateForm.rate) }) });
      setRateForm({ product_id: "", rate: "", effective_date: "", unit: "kg", notes: "" });
      notifySuccess("Rate submitted for approval"); await loadAll();
    } catch (error) { notifyError(error); } finally { setBusy(false); }
  };
  const reviewRate = async (id, decision) => { try { await request(`/rates/${id}/review`, { method: "POST", body: JSON.stringify({ decision }) }); notifySuccess(`Rate ${decision}`); await loadAll(); } catch (error) { notifyError(error); } };
  const approveContact = async (id) => { try { await request(`/contacts/${id}/approve`, { method: "POST" }); notifySuccess("Contact approved for marketing"); await loadAll(); } catch (error) { notifyError(error); } };

  const toggleId = (key, id) => {
    setCampaignForm((form) => {
      const values = form[key].map(Number);
      return { ...form, [key]: (values.includes(id) ? values.filter((value) => value !== id) : [...values, id]).map(String) };
    });
  };

  const createCampaign = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      const campaign = await request("/campaigns", { method: "POST", body: JSON.stringify({ ...campaignForm, template_id: Number(campaignForm.template_id), rate_ids: selectedRateIds, contact_ids: selectedContactIds }) });
      notifySuccess(`Campaign created with ${campaign.total} recipients`);
      setSelectedCampaign(await request(`/campaigns/${campaign.id}`));
      await loadAll();
    } catch (error) { notifyError(error); } finally { setBusy(false); }
  };
  const campaignAction = async (id, action) => {
    setBusy(true);
    try {
      const result = await request(`/campaigns/${id}/${action}`, { method: "POST" });
      notifySuccess(action === "approve" ? "Campaign approved" : `Sent ${result.sent || 0}, failed ${result.failed || 0}`);
      setSelectedCampaign(await request(`/campaigns/${id}`));
      await loadAll();
    } catch (error) { notifyError(error); } finally { setBusy(false); }
  };

  const importFiles = async (event) => {
    event.preventDefault();
    if (!files.length) { notifyError(new Error("Choose one or more ZIP/PDF files")); return; }
    setBusy(true);
    try {
      const body = new FormData();
      files.forEach((file) => body.append("files", file));
      const result = await request("/import/sales-data", { method: "POST", body });
      notifySuccess(`Imported ${result.created} new and ${result.updated} existing contacts`);
      setFiles([]); await loadAll();
    } catch (error) { notifyError(error); } finally { setBusy(false); }
  };

  const connectBaileys = async () => { setQrBusy(true); try { await refreshBaileys(true); notifySuccess("QR/status refreshed. Scan with WhatsApp if a QR is shown."); } catch (e) { notifyError(e); } finally { setQrBusy(false); } };
  const resetBaileysSession = async () => {
    setQrBusy(true);
    try { await wa("/baileys/session/clear", { method: "POST" }); setQrImage(""); setQrData(null); await refreshBaileys(true); notifySuccess("Baileys session cleared. Scan the new QR."); }
    catch (e) { notifyError(e); } finally { setQrBusy(false); }
  };

  const onComposerFile = async (file) => {
    if (!file) { setComposer((c) => ({ ...c, mediaName: "", mediaMime: "", mediaData: "" })); return; }
    const reader = new FileReader();
    reader.onload = () => setComposer((c) => ({ ...c, mediaName: file.name, mediaMime: file.type || "application/octet-stream", mediaData: String(reader.result || "") }));
    reader.readAsDataURL(file);
  };

  const verifyNumber = async () => {
    if (!composer.to.trim()) { notifyError(new Error("Enter a phone number first")); return; }
    setCheckBusy(true); setCheckResult(null);
    try {
      const result = await wa("/baileys/numbers/check", { method: "POST", body: JSON.stringify({ number: composer.to.trim() }) });
      setCheckResult(result);
      notifySuccess(result?.exists ? "Number is available on WhatsApp" : "Number check completed");
    } catch (e) { notifyError(e); setCheckResult({ error: e.message }); } finally { setCheckBusy(false); }
  };

  const sendComposerMessage = async (event) => {
    event.preventDefault();
    setSendBusy(true); setSendResult(null);
    try {
      const to = composer.to.trim();
      if (!to) throw new Error("Recipient phone number is required");
      let result;
      if (integration === "baileys") {
        const payload = { to };
        if (composer.type === "text") {
          payload.message = composer.message;
        } else {
          if (!composer.mediaData) throw new Error("Select a media file for this message type");
          payload.message = composer.caption || composer.message || "";
          payload.media = { type: composer.type, source: "base64", value: composer.mediaData, mimetype: composer.mediaMime, fileName: composer.mediaName, caption: composer.caption || composer.message || "" };
        }
        result = await wa("/baileys/messages/send", { method: "POST", body: JSON.stringify(payload) });
      } else {
        if (composer.type !== "text") throw new Error("Existing integration currently supports text messages in this screen. Switch to Baileys for media.");
        result = await wa("/send", { method: "POST", body: JSON.stringify({ to, text: composer.message, integration: "existing" }) });
      }
      setSendResult(result);
      notifySuccess("Message sent successfully");
      setComposer((c) => ({ ...c, message: "", caption: "", mediaName: "", mediaMime: "", mediaData: "" }));
      await loadAll();
    } catch (e) { notifyError(e); setSendResult({ error: e?.message || "Send failed" }); } finally { setSendBusy(false); }
  };

  const startBaileysBulk = async (event) => {
    event.preventDefault();
    setBulkBusy(true); setBulkResult(null);
    try {
      const contactsList = bulkForm.contacts.split(/[\n,;]+/).map((v) => v.trim()).filter(Boolean);
      if (!contactsList.length) throw new Error("Enter at least one recipient number");
      if (!bulkForm.message.trim()) throw new Error("Message is required");
      const result = await wa("/baileys/messages/bulk", { method: "POST", body: JSON.stringify({ contacts: contactsList, message: bulkForm.message, delayMs: Number(bulkForm.delayMs || 3000) }) });
      setBulkResult(result);
      setBulkJob({ id: result?.jobId || result?.job?.id, status: result?.status || "queued", total: result?.total || contactsList.length, sent: 0, failed: 0 });
      notifySuccess("Bulk job created");
    } catch (e) { notifyError(e); } finally { setBulkBusy(false); }
  };
  const cancelBulkJob = async () => {
    if (!bulkJob?.id) return;
    try { await wa(`/baileys/jobs/${bulkJob.id}/cancel`, { method: "POST" }); notifySuccess("Cancel requested"); } catch (e) { notifyError(e); }
  };

  const totals = dashboard?.totals || {};
  const products = Array.from(new Map(approvedRates.map((rate) => [rate.product_id, rate.product_name])).entries());
  const existingGateway = waStatus?.gateway || status?.existing?.gateway || status?.gateway || {};
  const existingEnabled = waStatus?.enabled ?? status?.enabled ?? Boolean(status?.enabled);
  const baileysGateway = waStatus?.baileys?.gateway || status?.baileys?.gateway || baileysStatus || {};
  const baileysConnected = Boolean(baileysGateway?.connected ?? baileysStatus?.connected);
  const selectedBaileys = integration === "baileys";
  const jobProgress = bulkJob?.total ? Math.round(((Number(bulkJob.sent || 0) + Number(bulkJob.failed || 0)) / Number(bulkJob.total)) * 100) : 0;

  // Single source of truth for connection state (no duplicate status displays).
  const connectionError = baileysGateway?.error || qrData?.message || "";
  const connectionState = baileysConnected ? "Connected"
    : connectionError ? "Error"
      : (baileysGateway?.connection === "connecting" || qrBusy) ? "Connecting" : "Disconnected";
  const connectedNumber = baileysGateway?.me?.number || baileysGateway?.me?.id || "";
  const connectionTone = connectionState === "Connected" ? "success" : connectionState === "Error" ? "error" : "warn";
  const dailyCap = Number(flowQuota?.cap ?? flowQuota?.daily_cap ?? waStatus?.daily_cap ?? status?.daily_cap ?? 49);
  const sentToday = Number(flowQuota?.sent ?? flowQuota?.sent_today ?? waStatus?.sent_today ?? status?.sent_today ?? 0);
  const remainingQuota = Math.max(0, Number(flowQuota?.remaining ?? flowQuota?.remaining_today ?? (dailyCap - sentToday)));
  const transportBanner = baileysConnected
    ? "Automated Sidecar Connected"
    : "Assisted (wa.me) Ready — Automated Sidecar Offline";
  const uptimeText = baileysGateway?.uptimeSeconds
    ? `Session active for ${Math.max(1, Math.floor(Number(baileysGateway.uptimeSeconds) / 60))} min`
    : "";

  // ----- Guided campaign workflow (unchanged API contracts) -----
  const loadFlowTemplates = async () => {
    try {
      const rows = await api("/templates?channel=whatsapp");
      setFlowTemplates(Array.isArray(rows) ? rows : []);
    } catch { /* keep previous list */ }
  };
  const loadFlowContacts = async () => {
    try {
      const [contactsRows, marketingRows] = await Promise.all([
        api("/contacts?limit=500").catch(() => []),
        api("/marketing-companies?limit=250").catch(() => []),
      ]);
      const rows = [];
      (Array.isArray(contactsRows) ? contactsRows : []).forEach((c) => {
        const phone = normalizePhone(c.phone || c.purchase_contact_phone || "");
        if (!phone) return;
        rows.push({ key: `c-${c.id}`, contact_id: c.id, name: c.name || c.company || "", company: c.company || "", phone, email: c.email || "", category: c.intent || c.domain || "", source: "contacts" });
      });
      (Array.isArray(marketingRows) ? marketingRows : []).forEach((c) => {
        const phone = normalizePhone(c.phone || "");
        if (!phone) return;
        rows.push({ key: `m-${c.id}`, contact_id: null, name: c.contact_name || c.company || "", company: c.company || "", phone, email: c.email || "", category: c.category || "", source: "marketing_companies" });
      });
      setFlowContacts(rows);
    } catch { /* keep previous list */ }
  };
  useEffect(() => { loadFlowTemplates(); loadFlowContacts(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!handoff?.template) return;
    const t = handoff.template;
    setFlowTemplate({ id: t.id, name: t.name, body: t.body || "", category: t.category || "", channel: t.channel || "whatsapp" });
    setFlowMessage(t.body || "");
    setComposer((c) => ({ ...c, message: t.body || "" }));
    setFlowStep("template");
    setFlowDispatch(null);
    setFlowError("");
    setTab("send");
    notifySuccess(`Template "${t.name}" loaded. Review, select recipients and confirm before sending.`);
  }, [handoff?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const flowInsert = (text) => setFlowMessage((value) => `${value || ""}${text}`);
  const insertText = (text) => {
    setComposer((c) => ({ ...c, message: `${c.message || ""}${text}` }));
    setFlowMessage((value) => `${value || ""}${text}`);
  };
  const flowChangeTemplate = (id, silent = false) => {
    const t = flowTemplates.find((row) => String(row.id) === String(id));
    if (!t) return;
    setFlowTemplate({ id: t.id, name: t.name, body: t.body || "", category: t.category || "", channel: t.channel || "whatsapp" });
    setFlowMessage(t.body || "");
    setComposer((c) => ({ ...c, message: t.body || "" }));
    if (!silent) notifySuccess(`Template changed to "${t.name}".`);
  };
  const flowToggleRecipient = (key) => setFlowSelected((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const flowToggleGroup = (group) => {
    setFlowGroup(group);
    setFlowSelected((prev) => {
      const next = new Set(prev);
      const rows = flowContacts.filter((c) => !group || c.category === group);
      const allOn = rows.length > 0 && rows.every((c) => next.has(c.key));
      rows.forEach((c) => { if (allOn) next.delete(c.key); else next.add(c.key); });
      return next;
    });
  };
  const flowValidPhone = (digits) => digits.length >= 11 && digits.length <= 15 && !digits.startsWith("0");
  const flowRecipients = useMemo(() => {
    const picked = flowContacts.filter((c) => flowSelected.has(c.key)).map((c) => ({
      contact_id: c.contact_id, name: c.name, company: c.company, phone: c.phone, email: c.email, category: c.category,
    }));
    const manual = String(flowManual || "").split(/[\n,;]+/).map((v) => v.trim()).filter(Boolean).map((v) => ({
      contact_id: null, name: "", company: "", phone: normalizePhone(v), email: "", category: "manual",
    }));
    const out = [];
    const seen = new Set();
    [...picked, ...manual].forEach((r) => {
      if (r.phone && !seen.has(r.phone)) { seen.add(r.phone); out.push(r); }
    });
    return out;
  }, [flowSelected, flowContacts, flowManual]);
  const flowInvalid = useMemo(() => {
    const bad = flowContacts.filter((c) => flowSelected.has(c.key) && !flowValidPhone(c.phone)).map((c) => c.phone);
    String(flowManual || "").split(/[\n,;]+/).map((v) => v.trim()).filter(Boolean).forEach((v) => {
      if (!flowValidPhone(normalizePhone(v))) bad.push(v);
    });
    return bad;
  }, [flowSelected, flowContacts, flowManual]); // eslint-disable-line react-hooks/exhaustive-deps
  const flowRender = (text, row) => {
    if (!row) return String(text || "");
    const values = {
      CONTACT_NAME: row.name || row.company || "there",
      COMPANY_NAME: row.company || "your organization",
      PRODUCT_NAME: "Kalika Enterprises packaging",
      PHONE: row.phone || "",
      ORDER_NUMBER: "",
    };
    return String(text || "").replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, key) => {
      const value = values[key.toUpperCase()];
      return value ? value : match;
    });
  };
  const flowPreviewText = flowRender(flowMessage, flowRecipients[0] || null);
  const flowValidate = () => {
    if (!flowTemplate) { setFlowError("Select a template first."); return false; }
    if (!String(flowMessage || "").trim()) { setFlowError("Message content is required."); return false; }
    if (!flowRecipients.length) { setFlowError("Select at least one recipient."); return false; }
    if (flowInvalid.length) {
      setFlowError(`Invalid phone numbers (use country code, 11-15 digits): ${flowInvalid.slice(0, 6).join(", ")}`);
      return false;
    }
    setFlowError("");
    return true;
  };
  const flowGoContacts = () => { if (flowValidate()) setFlowStep("contacts"); };
  const flowGoConnection = () => { if (flowValidate()) setFlowStep("connection"); };
  const flowGoReview = () => { if (flowValidate()) setFlowStep("review"); };
  const flowSend = async () => {
    if (!flowValidate()) { setFlowStep("template"); return; }
    setFlowBusy(true); setFlowError("");
    try {
      const result = await wa("/template-dispatch", {
        method: "POST",
        body: JSON.stringify({
          template_id: flowTemplate?.id, template_name: flowTemplate?.name || "Custom message",
          message: flowMessage, recipients: flowRecipients, integration,
        }),
      });
      setFlowDispatch(result);
      setFlowStep("results");
      notifySuccess(`Sent ${result.sent} of ${result.total}; ${result.failed} failed.`);
    } catch (e) { setFlowError(e.message); notifyError(e); }
    finally { setFlowBusy(false); }
  };
  const flowRefresh = async () => {
    if (!flowDispatch?.campaign_id) return;
    setFlowBusy(true);
    try { setFlowDispatch(await wa(`/template-dispatch/${flowDispatch.campaign_id}`)); }
    catch (e) { notifyError(e); } finally { setFlowBusy(false); }
  };
  const flowRetry = async () => {
    if (!flowDispatch?.campaign_id) return;
    setFlowBusy(true); setFlowError("");
    try {
      const result = await wa(`/template-dispatch/${flowDispatch.campaign_id}/retry`, { method: "POST" });
      setFlowDispatch(result);
      notifySuccess(`Retry finished: ${result.sent} sent, ${result.failed} failed. Already-sent messages were not repeated.`);
    } catch (e) { setFlowError(e.message); notifyError(e); } finally { setFlowBusy(false); }
  };
  const flowReconnect = async () => {
    setQrBusy(true);
    try {
      await refreshBaileys(true);
      connectBaileys();
      notifySuccess("Reconnect requested. Scan the refreshed QR if the session is offline.");
    } catch (e) { notifyError(e); } finally { setQrBusy(false); }
  };
  const flowGroups = Array.from(new Set(flowContacts.map((c) => c.category).filter(Boolean)));

  // ----- Template management (existing /api/templates CRUD) -----
  const reloadTemplates = async () => {
    await Promise.all([loadFlowTemplates(), loadAll()]);
  };
  const visibleTemplates = useMemo(() => {
    const needle = tplSearch.trim().toLowerCase();
    return flowTemplates.filter((t) => {
      if (tplCategory && (t.category || "General") !== tplCategory) return false;
      if (!needle) return true;
      return [t.name, t.body, t.category].some((v) => String(v || "").toLowerCase().includes(needle));
    });
  }, [flowTemplates, tplSearch, tplCategory]);

  const saveTplForm = async (event) => {
    event.preventDefault();
    const form = tplForm || {};
    if (!String(form.name || "").trim()) { notifyError(new Error("Template name is required")); return; }
    if (!String(form.body || "").trim()) { notifyError(new Error("Message content is required")); return; }
    setTplBusy(true);
    try {
      const payload = {
        name: String(form.name).trim(), channel: form.channel || "whatsapp",
        category: form.category || "Other", strategy: "cold_outreach", funnel_stage: "awareness",
        subject: form.channel === "email" ? (form.subject || form.name) : "", body: form.body,
      };
      if (form.id) await api(`/templates/${form.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      else await api("/templates", { method: "POST", body: JSON.stringify(payload) });
      setTplForm(null);
      notifySuccess(form.id ? "Template updated" : "Template created");
      await reloadTemplates();
    } catch (error) { notifyError(error); } finally { setTplBusy(false); }
  };
  const duplicateTpl = async (t) => {
    try {
      await api("/templates", {
        method: "POST",
        body: JSON.stringify({
          name: `${t.name} (copy)`.slice(0, 128), channel: t.channel || "whatsapp",
          strategy: t.strategy || "cold_outreach", funnel_stage: t.funnel_stage || "awareness",
          subject: t.subject || "", body: t.body || "", category: t.category || "",
        }),
      });
      notifySuccess(`Duplicated as "${t.name} (copy)".`);
      await reloadTemplates();
    } catch (error) { notifyError(error); }
  };
  const deleteTpl = (t) => askConfirm({
    title: "Delete template",
    message: `Delete "${t.name}"? This cannot be undone.`,
    label: "Delete template", danger: true,
    onConfirm: async () => {
      try { await api(`/templates/${t.id}`, { method: "DELETE" }); notifySuccess(`Deleted "${t.name}".`); await reloadTemplates(); }
      catch (error) { notifyError(error); }
    },
  });
  const selectTpl = (t, target = "send") => {
    flowChangeTemplate(t.id, true);
    setTab(target);
    if (target === "campaigns") setFlowStep("contacts");
    notifySuccess(`"${t.name}" loaded. Review and confirm before sending.`);
  };

  // ----- Contact management (existing /api/contacts/upload) -----
  const importContacts = async (event) => {
    event.preventDefault();
    if (!contactFiles.length) { notifyError(new Error("Choose one or more contact files")); return; }
    setContactBusy(true);
    try {
      const body = new FormData();
      contactFiles.forEach((file) => body.append("files", file));
      const result = await api("/contacts/upload", { method: "POST", body });
      notifySuccess(`Imported ${result.total_imported ?? result.imported ?? 0} contacts`);
      setContactFiles([]);
      await Promise.all([loadAll(), loadFlowContacts()]);
    } catch (error) { notifyError(error); } finally { setContactBusy(false); }
  };
  const visibleContacts = useMemo(() => {
    const needle = contactSearch.trim().toLowerCase();
    const all = [...pendingContacts, ...contacts].filter((c, i, arr) => arr.findIndex((x) => x.id === c.id) === i);
    if (!needle) return all;
    return all.filter((c) => [c.company, c.name, c.contact_name, c.phone].some((v) => String(v || "").toLowerCase().includes(needle)));
  }, [contacts, pendingContacts, contactSearch]);

  const composerValid = Boolean(composer.to.trim()) && Boolean(composer.message.trim() || composer.caption.trim())
    && (composer.type === "text" || Boolean(composer.mediaData));
  const composerPhoneValid = flowValidPhone(normalizePhone(composer.to));
  const connectionShort = connectionState === "Connected" ? "Connected" : connectionState === "Error" ? "Error" : "Disconnected";
  const toneForState = (state) => state === "Connected" || state === "sent" || state === "approved" || state === "completed" ? "success"
    : state === "Error" || state === "failed" ? "error" : "warn";

  const Overview = () => (
    <div className="wx-stack">
      <div className="wa-status-banner info" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <span><b>{transportBanner}</b>{!baileysConnected ? " · Copy & Open (wa.me) assisted sending remains active." : ""}</span>
        <Badge tone={remainingQuota > 0 ? "success" : "error"}>Daily Quota: {remainingQuota} / {dailyCap} remaining ({sentToday} sent today)</Badge>
      </div>
      <div className="wx-kpis">
        <div className="wx-kpi"><small>Connection status</small><b>{connectionShort}</b><span>{transportBanner}</span></div>
        <div className="wx-kpi"><small>Remaining daily quota</small><b>{remainingQuota} / {dailyCap}</b><span>{sentToday} sent today</span></div>
        <div className="wx-kpi"><small>Messages sent (total)</small><b>{totals.sent || 0}</b><span>campaign messages sent</span></div>
        <div className="wx-kpi"><small>Pending / Failed</small><b>{totals.pending || campaigns.filter((c) => c.status === "pending_review" || c.status === "approved").length || 0} / {totals.failed || 0}</b><span>queued / failures</span></div>
      </div>

      <div className="wx-actions">
        <button className="primary-button" onClick={() => setTab("send")}><Send size={14} /> Send Message</button>
        <button className="secondary-button" onClick={() => setTab("campaigns")}><BarChart3 size={14} /> Create Campaign</button>
        <button className="secondary-button" onClick={() => setTab("templates")}><FileText size={14} /> Manage Templates</button>
        <button className="secondary-button" onClick={() => { setTab("connection"); connectBaileys(); }}><QrCode size={14} /> Connect WhatsApp</button>
      </div>

      <div className="wx-grid-2">
        <div className="wx-card">
          <div className="wx-card-head"><h4>Recent messaging activity</h4>
            <button className="icon-button" onClick={loadAll} aria-label="Refresh activity"><RefreshCw size={15} className={busy ? "spin" : ""} /></button>
          </div>
          {waMessages.length ? (
            <div className="wx-list">
              {waMessages.slice(0, 6).map((m) => (
                <div className="wx-row" key={m.id}>
                  <span><b>{m.phone_number}</b><small>{String(m.message || "").slice(0, 70)} · {String(m.created_at || "").slice(0, 16).replace("T", " ")}</small></span>
                  <Badge tone={toneForState(m.status)}>{m.status}</Badge>
                </div>
              ))}
            </div>
          ) : <EmptyState icon={MessageCircle} title="No messages yet" hint="Send your first message to see activity here." action={<button className="secondary-button" onClick={() => setTab("send")}>Send Message</button>} />}
        </div>
        <div className="wx-card">
          <div className="wx-card-head"><h4>Recent campaign status</h4><span className="muted">{campaigns.length} campaigns</span></div>
          {campaigns.length ? (
            <div className="wx-list">
              {campaigns.slice(0, 6).map((c) => (
                <button className="wx-row selectable" key={c.id} onClick={async () => { setTab("campaigns"); setSelectedCampaign(await request(`/campaigns/${c.id}`)); }}>
                  <span><b>{c.name}</b><small>{c.sent_count || 0}/{c.total || 0} sent · {c.read_count || 0} read</small></span>
                  <Badge tone={toneForState(c.status)}>{c.status}</Badge>
                </button>
              ))}
            </div>
          ) : <EmptyState icon={BarChart3} title="No campaigns yet" hint="Create a campaign to track delivery." action={<button className="secondary-button" onClick={() => setTab("campaigns")}>Create Campaign</button>} />}
        </div>
      </div>
    </div>
  );

  const Connection = () => (
    <div className="wx-stack">
      <SectionHead title="WhatsApp connection" sub="Single source of truth for the Baileys WhatsApp Web session." action={<Badge tone={connectionTone}>{connectionState}</Badge>} />
      <div className="wx-card wx-conn">
        <div className="wx-conn-grid">
          <div className="wx-conn-info">
            <div className="wx-detail-grid">
              <div><small>Connection</small><b>{connectionState}</b></div>
              <div><small>Active integration</small><b>{selectedBaileys ? "WhatsApp Web (Baileys)" : "Existing WhatsApp"}</b></div>
              <div><small>Connected number</small><b>{connectedNumber || "Not connected"}</b></div>
              <div><small>Last connected</small><b>{uptimeText || "—"}</b></div>
            </div>
            {connectionState === "Error" && (
              <div className="wa-status-banner error"><AlertCircle size={14} /> {connectionError || "WhatsApp session is unavailable. Refresh status or reconnect."}</div>
            )}
            {connectionState !== "Connected" && connectionState !== "Error" && (
              <div className="wa-status-banner info">WhatsApp is disconnected. Connect and scan the QR code to start sending.</div>
            )}
            <div className="wx-inline">
              <button className="primary-button" onClick={connectBaileys} disabled={qrBusy}><QrCode size={14} /> {qrBusy ? "Refreshing..." : "Connect WhatsApp"}</button>
              <button className="secondary-button" onClick={() => refreshBaileys(true)} disabled={qrBusy}><RefreshCw size={14} /> Refresh Status</button>
              <button className="secondary-button" onClick={flowReconnect} disabled={qrBusy}>Reconnect</button>
              <button className="secondary-button" onClick={() => askConfirm({
                title: "Reset WhatsApp session",
                message: "Clear the saved Baileys session and generate a new QR code? You will need to scan it again with WhatsApp.",
                label: "Reset Session", danger: true, onConfirm: resetBaileysSession,
              })} disabled={qrBusy}><WifiOff size={14} /> Reset Session</button>
            </div>
            <div className="wx-sub">Integration</div>
            <div className="wa-segmented wx-segmented">
              {[["existing", "Existing WhatsApp"], ["baileys", "WhatsApp Web (Baileys)"]].map(([value, label]) => (
                <button key={value} type="button" className={integration === value ? "active" : ""} onClick={() => selectIntegration(value)} disabled={integrationBusy}>{label}</button>
              ))}
            </div>
          </div>
          {selectedBaileys && !baileysConnected && (
            <div className="wx-qr">
              <div className="wx-detail-label">QR code</div>
              {qrImage ? <img className="wa-qr-image" src={qrImage} alt="WhatsApp QR code" />
                : <div className="wa-qr-placeholder">{qrBusy ? "Loading QR..." : "No QR available yet. Click Connect WhatsApp."}</div>}
              <small className="muted">WhatsApp → Linked devices → Link a device. Refreshes roughly every 30 s.</small>
              <button className="secondary-button" onClick={connectBaileys} disabled={qrBusy}><RefreshCw size={14} /> Refresh QR</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const SendMessage = () => (
    <div className="wx-stack">
      <SectionHead title="Send Message" sub="Compose and send an individual WhatsApp message." action={<Badge tone={selectedBaileys ? "success" : "neutral"}>{selectedBaileys ? "Using Baileys" : "Using Existing Integration"}</Badge>} />
      <form className="wx-card wx-stack" onSubmit={sendComposerMessage}>
        <div className="wx-form-grid">
          <label className="wa-form"><span>Recipient mobile number</span>
            <input value={composer.to} onChange={(e) => setComposer({ ...composer, to: e.target.value })} placeholder="e.g. +91 92842 38738" aria-label="Recipient mobile number" />
          </label>
          <label className="wa-form"><span>Use a template (optional)</span>
            <select value={flowTemplate?.id || ""} onChange={(e) => flowChangeTemplate(e.target.value, true)} aria-label="Use a template">
              <option value="">Custom message</option>
              {flowTemplates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.category || "General"})</option>)}
            </select>
          </label>
        </div>
        {composer.to.trim() && !composerPhoneValid && <div className="wa-status-banner error">Use a full international number with country code (11–15 digits), e.g. 919284238738.</div>}

        <div>
          <div className="wx-detail-label">Message type</div>
          <div className="wa-segmented wx-segmented">
            {MEDIA_TYPES.map((type) => (
              <button key={type} type="button" className={composer.type === type ? "active" : ""} onClick={() => setComposer({ ...composer, type })}>{type}</button>
            ))}
          </div>
          {!selectedBaileys && composer.type !== "text" && <div className="wa-status-banner info">Media requires WhatsApp Web (Baileys).</div>}
        </div>

        <label className="wa-form"><span>{composer.type === "text" ? "Message" : "Caption / message"}</span>
          <textarea rows={6} value={composer.type === "text" ? composer.message : composer.caption}
            onChange={(e) => setComposer({ ...composer, [composer.type === "text" ? "message" : "caption"]: e.target.value })}
            placeholder="Type your WhatsApp message..." aria-label="Message" />
        </label>
        <div className="wx-editor-foot">
          <div className="tpl-insert-row">
            {FLOW_VARIABLES.slice(0, 4).map((v) => <button key={v} type="button" className="ts-chip tpl-insert-chip" onClick={() => insertText(v)}>{v}</button>)}
            {FLOW_EMOJIS.slice(0, 6).map((emoji) => <button key={emoji} type="button" className="ts-chip tpl-insert-chip" onClick={() => insertText(emoji)} aria-label={`Insert ${emoji}`}>{emoji}</button>)}
          </div>
          <span className="muted">{composer.message.length} characters</span>
        </div>

        {composer.type !== "text" && (
          <label className="wa-form"><span>Attachment</span>
            <input type="file" accept={composer.type === "image" ? "image/*" : composer.type === "video" ? "video/*" : composer.type === "audio" ? "audio/*" : "*/*"} onChange={(e) => onComposerFile(e.target.files?.[0])} />
          </label>
        )}
        {composer.type !== "text" && composer.mediaData && (
          <div className="wa-preview-box">
            <div className="wx-inline wx-between"><small className="muted">{composer.mediaName}</small>
              <button type="button" className="secondary-button" onClick={() => setComposer((c) => ({ ...c, mediaName: "", mediaMime: "", mediaData: "" }))}>Remove</button>
            </div>
            {composer.type === "image" && <img src={composer.mediaData} alt="Selected media preview" />}
          </div>
        )}

        <div className="wx-inline">
          <button type="button" className="secondary-button" onClick={verifyNumber} disabled={checkBusy || !selectedBaileys || !composer.to.trim()}><Phone size={14} /> {checkBusy ? "Checking..." : "Verify Number"}</button>
          <button type="button" className="secondary-button" onClick={() => setComposerPreviewOpen(!composerPreviewOpen)}><Eye size={14} /> {composerPreviewOpen ? "Hide preview" : "Preview Message"}</button>
          <button type="submit" className="primary-button" disabled={!composerValid || !composerPhoneValid || sendBusy}><Send size={14} /> {sendBusy ? "Sending..." : "Send Message"}</button>
        </div>
        {composerPreviewOpen && <div className="wa-preview-box"><div className="wa-bubble">{composer.message || composer.caption || "No message yet"}</div><small className="muted">Variables stay visible until contact data is available; they resolve per recipient when sending.</small></div>}
        {checkResult && (
          <div className={`wa-status-banner ${checkResult?.error ? "error" : checkResult?.exists ? "success" : "info"}`}>
            {checkResult?.error ? checkResult.error : checkResult?.exists ? `Number is on WhatsApp (${checkResult?.jid || checkResult?.number || composer.to})` : "No WhatsApp account was confirmed for this value."}
          </div>
        )}
        {sendResult && (
          <div className={`wa-status-banner ${sendResult?.error ? "error" : "success"}`}>
            {sendResult?.error ? sendResult.error : `Message sent. ID: ${sendResult?.id || sendResult?.messageId || "N/A"}`}
          </div>
        )}
      </form>
    </div>
  );

  const Campaigns = () => (
    <div className="wx-stack">
      <SectionHead title="Campaigns" sub="Prepare recipients, review the message, then confirm before sending." />
      <div className="wx-card wx-stack">
        <div className="wx-stepper">
          {FLOW_STEPS.map(([key, label], index) => (
            <button key={key} type="button" className={`wx-step ${flowStep === key ? "active" : ""}`} onClick={() => setFlowStep(key)}>
              <span>{index + 1}</span>{label}
            </button>
          ))}
        </div>
        {flowError && <div className="wa-status-banner error">{flowError}</div>}

        {flowStep === "template" && (
          <div className="wx-stack">
            <div className="wx-form-grid">
              <label className="wa-form"><span>Campaign name</span>
                <input value={campaignForm.name} onChange={(e) => setCampaignForm({ ...campaignForm, name: e.target.value })} placeholder="e.g. Diwali offer" />
              </label>
              <label className="wa-form"><span>Message template</span>
                <select value={flowTemplate?.id || ""} onChange={(e) => flowChangeTemplate(e.target.value, true)}>
                  <option value="">-- choose a WhatsApp template --</option>
                  {flowTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
            </div>
            <label className="wa-form"><span>Message (edit before sending)</span>
              <textarea rows={6} value={flowMessage} onChange={(e) => setFlowMessage(e.target.value)} placeholder="Load a template or type a message." />
            </label>
            <div className="tpl-insert-row">
              {FLOW_VARIABLES.map((v) => <button key={v} type="button" className="ts-chip tpl-insert-chip" onClick={() => flowInsert(v)}>{v}</button>)}
              {FLOW_EMOJIS.map((emoji) => <button key={emoji} type="button" className="ts-chip tpl-insert-chip" onClick={() => flowInsert(emoji)} aria-label={`Insert ${emoji}`}>{emoji}</button>)}
            </div>
            <div className="wx-inline">
              <button type="button" className="secondary-button" onClick={() => setFlowPreviewOpen(!flowPreviewOpen)}><Eye size={14} /> {flowPreviewOpen ? "Hide preview" : "Preview Message"}</button>
              <button type="button" className="primary-button" onClick={flowGoContacts}><Users size={14} /> Select Contacts</button>
            </div>
            {flowPreviewOpen && <div className="wa-preview-box"><div className="wa-bubble">{flowMessage || "No message yet"}</div></div>}
          </div>
        )}

        {flowStep === "contacts" && (
          <div className="wx-stack">
            <div className="wx-inline wx-between">
              <b>{flowRecipients.length} recipients · {flowInvalid.length} invalid</b>
              <button type="button" className="secondary-button" onClick={loadFlowContacts}><RefreshCw size={14} /> Refresh contacts</button>
            </div>
            <div className="tpl-insert-row">
              <button type="button" className={`ts-chip ${!flowGroup ? "active" : ""}`} onClick={() => flowToggleGroup("")}>All groups</button>
              {flowGroups.slice(0, 12).map((group) => <button key={group} type="button" className={`ts-chip ${flowGroup === group ? "active" : ""}`} onClick={() => flowToggleGroup(group)}>{group}</button>)}
            </div>
            <div className="wa-recipient-list">
              {flowContacts.filter((c) => !flowGroup || c.category === flowGroup).slice(0, 200).map((c) => (
                <label key={c.key} className={`wa-recipient-row ${flowSelected.has(c.key) ? "selected" : ""}`}>
                  <input type="checkbox" checked={flowSelected.has(c.key)} onChange={() => flowToggleRecipient(c.key)} />
                  <span><b>{c.name || c.company || c.phone}</b><small>{c.company} · {c.phone} · {c.category || c.source}</small></span>
                </label>
              ))}
              {!flowContacts.length && <small className="muted">No contacts loaded yet.</small>}
            </div>
            <label className="wa-form"><span>Manual phone numbers (one per line or comma-separated)</span>
              <textarea rows={3} value={flowManual} onChange={(e) => setFlowManual(e.target.value)} placeholder={"919876543210\n919812345678"} />
            </label>
            {flowInvalid.length > 0 && <div className="wa-status-banner error">Invalid numbers: {flowInvalid.slice(0, 8).join(", ")}. Use 11–15 digits including country code.</div>}
            <div className="wx-inline">
              <button type="button" className="secondary-button" onClick={() => setFlowStep("template")}>Back</button>
              <button type="button" className="primary-button" onClick={flowGoConnection}><PlugZap size={14} /> Continue to connection</button>
            </div>
          </div>
        )}

        {flowStep === "connection" && (
          <div className="wx-stack">
            <div className="wx-detail-grid">
              <div><small>Connection</small><b>{connectionState}</b></div>
              <div><small>Integration</small><b>{selectedBaileys ? "WhatsApp Web (Baileys)" : "Existing WhatsApp"}</b></div>
              <div><small>Connected number</small><b>{connectedNumber || "—"}</b></div>
              <div><small>Recipients</small><b>{flowRecipients.length}</b></div>
            </div>
            {connectionState !== "Connected" && <div className="wa-status-banner info">Connect WhatsApp before sending.</div>}
            <div className="wx-inline">
              <button type="button" className="secondary-button" onClick={() => setFlowStep("contacts")}>Back</button>
              <button type="button" className="secondary-button" onClick={() => setTab("connection")}><Settings2 size={14} /> WhatsApp Connection</button>
              <button type="button" className="primary-button" onClick={flowGoReview}><Eye size={14} /> Review Message</button>
            </div>
          </div>
        )}

        {flowStep === "review" && (
          <div className="wx-stack">
            <div className="wx-detail-grid">
              <div><small>Template</small><b>{flowTemplate?.name || "Custom message"}</b></div>
              <div><small>Recipient count</small><b>{flowRecipients.length}</b></div>
              <div><small>Connection</small><b>{connectionState}</b></div>
              <div><small>Channel</small><b>WhatsApp</b></div>
            </div>
            <div><b className="sub-label">Selected recipients</b>
              <div className="outreach-chip-row">
                {flowRecipients.length ? flowRecipients.slice(0, 20).map((r) => <span key={r.phone} className="outreach-chip">{r.name || r.phone} · {r.phone}</span>) : <span className="muted">None selected</span>}
                {flowRecipients.length > 20 && <span className="outreach-chip">+{flowRecipients.length - 20} more</span>}
              </div>
            </div>
            <div><b className="sub-label">Final message preview</b><div className="wa-preview-box"><div className="wa-bubble">{flowPreviewText || "No message"}</div></div></div>
            <div className="wx-inline">
              <button type="button" className="secondary-button" onClick={() => setFlowStep("connection")}>Back</button>
              <button type="button" className="secondary-button" onClick={() => setFlowStep("template")}><Edit2 size={14} /> Edit Message</button>
              <button type="button" className="primary-button" disabled={flowBusy} onClick={() => askConfirm({
                title: "Start campaign",
                message: `Send "${flowTemplate?.name || "message"}" to ${flowRecipients.length} recipient(s) via ${selectedBaileys ? "WhatsApp Web (Baileys)" : "Existing WhatsApp"}. This cannot be undone.`,
                label: "Start Campaign", onConfirm: flowSend,
              })}><Send size={14} /> {flowBusy ? "Sending..." : "Start Campaign"}</button>
            </div>
          </div>
        )}

        {flowStep === "results" && (
          <div className="wx-stack">
            {flowDispatch ? <>
              <div className="wx-job-grid">
                <div><small>Sent</small><b>{flowDispatch.sent}</b></div>
                <div><small>Pending</small><b>{flowDispatch.pending}</b></div>
                <div><small>Failed</small><b>{flowDispatch.failed}</b></div>
                <div><small>Total</small><b>{flowDispatch.total}</b></div>
              </div>
              <div className="wx-inline">
                <button type="button" className="secondary-button" onClick={flowRefresh} disabled={flowBusy}><RefreshCw size={14} /> Refresh results</button>
                {flowDispatch.failed > 0 && <button type="button" className="primary-button" onClick={flowRetry} disabled={flowBusy}><RefreshCw size={14} /> Retry Failed</button>}
              </div>
              <div><b className="sub-label">Recipient-wise status</b>
                <div className="wa-recipient-list">
                  {(flowDispatch.results || []).map((r) => (
                    <div key={r.id} className="wa-recipient-row">
                      <span><b>{r.contact_name || r.phone}</b><small>{r.phone} · {r.status}{r.error ? ` · ${r.error}` : ""}</small></span>
                      <Badge tone={toneForState(r.status)}>{r.status}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            </> : <EmptyState icon={BarChart3} title="No sending results yet" hint="Confirm a campaign to see per-recipient status." />}
          </div>
        )}
      </div>

      <button type="button" className="wx-advanced-toggle" onClick={() => setAdvancedOpen(!advancedOpen)}>
        <ChevronDown size={16} className={advancedOpen ? "open" : ""} /> Advanced settings &amp; campaign tools
      </button>
      {advancedOpen && (
        <div className="wx-stack">
          <div className="wx-card wx-stack">
            <div className="wx-card-head"><h4>Throttled bulk job</h4><Badge tone={baileysConnected ? "success" : "warn"}>{baileysConnected ? "Baileys connected" : "Baileys not connected"}</Badge></div>
            <form className="wx-form-grid" onSubmit={startBaileysBulk}>
              <label className="wa-form"><span>Recipients (one per line or comma-separated)</span>
                <textarea rows={4} value={bulkForm.contacts} onChange={(e) => setBulkForm({ ...bulkForm, contacts: e.target.value })} placeholder={"919876543210\n919812345678"} />
              </label>
              <div className="wx-stack">
                <label className="wa-form"><span>Message</span><textarea rows={3} value={bulkForm.message} onChange={(e) => setBulkForm({ ...bulkForm, message: e.target.value })} placeholder="Bulk message..." /></label>
                <label className="wa-form"><span>Sending delay (ms)</span><input type="number" min="1000" step="500" value={bulkForm.delayMs} onChange={(e) => setBulkForm({ ...bulkForm, delayMs: e.target.value })} />
                </label>
              </div>
              <div className="wx-inline">
                <button className="primary-button" disabled={bulkBusy}><Send size={14} /> {bulkBusy ? "Starting..." : "Start Bulk Job"}</button>
                {bulkJob?.id && <button type="button" className="secondary-button" onClick={() => askConfirm({ title: "Cancel bulk job", message: "Request cancellation of the running bulk job?", label: "Cancel Job", danger: true, onConfirm: cancelBulkJob })}>Cancel Job</button>}
              </div>
            </form>
            {bulkResult?.error && <div className="wa-status-banner error">{bulkResult.error}</div>}
            {bulkJob?.id && (
              <div className="wx-stack">
                <div className="wx-inline wx-between"><b>Job {bulkJob.id}</b><Badge tone={toneForState(bulkJob.status)}>{bulkJob.status || "queued"}</Badge></div>
                <div className="wa-progress"><span style={{ width: `${Math.max(0, Math.min(100, jobProgress))}%` }} /></div>
                <div className="wx-job-grid">
                  <div><small>Total</small><b>{bulkJob.total || 0}</b></div>
                  <div><small>Sent</small><b>{bulkJob.sent || 0}</b></div>
                  <div><small>Failed</small><b>{bulkJob.failed || 0}</b></div>
                  <div><small>Pending</small><b>{Math.max(0, Number(bulkJob.total || 0) - Number(bulkJob.sent || 0) - Number(bulkJob.failed || 0))}</b></div>
                </div>
                {Array.isArray(bulkJob.failedContacts) && bulkJob.failedContacts.length > 0 && (
                  <div className="wa-status-banner error">Failed recipients: {bulkJob.failedContacts.slice(0, 8).join(", ")}</div>
                )}
              </div>
            )}
          </div>

          <div className="wx-grid-2">
            <div className="wx-card wx-stack">
              <div className="wx-card-head"><h4>Campaign builder</h4></div>
              <form onSubmit={createCampaign} className="wa-form">
                <label>Campaign name<input value={campaignForm.name} onChange={(e) => setCampaignForm({ ...campaignForm, name: e.target.value })} placeholder="Daily rate blast" required /></label>
                <label>Template
                  <select value={campaignForm.template_id} onChange={(e) => setCampaignForm({ ...campaignForm, template_id: e.target.value })} required>
                    <option value="">Select approved template</option>
                    {approvedTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </label>
                <div className="wx-sub">Approved rates to include</div>
                <div className="wa-list compact">
                  {approvedRates.map((rate) => (
                    <label key={rate.id} className="wa-check">
                      <input type="checkbox" checked={selectedRateIds.includes(rate.id)} onChange={() => toggleId("rate_ids", rate.id)} />
                      <span><b>{rate.product_name || rate.product_id}</b><small>₹{rate.rate}/{rate.unit}</small></span>
                    </label>
                  ))}
                  {!approvedRates.length && <small className="muted">Approve a rate before creating a campaign.</small>}
                </div>
                <div className="wx-sub">Approved contacts ({contacts.length})</div>
                <div className="wa-list compact">
                  {contacts.slice(0, 8).map((c) => (
                    <label key={c.id} className="wa-check">
                      <input type="checkbox" checked={selectedContactIds.includes(c.id)} onChange={() => toggleId("contact_ids", c.id)} />
                      <span><b>{c.company || c.phone}</b><small>{c.phone}</small></span>
                    </label>
                  ))}
                </div>
                <button className="primary-button" disabled={busy || !approvedTemplates.length}><MessageCircle size={14} /> Create review campaign</button>
              </form>
              {selectedCampaign && (
                <div className="wa-preview">
                  <div className="wx-sub">{selectedCampaign.name} · {selectedCampaign.status}</div>
                  <div className="wx-inline">
                    {selectedCampaign.status === "pending_review" && <button className="primary-button" onClick={() => campaignAction(selectedCampaign.id, "approve")}>Approve campaign</button>}
                    {selectedCampaign.status === "approved" && <button className="primary-button" onClick={() => askConfirm({ title: "Send campaign", message: `Send ${selectedCampaign.total || 0} approved messages in ${selectedCampaign.name}?`, label: "Send WhatsApp", onConfirm: () => campaignAction(selectedCampaign.id, "send") })}>Send WhatsApp</button>}
                  </div>
                  {selectedCampaign.messages?.slice(0, 6).map((message) => (
                    <details key={message.id} className="wa-message">
                      <summary>{message.company || message.name} · {message.status}</summary>
                      <pre>{message.rendered_body}</pre>
                      <div className="wa-links">
                        {message.links?.catalog && <a href={message.links.catalog} target="_blank" rel="noreferrer">Catalogue link</a>}
                        {message.links?.profile && <a href={message.links.profile} target="_blank" rel="noreferrer">Profile link</a>}
                      </div>
                    </details>
                  ))}
                </div>
              )}
            </div>
            <div className="wx-card wx-stack">
              <div className="wx-card-head"><h4>Campaign history</h4><span className="muted">{campaigns.length} campaigns</span></div>
              <div className="wa-list">
                {campaigns.map((c) => (
                  <button key={c.id} className={`wa-row selectable ${selectedCampaign?.id === c.id ? "active" : ""}`} onClick={async () => setSelectedCampaign(await request(`/campaigns/${c.id}`))}>
                    <span><b>{c.name}</b><small>{c.status} · {c.sent_count}/{c.total} sent · {c.read_count} read</small></span>
                    <span className="outreach-chip">{c.delivered_count} delivered</span>
                  </button>
                ))}
                {!campaigns.length && <small className="muted">No campaigns yet.</small>}
              </div>
              {preview && (
                <div className="wa-preview">
                  <div className="wx-sub"><Eye size={14} /> Template preview</div>
                  {(preview.previews || []).slice(0, 3).map((p, i) => <pre key={i}>{p.body}</pre>)}
                  {preview.rendered_body && <pre>{preview.rendered_body}</pre>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const Templates = () => (
    <div className="wx-stack">
      <SectionHead title="Templates" sub="WhatsApp message templates. Select one to compose or start a campaign."
        action={<button className="primary-button" onClick={() => setTplForm({ ...emptyTplForm })}><Plus size={14} /> Add New Template</button>} />
      <div className="wx-card wx-stack">
        <div className="search-field"><Search size={16} /><input value={tplSearch} onChange={(e) => setTplSearch(e.target.value)} placeholder="Search templates by name, category or content" aria-label="Search templates" />
        </div>
        <div className="tpl-insert-row">
          <button type="button" className={`ts-chip ${!tplCategory ? "active" : ""}`} onClick={() => setTplCategory("")}>All <span>{flowTemplates.length}</span></button>
          {TPL_CATEGORIES.map((cat) => (
            <button type="button" key={cat} className={`ts-chip ${tplCategory === cat ? "active" : ""}`} onClick={() => setTplCategory(tplCategory === cat ? "" : cat)} disabled={!flowTemplates.some((t) => (t.category || "General") === cat)}>{cat}</button>
          ))}
        </div>
        {visibleTemplates.length ? (
          <div className="ts-grid">
            {visibleTemplates.map((t) => (
              <div key={t.id} className="ts-card">
                <div className="ts-card-top"><span className="ts-cat">{t.category || "General"}</span><span className="ts-ch">WhatsApp</span></div>
                <b>{t.name}</b>
                <small className="ts-card-preview">{String(t.body || "").slice(0, 130)}</small>
                <div className="ts-actions">
                  <button type="button" className="secondary-button" onClick={() => setTplPreview(t)}><Eye size={13} /> Preview</button>
                  <button type="button" className="secondary-button" onClick={() => setTplForm({ id: t.id, name: t.name, category: t.category || "Other", channel: t.channel || "whatsapp", body: t.body || "", subject: t.subject || "" })}><Edit2 size={13} /> Edit</button>
                  <button type="button" className="secondary-button" onClick={() => duplicateTpl(t)}><Copy size={13} /> Duplicate</button>
                  {(t.is_user_created || t.user_id) && <button type="button" className="secondary-button" onClick={() => deleteTpl(t)}><Trash2 size={13} /> Delete</button>}
                  <button type="button" className="secondary-button" onClick={() => selectTpl(t, "send")}><Send size={13} /> Select</button>
                  <button type="button" className="primary-button" onClick={() => selectTpl(t, "campaigns")}>Use in Campaign</button>
                </div>
              </div>
            ))}
          </div>
        ) : <EmptyState icon={FileText} title="No templates found" hint="Clear the search or add a new template."
          action={<button className="secondary-button" onClick={() => setTplForm({ ...emptyTplForm })}>Add Template</button>} />}
      </div>

      <button type="button" className="wx-advanced-toggle" onClick={() => setSmartTemplatesOpen(!smartTemplatesOpen)}>
        <ChevronDown size={16} className={smartTemplatesOpen ? "open" : ""} /> Smart Templates (admin)
      </button>
      {smartTemplatesOpen && (
        <div className="wx-grid-2">
          <div className="wx-card wx-stack">
            <div className="wx-card-head"><h4>Smart template studio</h4></div>
            <form onSubmit={saveTemplate} className="wa-form">
              <label>Name<input value={templateForm.name} onChange={(e) => setTemplateForm({ ...templateForm, name: e.target.value })} required /></label>
              <label>Category<input value={templateForm.category} onChange={(e) => setTemplateForm({ ...templateForm, category: e.target.value })} /></label>
              <label>Message body<textarea rows={5} value={templateForm.body} onChange={(e) => setTemplateForm({ ...templateForm, body: e.target.value })} placeholder="Namaste {name} ji, today's rate for {product} is {rate}." required /></label>
              <div className="wx-inline">
                <button className="primary-button" disabled={busy}><Check size={14} /> {editingTemplate ? "Update" : "Save draft"}</button>
                {editingTemplate && <button type="button" className="secondary-button" onClick={() => { setEditingTemplate(0); setTemplateForm(emptyTemplate); }}>Cancel</button>}
              </div>
            </form>
          </div>
          <div className="wx-card wx-stack">
            <div className="wx-card-head"><h4>Smart templates</h4><span className="muted">{templates.length}</span></div>
            <div className="wa-list">
              {templates.map((t) => (
                <div key={t.id} className="wa-row">
                  <span><b>{t.name}</b><small>{t.status} · v{t.version} · {t.category}</small></span>
                  <span className="button-row">
                    <button className="secondary-button" onClick={() => editTemplate(t)}><Edit2 size={13} /></button>
                    <button className="secondary-button" onClick={() => previewTemplate(t.id)}><Eye size={13} /></button>
                    {t.status !== "approved" && <button className="secondary-button" onClick={() => approveTemplate(t.id)}>Approve</button>}
                  </span>
                </div>
              ))}
              {!templates.length && <small className="muted">No smart templates yet.</small>}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const ContactsSection = () => (
    <div className="wx-stack">
      <SectionHead title="Contacts" sub="Import, search and approve contacts for WhatsApp campaigns." />
      <div className="wx-grid-2">
        <div className="wx-card wx-stack">
          <div className="wx-card-head"><h4>Import contacts</h4></div>
          <form onSubmit={importContacts} className="wx-stack">
            <input type="file" multiple accept=".csv,.xlsx,.xls,.vcf,.json" onChange={(e) => setContactFiles(Array.from(e.target.files || []))} aria-label="Import contacts" />
            <small className="muted">CSV, Excel, VCF or JSON. Imported contacts join your contact list and need approval for campaigns.</small>
            <button className="primary-button" disabled={contactBusy}><UploadCloud size={14} /> {contactBusy ? "Importing..." : "Import Contacts"}</button>
          </form>
        </div>
        <div className="wx-card wx-stack">
          <div className="wx-card-head"><h4>Selection</h4><span className="muted">{flowRecipients.length} selected</span></div>
          <div className="wx-detail-grid">
            <div><small>Total contacts</small><b>{visibleContacts.length}</b></div>
            <div><small>Approved</small><b>{contacts.length}</b></div>
            <div><small>Pending approval</small><b>{pendingContacts.length}</b></div>
            <div><small>Selected for campaign</small><b>{flowRecipients.length}</b></div>
          </div>
          <div className="wx-inline">
            <button className="secondary-button" onClick={() => setTab("campaigns")}><ArrowRight size={14} /> Use selected in Campaigns</button>
            <button className="secondary-button" onClick={loadFlowContacts}><RefreshCw size={14} /> Refresh</button>
          </div>
        </div>
      </div>
      <div className="wx-card wx-stack">
        <div className="search-field"><Search size={16} /><input value={contactSearch} onChange={(e) => setContactSearch(e.target.value)} placeholder="Search contacts by company, name or phone" aria-label="Search contacts" /></div>
        {visibleContacts.length ? (
          <div className="wa-recipient-list">
            {visibleContacts.map((c) => (
              <label key={c.id} className={`wa-recipient-row ${flowSelected.has(`m-${c.id}`) || selectedContactIds.includes(c.id) ? "selected" : ""}`}>
                <input type="checkbox" checked={flowSelected.has(`m-${c.id}`) || selectedContactIds.includes(c.id)} onChange={() => {
                  flowToggleRecipient(`m-${c.id}`);
                  toggleId("contact_ids", c.id);
                }} />
                <span><b>{c.company || c.name || c.contact_name || c.phone}</b><small>{c.phone} · {c.segment || c.category || "—"} · {c.marketing_approved ? "Approved" : "Pending approval"}</small></span>
                {!c.marketing_approved && <button className="secondary-button" onClick={(e) => { e.preventDefault(); approveContact(c.id); }}>Approve</button>}
                {c.marketing_approved && <Badge tone="success">Approved</Badge>}
              </label>
            ))}
          </div>
        ) : <EmptyState icon={Users} title="No contacts yet" hint="Import contacts to start building campaigns."
          action={<button className="secondary-button" onClick={() => document.querySelector('.wx-card input[type=file]')?.click()}>Import Contacts</button>} />}
      </div>
    </div>
  );

  const Resources = () => (
    <div className="wx-stack">
      <SectionHead title="Sales Resources" sub="Sales data imports and daily rate submissions." />
      <div className="wx-grid-2">
        <div className="wx-card wx-stack">
          <div className="wx-card-head"><h4>Import sales chats &amp; catalogues</h4></div>
          <form onSubmit={importFiles} className="wx-stack">
            <input type="file" multiple accept=".zip,.pdf,.xlsx,.xls,.csv,.json,.vcf" onChange={(e) => setFiles(Array.from(e.target.files || []))} aria-label="Import sales data" />
            <small className="muted">ZIP exports and PDF catalogues are stored as unapproved sources until a person reviews them.</small>
            <button className="primary-button" disabled={busy}><UploadCloud size={14} /> Import sales data</button>
          </form>
          <div className="wx-inline">
            <button className="secondary-button" onClick={async () => {
              try { setBusy(true); await request("/bootstrap", { method: "POST" }); notifySuccess("Sample templates and rates are ready"); await loadAll(); }
              catch (e) { notifyError(e); } finally { setBusy(false); }
            }} disabled={busy}><Plus size={14} /> Bootstrap samples (admin)</button>
          </div>
        </div>
        <div className="wx-card wx-stack">
          <div className="wx-card-head"><h4>Daily rate submission</h4></div>
          <form onSubmit={submitRate} className="wa-form">
            <label>Product
              <select value={rateForm.product_id} onChange={(e) => setRateForm({ ...rateForm, product_id: e.target.value })} required>
                <option value="">Select product</option>
                {products.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                {rates.map((r) => <option key={`all-${r.id}`} value={r.product_id}>{r.product_name || `Product ${r.product_id}`}</option>)}
              </select>
            </label>
            <div className="wx-form-grid">
              <label>Rate (INR / kg)<input type="number" min="1" step="0.01" value={rateForm.rate} onChange={(e) => setRateForm({ ...rateForm, rate: e.target.value })} required /></label>
              <label>Effective date<input type="date" value={rateForm.effective_date} onChange={(e) => setRateForm({ ...rateForm, effective_date: e.target.value })} /></label>
            </div>
            <label>Notes<input value={rateForm.notes} onChange={(e) => setRateForm({ ...rateForm, notes: e.target.value })} /></label>
            <button className="primary-button" disabled={busy}><Send size={14} /> Submit for approval</button>
          </form>
        </div>
      </div>
      <div className="wx-card wx-stack">
        <div className="wx-card-head"><h4>Rate history</h4><span className="muted">{rates.length} rates</span></div>
        {rates.length ? (
          <div className="wa-list">
            {rates.slice(0, 12).map((r) => (
              <div key={r.id} className="wa-row">
                <span><b>{r.product_name || `Product ${r.product_id}`}</b><small>₹{r.rate}/{r.unit} · {r.effective_date} · {r.status}</small></span>
                <span className="button-row">
                  {r.status === "pending" && <>
                    <button className="secondary-button" onClick={() => reviewRate(r.id, "approved")}>Approve</button>
                    <button className="secondary-button" onClick={() => reviewRate(r.id, "rejected")}>Reject</button>
                  </>}
                  <Badge tone={toneForState(r.status)}>{r.status}</Badge>
                </span>
              </div>
            ))}
          </div>
        ) : <EmptyState icon={Database} title="No rates yet" hint="Submit a daily rate or bootstrap samples." />}
      </div>
    </div>
  );

  return (
    <section className="panel studio-panel outreach-whatsapp wx-shell">
      <div className="wx-top">
        <div>
          <div className="section-kicker">OUTREACH / WHATSAPP AUTOMATION</div>
          <h3>WhatsApp Automation</h3>
        </div>
        <div className="wx-inline">
          <button className="wx-conn-chip" onClick={() => setTab("connection")} aria-label="WhatsApp connection status">
            <span className={`wx-dot ${connectionTone}`} /> {connectionShort}{connectedNumber ? ` · ${connectedNumber}` : ""}
          </button>
          <button className="icon-button" onClick={loadAll} aria-label="Refresh" title="Refresh"><RefreshCw size={16} className={busy ? "spin" : ""} /></button>
        </div>
      </div>

      <div className="wx-tabs" role="tablist" aria-label="WhatsApp Automation sections">
        {TABS.map(([key, label, Icon]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`wx-tab ${tab === key ? "active" : ""}`} onClick={() => setTab(key)}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      <div className="wx-body">
        {/* Render helpers (called inline, not mounted as components) so the
            editor keeps focus on every keystroke. */}
        {tab === "overview" && Overview()}
        {tab === "send" && SendMessage()}
        {tab === "campaigns" && Campaigns()}
        {tab === "templates" && Templates()}
        {tab === "contacts" && ContactsSection()}
        {tab === "connection" && Connection()}
        {tab === "resources" && Resources()}
      </div>

      {tplForm && (
        <div className="modal-overlay" onClick={() => setTplForm(null)}>
          <div className="modal-content wx-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><h2>{tplForm.id ? "Edit Template" : "Add New Template"}</h2>
              <button className="icon-button" onClick={() => setTplForm(null)} aria-label="Close"><X size={20} /></button>
            </div>
            <form className="modal-body wx-stack" onSubmit={saveTplForm}>
              <div className="wx-form-grid">
                <label className="wa-form"><span>Template name (required)</span><input value={tplForm.name || ""} onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })} maxLength={128} required /></label>
                <label className="wa-form"><span>Category</span>
                  <select value={tplForm.category || "Other"} onChange={(e) => setTplForm({ ...tplForm, category: e.target.value })}>{TPL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
                </label>
              </div>
              <label className="wa-form"><span>Channel</span>
                <select value={tplForm.channel || "whatsapp"} onChange={(e) => setTplForm({ ...tplForm, channel: e.target.value })}>
                  <option value="whatsapp">WhatsApp</option><option value="email">Email</option>
                </select>
              </label>
              <label className="wa-form"><span>Message content (required)</span>
                <textarea rows={7} value={tplForm.body || ""} onChange={(e) => setTplForm({ ...tplForm, body: e.target.value })} placeholder="Hi {{CONTACT_NAME}}, here is an update from {{COMPANY_NAME}} 🎉" required />
              </label>
              <div className="tpl-insert-row">
                {FLOW_VARIABLES.map((v) => <button key={v} type="button" className="ts-chip tpl-insert-chip" onClick={() => setTplForm({ ...tplForm, body: `${tplForm.body || ""}${v}` })}>{v}</button>)}
                {FLOW_EMOJIS.map((emoji) => <button key={emoji} type="button" className="ts-chip tpl-insert-chip" onClick={() => setTplForm({ ...tplForm, body: `${tplForm.body || ""}${emoji}` })} aria-label={`Insert ${emoji}`}>{emoji}</button>)}
              </div>
              <div className="wx-inline">
                <button className="primary-button" type="submit" disabled={tplBusy}><Check size={14} /> {tplBusy ? "Saving..." : "Save Template"}</button>
                <button className="secondary-button" type="button" onClick={() => setTplForm(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {tplPreview && (
        <div className="modal-overlay" onClick={() => setTplPreview(null)}>
          <div className="modal-content wx-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><h2>{tplPreview.name}</h2><button className="icon-button" onClick={() => setTplPreview(null)} aria-label="Close"><X size={20} /></button></div>
            <div className="modal-body wx-stack">
              <div className="outreach-chip-row"><span className="outreach-chip">{tplPreview.category || "General"}</span><span className="outreach-chip">WhatsApp</span></div>
              <div className="wa-preview-box"><div className="wa-bubble">{tplPreview.body || "No content"}</div></div>
              <div className="wx-inline"><button className="primary-button" onClick={() => { selectTpl(tplPreview, "send"); setTplPreview(null); }}>Select Template</button></div>
            </div>
          </div>
        </div>
      )}

      {confirm && (
        <div className="modal-overlay" onClick={() => setConfirm(null)}>
          <div className="modal-content wx-modal wx-confirm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><h2>{confirm.title}</h2><button className="icon-button" onClick={() => setConfirm(null)} aria-label="Close"><X size={20} /></button></div>
            <div className="modal-body wx-stack">
              <p className="muted" style={{ margin: 0 }}>{confirm.message}</p>
              <div className="wx-inline">
                <button className={confirm.danger ? "wx-danger-button" : "primary-button"} onClick={runConfirm}>{confirm.label || "Confirm"}</button>
                <button className="secondary-button" onClick={() => setConfirm(null)}>Cancel</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
