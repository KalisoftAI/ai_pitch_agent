import React, { useState } from "react";
import {
  AlertTriangle, CheckCircle2, Clock, FileSpreadsheet, History, Plus, Upload, X,
} from "lucide-react";

const ACTIVITY_TYPES = [
  "Cold Call",
  "Follow-up Call",
  "WhatsApp",
  "Email",
  "Catalog Shared",
  "Meeting",
  "Other",
];

const QUICK_STATUSES = [
  "Interested",
  "Price Requested",
  "Catalog Shared",
  "Call Later",
  "Not Answered",
  "Busy",
  "Switched Off",
  "Not Interested",
  "No Requirement",
  "Invalid Number",
];

export function DailyActivityModal({
  initialCompany,
  salesProgressOptions,
  request,
  onClose,
  onSaved,
  notify,
}) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    company_id: initialCompany?.id || null,
    company_name: initialCompany?.company || "",
    contact_person: initialCompany?.contact_name || "",
    phone: initialCompany?.phone || "",
    email: initialCompany?.email || "",
    activity_type: "Cold Call",
    occurred_at: todayIso,
    status: "",
    requirements: initialCompany?.requirements || "",
    product_interest: "Stretch Film",
    discussion_notes: "",
    next_follow_up_date: "",
    sales_progress: initialCompany?.sales_progress || "new",
    deal_status: initialCompany?.deal_status || "pending",
    assigned_to: "",
    category: initialCompany?.category || "",
    region: initialCompany?.region || "",
  });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.company_name.trim() && !form.company_id) {
      notify("Company Name is required.", "error");
      return;
    }
    setSaving(true);
    try {
      const res = await request("/customer-engagement/activities", {
        method: "POST",
        body: JSON.stringify(form),
      });
      notify(`Activity recorded for ${res.company?.company || form.company_name}.`, "success");
      onSaved(res);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={overlayStyle}>
      <div className="panel" style={modalStyle}>
        <div className="form-heading" style={{ marginBottom: 12 }}>
          <div>
            <div className="section-kicker">DAILY ENGAGEMENT LOG</div>
            <h3 style={{ margin: 0 }}>Add Daily Activity</h3>
          </div>
          <button type="button" className="secondary-button compact" onClick={onClose}>
            <X size={15} /> Close
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="form-grid" style={{ gap: 10 }}>
            <label style={labelStyle}>
              <span>Company Name *</span>
              <input
                required
                value={form.company_name}
                disabled={Boolean(form.company_id)}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                placeholder="e.g. ABC Packaging Pvt Ltd"
              />
            </label>
            <label style={labelStyle}>
              <span>Contact Person</span>
              <input
                value={form.contact_person}
                onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                placeholder="Name"
              />
            </label>
            <label style={labelStyle}>
              <span>Phone Number</span>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="10-digit mobile"
              />
            </label>
            <label style={labelStyle}>
              <span>Email Address</span>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="name@company.com"
              />
            </label>
            <label style={labelStyle}>
              <span>Activity Type</span>
              <select
                value={form.activity_type}
                onChange={(e) => setForm({ ...form, activity_type: e.target.value })}
              >
                {ACTIVITY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label style={labelStyle}>
              <span>Activity Date</span>
              <input
                type="date"
                value={form.occurred_at}
                onChange={(e) => setForm({ ...form, occurred_at: e.target.value })}
              />
            </label>
            <label style={labelStyle}>
              <span>Calling / Engagement Status</span>
              <input
                list="engagement-status-suggestions"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                placeholder="Interested, Call Later, Catalog Shared..."
              />
              <datalist id="engagement-status-suggestions">
                {QUICK_STATUSES.map((s) => <option key={s} value={s} />)}
              </datalist>
            </label>
            <label style={labelStyle}>
              <span>Product Interest</span>
              <input
                value={form.product_interest}
                onChange={(e) => setForm({ ...form, product_interest: e.target.value })}
                placeholder="Stretch Film"
              />
            </label>
            <label style={labelStyle}>
              <span>Customer Requirements</span>
              <input
                value={form.requirements}
                onChange={(e) => setForm({ ...form, requirements: e.target.value })}
                placeholder="e.g. 23 Micron, 500mm, 2 Tons/mo"
              />
            </label>
            <label style={labelStyle}>
              <span>Next Follow-up Date</span>
              <input
                type="date"
                value={form.next_follow_up_date}
                onChange={(e) => setForm({ ...form, next_follow_up_date: e.target.value })}
              />
            </label>
            <label style={labelStyle}>
              <span>Sales Progress</span>
              <select
                value={form.sales_progress}
                onChange={(e) => setForm({ ...form, sales_progress: e.target.value })}
              >
                {salesProgressOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
            <label style={labelStyle}>
              <span>Deal Status</span>
              <select
                value={form.deal_status}
                onChange={(e) => setForm({ ...form, deal_status: e.target.value })}
              >
                <option value="pending">Pending</option>
                <option value="won">Won</option>
                <option value="lost">Lost</option>
              </select>
            </label>
            <label style={labelStyle}>
              <span>Assigned Team Member</span>
              <input
                value={form.assigned_to}
                onChange={(e) => setForm({ ...form, assigned_to: e.target.value })}
                placeholder="Executive name"
              />
            </label>
            <label style={{ ...labelStyle, gridColumn: "1 / -1" }}>
              <span>Discussion Notes</span>
              <textarea
                rows={2}
                value={form.discussion_notes}
                onChange={(e) => setForm({ ...form, discussion_notes: e.target.value })}
                placeholder="Key points discussed, price feedback, next steps..."
              />
            </label>
          </div>
          <div className="button-row" style={{ marginTop: 14, justifyContent: "flex-end" }}>
            <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="primary-button" disabled={saving}>
              <Plus size={15} /> {saving ? "Saving..." : "Save Activity"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CompanyHistoryDrawer({
  company,
  historyData,
  loading,
  onClose,
  onAddActivity,
}) {
  if (!company) return null;
  const timeline = historyData?.timeline || [];
  return (
    <div style={overlayStyle}>
      <div className="panel" style={{ ...modalStyle, maxWidth: 820 }}>
        <div className="form-heading" style={{ marginBottom: 12 }}>
          <div>
            <div className="section-kicker">COMPANY ENGAGEMENT TIMELINE</div>
            <h3 style={{ margin: 0 }}>{company.company}</h3>
            <small className="muted">
              {company.contact_name || "No contact"} · {company.phone || "No phone"} · {company.email || "No email"}
            </small>
          </div>
          <div className="button-row">
            <button type="button" className="primary-button compact" onClick={() => onAddActivity(company)}>
              <Plus size={14} /> Log Activity
            </button>
            <button type="button" className="secondary-button compact" onClick={onClose}>
              <X size={14} /> Close
            </button>
          </div>
        </div>

        {loading ? (
          <p className="muted">Loading engagement timeline...</p>
        ) : timeline.length === 0 ? (
          <div className="so-notice">
            No chronological activities logged yet for this company. Click <b>Log Activity</b> to add the first date-wise entry.
          </div>
        ) : (
          <div className="table-wrap" style={{ maxHeight: 420, overflowY: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Activity</th>
                  <th>Status</th>
                  <th>Requirements</th>
                  <th>Next Follow-up</th>
                  <th>Executive</th>
                </tr>
              </thead>
              <tbody>
                {timeline.map((item) => (
                  <tr key={item.id}>
                    <td><small>{item.occurred_at ? new Date(item.occurred_at).toLocaleDateString() : "—"}</small></td>
                    <td><b>{item.activity_type || "—"}</b></td>
                    <td><span className="status-pill pending">{item.status || "—"}</span></td>
                    <td>
                      <small>{item.requirements || "—"}</small>
                      {item.discussion_notes && (
                        <div><small className="muted">{item.discussion_notes}</small></div>
                      )}
                    </td>
                    <td><small>{item.next_follow_up_date || "—"}</small></td>
                    <td><small>{item.assigned_to || "—"}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function ExcelUploadWizard({
  readToken,
  onClose,
  onImported,
  notify,
}) {
  const [file, setFile] = useState(null);
  const [inspection, setInspection] = useState(null);
  const [sheetName, setSheetName] = useState("");
  const [mapping, setMapping] = useState({});
  const [resolutions, setResolutions] = useState({});
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [busy, setBusy] = useState(false);
  const [commitResult, setCommitResult] = useState(null);

  const runInspect = async (nextFile, nextSheet = "", nextMapping = null) => {
    if (!nextFile) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", nextFile);
      if (nextSheet) fd.append("sheet_name", nextSheet);
      if (nextMapping) fd.append("mapping_json", JSON.stringify(nextMapping));

      const headers = {};
      const token = readToken();
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch("/api/customer-engagement/excel/inspect", {
        method: "POST",
        headers,
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Excel inspection failed");
      setInspection(data);
      setSheetName(data.selected_sheet);
      setMapping(data.active_mapping || {});
      setCommitResult(null);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const runCommit = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("sheet_name", sheetName);
      fd.append("mapping_json", JSON.stringify(mapping));
      fd.append("resolutions_json", JSON.stringify(resolutions));
      fd.append("skip_duplicate_activities", String(skipDuplicates));

      const headers = {};
      const token = readToken();
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch("/api/customer-engagement/excel/commit", {
        method: "POST",
        headers,
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Excel import failed");
      setCommitResult(data.summary);
      notify(`Imported ${data.summary.activities_logged} activities.`, "success");
      onImported();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const ambiguousRows = (inspection?.rows || []).filter((r) => r.match_tier === "ambiguous");

  return (
    <div style={overlayStyle}>
      <div className="panel" style={{ ...modalStyle, maxWidth: 960 }}>
        <div className="form-heading" style={{ marginBottom: 12 }}>
          <div>
            <div className="section-kicker">EXCEL IMPORT &amp; DUPLICATE GUARD</div>
            <h3 style={{ margin: 0 }}>Upload Daily Calling / Marketing Excel (.xlsx / .xls)</h3>
          </div>
          <button type="button" className="secondary-button compact" onClick={onClose}>
            <X size={15} /> Close
          </button>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
          <input
            type="file"
            accept=".xlsx,.xls"
            onChange={(e) => {
              const f = e.target.files?.[0] || null;
              setFile(f);
              setResolutions({});
              if (f) runInspect(f);
            }}
          />
          {inspection?.sheet_names?.length > 1 && (
            <select
              value={sheetName}
              onChange={(e) => {
                setSheetName(e.target.value);
                runInspect(file, e.target.value);
              }}
            >
              {inspection.sheet_names.map((s) => <option key={s} value={s}>Sheet: {s}</option>)}
            </select>
          )}
          {inspection && (
            <button
              type="button"
              className="secondary-button compact"
              disabled={busy}
              onClick={() => runInspect(file, sheetName, mapping)}
            >
              Re-validate Mapping
            </button>
          )}
        </div>

        {inspection?.duplicate_file && (
          <div className="so-notice error" style={{ marginBottom: 12 }}>
            <AlertTriangle size={15} style={{ verticalAlign: "middle", marginRight: 6 }} />
            <b>Duplicate File Warning:</b> This exact file (<code>{inspection.duplicate_file.filename}</code>) was already imported on{" "}
            {new Date(inspection.duplicate_file.started_at).toLocaleString()} ({inspection.duplicate_file.rows_imported} activities).
            Row-level duplicate protection remains active below.
          </div>
        )}

        {commitResult && (
          <div className="so-notice" style={{ marginBottom: 12, borderColor: "#10b981" }}>
            <CheckCircle2 size={15} style={{ verticalAlign: "middle", marginRight: 6 }} />
            <b>Import Complete:</b> {commitResult.activities_logged} activities logged · {commitResult.companies_created} new companies ·{" "}
            {commitResult.companies_matched} matched existing · {commitResult.duplicates_skipped} duplicate activities skipped ·{" "}
            {commitResult.ambiguous_skipped} ambiguous skipped · {commitResult.invalid_skipped} invalid skipped.
          </div>
        )}

        {inspection && !commitResult && (
          <>
            <div className="kpi-strip" style={{ marginBottom: 12 }}>
              <div className="kpi"><div className="k-label">Total Rows</div><div className="k-value">{inspection.counts.total_rows}</div></div>
              <div className="kpi"><div className="k-label">New Companies</div><div className="k-value">{inspection.counts.new_companies}</div></div>
              <div className="kpi"><div className="k-label">Exact / Matched</div><div className="k-value">{inspection.counts.exact_matches + inspection.counts.same_company_new_contact}</div></div>
              <div className="kpi"><div className="k-label">Ambiguous Review</div><div className="k-value">{inspection.counts.ambiguous_matches}</div></div>
              <div className="kpi"><div className="k-label">Dup. Activities</div><div className="k-value">{inspection.counts.duplicate_activities}</div></div>
            </div>

            <details style={{ marginBottom: 12 }} open>
              <summary style={{ cursor: "pointer", fontWeight: 600, marginBottom: 8 }}>
                Column Mapping ({Object.keys(mapping).length} mapped of {inspection.target_fields.length})
              </summary>
              <div className="form-grid" style={{ gap: 8 }}>
                {inspection.target_fields.map((tf) => (
                  <label key={tf.key} style={labelStyle}>
                    <span>{tf.label}{tf.required === "true" ? " *" : ""}</span>
                    <select
                      value={mapping[tf.key] || ""}
                      onChange={(e) => setMapping({ ...mapping, [tf.key]: e.target.value })}
                    >
                      <option value="">— Not Mapped —</option>
                      {inspection.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </details>

            {ambiguousRows.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <h4 style={{ margin: "0 0 6px" }}>Ambiguous Matches Requiring Manual Decision ({ambiguousRows.length})</h4>
                <div className="table-wrap" style={{ maxHeight: 180, overflowY: "auto" }}>
                  <table>
                    <thead>
                      <tr><th>Row</th><th>Excel Company</th><th>Candidate Match</th><th>Action</th></tr>
                    </thead>
                    <tbody>
                      {ambiguousRows.map((r) => {
                        const firstCand = r.candidates?.[0];
                        const resVal = resolutions[String(r.row_number)]?.action || "skip";
                        return (
                          <tr key={r.row_number}>
                            <td>#{r.row_number}</td>
                            <td><b>{r.normalized.company_name}</b><br /><small>{r.normalized.phone}</small></td>
                            <td>
                              {firstCand ? (
                                <small>{firstCand.company_name} ({firstCand.phone || firstCand.email})</small>
                              ) : "—"}
                            </td>
                            <td>
                              <select
                                value={resVal}
                                onChange={(e) => {
                                  const act = e.target.value;
                                  setResolutions({
                                    ...resolutions,
                                    [String(r.row_number)]: { action: act, company_id: firstCand?.id },
                                  });
                                }}
                              >
                                <option value="skip">Skip (Hold for Review)</option>
                                {firstCand && <option value="link">Link to {firstCand.company_name}</option>}
                                <option value="new">Create as New Company</option>
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="table-wrap" style={{ maxHeight: 220, overflowY: "auto", marginBottom: 12 }}>
              <table>
                <thead>
                  <tr>
                    <th>Row</th>
                    <th>Company</th>
                    <th>Match Tier</th>
                    <th>Activity &amp; Status</th>
                    <th>Follow-up</th>
                    <th>Validation</th>
                  </tr>
                </thead>
                <tbody>
                  {inspection.rows.slice(0, 50).map((r) => (
                    <tr key={r.row_number}>
                      <td>#{r.row_number}</td>
                      <td><b>{r.normalized.company_name || "—"}</b><br /><small>{r.normalized.contact_person} {r.normalized.phone}</small></td>
                      <td>
                        <span className={`status-pill ${r.match_tier === "ambiguous" ? "rejected" : r.match_tier === "new" ? "info" : "approved"}`}>
                          {r.match_tier.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td>
                        <small>{r.normalized.activity_type} · {r.normalized.raw_call_status || "—"}</small>
                        {r.is_duplicate_activity && <div><small style={{ color: "#b45309" }}>Duplicate activity detected</small></div>}
                      </td>
                      <td><small>{r.normalized.next_follow_up_date || "—"}</small></td>
                      <td>
                        {r.errors.length > 0 ? (
                          <small style={{ color: "#dc2626" }}>{r.errors.join(", ")}</small>
                        ) : r.warnings.length > 0 ? (
                          <small style={{ color: "#b45309" }}>{r.warnings.join(", ")}</small>
                        ) : (
                          <small style={{ color: "#059669" }}>Valid</small>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="table-toolbar" style={{ justifyContent: "space-between" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                />
                <small>Skip duplicate row activities automatically</small>
              </label>
              <div className="button-row">
                <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
                <button type="button" className="primary-button" disabled={busy} onClick={runCommit}>
                  <Upload size={15} /> {busy ? "Importing..." : `Commit ${inspection.counts.valid_rows} Valid Rows`}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function ImportHistoryTab({ items }) {
  return (
    <section className="panel table-panel" style={{ marginTop: 14 }}>
      <div className="table-toolbar">
        <div>
          <div className="section-kicker">AUDIT TRAIL</div>
          <h3>Excel Import History ({items.length})</h3>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Run ID</th>
              <th>Imported At</th>
              <th>File / Sheet</th>
              <th>Created</th>
              <th>Matched</th>
              <th>Activities</th>
              <th>Skipped (Dup / Amb / Inv)</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => {
              const d = r.details || {};
              return (
                <tr key={r.id}>
                  <td>#{r.id}</td>
                  <td><small>{r.started_at ? new Date(r.started_at).toLocaleString() : "—"}</small></td>
                  <td><b>{d.filename || "—"}</b><br /><small>{d.sheet_name || ""}</small></td>
                  <td>{d.companies_created ?? 0}</td>
                  <td>{d.companies_matched ?? 0}</td>
                  <td><b>{d.activities_logged ?? r.records_synced ?? 0}</b></td>
                  <td><small>{d.duplicates_skipped ?? 0} / {d.ambiguous_skipped ?? 0} / {d.invalid_skipped ?? 0}</small></td>
                </tr>
              );
            })}
            {!items.length && (
              <tr><td colSpan={7}><small className="muted">No Excel imports recorded yet.</small></td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const overlayStyle = {
  position: "fixed",
  inset: 0,
  background: "rgba(15, 23, 42, 0.55)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 16,
  zIndex: 1000,
};

const modalStyle = {
  width: "100%",
  maxWidth: 740,
  maxHeight: "90vh",
  overflowY: "auto",
  padding: 20,
  background: "var(--surface, #fff)",
  borderRadius: 12,
};

const labelStyle = {
  display: "flex",
  flexDirection: "column",
  gap: 4,
  fontSize: 12,
  fontWeight: 600,
};
