import { useEffect, useMemo, useState } from "react";
import { ROLE_OPTIONS } from "../lib/roleOptions";

const emptyEdit = {
  name: "",
  email: "",
  job_role: "",
  experience_level: "0-2 years",
  keywords: "",
  location: "",
  active: false,
};

const EXPERIENCE_OPTIONS = [
  "0-2 years",
  "2-4 years",
  "4+ years",
  "Senior / Manager",
];

const emptyFeedbackStats = {
  ready: false,
  total: 0,
  sampled: 0,
  last7: 0,
  latestAt: "",
  responseCounts: { yes: 0, no: 0, other: 0 },
  byPage: [],
  byType: [],
  recent: [],
};

function userToEdit(user) {
  return {
    name: user.name || "",
    email: user.email || "",
    job_role: user.job_role || "",
    experience_level: user.experience_level || "0-2 years",
    keywords: Array.isArray(user.keywords) ? user.keywords.join(", ") : "",
    location: user.location || "",
    active: Boolean(user.active),
  };
}

export default function AdminUsers() {
  const [token, setToken] = useState("");
  const [savedToken, setSavedToken] = useState("");
  const [users, setUsers] = useState([]);
  const [sentStats, setSentStats] = useState({
    total: 0,
    recent: 0,
    ttlDays: 2,
    byStatus: { sent: 0, applied: 0, skipped: 0 },
  });
  const [jobCacheStats, setJobCacheStats] = useState({
    ready: false,
    total: 0,
    active: 0,
    fresh: 0,
    stale: 0,
    freshnessBuckets: {},
    latestLastSeen: "",
    startupRadar: 0,
    topSources: [],
    topRoles: [],
    topStartupCompanies: [],
    radarQuality: {},
  });
  const [feedbackStats, setFeedbackStats] = useState(emptyFeedbackStats);
  const [refreshedAt, setRefreshedAt] = useState("");
  const [editingId, setEditingId] = useState("");
  const [editForm, setEditForm] = useState(emptyEdit);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const activeCount = useMemo(
    () => users.filter((user) => user.active && user.telegram_connected).length,
    [users],
  );
  const productRadarQuality = jobCacheStats.radarQuality?.productRadar || {};
  const startupRadarQuality = jobCacheStats.radarQuality?.startupRadar || {};

  useEffect(() => {
    const stored = window.localStorage.getItem("nextoffer_admin_token") || "";
    if (stored) {
      setToken(stored);
      setSavedToken(stored);
      loadUsers(stored);
    }
  }, []);

  useEffect(() => {
    if (!savedToken) return undefined;

    const intervalId = window.setInterval(() => {
      loadUsers(savedToken, { silent: true });
    }, 60000);

    return () => window.clearInterval(intervalId);
  }, [savedToken]);

  async function apiRequest(path = "", options = {}, authToken = savedToken) {
    const response = await fetch(`/api/admin/users${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": authToken,
        ...(options.headers || {}),
      },
    });
    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(data?.error || "Admin request failed.");
    }

    return data;
  }

  async function loadUsers(authToken = savedToken, options = {}) {
    if (!options.silent) setLoading(true);
    setError("");

    try {
      const data = await apiRequest("", {}, authToken);
      setUsers(data.users || []);
      setSentStats(
        data.sentJobs || {
          total: 0,
          recent: 0,
          ttlDays: 90,
          byStatus: { sent: 0, applied: 0, skipped: 0 },
        },
      );
      setJobCacheStats(
        data.jobCache || {
          ready: false,
          total: 0,
          active: 0,
          fresh: 0,
          stale: 0,
          freshnessBuckets: {},
          latestLastSeen: "",
          startupRadar: 0,
            topSources: [],
            topRoles: [],
            topStartupCompanies: [],
            radarQuality: {},
          },
      );
      setFeedbackStats(data.feedback || emptyFeedbackStats);
      setRefreshedAt(data.refreshedAt || new Date().toISOString());
    } catch (err) {
      setError(err.message);
    } finally {
      if (!options.silent) setLoading(false);
    }
  }

  function saveToken(event) {
    event.preventDefault();
    const cleanToken = token.trim();
    window.localStorage.setItem("nextoffer_admin_token", cleanToken);
    setSavedToken(cleanToken);
    loadUsers(cleanToken);
  }

  function startEdit(user) {
    setEditingId(user.id);
    setEditForm(userToEdit(user));
  }

  function updateEdit(event) {
    const { name, type, checked, value } = event.target;
    setEditForm((current) => ({
      ...current,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  async function saveUser(event) {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const data = await apiRequest(`?id=${encodeURIComponent(editingId)}`, {
        method: "PATCH",
        body: JSON.stringify(editForm),
      });

      setUsers((current) =>
        current.map((user) =>
          user.id === editingId
            ? {
                ...data.user,
                sent_jobs_count: user.sent_jobs_count,
                sent_7d_count: user.sent_7d_count,
                applied_count: user.applied_count,
                skipped_count: user.skipped_count,
                pending_count: user.pending_count,
                last_sent_at: user.last_sent_at,
              }
            : user,
        ),
      );
      setEditingId("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function formatDate(value) {
    if (!value) return "-";
    return new Date(value).toLocaleString();
  }

  function getFeedbackLabel(feedback) {
    if (feedback.response === "yes") return "Yes";
    if (feedback.response === "no") return "No";
    return "Other";
  }

  function getFeedbackClass(feedback) {
    if (feedback.response === "yes") return "pill on";
    if (feedback.response === "no") return "pill bad";
    return "pill";
  }

  function getFeedbackPerson(feedback) {
    return (
      feedback.email ||
      feedback.user_id ||
      feedback.telegram_chat_id ||
      "Anonymous visitor"
    );
  }

  function getFeedbackMeta(feedback) {
    return [
      feedback.page,
      feedback.source,
      feedback.role,
      feedback.experience_level,
      feedback.location,
    ].filter(Boolean).join(" | ");
  }

  async function deleteUser(user) {
    const confirmed = window.confirm(`Delete ${user.email || user.id}?`);
    if (!confirmed) return;

    setLoading(true);
    setError("");

    try {
      await apiRequest(`?id=${encodeURIComponent(user.id)}`, {
        method: "DELETE",
      });
      setUsers((current) => current.filter((item) => item.id !== user.id));
      loadUsers();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="admin-shell">
      <section className="topbar">
        <div>
          <h1>NextOffer Admin</h1>
          <p>
            Secure control room for users, delivery health, and fresh job cache.
            {refreshedAt ? ` Last refreshed ${formatDate(refreshedAt)}.` : ""}
          </p>
        </div>
        <button type="button" onClick={() => loadUsers()} disabled={!savedToken || loading}>
          Refresh
        </button>
      </section>

      <form className="token-panel" onSubmit={saveToken}>
        <label htmlFor="token">Admin token</label>
        <div className="token-row">
          <input
            id="token"
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="Paste ADMIN_TOKEN"
          />
          <button type="submit" disabled={loading}>
            Load
          </button>
        </div>
      </form>

      {error ? <div className="error">{error}</div> : null}

      <section className="stats">
        <div>
          <strong>{users.length}</strong>
          <span>Total users</span>
        </div>
        <div>
          <strong>{activeCount}</strong>
          <span>Active Telegram</span>
        </div>
        <div>
          <strong>{jobCacheStats.fresh}</strong>
          <span>Fresh active jobs</span>
        </div>
        <div>
          <strong>{sentStats.recent}</strong>
          <span>Sent in 7 days</span>
        </div>
        <div>
          <strong>{sentStats.byStatus?.applied || 0}</strong>
          <span>Applied taps</span>
        </div>
        <div>
          <strong>{sentStats.byStatus?.skipped || 0}</strong>
          <span>Skipped taps</span>
        </div>
        <div>
          <strong>{feedbackStats.responseCounts?.yes || 0}</strong>
          <span>Feedback yes</span>
        </div>
        <div>
          <strong>{feedbackStats.responseCounts?.no || 0}</strong>
          <span>Feedback no</span>
        </div>
      </section>

      <section className="ops-grid">
        <div className="ops-panel">
          <div className="panel-head">
            <h2>Job Cache Health</h2>
            <span className={jobCacheStats.ready ? "pill on" : "pill"}>
              {jobCacheStats.ready ? "Ready" : "Needs schema"}
            </span>
          </div>
          <div className="mini-grid">
            <div>
              <strong>{jobCacheStats.total}</strong>
              <span>Total cached</span>
            </div>
            <div>
              <strong>{jobCacheStats.active}</strong>
              <span>Active</span>
            </div>
            <div>
              <strong>{jobCacheStats.stale}</strong>
              <span>Stale</span>
            </div>
            <div>
              <strong>{jobCacheStats.freshnessBuckets?.hot || 0}</strong>
              <span>Hot posted today</span>
            </div>
            <div>
              <strong>{jobCacheStats.freshnessBuckets?.recent || 0}</strong>
              <span>Recent 7d</span>
            </div>
            <div>
              <strong>{jobCacheStats.startupRadar || 0}</strong>
              <span>Startup radar</span>
            </div>
            <div>
              <strong>{jobCacheStats.freshnessBuckets?.archive || 0}</strong>
              <span>Archive hidden</span>
            </div>
          </div>
          <p className="muted">Latest source check: {formatDate(jobCacheStats.latestLastSeen)}</p>
        </div>

        <div className="ops-panel">
          <div className="panel-head">
            <h2>Radar Quality</h2>
          </div>
          <div className="rank-list quality-list">
            <div>
              <span>Product 0-4 visible</span>
              <strong>{productRadarQuality.software04?.visible || 0}</strong>
            </div>
            <div>
              <span>Startup 0-4 visible</span>
              <strong>{startupRadarQuality.software04?.visible || 0}</strong>
            </div>
            <div>
              <span>Product senior visible</span>
              <strong>{productRadarQuality.senior?.visible || 0}</strong>
            </div>
            <div>
              <span>Noisy fresh radar rows</span>
              <strong>{productRadarQuality.noUsefulProfileFresh || 0}</strong>
            </div>
          </div>
          <p className="muted">
            Product fresh strict India: {productRadarQuality.strictIndiaFresh || 0}
            {" "} | Startup fresh strict India: {startupRadarQuality.strictIndiaFresh || 0}
          </p>
        </div>

        <div className="ops-panel">
          <div className="panel-head">
            <h2>Top Sources</h2>
          </div>
          <div className="rank-list">
            {(jobCacheStats.topSources || []).map((item) => (
              <div key={item.name}>
                <span>{item.name}</span>
                <strong>{item.count}</strong>
              </div>
            ))}
            {!jobCacheStats.topSources?.length ? <p className="muted">No source data yet.</p> : null}
          </div>
        </div>

        <div className="ops-panel">
          <div className="panel-head">
            <h2>Top Roles</h2>
          </div>
          <div className="rank-list">
            {(jobCacheStats.topRoles || []).map((item) => (
              <div key={item.name}>
                <span>{item.name}</span>
                <strong>{item.count}</strong>
              </div>
            ))}
            {!jobCacheStats.topRoles?.length ? <p className="muted">No role data yet.</p> : null}
          </div>
        </div>

        <div className="ops-panel">
          <div className="panel-head">
            <h2>Startup Radar</h2>
          </div>
          <div className="rank-list">
            {(jobCacheStats.topStartupCompanies || []).map((item) => (
              <div key={item.name}>
                <span>{item.name}</span>
                <strong>{item.count}</strong>
              </div>
            ))}
            {!jobCacheStats.topStartupCompanies?.length ? (
              <p className="muted">No startup radar jobs in cache yet.</p>
            ) : null}
          </div>
        </div>
      </section>

      <section className="feedback-panel">
        <div className="panel-head">
          <div>
            <h2>Job Feedback</h2>
            <p className="muted">
              Preview and Telegram yes/no responses from `landing_feedback`.
            </p>
          </div>
          <span className={feedbackStats.ready ? "pill on" : "pill"}>
            {feedbackStats.ready ? "Ready" : "Needs schema"}
          </span>
        </div>

        <div className="feedback-summary">
          <div>
            <strong>{feedbackStats.total || 0}</strong>
            <span>Total feedback</span>
          </div>
          <div>
            <strong>{feedbackStats.last7 || 0}</strong>
            <span>Last 7 days</span>
          </div>
          <div>
            <strong>{feedbackStats.responseCounts?.yes || 0}</strong>
            <span>Looks correct</span>
          </div>
          <div>
            <strong>{feedbackStats.responseCounts?.no || 0}</strong>
            <span>Needs work</span>
          </div>
        </div>

        <div className="feedback-grid">
          <div className="rank-list">
            <h3>By Page</h3>
            {(feedbackStats.byPage || []).map((item) => (
              <div key={item.name}>
                <span>{item.name}</span>
                <strong>{item.count}</strong>
              </div>
            ))}
            {!feedbackStats.byPage?.length ? <p className="muted">No page data yet.</p> : null}
          </div>

          <div className="rank-list">
            <h3>By Type</h3>
            {(feedbackStats.byType || []).map((item) => (
              <div key={item.name}>
                <span>{item.name}</span>
                <strong>{item.count}</strong>
              </div>
            ))}
            {!feedbackStats.byType?.length ? <p className="muted">No type data yet.</p> : null}
          </div>
        </div>

        <div className="feedback-list">
          {(feedbackStats.recent || []).map((feedback) => (
            <article className="feedback-item" key={feedback.id}>
              <div className="feedback-item-head">
                <span className={getFeedbackClass(feedback)}>
                  {getFeedbackLabel(feedback)}
                </span>
                <span className="muted">{formatDate(feedback.created_at)}</span>
              </div>
              <strong>{getFeedbackPerson(feedback)}</strong>
              <p>{feedback.message || feedback.type || "feedback"}</p>
              <div className="muted">{getFeedbackMeta(feedback) || "-"}</div>
              {feedback.preview_count ? (
                <div className="muted">{feedback.preview_count} preview jobs shown</div>
              ) : null}
              {feedback.preview_jobs?.length ? (
                <div className="chips feedback-jobs">
                  {feedback.preview_jobs.slice(0, 4).map((job, index) => (
                    <span key={`${job.company}-${job.title}-${index}`}>
                      {[job.title, job.company].filter(Boolean).join(" @ ")}
                    </span>
                  ))}
                </div>
              ) : null}
            </article>
          ))}
          {!feedbackStats.recent?.length ? (
            <p className="muted">No feedback responses yet.</p>
          ) : null}
        </div>
      </section>

      <section className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              <th>Experience</th>
              <th>Keywords</th>
              <th>Location</th>
              <th>Delivery</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td>
                  <div className="name">{user.name || "No name"}</div>
                  <div className="muted">{user.email}</div>
                </td>
                <td>{user.job_role || "-"}</td>
                <td>{user.experience_level || "0-2 years"}</td>
                <td>
                  <div className="chips">
                    {(user.keywords || []).map((keyword) => (
                      <span key={keyword}>{keyword}</span>
                    ))}
                  </div>
                </td>
                <td>{user.location || "-"}</td>
                <td>
                  <div className="sent-cell">
                    <strong>{user.sent_7d_count || 0}</strong>
                    <span>7d sent</span>
                  </div>
                  <div className="delivery-row">
                    <span>Applied {user.applied_count || 0}</span>
                    <span>Skipped {user.skipped_count || 0}</span>
                    <span>Pending {user.pending_count || 0}</span>
                  </div>
                  <div className="muted">
                    {user.sent_jobs_count || 0} total
                    {user.last_sent_at
                      ? ` · last ${new Date(user.last_sent_at).toLocaleString()}`
                      : ""}
                  </div>
                </td>
                <td>
                  <span className={user.active && user.telegram_connected ? "pill on" : "pill"}>
                    {user.active && user.telegram_connected ? "Active" : "Inactive"}
                  </span>
                  <div className="muted">
                    {user.telegram_connected ? "Telegram connected" : "No Telegram"}
                  </div>
                </td>
                <td>
                  <div className="actions">
                    <button type="button" onClick={() => startEdit(user)}>
                      Edit
                    </button>
                    <button type="button" className="danger" onClick={() => deleteUser(user)}>
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {editingId ? (
        <section className="modal">
          <form className="edit-panel" onSubmit={saveUser}>
            <h2>Edit user</h2>
            <label>
              Name
              <input name="name" value={editForm.name} onChange={updateEdit} />
            </label>
            <label>
              Email
              <input name="email" type="email" value={editForm.email} onChange={updateEdit} />
            </label>
            <label>
              Role
              <select name="job_role" value={editForm.job_role} onChange={updateEdit}>
                {ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Experience
              <select
                name="experience_level"
                value={editForm.experience_level}
                onChange={updateEdit}
              >
                {EXPERIENCE_OPTIONS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Keywords
              <input name="keywords" value={editForm.keywords} onChange={updateEdit} />
            </label>
            <label>
              Location
              <input name="location" value={editForm.location} onChange={updateEdit} />
            </label>
            <label className="check">
              <input
                name="active"
                type="checkbox"
                checked={editForm.active}
                onChange={updateEdit}
              />
              Active
            </label>
            <div className="modal-actions">
              <button type="button" onClick={() => setEditingId("")}>
                Cancel
              </button>
              <button type="submit" disabled={loading}>
                Save user
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <style jsx>{`
        :global(body) {
          margin: 0;
          background: #0b0d10;
          color: #f4f7fa;
          font-family: Inter, Arial, sans-serif;
        }

        .admin-shell {
          width: min(1180px, calc(100% - 32px));
          margin: 0 auto;
          padding: 32px 0;
        }

        .topbar,
        .token-row,
        .stats,
        .actions,
        .modal-actions {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .topbar {
          justify-content: space-between;
          margin-bottom: 18px;
        }

        h1,
        h2,
        p {
          margin: 0;
        }

        h1 {
          font-size: 28px;
        }

        p,
        .muted {
          color: #8a96a3;
        }

        button,
        input,
        select {
          min-height: 40px;
          border: 1px solid #26313d;
          border-radius: 8px;
          background: #121820;
          color: #f4f7fa;
          font: inherit;
        }

        button {
          padding: 0 14px;
          cursor: pointer;
          font-weight: 800;
        }

        button[type="submit"],
        .topbar button {
          background: #00c47d;
          color: #07100c;
          border-color: #00c47d;
        }

        button:disabled {
          cursor: wait;
          opacity: 0.6;
        }

        .danger {
          border-color: rgba(255, 83, 83, 0.45);
          color: #ff8585;
        }

        .token-panel,
        .ops-panel,
        .feedback-panel,
        .table-wrap,
        .edit-panel,
        .stats > div {
          border: 1px solid #202a35;
          border-radius: 8px;
          background: #111720;
        }

        .token-panel {
          display: grid;
          gap: 8px;
          padding: 16px;
          margin-bottom: 16px;
        }

        .token-row input {
          flex: 1;
          padding: 0 12px;
        }

        .stats {
          margin: 18px 0;
          flex-wrap: wrap;
        }

        .stats > div {
          flex: 1 1 170px;
          display: grid;
          gap: 2px;
          padding: 16px;
        }

        .stats strong {
          color: #00c47d;
          font-size: 26px;
        }

        .stats span {
          color: #8a96a3;
          font-size: 13px;
        }

        .ops-grid {
          display: grid;
          grid-template-columns: 1.2fr 1fr 1fr;
          gap: 14px;
          margin: 18px 0;
        }

        .ops-panel {
          display: grid;
          gap: 14px;
          padding: 16px;
        }

        .panel-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }

        .panel-head h2 {
          font-size: 16px;
        }

        .mini-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 8px;
        }

        .mini-grid div {
          display: grid;
          gap: 2px;
          padding: 10px;
          border-radius: 8px;
          background: #0b1118;
        }

        .mini-grid strong {
          color: #00c47d;
          font-size: 20px;
        }

        .mini-grid span,
        .rank-list span {
          color: #8a96a3;
          font-size: 12px;
        }

        .rank-list {
          display: grid;
          gap: 8px;
        }

        .rank-list div {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 8px;
          border-bottom: 1px solid #202a35;
        }

        .rank-list strong {
          color: #f4f7fa;
        }

        .rank-list h3 {
          margin: 0 0 6px;
          color: #f4f7fa;
          font-size: 13px;
        }

        .feedback-panel {
          display: grid;
          gap: 16px;
          margin: 18px 0;
          padding: 16px;
        }

        .feedback-summary {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
        }

        .feedback-summary div {
          display: grid;
          gap: 2px;
          padding: 12px;
          border-radius: 8px;
          background: #0b1118;
        }

        .feedback-summary strong {
          color: #00c47d;
          font-size: 22px;
        }

        .feedback-summary span {
          color: #8a96a3;
          font-size: 12px;
        }

        .feedback-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 14px;
        }

        .feedback-list {
          display: grid;
          gap: 10px;
        }

        .feedback-item {
          display: grid;
          gap: 8px;
          padding: 12px;
          border: 1px solid #202a35;
          border-radius: 8px;
          background: #0b1118;
        }

        .feedback-item-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }

        .feedback-item p {
          color: #cbd5df;
        }

        .feedback-jobs {
          margin-top: 2px;
        }

        .table-wrap {
          overflow-x: auto;
        }

        table {
          width: 100%;
          border-collapse: collapse;
          min-width: 1040px;
        }

        th,
        td {
          padding: 14px;
          border-bottom: 1px solid #202a35;
          text-align: left;
          vertical-align: top;
        }

        th {
          color: #8a96a3;
          font-size: 12px;
          text-transform: uppercase;
        }

        .name {
          font-weight: 900;
        }

        .sent-cell {
          display: flex;
          align-items: baseline;
          gap: 6px;
        }

        .sent-cell strong {
          color: #00c47d;
          font-size: 20px;
        }

        .sent-cell span {
          color: #8a96a3;
          font-size: 12px;
          font-weight: 800;
        }

        .delivery-row {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin: 6px 0;
        }

        .delivery-row span {
          padding: 3px 7px;
          border-radius: 999px;
          background: #1b2430;
          color: #aeb8c3;
          font-size: 11px;
          font-weight: 800;
        }

        .chips {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }

        .chips span,
        .pill {
          border-radius: 999px;
          padding: 4px 8px;
          background: #1b2430;
          color: #aeb8c3;
          font-size: 12px;
          font-weight: 800;
        }

        .pill.on {
          background: rgba(0, 196, 125, 0.16);
          color: #75e2b8;
        }

        .pill.bad {
          background: rgba(255, 83, 83, 0.16);
          color: #ff8585;
        }

        .error {
          margin: 14px 0;
          padding: 12px;
          border: 1px solid rgba(255, 83, 83, 0.35);
          border-radius: 8px;
          background: rgba(255, 83, 83, 0.08);
          color: #ff8585;
          font-weight: 800;
        }

        .modal {
          position: fixed;
          inset: 0;
          display: grid;
          place-items: center;
          padding: 18px;
          background: rgba(0, 0, 0, 0.68);
        }

        .edit-panel {
          width: min(520px, 100%);
          display: grid;
          gap: 12px;
          padding: 20px;
        }

        .edit-panel label {
          display: grid;
          gap: 6px;
          color: #8a96a3;
          font-size: 13px;
          font-weight: 800;
        }

        .edit-panel input,
        .edit-panel select {
          width: 100%;
          padding: 0 10px;
        }

        .check {
          grid-template-columns: auto 1fr;
          align-items: center;
        }

        .check input {
          width: 18px;
          min-height: 18px;
        }

        .modal-actions {
          justify-content: flex-end;
          margin-top: 6px;
        }

        @media (max-width: 720px) {
          .topbar,
          .ops-grid,
          .feedback-grid,
          .feedback-summary,
          .stats,
          .token-row {
            align-items: stretch;
            flex-direction: column;
          }

          .ops-grid,
          .feedback-grid,
          .feedback-summary {
            display: flex;
          }
        }
      `}</style>
    </main>
  );
}
