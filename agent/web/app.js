"use strict";
function startApp() {
  const S = window.__STATE__ || {};
  const JOBS = Array.isArray(S.jobs) ? S.jobs : [];
  const SUMMARY = S.summary || {};
  const STATS = S.stats || null;
  const PROFILE = S.profile || {};
  const KEY = "nextoffer-agent-state";
  const SERVER = location.protocol.startsWith("http");
  // Public deployment: only the guest flow exists; owner pages and data are absent.
  const PUBLIC = S.mode === "public";
  // The hosted site (Vercel) takes smaller uploads than your own server.
  const MAX_UPLOAD_MB = Number(S.maxUploadMb) || 5;
  // The live site, signed in as you: your app, with a Sign out button.
  const HOSTED = Boolean(S.hosted);
  if (PUBLIC) document.querySelectorAll("[data-owner]").forEach((el) => el.remove());
  // The Admin link is only for the operator (ADMIN_EMAILS).
  if (!S.admin) document.querySelectorAll("[data-admin]").forEach((el) => el.remove());
  // Sign in only exists on the live site, for you.
  if (!PUBLIC || !location.protocol.startsWith("http")) document.querySelectorAll("[data-public-only]").forEach((el) => el.remove());
  if (HOSTED) {
    const signOut = document.getElementById("signOut");
    if (signOut) {
      signOut.hidden = false;
      signOut.addEventListener("click", async () => {
        await fetch("/api/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
        location.hash = "#/start";
        location.reload();
      });
    }
  } else {
    document.getElementById("signOut")?.remove();
  }
  const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const main = document.getElementById("main");

  // ---------- state: feedback (applied | saved | hidden) ----------
  let feedback = { ...(S.feedback || {}) };
  if (!SERVER) {
    try { feedback = { ...feedback, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch (_) { /* private mode */ }
  }
  const jobById = new Map(JOBS.map((job) => [job.id, job]));
  // Tracker rows: server rows first (they include jobs no longer in today's list).
  const tracker = new Map((S.tracker || []).map((row) => [row.id, row]));
  for (const [id, action] of Object.entries(feedback)) {
    if (!tracker.has(id) && jobById.has(id)) tracker.set(id, trackerRowFrom(jobById.get(id), action));
  }

  function trackerRowFrom(job, action) {
    return { id: job.id, action, company: job.company, title: job.title, url: job.url, location: job.location, at: new Date().toISOString() };
  }

  // Whatever the person just clicked shows a spinner until its request is back
  // (Save, Applied, Hide, Apply now, ...). Every request goes through busy().
  let lastClick = null;
  document.addEventListener("click", (e) => {
    const el = e.target.closest && e.target.closest("button, a.btn, .toggle");
    lastClick = el && !el.disabled ? { el, at: performance.now() } : null;
  }, true);
  document.addEventListener("submit", (e) => {
    const el = e.submitter || (e.target.querySelector && e.target.querySelector("button[type=submit], button:not([type])"));
    lastClick = el ? { el, at: performance.now() } : null;
  }, true);
  function busy(promise) {
    const hit = lastClick && performance.now() - lastClick.at < 800 ? lastClick.el : null;
    lastClick = null;
    if (!hit) return promise;
    hit.classList.add("is-busy");
    hit.setAttribute("aria-busy", "true");
    const done = () => { hit.classList.remove("is-busy"); hit.removeAttribute("aria-busy"); };
    promise.then(done, done);
    return promise;
  }

  async function persist(id, action) {
    if (!SERVER) {
      try { localStorage.setItem(KEY, JSON.stringify(feedback)); } catch (_) { /* ignore */ }
      return true;
    }
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: action || "" }),
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  }

  async function setAction(id, action) {
    const previous = feedback[id] || "";
    if (action) feedback[id] = action; else delete feedback[id];
    const job = jobById.get(id);
    if (action) tracker.set(id, { ...(tracker.get(id) || (job ? trackerRowFrom(job, action) : { id })), action, at: new Date().toISOString() });
    else tracker.delete(id);
    updateCounts();
    const ok = await busy(persist(id, action));
    if (!ok) {
      if (previous) feedback[id] = previous; else delete feedback[id];
      toast("Couldn't save. Is the agent server still running?");
      route();
      return false;
    }
    return true;
  }

  const OWNER = {
    get feedback() { return feedback; },
    setAction,
    hideMessage: "Job hidden. The agent will rank this company lower if you hide more.",
  };

  // ---------- helpers ----------
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString("en-IN") : "–");
  const plural = (n, word) => `${fmt(n)} ${word}${Number(n) === 1 ? "" : "s"}`;
  const cap = (s) => String(s || "").charAt(0).toUpperCase() + String(s || "").slice(1);
  const CITY = { bengaluru: "Bengaluru", hyderabad: "Hyderabad", pune: "Pune", mumbai: "Mumbai", chennai: "Chennai", "delhi-ncr": "Delhi NCR", kolkata: "Kolkata" };
  const cityName = (c) => CITY[c] || cap(String(c).replace(/-/g, " "));
  const ATS = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby", smartrecruiters: "SmartRecruiters", workable: "Workable", recruitee: "Recruitee", workday: "Workday", oracle: "Oracle Cloud", keka: "Keka", darwinbox: "Darwinbox", zoho: "Zoho Recruit", freshteam: "Freshteam", amazon: "Amazon Jobs", microsoft: "Microsoft Careers", google: "Google Careers", himalayas: "via Himalayas", jobicy: "via Jobicy", remoteok: "via Remote OK", remotive: "via Remotive", weworkremotely: "via We Work Remotely", hn: "via HN Who's hiring", realworkfromanywhere: "via Real Work From Anywhere" };
  // What happened after you applied — the real proof-of-work data.
  const OUTCOMES = ["interview", "offer", "rejected", "ghosted"];
  const OUTCOME_LABEL = { interview: "Interview", offer: "Offer", rejected: "Rejected", ghosted: "No response" };

  function timeAgo(iso) {
    if (!iso) return "";
    const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.round(hours / 24);
    return `${days} day${days === 1 ? "" : "s"} ago`;
  }

  function hue(text) {
    let h = 0;
    for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return h;
  }
  function avatar(name) {
    const clean = String(name || "?").replace(/[^A-Za-z0-9 ]/g, " ").trim();
    const initials = clean.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
    const h = hue(clean);
    return `<span class="avatar" aria-hidden="true" style="background:linear-gradient(135deg,hsl(${h} 62% 52%),hsl(${(h + 40) % 360} 62% 42%))">${esc(initials)}</span>`;
  }

  const I = {
    globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
    building: '<svg viewBox="0 0 24 24"><path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M8 7h4M8 11h4M8 15h4M3 21h18"/></svg>',
    split: '<svg viewBox="0 0 24 24"><path d="M3 12h7l4-6h7M14 18h7M10 12l4 6"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
    checkCircle: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/></svg>',
    warn: '<svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17.5v.5"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A10 10 0 0 1 12 5c5 0 9 4.5 10 7-.4 1-1.2 2.3-2.3 3.5M6.1 6.1C4.2 7.4 2.8 9.4 2 12c1 2.5 5 7 10 7 1.6 0 3.1-.4 4.4-1.1"/></svg>',
    external: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    chevron: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
    arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    db: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg>',
    radar: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6-6"/></svg>',
    brain: '<svg viewBox="0 0 24 24"><path d="M9 4a3 3 0 0 0-3 3v.5A3 3 0 0 0 4 10.5 3 3 0 0 0 5 13a3 3 0 0 0 1 4.5A3 3 0 0 0 9 20a3 3 0 0 0 3-2V6a3 3 0 0 0-3-2zM15 4a3 3 0 0 1 3 3v.5a3 3 0 0 1 2 3 3 3 0 0 1-1 2.5 3 3 0 0 1-1 4.5 3 3 0 0 1-3 2.5 3 3 0 0 1-3-2"/></svg>',
    filter: '<svg viewBox="0 0 24 24"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>',
    shield: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5L15.5 10"/></svg>',
    sort: '<svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M10 18h4"/></svg>',
    user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    spark: '<svg viewBox="0 0 24 24"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
    info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  };

  const MODE_META = {
    remote: { label: "Remote", icon: I.globe },
    hybrid: { label: "Hybrid", icon: I.split },
    onsite: { label: "Onsite", icon: I.building },
  };

  // ---------- derived numbers ----------
  const visibleJobs = () => JOBS.filter((job) => !["hidden", "applied"].includes(feedback[job.id]));
  const counts = () => {
    const list = visibleJobs();
    return {
      all: list.length,
      remote: list.filter((j) => j.mode === "remote").length,
      hybrid: list.filter((j) => j.mode === "hybrid").length,
      onsite: list.filter((j) => j.mode === "onsite").length,
      fresh: list.filter((j) => j.isNew).length,
      saved: [...tracker.values()].filter((r) => r.action === "saved").length,
      applied: [...tracker.values()].filter((r) => r.action === "applied").length,
      hidden: [...tracker.values()].filter((r) => r.action === "hidden").length,
    };
  };
  const liveCount = JOBS.filter((j) => j.live).length;

  function updateCounts() {
    const c = counts();
    const navJobs = document.getElementById("navJobs");
    const navTracker = document.getElementById("navTracker");
    if (navJobs) navJobs.textContent = c.all || "";
    if (navTracker) navTracker.textContent = c.saved + c.applied || "";
  }

  // ---------- shared components ----------
  function ring(score) {
    const color = score >= 75 ? "var(--good)" : score >= 60 ? "var(--accent)" : "var(--warn)";
    const offset = 138.2 * (1 - Math.max(0, Math.min(100, score)) / 100);
    return `<div class="ring" title="Match score ${score}/100" style="--ring:${color}">
      <svg viewBox="0 0 52 52" aria-hidden="true"><circle class="track" cx="26" cy="26" r="22"/><circle class="bar" cx="26" cy="26" r="22" data-offset="${offset.toFixed(1)}"/></svg>
      <b>${score}</b><small>match</small></div>`;
  }

  // Can someone in India take this remote job? Said outright, likely, or not clear.
  function eligibilityChip(job) {
    if (job.mode !== "remote" || !job.eligibility) return "";
    const note = esc(job.eligibilityNote || "");
    if (job.eligibility === "yes") return `<span class="chip chip--live" title="${note}">${I.check}${job.remoteScope === "india" ? "Remote in India" : "Open to India"}</span>`;
    if (job.eligibility === "likely") return `<span class="chip" title="${note}">${I.globe}Likely open to India</span>`;
    return `<span class="chip" title="${note || "The posting doesn't say where it can be done from"}">${I.warn}Check location</span>`;
  }

  function jobCard(job, index, store = OWNER) {
    const action = store.feedback[job.id] || "";
    const mode = MODE_META[job.mode] || { label: cap(job.mode), icon: I.globe };
    const where = job.mode === "remote" ? (job.location || "Remote") : (job.cities?.length ? job.cities.map(cityName).join(", ") : job.location);
    const reasons = (job.reasons || []).map((r) => `<li class="ok">${I.checkCircle}<span>${esc(r)}</span></li>`).join("");
    const cautions = (job.cautions || []).map((r) => `<li class="risk">${I.warn}<span>${esc(r)}</span></li>`).join("");
    // What the posting asks for that your resume has / doesn't mention.
    const gap = (job.skillsHave?.length || job.skillsMissing?.length)
      ? `<li class="gap"><span class="gap__label">Skills in this posting</span>${(job.skillsHave || []).map((k) => `<span class="chip chip--live" title="On your resume">${I.check}${esc(k)}</span>`).join("")}${(job.skillsMissing || []).map((k) => `<span class="chip" title="Not on your resume: add it if you have it, or learn it">${esc(k)}</span>`).join("")}</li>`
      : "";
    return `<article class="job${action === "applied" ? " is-applied" : ""}" data-id="${esc(job.id)}" style="--i:${Math.min(index, 14)}">
      ${avatar(job.company)}
      <div class="job__main">
        <h3 class="job__title"><a href="${esc(job.url)}" target="_blank" rel="noopener noreferrer" data-apply="${esc(job.id)}">${esc(job.title)}</a></h3>
        <p class="job__meta"><span>${esc(job.company)}</span><span class="sep">•</span><span>${esc(where)}</span><span class="sep">•</span><span>${esc(job.age === "today" ? "Posted today" : `Posted ${job.age}`)}</span></p>
        <div class="chips">
          ${job.isNew ? '<span class="chip chip--new">New</span>' : ""}
          ${job.reposted ? `<span class="chip" title="This job was first listed on ${esc(String(job.reposted).slice(0, 10))}">Reposted</span>` : ""}
          <span class="chip chip--${esc(job.mode)}">${mode.icon}${esc(mode.label)}</span>
          ${eligibilityChip(job)}
          ${job.experience ? `<span class="chip">${I.clock}${esc(job.experience)}</span>` : ""}
          ${job.live ? `<span class="chip chip--live" title="Apply link re-opened ${esc(timeAgo(job.liveCheckedAt))}">${I.check}Link verified</span>` : ""}
          <span class="chip" title="Source">${esc(ATS[job.ats] || job.ats)}</span>
          ${(job.alsoOn || []).length ? `<span class="chip" title="The same job is also listed on these remote-job sites">Also on ${esc(job.alsoOn.map((s) => String(ATS[s] || s).replace(/^via /, "")).join(", "))}</span>` : ""}
          ${action === "applied" ? `<span class="chip chip--live">${I.check}Applied</span>` : ""}
        </div>
        <div class="job__why">
          <ul class="why-list">${reasons}${cautions}${gap}</ul>
        </div>
        <div class="job__foot">
          <button class="btn btn--ghost" data-act="why" aria-expanded="false">Why this job ${I.chevron}</button>
        </div>
      </div>
      <div class="job__side">
        ${ring(job.score)}
        <div class="actions">
          <button class="btn btn--icon" data-act="saved" aria-pressed="${action === "saved"}" aria-label="${action === "saved" ? "Unsave" : "Save"}" title="${action === "saved" ? "Saved" : "Save for later"}">${I.bookmark}</button>
          <button class="btn btn--icon is-applied" data-act="applied" aria-pressed="${action === "applied"}" aria-label="${action === "applied" ? "Undo applied" : "Mark as applied"}" title="${action === "applied" ? "Applied" : "Mark as applied"}">${I.check}</button>
          <button class="btn btn--icon" data-act="hidden" aria-label="Hide this job" title="Not interested">${I.eyeOff}</button>
          <a class="btn btn--primary" href="${esc(job.url)}" target="_blank" rel="noopener noreferrer" data-apply="${esc(job.id)}">Apply ${I.external}</a>
        </div>
      </div>
    </article>`;
  }

  function wireCards(container, rerender, store = OWNER) {
    const { setAction } = store;
    const feedback = store.feedback;
    container.addEventListener("click", async (event) => {
      const apply = event.target.closest("[data-apply]");
      if (apply) {
        const id = apply.dataset.apply;
        if (feedback[id] !== "applied") {
          setTimeout(() => toast("Applied to this job?", { label: "Mark applied", run: async () => { await setAction(id, "applied"); rerender(); } }), 600);
        }
        return;
      }
      const button = event.target.closest("button[data-act]");
      if (!button) return;
      const card = button.closest(".job");
      const id = card?.dataset.id;
      const act = button.dataset.act;
      if (act === "why") {
        const open = card.classList.toggle("is-open");
        button.setAttribute("aria-expanded", String(open));
        return;
      }
      if (act === "hidden") {
        card.classList.add("is-leaving");
        await new Promise((r) => setTimeout(r, REDUCED ? 0 : 260));
        if (await setAction(id, "hidden")) {
          rerender();
          toast(store.hideMessage, { label: "Undo", run: async () => { await setAction(id, ""); rerender(); } });
        }
        return;
      }
      const next = feedback[id] === act ? "" : act;
      if (await setAction(id, next)) {
        if (act === "saved") toast(next ? "Saved to your tracker" : "Removed from saved");
        if (act === "applied") toast(next ? "Marked as applied. Good luck!" : "Unmarked as applied");
        rerender();
      }
    });
  }

  // ---------- animations ----------
  function animateIn(root) {
    root.querySelectorAll("[data-count]").forEach((el) => {
      const target = Number(el.dataset.count) || 0;
      if (REDUCED || target === 0) { el.textContent = fmt(target); return; }
      const start = performance.now();
      const duration = 900 + Math.min(600, Math.log10(target + 1) * 150);
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = fmt(Math.round(target * eased));
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    requestAnimationFrame(() => {
      root.querySelectorAll(".ring .bar").forEach((bar) => { bar.style.strokeDashoffset = bar.dataset.offset; });
    });
    const targets = root.querySelectorAll(".reveal, [data-width]");
    if (!("IntersectionObserver" in window) || REDUCED) {
      targets.forEach((el) => { el.classList.add("is-in"); if (el.dataset.width) el.style.width = el.dataset.width; });
      return;
    }
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-in");
        if (entry.target.dataset.width) entry.target.style.width = entry.target.dataset.width;
        io.unobserve(entry.target);
      }
    }, { threshold: 0.15 });
    targets.forEach((el) => io.observe(el));
  }

  // ---------- toast ----------
  let toastTimer = null;
  function toast(message, action) {
    const el = document.getElementById("toast");
    el.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ""}`;
    el.hidden = false;
    el.style.animation = "none";
    void el.offsetWidth;
    el.style.animation = "";
    if (action) el.querySelector("button").onclick = () => { el.hidden = true; action.run(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, action ? 6000 : 2600);
  }

  // ---------- pages ----------
  function pipeline() {
    const st = STATS || {};
    const stages = [
      { icon: I.db, value: st.boardsTotal, label: "Company job boards", sub: `${fmt(st.boardsReachable)} reachable, checked on a schedule` },
      { icon: I.radar, value: SUMMARY.openJobs, label: "Open India & remote jobs", sub: `from ${fmt(st.boardsWithIndia)} companies hiring in India` },
      { icon: I.filter, value: SUMMARY.passedGates, label: "Passed your filters", sub: "role, level, years, city, freshness" },
      { icon: I.shield, value: JOBS.length, label: "Ranked & verified", sub: `${fmt(liveCount)} apply links re-opened live` },
      { icon: I.user, value: counts().all, label: "Ready for you", sub: "deduplicated, best first", final: true },
    ];
    return `<div class="pipeline card-surface reveal">
      <div class="pipeline__grid">
        ${stages.map((s, i) => `<div class="stage${s.final ? " stage--final" : ""}">
          <div class="connector" style="--d:${(i * 0.35).toFixed(2)}s"></div>
          <div class="stage__icon">${s.icon}</div>
          <div class="stage__value" data-count="${Number(s.value) || 0}">0</div>
          <div class="stage__label">${esc(s.label)}</div>
          <div class="stage__sub">${esc(s.sub)}</div>
        </div>`).join("")}
      </div>
      <p class="funnel-note">${I.info}<span>Every job links to the company's own careers page. No LinkedIn or Naukri scraping, no reposts.</span></p>
    </div>`;
  }

  function viewToday() {
    const c = counts();
    const top = visibleJobs().slice(0, 4);
    const date = new Date(S.generatedAt || Date.now()).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
    const html = `<div class="view">
      <p class="eyebrow"><span class="dot dot--live"></span>${esc(date)} · Updated ${esc(timeAgo(S.generatedAt))}</p>
      <h1><span class="num" data-count="${c.all}">0</span> jobs matched your profile today</h1>
      <p class="lede">Your agent read ${fmt(STATS?.boardsReachable || SUMMARY.boardsOk)} company job boards, kept roles that are remote-open to India or hybrid/onsite in ${esc(citiesText()) || "your cities"}, and checked each one against your skills and experience.</p>
      <div class="stats">
        <div class="stat"><div class="stat__value" data-count="${c.fresh}">0</div><div class="stat__label">New in the last 24h</div></div>
        <div class="stat"><div class="stat__value"><span class="swatch" style="background:var(--remote)"></span><span data-count="${c.remote}">0</span></div><div class="stat__label">Remote, open to India</div></div>
        <div class="stat"><div class="stat__value"><span class="swatch" style="background:var(--hybrid)"></span><span data-count="${c.hybrid}">0</span></div><div class="stat__label">Hybrid</div></div>
        <div class="stat"><div class="stat__value"><span class="swatch" style="background:var(--onsite)"></span><span data-count="${c.onsite}">0</span></div><div class="stat__label">Onsite</div></div>
        <div class="stat"><div class="stat__value" data-count="${c.saved + c.applied}">0</div><div class="stat__label">In your tracker</div></div>
      </div>
      ${SERVER && S.user ? `<section class="section"><div class="section__head"><div><h2>Your agent</h2><p>Is everything working? Today's search, your morning alerts and auto-apply.</p></div></div>
        <div class="agent-status" id="agentStatus" aria-live="polite"><p class="muted"><span class="spin" aria-hidden="true"></span> Checking your agent…</p></div></section>` : ""}
      <section class="section">
        <div class="section__head"><div><h2>How today's list was made</h2><p>From every board the agent watches, down to the jobs worth your time.</p></div><a class="link" href="#/how">How it works ${I.arrow}</a></div>
        ${pipeline()}
      </section>
      <section class="section">
        <div class="section__head"><div><h2>Top picks</h2><p>Highest match for your role, stack and experience.</p></div><a class="link" href="#/jobs">See all ${fmt(c.all)} jobs ${I.arrow}</a></div>
        <div class="list" id="topList">${top.length ? top.map((job, i) => jobCard(job, i)).join("") : emptyState("No matches yet", "Run <code>npm run agent</code> to crawl boards and build today's list.")}</div>
      </section>
    </div>`;
    main.innerHTML = html;
    wireCards(document.getElementById("topList"), viewToday);
    animateIn(main);
    agentStatus();
  }

  // "Is my agent working?" in one place, each row linking to where it's fixed.
  // state: ok (green), warn (needs attention), off (switched off).
  const statusRow = (state, title, text, href) =>
    `<a class="agent-row agent-row--${state}" href="${href}"><span class="agent-dot" aria-hidden="true"></span><b>${esc(title)}</b><span>${esc(text)}</span></a>`;

  async function agentStatus() {
    const box = document.getElementById("agentStatus");
    if (!box) return;
    const [apply, alerts] = await Promise.all([request("/api/apply").catch(() => null), request("/api/alerts").catch(() => null)]);
    if (!document.body.contains(box)) return;
    const c = counts();
    const rows = [];
    const ageHours = (Date.now() - Date.parse(S.generatedAt || 0)) / 3600000;
    rows.push(ageHours < 30
      ? statusRow("ok", "Today's search", `${fmt(c.all)} ${c.all === 1 ? "match" : "matches"}, ${fmt(c.remote)} remote · updated ${timeAgo(S.generatedAt)}`, "#/jobs")
      : statusRow("warn", "Today's search", `Last updated ${timeAgo(S.generatedAt)}; today's run hasn't finished yet`, "#/jobs"));
    if (alerts) {
      const telegramOn = alerts.telegram && alerts.telegramLinked;
      const emailBlocked = alerts.email && !alerts.emailAvailable;
      const channels = [alerts.email && !emailBlocked && "email", telegramOn && "Telegram"].filter(Boolean);
      if (!alerts.email && !alerts.telegram) rows.push(statusRow("off", "Morning alerts", "Off. Turn them on to get your best new matches every morning.", "#/profile"));
      else if (!channels.length) {
        const why = emailBlocked ? `Email can't be sent yet: the site's email sender isn't set up${S.admin ? " (add the AGENT_EMAIL_USER and AGENT_EMAIL_APP_PASSWORD secrets in GitHub)" : ""}` : "Telegram isn't connected yet";
        rows.push(statusRow("warn", "Morning alerts", `${why}. Nothing reaches you until then.`, "#/profile"));
      } else rows.push(statusRow("ok", "Morning alerts", `By ${channels.join(" and ")}${alerts.lastAlertsAt ? ` · last run ${timeAgo(alerts.lastAlertsAt)}` : ""}${emailBlocked ? " (email isn't set up on the site yet)" : ""}`, "#/profile"));
    }
    if (apply) {
      const last = apply.applyRun?.last;
      const needsYou = (apply.applications?.rows || []).filter((row) => row.status === "needs_you").length;
      const lastText = last ? `last run ${timeAgo(last.finishedAt)}: ${fmt(last.applied || 0)} sent, ${fmt(last.needsYou || 0)} need you` : "hasn't run yet";
      if (apply.queue?.paused) rows.push(statusRow("warn", "Auto-apply", "Paused: nothing is filled or sent until you turn it back on.", "#/apply"));
      else if (!apply.completeness?.ready) rows.push(statusRow("warn", "Auto-apply", `Finish your apply profile first${apply.completeness?.missing?.length ? ` (missing: ${apply.completeness.missing.slice(0, 3).join(", ")})` : ""}.`, "#/apply"));
      else if (!apply.settings?.autoSubmit) rows.push(statusRow("off", "Auto-apply", `Auto-submit is off: forms are filled and checked, nothing is sent · ${lastText}`, "#/apply"));
      else rows.push(statusRow(needsYou ? "warn" : "ok", "Auto-apply", `On · ${lastText}${needsYou ? ` · ${plural(needsYou, "application")} waiting for your answers` : ""}`, "#/apply"));
    }
    box.innerHTML = rows.join("");
  }

  // Reusable job browser: mode filter, new-today toggle, search, sort, list.
  // opts: { getJobs(), store, ui, header (html above the toolbar), emptyHint }
  function jobBrowser(opts) {
    const { getJobs, store, ui } = opts;
    const tally = () => {
      const list = getJobs();
      return { all: list.length, remote: list.filter((j) => j.mode === "remote").length, hybrid: list.filter((j) => j.mode === "hybrid").length, onsite: list.filter((j) => j.mode === "onsite").length };
    };
    const c = tally();
    const seg = (key, label, n) => `<button data-mode="${key}" aria-pressed="${ui.mode === key}">${label} <span class="count">${n}</span></button>`;
    main.innerHTML = `<div class="view">
      ${opts.header}
      <div class="toolbar" role="toolbar" aria-label="Filter jobs">
        <div class="segmented" id="modeSeg">${seg("all", "All", c.all)}${seg("remote", "Remote", c.remote)}${seg("hybrid", "Hybrid", c.hybrid)}${seg("onsite", "Onsite", c.onsite)}</div>
        <button class="toggle" id="freshToggle" aria-pressed="${ui.fresh}">${I.spark} New today</button>
        <button class="toggle" id="indiaToggle" aria-pressed="${Boolean(ui.india)}" title="Remote jobs whose posting says India can apply, plus jobs located in India">${I.check} Open to India</button>
        <label class="search">${I.search}<input id="q" type="search" placeholder="Search title, company, skill" value="${esc(ui.q)}" aria-label="Search jobs"><kbd>/</kbd></label>
        <select class="select" id="sort" aria-label="Sort">
          <option value="match"${ui.sort === "match" ? " selected" : ""}>Best match</option>
          <option value="newest"${ui.sort === "newest" ? " selected" : ""}>Newest</option>
        </select>
      </div>
      <p class="result-line" id="resultLine"></p>
      <div class="list" id="jobList"></div>
    </div>`;
    const draw = () => {
      const q = ui.q.trim().toLowerCase();
      let rows = getJobs().filter((job) =>
        (ui.mode === "all" || job.mode === ui.mode) &&
        (!ui.fresh || job.isNew) &&
        (!ui.india || job.mode !== "remote" || job.eligibility === "yes") &&
        (!q || `${job.title} ${job.company} ${job.location} ${(job.reasons || []).join(" ")}`.toLowerCase().includes(q)));
      if (ui.sort === "newest") rows = [...rows].sort((a, b) => (a.ageDays ?? 99) - (b.ageDays ?? 99) || b.score - a.score);
      document.getElementById("resultLine").textContent = `${plural(rows.length, "job")}${ui.mode !== "all" ? ` · ${MODE_META[ui.mode].label}` : ""}${ui.fresh ? " · new today" : ""}${q ? ` · matching “${ui.q.trim()}”` : ""}`;
      const list = document.getElementById("jobList");
      list.innerHTML = rows.length
        ? rows.map((job, i) => jobCard(job, i, store)).join("")
        : emptyState("Nothing matches these filters", opts.emptyHint || "Try another work mode or clear the search.");
      animateIn(list);
      const cc = tally();
      document.querySelectorAll("#modeSeg button").forEach((b) => { b.querySelector(".count").textContent = cc[b.dataset.mode]; });
    };
    document.getElementById("modeSeg").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      ui.mode = b.dataset.mode;
      document.querySelectorAll("#modeSeg button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      draw();
    });
    document.getElementById("freshToggle").addEventListener("click", (e) => {
      ui.fresh = !ui.fresh;
      e.currentTarget.setAttribute("aria-pressed", String(ui.fresh));
      draw();
    });
    document.getElementById("indiaToggle").addEventListener("click", (e) => {
      ui.india = !ui.india;
      e.currentTarget.setAttribute("aria-pressed", String(ui.india));
      draw();
    });
    document.getElementById("q").addEventListener("input", (e) => { ui.q = e.target.value; draw(); });
    document.getElementById("sort").addEventListener("change", (e) => { ui.sort = e.target.value; draw(); });
    wireCards(document.getElementById("jobList"), draw, store);
    draw();
    return draw;
  }

  const jobsUi = { mode: "all", fresh: false, sort: "match", q: "" };
  function viewJobs() {
    jobBrowser({
      getJobs: visibleJobs,
      store: OWNER,
      ui: jobsUi,
      header: `<p class="eyebrow">Today's matches</p><h1>Jobs</h1><p class="lede">Ranked by fit. Open "Why this job" to see exactly what matched and what to double-check.${SERVER ? ' <a href="#/rate">Rate a few matches</a> to help measure and improve the ranking.' : ""}</p>`,
    });
  }

  function trackerRow(row, index) {
    const label = row.action === "applied" ? "Applied" : row.action === "saved" ? "Saved" : "Hidden";
    return `<div class="row" data-id="${esc(row.id)}" style="--i:${Math.min(index, 12)}">
      ${avatar(row.company)}
      <div class="row__main">
        <div class="row__title">${esc(row.title || "Job")}</div>
        <div class="row__meta">${esc(row.company || "")}${row.location ? ` · ${esc(row.location)}` : ""} · ${esc(label)} ${esc(timeAgo(row.at))}</div>
      </div>
      ${row.url && row.url !== "#" ? `<a class="btn btn--icon" href="${esc(row.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open posting" title="Open posting">${I.external}</a>` : ""}
      ${row.action === "saved" ? `<button class="btn" data-move="applied" title="Mark as applied">${I.check} Applied</button>` : ""}
      <button class="btn btn--ghost" data-move="" title="${row.action === "hidden" ? "Show again" : "Remove"}">${row.action === "hidden" ? "Unhide" : "Remove"}</button>
    </div>`;
  }

  function viewTracker() {
    const rows = [...tracker.values()].sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const by = (action) => rows.filter((r) => r.action === action);
    const saved = by("saved");
    const applied = by("applied");
    const hidden = by("hidden");
    main.innerHTML = `<div class="view">
      <p class="eyebrow">Your pipeline</p>
      <h1>Tracker</h1>
      <p class="lede">Jobs you saved and applied to, kept across days. Applied and hidden jobs never come back into your daily list.</p>
      <div class="board section" id="board">
        <div class="column card-surface"><div class="column__head"><h3>${I.bookmark} Saved</h3><span class="muted">${saved.length}</span></div>
          ${saved.length ? saved.map(trackerRow).join("") : '<p class="muted">Tap the bookmark on any job to save it here.</p>'}</div>
        <div class="column card-surface"><div class="column__head"><h3>${I.checkCircle} Applied</h3><span class="muted">${applied.length}</span></div>
          ${applied.length ? applied.map(trackerRow).join("") : '<p class="muted">After you apply, mark the job here to keep track.</p>'}</div>
      </div>
      ${hidden.length ? `<details class="details card-surface"><summary>Hidden jobs (${hidden.length})</summary><div style="margin-top:12px">${hidden.map(trackerRow).join("")}</div></details>` : ""}
    </div>`;
    main.querySelector(".view").addEventListener("click", async (e) => {
      const button = e.target.closest("button[data-move]");
      if (!button) return;
      const id = button.closest(".row").dataset.id;
      if (await setAction(id, button.dataset.move)) {
        toast(button.dataset.move === "applied" ? "Moved to Applied" : "Removed");
        viewTracker();
      }
    });
    animateIn(main);
  }

  const STAGE_LABELS = {
    role: "Different role or family",
    seniority: "Too senior for you",
    freshness: "Posted too long ago",
    title: "Titles you excluded",
    location: "Location not open to you",
    platform: "Specialist platform role",
    experience: "Needs more years",
    language: "Needs another language",
    "you hid/applied": "You hid or applied",
    "closed (apply link)": "Posting closed",
  };

  function viewHow() {
    const st = STATS || {};
    const rejected = Object.entries(SUMMARY.rejectedByStage || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    const maxRejected = Math.max(1, ...rejected.map(([, n]) => n));
    const sources = (st.byAts || []).filter((s) => s.total > 0).slice(0, 13);
    const maxIndia = Math.max(1, ...sources.map((s) => s.india));
    const weights = [["Title matches your role", 22], ["Your skills in the posting", 30], ["Years asked fit you", 15], ["Work mode & location", 15], ["Freshness", 15]];
    const step = (icon, title, body, extra = "") => `<div class="step reveal"><div class="step__num">${icon}</div><div class="step__body card-surface"><h3>${title}</h3><p>${body}</p>${extra}</div></div>`;
    main.innerHTML = `<div class="view">
      <p class="eyebrow">Under the hood</p>
      <h1>How your agent works</h1>
      <p class="lede">An agent that works the job boards for you every day: it goes straight to the source, understands each posting, and only shows what fits.</p>
      <section class="section">${pipeline()}</section>
      <section class="section">
        <div class="section__head"><div><h2>Seven steps, every day</h2><p>The numbers below are from your latest run.</p></div></div>
        <div class="steps">
          ${step(I.db, "1 · Discover company job boards",
            `Starts from open lists of company career boards plus big-tech career sites. ${fmt(st.boardsTotal)} boards are registered, and ${fmt(st.boardsWithIndia)} companies currently have openings in India.`,
            `<div class="bars">${sources.map((s) => `<div class="bar-row"><span>${esc(s.label)}</span><div class="bar-row__track"><div class="bar-row__fill bar-row__fill--soft" data-width="${Math.max(3, (Math.sqrt(s.india) / Math.sqrt(maxIndia)) * 100).toFixed(1)}%"></div></div><span class="bar-row__value">${fmt(s.india)} co.</span></div>`).join("")}</div>`)}
          ${step(I.radar, "2 · Crawl on a smart schedule",
            "Companies hiring in India are rechecked every 8 hours, quiet ones every few days, dead boards monthly. Only India-located and remote listings are kept, and jobs that disappear from a board are closed automatically.",
            `<div class="step__kpi"><span class="chip">${fmt(SUMMARY.openJobs)} open jobs stored</span><span class="chip">Last crawl ${esc(timeAgo(st.lastCrawlAt))}</span></div>`)}
          ${step(I.brain, "3 · Understand each posting",
            "Reads the work mode, the Indian city, whether a remote role is actually open to India (it rejects &ldquo;Remote, US only&rdquo; and work-authorization rules), the role family, seniority, years asked and the tech stack.")}
          ${step(I.filter, "4 · Filter against your profile",
            `Out of ${fmt(SUMMARY.openJobs)} jobs, ${fmt(SUMMARY.passedGates)} passed. Here's where the rest dropped out:`,
            `<div class="bars">${rejected.map(([stage, n]) => `<div class="bar-row"><span>${esc(STAGE_LABELS[stage] || stage)}</span><div class="bar-row__track"><div class="bar-row__fill" data-width="${Math.max(2, (Math.sqrt(n) / Math.sqrt(maxRejected)) * 100).toFixed(1)}%"></div></div><span class="bar-row__value">${fmt(n)}</span></div>`).join("")}</div>`)}
          ${step(I.link, "5 · Verify the apply link",
            `Before a job is shown, its apply page is re-opened. Closed or removed postings are dropped. Today ${fmt(liveCount)} of ${fmt(JOBS.length)} links were confirmed live.`)}
          ${step(I.sort, "6 · Rank by fit",
            "Every job gets a 0–100 match score you can inspect. The same posting listed twice is shown once.",
            `<div class="bars">${weights.map(([label, w]) => `<div class="bar-row"><span>${esc(label)}</span><div class="bar-row__track"><div class="bar-row__fill bar-row__fill--soft" data-width="${(w / 30) * 100}%"></div></div><span class="bar-row__value">up to ${w}</span></div>`).join("")}</div>`)}
          ${step(I.spark, "7 · Learn from you",
            "Applied and hidden jobs never come back. Hide a few jobs from the same company and the rest of its jobs move down your list.")}
        </div>
      </section>
      <section class="section">
        <div class="section__head"><div><h2>Why you can trust the list</h2></div></div>
        <div class="trust">
          <div class="trust__item card-surface reveal"><div class="icon">${I.building}</div><h3>Straight from companies</h3><p>Every Apply button opens the company's own careers page or ATS. No middlemen.</p></div>
          <div class="trust__item card-surface reveal"><div class="icon">${I.shield}</div><h3>India eligibility checked</h3><p>Remote roles locked to other countries are filtered out before you see them.</p></div>
          <div class="trust__item card-surface reveal"><div class="icon">${I.link}</div><h3>Links verified daily</h3><p>Apply links are re-opened before each list, so you don't waste time on closed roles.</p></div>
          <div class="trust__item card-surface reveal"><div class="icon">${I.lock}</div><h3>Runs on your machine</h3><p>Your profile, saves and history stay in a local database. Nothing is shared.</p></div>
        </div>
      </section>
    </div>`;
    animateIn(main);
  }

  function citiesText() {
    const cities = [...new Set([...(PROFILE.hybrid?.cities || []), ...(PROFILE.onsite?.cities || [])])];
    return cities.map(cityName).join(" and ");
  }

  function chips(list, cls = "") {
    return list && list.length ? `<div class="chips">${list.map((x) => `<span class="chip ${cls}">${esc(x)}</span>`).join("")}</div>` : '<span class="muted">None</span>';
  }

  const FAMILY_LABELS = { backend: "Backend", fullstack: "Full stack", frontend: "Frontend", software: "Software (general)", mobile: "Mobile", devops: "DevOps / SRE", data_eng: "Data engineering", data_science: "AI / ML", qa: "QA / Test", security: "Security" };
  const SCOPE_LABELS = { india: "Remote India", global: "Worldwide", apac: "APAC", unspecified: "No country stated" };

  function viewProfile() {
    const p = PROFILE;
    main.innerHTML = `<div class="view">
      <p class="eyebrow">What the agent matches against</p>
      <h1>Your profile</h1>
      <p class="lede">Every filter and score comes from this profile. Change it and the next run re-ranks everything.</p>
      <div class="grid-2 section">
        <div class="panel card-surface reveal"><h3>${I.user} Roles</h3>
          <dl class="kv"><dt>Role families</dt><dd>${chips((p.families || []).map((f) => FAMILY_LABELS[f] || f), "chip--remote")}</dd>
          <dt>Title keywords</dt><dd>${chips(p.titleKeywords)}</dd></dl></div>
        <div class="panel card-surface reveal"><h3>${I.spark} Skills</h3>
          <dl class="kv"><dt>Core</dt><dd>${chips(p.skillsPrimary, "chip--live")}</dd><dt>Also good at</dt><dd>${chips(p.skillsSecondary)}</dd></dl></div>
        <div class="panel card-surface reveal"><h3>${I.clock} Experience</h3>
          <dl class="kv"><dt>Your experience</dt><dd>${p.years ?? "–"} years</dd><dt>Max years asked</dt><dd>${p.maxRequiredYears ?? "–"} years (higher is filtered out)</dd>
          <dt>Levels</dt><dd>${chips((p.acceptSeniority || []).map(cap))}</dd><dt>Freshness</dt><dd>Posted within ${p.maxAgeDays ?? "–"} days</dd></dl></div>
        <div class="panel card-surface reveal"><h3>${I.globe} Where</h3>
          <dl class="kv"><dt>Remote</dt><dd>${p.remote?.accept ? chips((p.remote.scopes || []).map((s) => SCOPE_LABELS[s] || s), "chip--remote") : '<span class="muted">Off</span>'}</dd>
          <dt>Hybrid</dt><dd>${p.hybrid?.accept ? chips((p.hybrid.cities || []).map(cityName), "chip--hybrid") : '<span class="muted">Off</span>'}</dd>
          <dt>Onsite</dt><dd>${p.onsite?.accept ? chips((p.onsite.cities || []).map(cityName), "chip--onsite") : '<span class="muted">Off</span>'}</dd>
          <dt>Never show</dt><dd>${chips(p.excludedTitles)}</dd></dl></div>
      </div>
      ${HOSTED
        ? `<div class="note">${I.info}<div>These come from your resume and answers on <a href="#/start">Find jobs</a>. Run it again any time to update what you're matched against.</div></div>
      <section class="panel card-surface" id="alertsPanel" aria-live="polite">
        <h2>Morning alerts</h2>
        <div class="skel skel--line"></div><div class="skel skel--line skel--short"></div>
      </section>
      <section class="panel card-surface danger-zone">
        <h2>Your account</h2>
        <p class="muted">Logged in as <b>${esc(S.user?.email || "")}</b>.</p>
        <p class="muted">Deleting your account removes it and everything stored for you: resume, apply profile, answers, applications, proof screenshots. This can't be undone.</p>
        <form id="deleteAccount" class="answer-form">
          <input class="input" id="deleteConfirm" placeholder="Type DELETE to confirm" autocomplete="off">
          <button class="btn btn--danger" type="submit">Delete my account</button>
        </form>
        <p class="form-error" id="deleteError" role="alert" hidden></p>
      </section>`
        : `<div class="note">${I.info}<div>To change these, edit <code>agent/${esc(p.source || "profile.json")}</code> and run <code>npm run agent:rank</code>.</div></div>`}
    </div>`;
    animateIn(main);
    if (HOSTED) loadAlerts();
    document.getElementById("deleteAccount")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const box = document.getElementById("deleteError");
      if (document.getElementById("deleteConfirm").value !== "DELETE") {
        box.innerHTML = `${I.warn}<span>Type DELETE in capitals to confirm.</span>`;
        box.hidden = false;
        return;
      }
      try {
        await api("/api/account/delete", { confirm: "DELETE" });
        location.hash = "#/start";
        location.reload();
      } catch (error) {
        box.innerHTML = `${I.warn}<span>${esc(error.message)}</span>`;
        box.hidden = false;
      }
    });
  }

  // Morning alerts: new matches by email and/or Telegram, once each, never on a quiet day.
  function alertsHtml(a, message = "") {
    return `<h2>Morning alerts</h2>
      <p class="muted">Every morning after the search, only jobs found in the last two days that you haven't been sent. Nothing on a quiet day.</p>
      <label class="auto-switch"><input type="checkbox" id="alertEmail"${a.email ? " checked" : ""}>
        <span><b>Email</b> to ${esc(a.accountEmail || S.user?.email || "your address")}${a.emailAvailable ? "" : " <em>(sending isn't set up on the server yet)</em>"}</span></label>
      <label class="auto-switch"><input type="checkbox" id="alertTelegram"${a.telegram ? " checked" : ""}${a.telegramLinked ? "" : " disabled"}>
        <span><b>Telegram</b> ${a.telegramLinked ? "connected" : a.telegramAvailable ? "not connected yet" : "<em>(not set up on the server yet)</em>"}</span></label>
      <label class="auto-switch"><input type="checkbox" id="alertReminders"${a.reminders ? " checked" : ""}>
        <span><b>Follow-up reminders</b> · a nudge once, a week after you apply with no reply, and a place to record what happened</span></label>
      <div class="form-actions">
        ${a.telegramLinked ? '<button class="btn" id="alertUnlink" type="button">Disconnect Telegram</button>' : a.telegramAvailable ? '<button class="btn" id="alertLink" type="button">Connect Telegram</button>' : ""}
        <label class="muted">Only matches scoring
          <select id="alertScore">${[60, 70, 80, 90].map((n) => `<option value="${n}"${n === a.minScore ? " selected" : ""}>${n}+</option>`).join("")}</select></label>
        <button class="btn btn--primary" id="alertTest" type="button">Send a test</button>
      </div>
      <p class="hint" id="alertNote" role="status">${esc(message)}</p>`;
  }

  async function loadAlerts() {
    const box = document.getElementById("alertsPanel");
    if (!box) return;
    const show = (a, message) => {
      if (!document.getElementById("alertsPanel")) return;
      box.innerHTML = alertsHtml(a, message);
      const note = (text) => { document.getElementById("alertNote").textContent = text; };
      const save = async (path, body, text) => {
        try { show(await api(path, body), text); } catch (error) { note(error.message); }
      };
      document.getElementById("alertEmail").addEventListener("change", (e) => save("/api/alerts/settings", { email: e.target.checked }, "Saved."));
      document.getElementById("alertTelegram").addEventListener("change", (e) => save("/api/alerts/settings", { telegram: e.target.checked }, "Saved."));
      document.getElementById("alertReminders").addEventListener("change", (e) => save("/api/alerts/settings", { reminders: e.target.checked }, "Saved."));
      document.getElementById("alertScore").addEventListener("change", (e) => save("/api/alerts/settings", { minScore: Number(e.target.value) }, "Saved."));
      document.getElementById("alertUnlink")?.addEventListener("click", () => save("/api/alerts/unlink", {}, "Telegram disconnected."));
      document.getElementById("alertLink")?.addEventListener("click", async () => {
        try {
          const { url, minutes } = await api("/api/alerts/link", {});
          window.open(url, "_blank", "noopener");
          note(`Press Start in Telegram (the link works for ${minutes} minutes), then come back and reload this page.`);
        } catch (error) { note(error.message); }
      });
      document.getElementById("alertTest").addEventListener("click", async (e) => {
        e.currentTarget.disabled = true;
        note("Sending…");
        try {
          const { result, state } = await api("/api/alerts/test", {});
          const lines = Object.entries(result).map(([channel, out]) => (out.skipped ? `${channel}: not sent, ${out.skipped}` : `${channel}: sent`));
          show(state, lines.join(" · "));
        } catch (error) { show(a, error.message); }
      });
    };
    try { show(await api("/api/alerts")); } catch (error) { box.innerHTML = `<h2>Morning alerts</h2><p class="form-error">${I.warn}<span>${esc(error.message)}</span></p>`; }
  }

  function emptyState(title, body) {
    return `<div class="empty"><h3>${esc(title)}</h3><p>${body}</p></div>`;
  }

  // =====================================================================
  // Guest flow: upload resume -> confirm + questions -> matched jobs.
  // Everything about the guest lives in this browser (localStorage).
  // =====================================================================
  const GUEST_KEY = "nextoffer-guest-v1";
  const guest = (() => {
    try { return JSON.parse(localStorage.getItem(GUEST_KEY) || "{}") || {}; } catch (_) { return {}; }
  })();
  guest.feedback = guest.feedback || {};
  const saveGuest = () => { try { localStorage.setItem(GUEST_KEY, JSON.stringify(guest)); } catch (_) { /* storage full or private mode */ } };

  const GUEST = {
    get feedback() { return guest.feedback; },
    async setAction(id, action) {
      if (action) guest.feedback[id] = action; else delete guest.feedback[id];
      saveGuest();
      return true;
    },
    hideMessage: "Job hidden from your matches.",
  };

  const FAMILY_CHOICES = [
    ["backend", "Backend"], ["fullstack", "Full stack"], ["frontend", "Frontend"], ["software", "Software (general)"],
    ["mobile", "Mobile"], ["devops", "DevOps / Cloud"], ["data_eng", "Data engineering"], ["data_science", "AI / ML"],
    ["qa", "QA / Test"], ["security", "Security"],
  ];
  const CITY_CHOICES = ["bengaluru", "hyderabad", "pune", "chennai", "mumbai", "delhi-ncr", "kolkata", "ahmedabad", "kochi", "coimbatore", "jaipur", "chandigarh"];
  const NOTICE_CHOICES = [[0, "Immediate"], [15, "15 days"], [30, "30 days"], [60, "60 days"], [90, "90 days"]];

  function api(path, body) {
    return busy(request(path, body));
  }
  async function request(path, body) {
    const res = await fetch(path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
    return data;
  }

  // Animated checklist for waits; each step shows at least `minMs` so it reads.
  function loadingSteps(container, steps) {
    container.innerHTML = `<div class="loader card-surface" role="status" aria-live="polite">
      <div class="loader__spinner" aria-hidden="true"></div>
      <ol class="loader__steps">${steps.map((step, i) => `<li data-i="${i}"><span class="loader__dot" aria-hidden="true"></span>${esc(step)}</li>`).join("")}</ol>
    </div>`;
    const items = [...container.querySelectorAll(".loader__steps li")];
    let index = 0;
    const tick = () => {
      items.forEach((li, i) => li.classList.toggle("is-done", i < index));
      items.forEach((li, i) => li.classList.toggle("is-active", i === index));
    };
    tick();
    const minMs = REDUCED ? 0 : 520;
    const timer = setInterval(() => { if (index < items.length - 1) { index += 1; tick(); } }, minMs);
    return {
      async finish() {
        while (index < items.length - 1 && !REDUCED) { await new Promise((r) => setTimeout(r, 160)); index += 1; tick(); }
        clearInterval(timer);
        index = items.length;
        tick();
        await new Promise((r) => setTimeout(r, REDUCED ? 0 : 220));
      },
      stop() { clearInterval(timer); },
    };
  }

  function needsServer() {
    main.innerHTML = `<div class="view"><p class="eyebrow">Find jobs</p><h1>Start the agent to upload a resume</h1>
      <p class="lede">This page was opened as a file. Run <code>npm start</code> in the project folder, then open <code>http://localhost:4321</code>.</p></div>`;
  }

  // A made-up person for "Try a sample resume": a visitor (a recruiter, say) sees
  // the whole flow on today's real jobs without uploading anything of their own.
  const SAMPLE_RESUME = `Asha Rao
Backend Engineer
Bengaluru, India | asha.rao@example.com

SUMMARY
Backend engineer with 2 years of experience building Node.js and TypeScript services on AWS for a payments product.

EXPERIENCE
Software Engineer, Acme Payments | Jan 2024 - Present | Bengaluru
- Built REST APIs in Node.js and Express backed by PostgreSQL and Redis, serving 2M requests a day
- Moved nightly batch jobs to AWS Lambda and SQS, cutting run time by 60%
- Added CI with GitHub Actions and Docker; on-call for the payments API

Software Engineer Intern, Brightline Labs | Jun 2023 - Dec 2023 | Bengaluru
- Built React dashboards on a GraphQL API

SKILLS
JavaScript, TypeScript, Node.js, Express, PostgreSQL, Redis, AWS, Lambda, SQS, Docker, React, GraphQL, CI/CD

EDUCATION
B.E. Computer Science, 2023`;

  // ---------- step 1: upload ----------
  function viewStart() {
    if (!SERVER) return needsServer();
    const st = STATS || {};
    const hasPrevious = Boolean(guest.answers);
    // Hiring platforms only: the remote-job feeds are stored as boards too.
    const FEED_ATS = ["himalayas", "jobicy", "remoteok", "remotive", "weworkremotely", "hn", "realworkfromanywhere"];
    const platforms = (st.byAts || []).filter((s) => s.total > 0 && !FEED_ATS.includes(s.ats));
    main.innerHTML = `<div class="view start">
      <section class="hero">
        <p class="eyebrow"><span class="dot dot--live"></span>Free · No sign-up to try · Results in under a minute</p>
        <h1>Your job search,<br><span class="num">on autopilot.</span></h1>
        <p class="lede">An agent that reads ${fmt(st.boardsTotal)} company career pages every morning, ranks every opening against your resume with the reason it fits, and fills the applications for you. Remote roles you can take from India, plus hybrid and onsite roles in your city.</p>
      </section>
      <label class="dropzone" id="dropzone" tabindex="0">
        <input type="file" id="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" hidden>
        <span class="dropzone__icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg></span>
        <span class="dropzone__title">Drop your resume here, or <u>choose a file</u></span>
        <span class="dropzone__sub">PDF, DOCX or TXT · up to ${MAX_UPLOAD_MB} MB</span>
      </label>
      <div class="sample-row" id="sampleRow">
        <span>No resume handy?</span>
        <button type="button" class="btn" id="trySample">${I.spark} Try a sample resume</button>
        <span class="muted">A made-up backend engineer, matched against today's real jobs.</span>
      </div>
      <div id="uploadState"></div>
      <p class="privacy">${I.lock}<span>Your file is read in memory and thrown away. We never store your resume, name, email or phone number unless you create an account.</span></p>
      ${hasPrevious ? `<p class="resume-again"><a class="link" href="#/matches">Continue with your last profile ${I.arrow}</a></p>` : ""}

      <div class="stat-band reveal">
        <div><b>${fmt(st.boardsTotal)}</b><span>company career pages watched</span></div>
        <div><b>${fmt(platforms.length || 13)} + 6</b><span>hiring platforms + remote-job feeds</span></div>
        <div><b>${fmt(SUMMARY.openJobs)}</b><span>fresh openings ready to match</span></div>
        <div><b>${esc(timeAgo(st.lastCrawlAt || S.generatedAt))}</b><span>since the last crawl</span></div>
      </div>

      <section class="section showcase">
        <div class="section__head"><div><h2>An agent, not a job board</h2><p>What it does for you every morning, before you wake up.</p></div></div>
        <div class="showcase__grid">
          <article class="feature reveal">
            <div class="feature__head"><span class="feature__icon">${I.radar}</span><h3>Finds jobs at the source</h3></div>
            <p>Reads company career pages directly, not reposts, and keeps only roles you can actually take: remote-open to India, or in your city.</p>
            <div class="mini mini--chips">${(platforms.length ? platforms.slice(0, 8).map((s) => s.label) : ["Greenhouse", "Lever", "Ashby", "Workday", "SmartRecruiters", "Workable"]).map((label) => `<span class="mini-chip">${esc(label)}</span>`).join("")}<span class="mini-chip mini-chip--soft">+ Himalayas, HN, WWR…</span></div>
          </article>
          <article class="feature reveal">
            <div class="feature__head"><span class="feature__icon">${I.brain}</span><h3>Ranks with reasons</h3></div>
            <p>Every job says why it fits and what to double-check. No black box: the score is built from your title, skills, years and location.</p>
            <div class="mini mini--job" aria-hidden="true">
              <div class="mini-job__top"><b>Backend Engineer</b><span class="mini-score">86</span></div>
              <div class="mini-job__meta">Example Co · Remote, open to India</div>
              <div class="mini-job__chips"><span>✓ Title matches</span><span>✓ Node.js, AWS</span><span>✓ Asks 1-3 yrs</span></div>
            </div>
          </article>
          <article class="feature reveal">
            <div class="feature__head"><span class="feature__icon">${I.checkCircle}</span><h3>Fills the applications</h3></div>
            <p>Opens the real form in a browser and types only facts you gave it. Never guesses an answer, never solves a CAPTCHA: those come back to you.</p>
            <ul class="mini mini--steps" aria-hidden="true">
              <li class="ok">Name, email, phone</li>
              <li class="ok">Resume attached and verified</li>
              <li class="ok">Notice period → "30 days or less"</li>
              <li class="ask">"Why this company?" → asks you once, remembers it</li>
            </ul>
          </article>
          <article class="feature reveal">
            <div class="feature__head"><span class="feature__icon">${I.clock}</span><h3>Tells you what happened</h3></div>
            <p>A morning list of new matches, a status card that says what worked and what needs you, and a tracker for every application.</p>
            <ul class="mini mini--status" aria-hidden="true">
              <li><i class="ok"></i>Today's search: new matches ready</li>
              <li><i class="ok"></i>Morning alert sent</li>
              <li><i class="warn"></i>Auto-apply: 1 application needs you</li>
            </ul>
          </article>
        </div>
      </section>

      <div class="how3">
        <div class="how3__item reveal"><span class="how3__n">1</span><h3>Upload</h3><p>We pull out your role, years of experience, skills and city.</p></div>
        <div class="how3__item reveal"><span class="how3__n">2</span><h3>Confirm in 30 seconds</h3><p>Fix anything we got wrong and tell us where you want to work.</p></div>
        <div class="how3__item reveal"><span class="how3__n">3</span><h3>Get your matches</h3><p>Ranked jobs with the reason each one fits. Sign up to get them every morning and let the agent apply.</p></div>
      </div>

      <a class="built-teaser card-surface reveal" href="#/built">
        <div><p class="eyebrow">For engineers</p><h2>How it's built</h2><p>A crawler for ${fmt(st.boardsTotal)} career pages, an explainable matching engine, a Postgres work queue and a browser agent, on ₹0-a-month infrastructure.</p></div>
        <span class="btn btn--primary">See the architecture ${I.arrow}</span>
      </a>
    </div>`;
    document.getElementById("trySample").addEventListener("click", () => uploadResume(new File([SAMPLE_RESUME], "sample-resume.txt", { type: "text/plain" }), { sample: true }));
    const zone = document.getElementById("dropzone");
    const input = document.getElementById("file");
    const pick = (file) => file && uploadResume(file);
    input.addEventListener("change", () => pick(input.files[0]));
    zone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
    ["dragenter", "dragover"].forEach((type) => zone.addEventListener(type, (e) => { e.preventDefault(); zone.classList.add("is-over"); }));
    ["dragleave", "drop"].forEach((type) => zone.addEventListener(type, (e) => { e.preventDefault(); zone.classList.remove("is-over"); }));
    zone.addEventListener("drop", (e) => pick(e.dataTransfer.files[0]));
    animateIn(main);
  }

  function readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Couldn't read that file."));
      reader.readAsDataURL(file);
    });
  }

  // sample: the made-up resume behind "Try a sample resume"; it is matched like any
  // other but never saved as anyone's resume for applications.
  async function uploadResume(file, { sample = false } = {}) {
    const state = document.getElementById("uploadState");
    const zone = document.getElementById("dropzone");
    const sampleRow = document.getElementById("sampleRow");
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      state.innerHTML = `<p class="form-error" role="alert">${I.warn}<span>That file is over ${MAX_UPLOAD_MB} MB. Please upload a smaller PDF or DOCX.</span></p>`;
      return;
    }
    zone.hidden = true;
    if (sampleRow) sampleRow.hidden = true;
    const loader = loadingSteps(state, [sample ? "Reading the sample resume" : `Reading ${file.name}`, "Finding the skills", "Working out the experience", "Getting the questions ready"]);
    try {
      const data = await readAsDataUrl(file);
      const { draft } = await api("/api/resume", { filename: file.name, data });
      guest.sample = sample;
      // Logged in: the same file is your resume for applications too (never the sample).
      if (HOSTED && !sample) {
        await api("/api/apply/resume", { filename: file.name, data })
          .then((res) => { applyUi.suggestions = res.suggestions || {}; })
          .catch(() => {});
      }
      await loader.finish();
      guest.draft = draft;
      guest.answers = answersFromDraft(draft);
      guest.results = null;
      saveGuest();
      location.hash = "#/review";
    } catch (error) {
      loader.stop();
      zone.hidden = false;
      if (sampleRow) sampleRow.hidden = false;
      state.innerHTML = `<p class="form-error" role="alert">${I.warn}<span>${esc(error.message)}</span></p>`;
    }
  }

  function answersFromDraft(draft) {
    const cities = (draft.location?.cities || []).filter((city) => CITY_CHOICES.includes(city));
    return {
      families: draft.role?.families || ["software"],
      years: draft.experience?.years ?? 0,
      skillsPrimary: draft.skills?.primary || [],
      skillsSecondary: draft.skills?.secondary || [],
      modes: { remote: true, hybrid: true, onsite: cities.length > 0 },
      cities,
      noticeDays: null,
      salaryMinLpa: null,
    };
  }

  // ---------- step 2: confirm + questions ----------
  function viewReview() {
    if (!SERVER) return needsServer();
    if (!guest.draft || !guest.answers) { location.hash = "#/start"; return; }
    const d = guest.draft;
    const a = guest.answers;
    const conf = (level) => `<span class="conf conf--${esc(level)}">${level === "high" ? "Confident" : level === "medium" ? "Please check" : "Please confirm"}</span>`;
    const jobsList = (d.experience.jobs || []).filter((job) => !job.intern).slice(0, 4)
      .map((job) => `<li>${esc(job.title || "Role")} · ${job.months >= 12 ? `${(job.months / 12).toFixed(1)} yrs` : `${job.months} months`}</li>`).join("");
    main.innerHTML = `<div class="view review">
      <p class="eyebrow">Step 2 of 3</p>
      <h1>Here's what we found</h1>
      <p class="lede">Fix anything that's off, then tell us where you want to work. This takes about 30 seconds.</p>
      ${guest.sample ? `<div class="callout callout--ok">${I.spark}<div><p><b>You're trying a sample resume</b> (Asha, a made-up backend engineer with 2 years' experience). The jobs you'll see are today's real openings. <a href="#/start" data-reload>Upload your own</a> any time.</p></div></div>` : ""}
      ${(d.warnings || []).length ? `<div class="callout">${I.info}<div>${d.warnings.map((w) => `<p>${esc(w)}</p>`).join("")}</div></div>` : ""}
      <form id="reviewForm" class="form" novalidate>
        <section class="panel card-surface">
          <div class="panel__head"><h3>${I.user} What roles do you want?</h3>${conf(d.role.confidence)}</div>
          ${d.role.title ? `<p class="hint">From your resume: <b>${esc(d.role.title)}</b></p>` : ""}
          <div class="choices" data-group="families">${FAMILY_CHOICES.map(([key, label]) => `<button type="button" class="choice" data-value="${key}" aria-pressed="${a.families.includes(key)}">${esc(label)}</button>`).join("")}</div>
        </section>

        <section class="panel card-surface">
          <div class="panel__head"><h3>${I.clock} Years of experience</h3>${conf(d.experience.confidence)}</div>
          <div class="stepper">
            <button type="button" class="btn btn--icon" data-step="-0.5" aria-label="Less">−</button>
            <input id="years" type="number" min="0" max="40" step="0.5" value="${esc(a.years)}" aria-label="Years of experience">
            <span class="muted">years (full-time, not counting internships)</span>
            <button type="button" class="btn btn--icon" data-step="0.5" aria-label="More">+</button>
          </div>
          ${jobsList ? `<ul class="evidence">${jobsList}</ul>` : `<p class="hint">${esc(d.experience.source === "summary" ? "Taken from your summary." : "No work dates found, so we started at 0.")}</p>`}
          ${d.experience.internshipMonths ? `<p class="hint">Plus ${d.experience.internshipMonths} months of internships.</p>` : ""}
        </section>

        <section class="panel card-surface">
          <div class="panel__head"><h3>${I.spark} Your skills</h3><span class="muted" id="skillCount"></span></div>
          <p class="hint">Core skills count most when we score jobs. Tap × to remove one.</p>
          <div class="skill-group"><span class="skill-group__label">Core</span><div class="chips" id="coreSkills"></div></div>
          <div class="skill-group"><span class="skill-group__label">Also good at</span><div class="chips" id="otherSkills"></div></div>
          <div class="add-skill"><input id="newSkill" list="skillOptions" placeholder="Add a skill, e.g. Kubernetes" aria-label="Add a skill"><datalist id="skillOptions"></datalist><button type="button" class="btn" id="addSkill">Add</button></div>
        </section>

        <section class="panel card-surface">
          <div class="panel__head"><h3>${I.globe} Where do you want to work?</h3></div>
          <div class="choices" data-group="modes">
            <button type="button" class="choice" data-value="remote" aria-pressed="${a.modes.remote}">${I.globe} Remote, open to India</button>
            <button type="button" class="choice" data-value="hybrid" aria-pressed="${a.modes.hybrid}">${I.split} Hybrid</button>
            <button type="button" class="choice" data-value="onsite" aria-pressed="${a.modes.onsite}">${I.building} Onsite</button>
          </div>
          <div id="citiesBlock">
            <p class="hint">For hybrid and onsite: which cities?</p>
            <div class="choices" data-group="cities">${CITY_CHOICES.map((city) => `<button type="button" class="choice choice--sm" data-value="${city}" aria-pressed="${a.cities.includes(city)}">${esc(cityName(city))}</button>`).join("")}
              <button type="button" class="choice choice--sm" data-value="any" aria-pressed="${a.cities.includes("any")}">Anywhere in India</button></div>
          </div>
        </section>

        <section class="panel card-surface">
          <div class="panel__head"><h3>${I.clock} A couple more things</h3><span class="muted">Optional</span></div>
          <div class="field"><span class="field__label">Notice period</span>
            <div class="segmented" data-group="notice">${NOTICE_CHOICES.map(([days, label]) => `<button type="button" data-value="${days}" aria-pressed="${a.noticeDays === days}">${label}</button>`).join("")}</div>
            <span class="field__hint">We flag jobs that want immediate joiners if your notice is long.</span></div>
          <div class="field"><span class="field__label">Minimum expected salary</span>
            <div class="money"><span>₹</span><input id="salary" type="number" min="0" max="500" step="0.5" placeholder="e.g. 12" value="${a.salaryMinLpa ?? ""}" aria-label="Minimum expected salary in LPA"><span>LPA</span></div>
            <span class="field__hint">Only used when a job lists its pay. Most don't, so we never hide jobs for this.</span></div>
        </section>

        <p class="form-error" id="reviewError" role="alert" hidden></p>
        <div class="form-actions">
          <a class="btn" href="#/start">Upload a different resume</a>
          <button type="submit" class="btn btn--primary btn--lg">Show my matches ${I.arrow}</button>
        </div>
      </form>
    </div>`;

    const form = document.getElementById("reviewForm");
    const skills = { core: [...a.skillsPrimary], other: [...a.skillsSecondary] };
    const drawSkills = () => {
      const chip = (name, group) => `<span class="chip chip--removable">${esc(name)}<button type="button" data-remove="${esc(name)}" data-group="${group}" aria-label="Remove ${esc(name)}">×</button></span>`;
      document.getElementById("coreSkills").innerHTML = skills.core.map((n) => chip(n, "core")).join("") || '<span class="muted">Add at least one</span>';
      document.getElementById("otherSkills").innerHTML = skills.other.map((n) => chip(n, "other")).join("") || '<span class="muted">None</span>';
      document.getElementById("skillCount").textContent = `${skills.core.length + skills.other.length} skills`;
    };
    drawSkills();
    api("/api/options").then((options) => {
      document.getElementById("skillOptions").innerHTML = (options.skills || []).map((n) => `<option value="${esc(n)}">`).join("");
    }).catch(() => {});

    const toggleCities = () => {
      const modes = form.querySelectorAll('[data-group="modes"] [aria-pressed="true"]');
      const needsCity = [...modes].some((b) => b.dataset.value !== "remote");
      document.getElementById("citiesBlock").classList.toggle("is-muted", !needsCity);
    };
    toggleCities();

    form.addEventListener("click", (e) => {
      const remove = e.target.closest("[data-remove]");
      if (remove) {
        const list = skills[remove.dataset.group];
        list.splice(list.indexOf(remove.dataset.remove), 1);
        drawSkills();
        return;
      }
      const step = e.target.closest("[data-step]");
      if (step) {
        const input = document.getElementById("years");
        input.value = Math.max(0, Math.min(40, (Number(input.value) || 0) + Number(step.dataset.step)));
        return;
      }
      const choice = e.target.closest("[data-group] > button, [data-group] button[data-value]");
      if (!choice || !choice.closest("[data-group]")) return;
      const group = choice.closest("[data-group]").dataset.group;
      if (group === "notice") {
        const on = choice.getAttribute("aria-pressed") !== "true";
        choice.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
        choice.setAttribute("aria-pressed", String(on));
        return;
      }
      if (group === "cities" && choice.dataset.value === "any") {
        choice.parentElement.querySelectorAll("button").forEach((b) => { if (b !== choice) b.setAttribute("aria-pressed", "false"); });
      } else if (group === "cities") {
        choice.parentElement.querySelector('[data-value="any"]').setAttribute("aria-pressed", "false");
      }
      choice.setAttribute("aria-pressed", String(choice.getAttribute("aria-pressed") !== "true"));
      if (group === "modes") toggleCities();
    });

    const addSkill = () => {
      const input = document.getElementById("newSkill");
      const name = input.value.trim();
      if (!name) return;
      if (![...skills.core, ...skills.other].some((s) => s.toLowerCase() === name.toLowerCase())) skills.core.push(name);
      input.value = "";
      drawSkills();
    };
    document.getElementById("addSkill").addEventListener("click", addSkill);
    document.getElementById("newSkill").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addSkill(); } });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const picked = (group) => [...form.querySelectorAll(`[data-group="${group}"] [aria-pressed="true"]`)].map((b) => b.dataset.value);
      const modes = picked("modes");
      const answers = {
        families: picked("families"),
        years: Number(document.getElementById("years").value) || 0,
        skillsPrimary: skills.core,
        skillsSecondary: skills.other,
        modes: { remote: modes.includes("remote"), hybrid: modes.includes("hybrid"), onsite: modes.includes("onsite") },
        cities: picked("cities"),
        noticeDays: picked("notice").length ? Number(picked("notice")[0]) : null,
        salaryMinLpa: Number(document.getElementById("salary").value) || null,
      };
      const error = !answers.families.length ? "Pick at least one role."
        : !modes.length ? "Pick at least one way of working."
        : !answers.skillsPrimary.length ? "Add at least one core skill." : "";
      const box = document.getElementById("reviewError");
      if (error) { box.hidden = false; box.innerHTML = `${I.warn}<span>${esc(error)}</span>`; return; }
      if ((answers.modes.hybrid || answers.modes.onsite) && !answers.cities.length) answers.cities = ["any"];
      guest.answers = answers;
      guest.results = null;
      saveGuest();
      location.hash = "#/matches";
    });
    animateIn(main);
  }

  // ---------- step 3: matches ----------
  const matchUi = { mode: "all", fresh: false, sort: "match", q: "" };

  function profileLine(a) {
    const roles = a.families.map((f) => (FAMILY_CHOICES.find(([k]) => k === f) || [f, f])[1]).slice(0, 3).join(", ");
    const where = [a.modes.remote ? "Remote" : "", a.modes.hybrid || a.modes.onsite ? `${[a.modes.hybrid ? "hybrid" : "", a.modes.onsite ? "onsite" : ""].filter(Boolean).join(" / ")} in ${a.cities.includes("any") ? "any city" : a.cities.map(cityName).join(", ")}` : ""].filter(Boolean).join(" · ");
    const notice = a.noticeDays === null || a.noticeDays === undefined ? "" : ` · Notice ${a.noticeDays === 0 ? "immediate" : `${a.noticeDays} days`}`;
    return `${roles} · ${a.years} yrs · ${where}${notice}`;
  }

  async function viewMatches() {
    if (!SERVER) return needsServer();
    if (!guest.answers) { location.hash = "#/start"; return; }
    const key = JSON.stringify(guest.answers);
    const cached = guest.results && guest.results.key === key && Date.now() - guest.results.at < 6 * 3600000;
    if (!cached) {
      main.innerHTML = `<div class="view"><p class="eyebrow">Step 3 of 3</p><h1>Finding your matches</h1><p class="lede">${esc(profileLine(guest.answers))}</p><div id="matchLoading" class="section"></div></div>`;
      const loader = loadingSteps(document.getElementById("matchLoading"), [
        `Searching ${fmt(SUMMARY.openJobs || STATS?.indiaJobs)} open jobs`,
        "Checking role and experience fit",
        "Checking which remote roles are open to India",
        "Ranking your best matches",
      ]);
      try {
        const data = await api("/api/match", { answers: guest.answers });
        // Logged in: these answers become your daily list and auto-apply queue.
        if (HOSTED) {
          const saved = await api("/api/me/search", { answers: guest.answers }).catch(() => null);
          if (saved) guest.savedToAccount = { at: Date.now(), jobs: saved.jobs, queued: (saved.plan?.auto || 0) + (saved.plan?.manual || 0) };
        }
        await loader.finish();
        guest.results = { key, at: Date.now(), jobs: data.jobs, summary: data.summary };
        saveGuest();
      } catch (error) {
        loader.stop();
        document.getElementById("matchLoading").innerHTML = `<p class="form-error" role="alert">${I.warn}<span>${esc(error.message)}</span></p><p><button class="btn" id="retry">Try again</button></p>`;
        document.getElementById("retry").onclick = () => viewMatches();
        return;
      }
      if (!location.hash.startsWith("#/matches")) return;
    }
    renderMatches();
  }

  function renderMatches() {
    const results = guest.results;
    const visible = () => results.jobs.filter((job) => !["hidden", "applied"].includes(guest.feedback[job.id]));
    const all = visible();
    const n = (mode) => all.filter((job) => job.mode === mode).length;
    const header = `<p class="eyebrow"><span class="dot dot--live"></span>Your matches · from ${fmt(results.summary.openJobs)} open jobs</p>
      <h1><span class="num">${fmt(all.length)}</span> jobs match your resume</h1>
      <div class="profile-bar card-surface">
        <span>${esc(profileLine(guest.answers))}</span>
        <span class="profile-bar__actions"><a class="link" href="#/review">Edit answers</a><a class="link" href="#/start">New resume</a></span>
      </div>
      ${HOSTED && guest.savedToAccount
        ? `<div class="callout callout--ok">${I.checkCircle}<div><p><b>Saved to your account.</b> These ${fmt(guest.savedToAccount.jobs)} jobs are your daily list now${guest.savedToAccount.queued ? `, and ${fmt(guest.savedToAccount.queued)} are queued for auto-apply` : ""}. They refresh every morning.</p><p><a class="btn btn--primary" href="#/apply" data-reload>Go to Auto-apply</a></p></div></div>`
        : PUBLIC && SERVER
          ? `<div class="callout">${I.info}<div><p><b>Get these every morning, and let the agent apply for you.</b> A free account keeps your resume, re-matches you daily, fills and sends applications, and tracks every reply.</p><p><a class="btn btn--primary" href="#/login?signup">Create a free account</a></p></div></div>`
          : ""}
      <div class="stats stats--3">
        <div class="stat"><div class="stat__value"><span class="swatch" style="background:var(--remote)"></span>${fmt(n("remote"))}</div><div class="stat__label">Remote, open to India</div></div>
        <div class="stat"><div class="stat__value"><span class="swatch" style="background:var(--hybrid)"></span>${fmt(n("hybrid"))}</div><div class="stat__label">Hybrid</div></div>
        <div class="stat"><div class="stat__value"><span class="swatch" style="background:var(--onsite)"></span>${fmt(n("onsite"))}</div><div class="stat__label">Onsite</div></div>
      </div>`;
    if (!results.jobs.length) {
      main.innerHTML = `<div class="view">${header}${emptyState("No matches yet for these answers", 'Try adding hybrid or onsite, more cities, or another role. <a class="link" href="#/review">Edit answers</a>')}</div>`;
      return;
    }
    const draw = jobBrowser({
      getJobs: visible,
      store: GUEST,
      ui: matchUi,
      header,
      emptyHint: "Try another work mode, or edit your answers to widen the search.",
    });
    verifyLinks(draw);
  }

  // Re-open the top apply links in the background and update the list.
  let verifying = false;
  async function verifyLinks(draw) {
    const results = guest.results;
    if (verifying || !results || results.verifiedAt) return;
    verifying = true;
    try {
      const ids = results.jobs.slice(0, 30).map((job) => job.id);
      const { statuses } = await api("/api/verify", { ids });
      let closed = 0;
      results.jobs = results.jobs.filter((job) => {
        if (statuses[job.id] === "closed") { closed += 1; return false; }
        if (statuses[job.id] === "live") job.live = true;
        return true;
      });
      results.verifiedAt = Date.now();
      saveGuest();
      if (location.hash.startsWith("#/matches")) {
        if (closed) renderMatches(); else draw();
        toast(closed ? `Checked your top ${ids.length} apply links: removed ${closed} closed posting${closed === 1 ? "" : "s"}.` : `Checked your top ${ids.length} apply links: all live.`);
      }
    } catch (_) {
      // Verification is best-effort; the list is still valid without it.
    } finally {
      verifying = false;
    }
  }

  // =====================================================================
  // Auto-apply (Phase 1): queue, tracking, apply profile, answer bank.
  // Nothing is submitted in this phase.
  // =====================================================================
  const APPLY_TABS = [
    ["auto", "Auto-apply", (r) => r.lane === "auto" && ["queued", "ready"].includes(r.status)],
    ["needs", "Needs you", (r) => r.status === "needs_you"],
    ["manual", "Apply yourself", (r) => r.status === "todo"],
    ["applied", "Applied", (r) => r.status === "applied"],
    ["done", "Skipped & closed", (r) => ["skipped", "closed", "failed"].includes(r.status)],
  ];
  const STATUS_LABEL = { queued: "Form not read yet", ready: "Ready to fill", needs_you: "Needs you", todo: "Apply yourself", applied: "Applied", skipped: "Skipped", closed: "Closed", failed: "Failed" };
  const FILLABLE = ["queued", "ready", "needs_you"];
  const FILL_PHASE = { opening: "Opening", filling: "Filling", waiting: "Waiting for your Submit", bot_check: "Bot check: over to you", submitted: "Applied", not_sent: "Not sent", closed: "Job closed", moved: "Moved to apply yourself", error: "Failed" };
  const applyUi = { tab: "auto", state: null, suggestions: {}, poll: null, runPoll: null, version: -1 };

  async function viewApply() {
    if (!SERVER) return needsServer();
    if (!applyUi.state) {
      main.innerHTML = `<div class="view"><p class="eyebrow">Auto-apply</p><h1>Applications</h1><div id="applyLoading"><div class="skel skel--line"></div><div class="skel-grid"><div class="skel skel--card"></div><div class="skel skel--card"></div></div></div></div>`;
      try {
        // A plain read, so the page shows at once.
        applyUi.state = await api("/api/apply");
      } catch (error) {
        document.getElementById("applyLoading").innerHTML = `<p class="form-error">${I.warn}<span>${esc(error.message)}</span></p><p><button class="btn" id="retryApply">Try again</button></p>`;
        document.getElementById("retryApply")?.addEventListener("click", viewApply);
        return;
      }
      renderApply();
      // Then pick up newly matched jobs quietly; redraw only if the queue grew.
      api("/api/apply/plan", {})
        .then((next) => {
          const grew = (next.applications?.rows?.length || 0) !== (applyUi.state.applications?.rows?.length || 0);
          applyUi.state = next;
          const typing = main.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
          if (grew && !typing && location.hash.startsWith("#/apply")) renderApply();
        })
        .catch(() => {});
      return;
    }
    renderApply();
  }

  // Every form question with where its answer comes from. "Needs you" questions
  // get an answer box that saves to the answer bank.
  function questionList(row) {
    const items = row.answers?.items;
    if (!items) return "";
    const order = { needs_you: 0, missing_fact: 1, answered: 2, optional_skip: 3 };
    const sorted = [...items].sort((a, b) => order[a.status] - order[b.status]);
    const icon = { answered: I.checkCircle, needs_you: I.warn, missing_fact: I.info, optional_skip: I.clock };
    const blocking = items.filter((i) => i.status === "needs_you" || i.status === "missing_fact").length;
    return `<details class="questions"${row.status === "needs_you" ? " open" : ""}>
      <summary>${items.length} form questions · ${items.filter((i) => i.status === "answered").length} answered${blocking ? ` · <b>${blocking} need${blocking === 1 ? "s" : ""} you</b>` : ""}</summary>
      <ul class="qlist">${sorted.map((item) => `<li class="q q--${item.status}">
        <span class="q__icon">${icon[item.status]}</span>
        <div class="q__body">
          <div class="q__label">${esc(item.label)}${item.required ? ' <b class="req">*</b>' : ""}</div>
          ${item.status === "answered" ? `<div class="q__answer">${esc(item.answer)} <span class="muted">· ${esc(item.source)}</span></div>` : ""}
          ${item.status === "missing_fact" ? `<div class="q__need">Add <b>${esc(item.need)}</b> to your <a href="#/apply" data-goto-profile>apply profile</a></div>` : ""}
          ${item.status === "optional_skip" ? `<div class="q__need muted">Optional, will be left blank</div>` : ""}
          ${item.status === "needs_you" ? `<div class="q__need">${esc(item.need)}</div>
            <form class="q__form" data-answer-q="${esc(item.label)}">${item.options?.length
              ? `<select class="select" name="answer" required><option value="">Choose…</option>${item.options.map((o) => `<option>${esc(o)}</option>`).join("")}</select>`
              : `<textarea class="input" name="answer" rows="${item.type === "long_text" ? 3 : 1}" required placeholder="Your answer (saved and reused for this exact question)"></textarea>`}
              <button class="btn" type="submit">Save answer</button></form>` : ""}
        </div></li>`).join("")}</ul>
    </details>`;
  }

  function outcomePicker(row) {
    return `<div class="outcome-picker">
      <span class="outcome-picker__label">What happened?</span>
      ${OUTCOMES.map((key) => `<button class="outcome-pill outcome-pill--${key}${row.outcome === key ? " is-active" : ""}" data-outcome="${key}" data-id="${row.id}" aria-pressed="${row.outcome === key}">${esc(OUTCOME_LABEL[key])}</button>`).join("")}
    </div>`;
  }

  function applyRow(row, index) {
    const actions = [];
    const openNow = (applyUi.state.fill?.open || []).some((s) => s.id === row.id);
    if (applyUi.state.canFill && row.lane === "auto" && FILLABLE.includes(row.status)) {
      actions.push(openNow
        ? `<button class="btn btn--primary" disabled><span class="spin" aria-hidden="true"></span> Window open</button>`
        : `<button class="btn btn--primary" data-fill="${row.id}">${I.check} Fill &amp; review</button>`);
    }
    if (row.url) actions.push(`<a class="btn${row.status === "todo" ? " btn--primary" : ""}" href="${esc(row.url)}" target="_blank" rel="noopener noreferrer">${row.status === "todo" ? "Open & apply" : "View job"} ${I.external}</a>`);
    if (row.status === "todo" || row.status === "needs_you") actions.push(`<button class="btn" data-status="applied" data-id="${row.id}">${I.check} I applied</button>`);
    // The worker pressed Submit but saw no confirmation: you check, then confirm.
    if (row.status === "failed" && row.error === "submit_unconfirmed") actions.push(`<button class="btn" data-status="applied" data-id="${row.id}">${I.check} It was sent</button>`);
    // The confirmation page the worker saw: proof the application went through.
    if ((applyUi.state.proofs || []).includes(row.id)) actions.push(`<a class="btn btn--ghost" href="/api/apply/proof?id=${row.id}" target="_blank" rel="noopener">Proof</a>`);
    if (["queued", "ready", "todo", "needs_you", "failed"].includes(row.status)) actions.push(`<button class="btn btn--ghost" data-status="skipped" data-id="${row.id}">Skip</button>`);
    if (row.status === "skipped") actions.push(`<button class="btn btn--ghost" data-status="restore" data-id="${row.id}">Restore</button>`);
    if (row.status === "applied") actions.push(`<button class="btn btn--ghost" data-status="todo" data-id="${row.id}">Undo</button>`);
    const statusClass = row.status === "applied" ? "chip--live" : row.status === "needs_you" ? "chip--warn" : "";
    return `<div class="app-row card-surface" style="--i:${Math.min(index, 12)}" data-row="${row.id}">
      ${avatar(row.company)}
      <div class="app-row__main">
        <div class="app-row__title">${esc(row.title)}</div>
        <div class="app-row__meta">${[esc(row.company), esc(cap(row.mode || "")), esc(ATS[row.ats] || row.ats || ""), row.score != null ? `match ${row.score}` : ""].filter(Boolean).join(" · ")}</div>
        <div class="chips"><span class="chip ${statusClass}">${esc(STATUS_LABEL[row.status] || row.status)}</span>${row.applied_at ? `<span class="chip">${esc(timeAgo(row.applied_at))}</span>` : ""}</div>
        <p class="app-row__reason">${esc(row.reason || "")}</p>
        ${row.status === "applied" ? outcomePicker(row) : ""}
        ${questionList(row)}
        <button class="btn btn--ghost app-row__history" data-history="${row.id}">History ${I.chevron}</button>
        <ol class="history" id="history-${row.id}" hidden></ol>
      </div>
      <div class="app-row__actions">${actions.join("")}</div>
    </div>`;
  }

  function profileForm(st) {
    const groups = [["contact", "Contact"], ["links", "Links"], ["work", "Work and pay"], ["education", "Education"], ["answers", "Standard questions"], ["agent", "Let the agent finish forms without you"]];
    const field = (f) => {
      // Facts read from your resume fill empty fields, marked until you save.
      const suggested = st.profile[f.key] === undefined && applyUi.suggestions[f.key] !== undefined;
      const value = suggested ? applyUi.suggestions[f.key] : st.profile[f.key] ?? "";
      const cls = suggested ? " input--suggested" : "";
      const control = f.type === "select"
        ? `<select class="select${cls}" name="${f.key}"><option value="">Not set</option>${f.options.map((o) => `<option value="${esc(o)}"${String(value) === o ? " selected" : ""}>${esc(cap(o))}</option>`).join("")}</select>`
        : `<input class="input${cls}" name="${f.key}" type="${f.type === "number" ? "number" : f.type === "email" ? "email" : "text"}" step="any" value="${esc(value)}" placeholder="${esc(f.placeholder || "")}">`;
      return `<label class="form-field"><span>${esc(f.label)}${f.required ? ' <b class="req">*</b>' : ""}${suggested ? ' <span class="suggested-tag">from resume</span>' : ""}</span>${control}</label>`;
    };
    const suggestedCount = Object.keys(applyUi.suggestions).filter((key) => st.profile[key] === undefined).length;
    return `<form id="applyProfile" class="profile-form" novalidate>
      ${suggestedCount ? `<div class="callout">${I.info}<div><p><b>${suggestedCount} field${suggestedCount === 1 ? "" : "s"} filled from your resume.</b> Check them, fix anything wrong, then press Save profile. Nothing is saved until you do.</p></div></div>` : ""}
      ${groups.map(([g, label]) => `<fieldset><legend>${label}</legend><div class="form-grid">${st.fields.filter((f) => f.group === g).map(field).join("")}</div></fieldset>`).join("")}
      <fieldset><legend>Resume to attach</legend>
        <div class="resume-pick">
          <span>${st.resume ? `${I.checkCircle} <b>${esc(st.resume.name)}</b> · ${Math.round(st.resume.bytes / 1024)} KB · saved ${esc(timeAgo(st.resume.at))}` : `${I.warn} No resume file yet`}</span>
          <label class="btn">${st.resume ? "Replace" : "Choose PDF or DOCX"}<input type="file" id="applyResume" accept=".pdf,.docx" hidden></label>
        </div>
        <p class="hint">Stored only on this computer (agent/data), and attached as-is to applications.</p>
      </fieldset>
      <p class="form-error" id="profileError" role="alert" hidden></p>
      <div class="form-actions"><span class="hint">These are the only facts the agent will ever type into a form.</span><button class="btn btn--primary" type="submit">Save profile</button></div>
    </form>`;
  }

  // The live strip at the top: Start/Stop, and every form window the agent has open.
  // Apply automatically: the worker goes through the queue in a browser on
  // GitHub (live site) or this laptop, submitting only when every required
  // answer is yours and Auto-submit is on.
  // What a running apply is doing, in words.
  function runLine(run) {
    if (run.progress?.total) return `${fmt(Math.min(run.progress.done + 1, run.progress.total))} of ${fmt(run.progress.total)}: ${esc(run.progress.current || "working")}. You can leave this page; results show up here and in Tracker.`;
    if (run.progress) return `${esc(run.progress.current || "Starting up")}…`;
    if (run.stalled) return "GitHub hasn't started the run yet. Check the Actions tab of your repository; it is usually a few minutes of waiting for a machine.";
    return "Waiting for GitHub to start a machine (about a minute), then it fills each form. You can leave this page.";
  }

  // Retries and give-ups from the queue, in plain words.
  function queueNote(q) {
    if (!q || (!q.retrying && !(q.dead || []).length)) return "";
    const dead = (q.dead || []).map((d) => `<span class="queue-dead">${esc(d.error || "Failed")} <button type="button" class="btn btn--ghost" data-retry-job="${d.id}">Try again</button></span>`).join("");
    return `<p class="muted auto-note">${q.retrying ? `${fmt(q.retrying)} waiting to retry after a hiccup (the next run picks them up). ` : ""}${dead ? `Gave up after 3 tries: ${dead}` : ""}</p>`;
  }

  function autoApplyPanel(st) {
    const run = st.applyRun || {};
    const last = run.last;
    const waiting = st.applications.rows.filter((r) => r.lane === "auto" && ["ready", "queued", "needs_you"].includes(r.status)).length;
    const ready = st.completeness.ready;
    const lastLine = last
      ? `Last run ${esc(timeAgo(last.finishedAt))}: <b>${fmt(last.applied)} applied</b>, ${fmt(last.needsYou)} need you, ${fmt(last.readyNotSent)} ready to send, ${fmt(last.moved)} to apply yourself${last.failed ? `, ${fmt(last.failed)} to check` : ""}.${last.note ? ` ${esc(last.note)}` : ""}`
      : "No run yet.";
    const where = run.where === "laptop" ? "in a browser on this laptop" : "on GitHub's servers";
    return `<div class="fill-panel__head">
        <div><b>${run.running ? `<span class="spin" aria-hidden="true"></span> Applying ${where}…` : "Apply automatically"}</b>
        <p class="muted">${run.running ? runLine(run) : lastLine}</p>${run.running && run.progress?.total ? `<div class="run-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${run.progress.total}" aria-valuenow="${run.progress.done}"><i style="width:${Math.max(4, Math.round((run.progress.done / run.progress.total) * 100))}%"></i></div>` : ""}</div>
        <button class="btn btn--primary" id="applyNow"${!ready || !waiting || run.running ? " disabled" : ""}>${I.check} Apply now${waiting ? ` (${waiting})` : ""}</button>
      </div>
      <label class="auto-switch">
        <input type="checkbox" id="autoSubmit"${st.settings.autoSubmit ? " checked" : ""}>
        <span><b>Auto-submit</b> · send applications on their own when every required question is answered from your facts. Anything else waits for you in Needs you. Off: forms are filled and checked, nothing is sent.</span>
      </label>
      <label class="auto-score">Queue matches scoring
        <select id="applyMinScore">${[...new Set([55, 60, 65, 70, 75, 80, st.settings.minScore])].sort((a, b) => a - b).map((n) => `<option value="${n}"${n === st.settings.minScore ? " selected" : ""}>${n}+</option>`).join("")}</select>
        <span class="muted">Lower means more applications, to jobs that fit less well.</span>
      </label>
      <label class="auto-switch">
        <input type="checkbox" id="applyPause"${st.queue?.paused ? " checked" : ""}>
        <span><b>Pause everything</b> · stops all auto-apply for you, including the morning run. A form already being filled is finished; nothing new starts.</span>
      </label>
      ${queueNote(st.queue)}
      <p class="muted auto-note">${st.settings.runner === "laptop" ? "Runs from your laptop at the times you scheduled (fewer CAPTCHAs on a home connection); the morning cloud run leaves your queue to it." : "Runs by itself every morning after the 8:00 IST search."} At most ${fmt(st.settings.dailyCap)} a day, one per company every ${fmt(st.settings.companyCooldownDays)} days. Never solves CAPTCHAs or logs in.</p>`;
  }

  // While a run is going, check back every few seconds and refresh when it ends.
  function pollRun() {
    clearInterval(applyUi.runPoll);
    applyUi.runPoll = setInterval(async () => {
      if (!location.hash.startsWith("#/apply")) { clearInterval(applyUi.runPoll); applyUi.runPoll = null; return; }
      try {
        const next = await api("/api/apply");
        const ended = applyUi.state.applyRun?.running && !next.applyRun?.running;
        applyUi.state = next;
        const typing = main.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
        if (ended && !typing) {
          renderApply();
          const last = next.applyRun.last;
          if (last) toast(`Run finished: ${last.applied} applied, ${last.needsYou} need you.`);
        } else {
          const panel = document.getElementById("autoPanel");
          if (panel) { panel.innerHTML = autoApplyPanel(applyUi.state); bindAutoPanel(); }
        }
        if (!next.applyRun?.running) { clearInterval(applyUi.runPoll); applyUi.runPoll = null; }
      } catch (_) {
        // The next tick tries again.
      }
    }, 5000);
  }

  function bindAutoPanel() {
    document.getElementById("applyPause")?.addEventListener("change", async (e) => {
      try {
        applyUi.state = await api("/api/apply/pause", { paused: e.target.checked });
        renderApply();
        toast(e.target.checked ? "Auto-apply paused." : "Auto-apply is on again.");
      } catch (error) {
        toast(error.message);
        renderApply();
      }
    });
    document.querySelectorAll("[data-retry-job]").forEach((button) => button.addEventListener("click", async () => {
      try {
        applyUi.state = await api("/api/apply/retry", { id: Number(button.dataset.retryJob) });
        renderApply();
        toast("Back in the queue.");
      } catch (error) {
        toast(error.message);
      }
    }));
    document.getElementById("applyNow")?.addEventListener("click", async (e) => {
      e.currentTarget.disabled = true;
      try {
        applyUi.state = await api("/api/apply/run", {});
        renderApply();
        toast(applyUi.state.applyRun.where === "laptop" ? "Applying now in a browser on this laptop." : "Started on GitHub. It takes a few minutes; this page updates by itself.");
        pollRun();
      } catch (error) {
        toast(error.message);
        renderApply();
      }
    });
    document.getElementById("autoSubmit")?.addEventListener("change", async (e) => {
      const on = e.currentTarget.checked;
      try {
        applyUi.state = await api("/api/apply/settings", { autoSubmit: on });
        renderApply();
        toast(on ? "Auto-submit on: complete forms are sent on their own." : "Auto-submit off: forms are filled and checked, nothing is sent.");
      } catch (error) {
        e.currentTarget.checked = !on;
        toast(error.message);
      }
    });
    document.getElementById("applyMinScore")?.addEventListener("change", async (e) => {
      const select = e.currentTarget;
      const before = applyUi.state.settings.minScore;
      const score = Number(select.value);
      select.disabled = true;
      try {
        applyUi.state = await api("/api/apply/settings", { minScore: score });
        renderApply();
        toast(score < before ? `Matches scoring ${score}+ now join the queue, today's included.` : `From tomorrow's list, only matches scoring ${score}+ are queued.`);
      } catch (error) {
        select.value = String(before);
        select.disabled = false;
        toast(error.message);
      }
    });
  }

  function fillPanel(st) {
    const fill = st.fill || { open: [], recent: [], continuous: false };
    const fillable = st.applications.rows.filter((r) => r.lane === "auto" && FILLABLE.includes(r.status)).length;
    const ready = st.completeness.ready;
    const sessions = [...fill.open, ...fill.recent.slice(0, 3)];
    const control = fill.continuous
      ? `<button class="btn" id="fillStop">Stop after this one</button>`
      : `<button class="btn btn--primary" id="fillStart"${!ready || !fillable ? " disabled" : ""}>${I.check} Start applying${fillable ? ` (${fillable})` : ""}</button>`;
    return `<div class="fill-panel__head">
        <div><b>${fill.continuous ? "Applying: one form at a time" : fill.open.length ? "Forms open in Edge" : "Fill & submit"}</b>
        <p class="muted">${esc(fill.note || (ready ? (fillable ? "Opens the best match first. Close a window to skip that job." : "No jobs waiting. Refresh from today's matches.") : "Finish step 1 above first."))}</p></div>
        ${control}
      </div>
      ${sessions.length ? `<ul class="fill-list">${sessions.map((s) => `<li class="fill-item fill-item--${esc(s.phase)}">
        <span class="fill-item__phase">${["opening", "filling"].includes(s.phase) ? '<span class="spin" aria-hidden="true"></span> ' : ""}${esc(FILL_PHASE[s.phase] || s.phase)}</span>
        <span class="fill-item__job"><b>${esc(s.company)}</b> · ${esc(s.title)}</span>
        <span class="fill-item__msg muted">${esc(s.message || "")}</span></li>`).join("")}</ul>` : ""}`;
  }

  // While a window is open, keep the strip live; re-render the page when a
  // job changes status (applied, closed, moved).
  function pollFill() {
    clearInterval(applyUi.poll);
    applyUi.poll = setInterval(async () => {
      if (!location.hash.startsWith("#/apply")) { clearInterval(applyUi.poll); applyUi.poll = null; return; }
      try {
        const { fill } = await api("/api/apply/fill");
        const finished = applyUi.state.fill && fill.recent.length && (!applyUi.state.fill.recent[0] || fill.recent[0].endedAt !== applyUi.state.fill.recent[0].endedAt);
        applyUi.state.fill = fill;
        const typing = main.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
        if (finished && !typing) {
          applyUi.state = await api("/api/apply");
          renderApply();
          const last = fill.recent[0];
          if (last) toast(`${last.company}: ${FILL_PHASE[last.phase] || last.phase}. ${last.message || ""}`);
        } else {
          const panel = document.getElementById("fillPanel");
          if (panel) { panel.innerHTML = fillPanel(applyUi.state); bindFillPanel(); }
        }
        if (!fill.continuous && !fill.open.length) { clearInterval(applyUi.poll); applyUi.poll = null; }
      } catch (_) {
        // The next tick tries again.
      }
    }, 2000);
  }

  function bindFillPanel() {
    document.getElementById("fillStart")?.addEventListener("click", async (e) => {
      e.currentTarget.disabled = true;
      try {
        applyUi.state = await api("/api/apply/fill/start", {});
        renderApply();
        toast("Opening the first form in Edge. Check it, then press Submit there.");
        pollFill();
      } catch (error) {
        toast(error.message);
        renderApply();
      }
    });
    document.getElementById("fillStop")?.addEventListener("click", async () => {
      try {
        applyUi.state = await api("/api/apply/fill/stop", {});
        renderApply();
        toast("Stopped. Open windows stay open until you submit or close them.");
      } catch (error) {
        toast(error.message);
      }
    });
  }

  // The real proof-of-work numbers: applications sent, and what came back.
  // This is the data behind "N applications, M interviews" — only honest once
  // it reflects actual use, so it stays quiet until there's something to show.
  function resultsBanner(st) {
    const s = st.applications.stats;
    if (!s || !s.applied) return "";
    const tiles = [
      [s.applied, "Applied"],
      [s.byOutcome.interview + s.byOutcome.offer, "Interviews"],
      [`${s.interviewRate}%`, "Interview rate"],
      [s.daysActive, s.daysActive === 1 ? "Day active" : "Days active"],
    ];
    return `<div class="results-banner card-surface">
      ${tiles.map(([value, label]) => `<div class="results-banner__tile"><div class="stat__value">${esc(value)}</div><div class="stat__label">${esc(label)}</div></div>`).join("")}
    </div>`;
  }

  function renderApply() {
    const st = applyUi.state;
    const rows = st.applications.rows;
    const tabCount = (key) => rows.filter(APPLY_TABS.find(([k]) => k === key)[2]).length;
    const [, , filter] = APPLY_TABS.find(([k]) => k === applyUi.tab);
    const list = rows.filter(filter);
    const missing = st.completeness.missing;
    main.innerHTML = `<div class="view apply">
      <p class="eyebrow">Auto-apply</p>
      <h1>Applications</h1>
      <p class="lede">Matches scoring ${st.settings.minScore}+ on ${st.supportedAts.map((a) => ATS[a] || a).join(", ")} are filled and sent for you when every required question is answered from your facts; anything else waits for you in Needs you. Jobs on systems that need an account are listed for you to apply yourself in one click.</p>
      ${missing.length
        ? `<div class="callout">${I.info}<div><p><b>Step 1: ${st.resume ? "finish your apply profile" : "upload your resume"}.</b> ${st.resume ? `Missing: ${esc(missing.join(", "))}.` : "The agent reads your name, email, phone, links, city and experience from it, and attaches it to every application."}</p>${st.resume ? `<p><a href="#/apply" data-goto-profile>Go to apply profile</a></p>` : `<p><label class="btn btn--primary">Upload resume (PDF or DOCX)<input type="file" id="applyResumeTop" accept=".pdf,.docx" hidden></label></p>`}</div></div>`
        : `<div class="callout callout--ok">${I.checkCircle}<div><p><b>Ready.</b> Turn on <b>Auto-submit</b> and press <b>Apply now</b>, or let the 8:00 IST run do it. Answer anything in Needs you once; the next run sends it.</p></div></div>`}
      ${resultsBanner(st)}
      <div class="fill-panel card-surface" id="autoPanel">${autoApplyPanel(st)}</div>
      ${st.canFill ? `<details class="fill-panel card-surface fill-panel--manual"><summary>Or review each form yourself in Edge (laptop)</summary><div id="fillPanel">${fillPanel(st)}</div></details>` : ""}
      <div class="stats stats--5">
        ${APPLY_TABS.map(([key, label]) => `<button class="stat stat--btn" data-tab="${key}" aria-pressed="${applyUi.tab === key}"><div class="stat__value">${fmt(tabCount(key))}</div><div class="stat__label">${esc(label)}</div></button>`).join("")}
      </div>
      <div class="rules">${I.shield}<span>Rules the agent always follows: it never presses Submit for you, never invents answers, never solves CAPTCHAs, never creates accounts or uses passwords, never touches LinkedIn, opens at most ${st.settings.dailyCap} applications a day, and once per company every ${st.settings.companyCooldownDays} days.</span></div>
      <section class="section">
        <div class="section__head"><div><h2>${esc(APPLY_TABS.find(([k]) => k === applyUi.tab)[1])}</h2><p>${list.length ? plural(list.length, "job") : ""}</p></div><span class="head-actions"><button class="btn" id="replan">${I.radar} Refresh from today's matches</button><button class="btn btn--primary" id="readForms">${I.search} Read forms</button></span></div>
        <div class="app-list" id="appList">${list.length ? list.map(applyRow).join("") : emptyState("Nothing here", applyUi.tab === "auto" ? "When today's matches include jobs on supported systems, they appear here." : "Nothing in this list right now.")}</div>
      </section>
      <section class="section" id="profileSection">
        <div class="section__head"><div><h2>Apply profile</h2><p>Your facts for application forms.</p></div></div>
        <div class="panel card-surface">${profileForm(st)}</div>
      </section>
      <section class="section">
        <div class="section__head"><div><h2>Answer bank</h2><p>Answer a form question once; the agent reuses it word for word.</p></div></div>
        <div class="panel card-surface">
          ${st.answers.length ? `<ul class="answers">${st.answers.map((a) => `<li><div><b>${esc(a.question)}</b><p>${esc(a.answer)}</p></div><button class="btn btn--ghost" data-delete-answer="${esc(a.question)}">Remove</button></li>`).join("")}</ul>` : '<p class="muted">Empty for now. When a form asks something your profile doesn\'t cover, it lands in "Needs you" with the exact question, and your answer is saved here.</p>'}
          <form id="answerForm" class="answer-form"><input class="input" name="question" placeholder="Question, e.g. Why do you want to join us?"><textarea class="input" name="answer" rows="2" placeholder="Your answer"></textarea><button class="btn" type="submit">Add answer</button></form>
        </div>
      </section>
    </div>`;
    animateIn(main);

    const refresh = async (path, body, message) => {
      try {
        applyUi.state = await api(path, body);
        renderApply();
        if (message) toast(message);
      } catch (error) {
        toast(error.message);
      }
    };
    bindFillPanel();
    bindAutoPanel();
    if ((st.fill?.open.length || st.fill?.continuous) && !applyUi.poll) pollFill();
    if (st.applyRun?.running && !applyUi.runPoll) pollRun();
    main.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { applyUi.tab = b.dataset.tab; renderApply(); }));
    document.getElementById("replan").addEventListener("click", async () => {
      const st2 = await api("/api/apply/plan", {}).catch((e) => ({ error: e.message }));
      if (st2.error) return toast(st2.error);
      applyUi.state = st2;
      renderApply();
      const p = st2.plan || {};
      toast(p.added ? `Added ${p.added} job${p.added === 1 ? "" : "s"} to your queue` : "Queue is up to date");
    });
    document.getElementById("readForms").addEventListener("click", async (e) => {
      const button = e.currentTarget;
      button.disabled = true;
      button.innerHTML = `<span class="spin" aria-hidden="true"></span> Reading forms…`;
      toast("Reading application forms. Nothing is typed or submitted. This can take a minute.");
      try {
        const result = await api("/api/apply/read", { reread: true });
        applyUi.state = result;
        applyUi.tab = result.applications.rows.some((r) => r.status === "needs_you") ? "needs" : applyUi.tab;
        renderApply();
        const r = result.read || {};
        toast(`Read ${r.read || 0} form${r.read === 1 ? "" : "s"}: ${r.ready || 0} ready${r.blocked ? `, ${r.blocked} behind a bot check (moved to apply yourself)` : ""}${r.failed ? `, ${r.failed} failed` : ""}`);
      } catch (error) {
        toast(error.message);
        renderApply();
      }
    });
    document.getElementById("appList").addEventListener("submit", async (e) => {
      const form = e.target.closest("[data-answer-q]");
      if (!form) return;
      e.preventDefault();
      const answer = new FormData(form).get("answer");
      await refresh("/api/apply/answer", { question: form.dataset.answerQ, answer }, "Answer saved. It's reused whenever this question comes up.");
    });
    document.getElementById("appList").addEventListener("click", async (e) => {
      if (e.target.closest("[data-goto-profile]")) {
        e.preventDefault();
        document.getElementById("profileSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const fillBtn = e.target.closest("[data-fill]");
      if (fillBtn) {
        fillBtn.disabled = true;
        try {
          applyUi.state = await api("/api/apply/fill", { id: Number(fillBtn.dataset.fill) });
          renderApply();
          toast("Opening the form in Edge. Answer anything in yellow, then press Submit there.");
          pollFill();
        } catch (error) {
          fillBtn.disabled = false;
          toast(error.message);
        }
        return;
      }
      const statusBtn = e.target.closest("[data-status]");
      if (statusBtn) {
        const labels = { applied: "Marked as applied", skipped: "Skipped", restore: "Restored", todo: "Moved back to apply yourself" };
        return refresh("/api/apply/status", { id: Number(statusBtn.dataset.id), status: statusBtn.dataset.status }, labels[statusBtn.dataset.status]);
      }
      const outcomeBtn = e.target.closest("[data-outcome]");
      if (outcomeBtn) {
        // Click again on the same pill to clear it.
        const next = outcomeBtn.classList.contains("is-active") ? "" : outcomeBtn.dataset.outcome;
        return refresh("/api/apply/outcome", { id: Number(outcomeBtn.dataset.id), outcome: next }, next ? `Marked: ${OUTCOME_LABEL[next]}` : "Cleared");
      }
      const historyBtn = e.target.closest("[data-history]");
      if (historyBtn) {
        const listEl = document.getElementById(`history-${historyBtn.dataset.history}`);
        if (!listEl.hidden) { listEl.hidden = true; return; }
        const { events } = await api("/api/apply/events", { id: Number(historyBtn.dataset.history) });
        listEl.innerHTML = events.map((ev) => `<li><span>${esc(new Date(ev.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }))}</span> ${esc(ev.type.replace(/_/g, " "))}${ev.detail ? ` · ${esc(ev.detail)}` : ""}</li>`).join("");
        listEl.hidden = false;
      }
    });
    document.getElementById("applyProfile").addEventListener("submit", async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.currentTarget).entries());
      const box = document.getElementById("profileError");
      try {
        applyUi.state = await api("/api/apply/profile", { profile: data });
        applyUi.suggestions = {};
        renderApply();
        toast("Apply profile saved");
        document.getElementById("profileSection")?.scrollIntoView({ block: "start" });
      } catch (error) {
        box.hidden = false;
        box.innerHTML = `${I.warn}<span>${esc(error.message)}</span>`;
      }
    });
    // Saving the resume also reads it: facts found fill the empty profile fields
    // as suggestions you check and save.
    const uploadResume = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return toast(`That file is over ${MAX_UPLOAD_MB} MB. Please upload a smaller PDF or DOCX.`);
      try {
        toast("Reading your resume…");
        const data = await readAsDataUrl(file);
        const { suggestions = {}, ...next } = await api("/api/apply/resume", { filename: file.name, data });
        applyUi.state = next;
        applyUi.suggestions = suggestions;
        renderApply();
        const count = Object.keys(suggestions).length;
        toast(count ? `Resume saved. Filled ${count} profile field${count === 1 ? "" : "s"} from it: check them and press Save profile.` : "Resume saved for applications");
        document.getElementById("profileSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (error) {
        toast(error.message);
      }
    };
    document.getElementById("applyResume").addEventListener("change", uploadResume);
    document.getElementById("applyResumeTop")?.addEventListener("change", uploadResume);
    main.querySelector(".callout [data-goto-profile]")?.addEventListener("click", (e) => {
      e.preventDefault();
      document.getElementById("profileSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    document.getElementById("answerForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.currentTarget).entries());
      refresh("/api/apply/answer", data, "Answer saved");
    });
    main.querySelectorAll("[data-delete-answer]").forEach((b) => b.addEventListener("click", () => refresh("/api/apply/answer", { question: b.dataset.deleteAnswer, delete: true }, "Answer removed")));
  }

  // ---------- How it's built (public: for engineers and hiring managers) ----------
  function viewBuilt() {
    const st = STATS || {};
    const box = (title, lines, tone = "") => `<div class="arch__box ${tone}"><b>${esc(title)}</b>${lines.map((line) => `<span>${esc(line)}</span>`).join("")}</div>`;
    const decision = (title, why, how) => `<article class="decision reveal"><h3>${esc(title)}</h3><p class="decision__why">${esc(why)}</p><p>${esc(how)}</p></article>`;
    const results = [
      ["Remote feeds + one identity per job", "168 matches, 21 remote", "252 matches, 105 remote"],
      ["Employer listing for evergreen roles", "3 remote matches auto-apply could fill", "11"],
      ["Strict matching (a week of jobs)", "200 matches", "68, every 70+ match kept"],
      ["Per-site crawl diagnostics", "\"41% of boards failed\"", "one platform throttling CI; fixed with lanes + backoff"],
      ["On-time trigger", "runs started 13:00-15:30 IST", "06:44 IST"],
    ];
    main.innerHTML = `<div class="view built">
      <p class="eyebrow">Engineering</p>
      <h1>How NextOffer is built</h1>
      <p class="lede">A multi-user product with two very different workloads. Reading (match a resume, open your list) must be instant, so it runs as stateless serverless functions. Working (crawl ${fmt(st.boardsTotal)} sites, drive a real browser) is slow and bursty, so it runs as scheduled batch jobs. Postgres is the only thing they share, and the whole thing runs on free tiers.</p>

      <section class="section">
        <div class="arch" role="img" aria-label="Architecture: sources feed a work plane on GitHub Actions; a read plane on Vercel serves people; both share Postgres">
          <div class="arch__col">${box("Sources", [`${fmt(st.boardsTotal)} company career pages`, "13 hiring platforms", "6 remote-job feeds"], "arch__box--soft")}</div>
          <div class="arch__arrow" aria-hidden="true">${I.arrow}</div>
          <div class="arch__col">${box("Work plane · GitHub Actions", ["Crawler: a lane per platform, adaptive backoff", "Matcher: explainable rules + strict gates", "Apply worker: Playwright, Postgres queue"])}</div>
          <div class="arch__arrow" aria-hidden="true">${I.arrow}</div>
          <div class="arch__col">${box("Postgres · Supabase", ["Users, lists, apply queue", "Row-level security on", "Transaction pooler"], "arch__box--accent")}</div>
          <div class="arch__arrow arch__arrow--back" aria-hidden="true">${I.arrow}</div>
          <div class="arch__col">${box("Read plane · Vercel", ["Stateless API, job pool in memory", "Google / email sign-in", "06:30 IST trigger"])}</div>
        </div>
      </section>

      <section class="section">
        <div class="section__head"><div><h2>Design decisions</h2><p>Each one came from a real problem in production.</p></div></div>
        <div class="decisions">
          ${decision("A lane per platform", "One shared worker pool queued behind the slowest, rate-limited platform; a heavy day overran the 150-minute job.", "Each platform crawls with its own concurrency. A refusal slows that platform and retries; repeated refusals trigger a cool-down, then a circuit breaker that defers boards instead of failing them. A time budget keeps the rest of the pipeline on schedule.")}
          ${decision("One identity per job", "The same role appears on the company's page and on remote-job feeds, often with different dates.", "A canonical key (company + title + mode) merges copies. The employer's listing wins: it's the source of truth and the form the agent can fill.")}
          ${decision("Explainable, strict matching", "A good list is short. Gig work, contracts and unrelated roles were slipping in.", "Scores are built from named parts (title, skills, years, location, freshness) so every job says why. Hard gates reject what can't fit; a blind labelling harness measures precision@10.")}
          ${decision("A queue, not a loop", "An application must never be sent twice, even if a worker dies mid-form.", "Applications are Postgres jobs claimed with FOR UPDATE SKIP LOCKED, held by a lease with fencing, retried with backoff and dead-lettered. Unconfirmed submits are never retried.")}
          ${decision("Private by construction", "Many people, one database.", "The user id comes only from the verified session; every query is scoped to it through one store interface; row-level security is on. A two-user test proves one can't read the other.")}
          ${decision("Honest at the last step", "Some sites show a CAPTCHA or email a code after Submit.", "The agent never solves either. It records “filled, finish it yourself” with a screenshot, or, in watch mode, waits while you clear the check and then confirms.")}
        </div>
      </section>

      <section class="section">
        <div class="section__head"><div><h2>Measured, not assumed</h2><p>Every number comes from a real run.</p></div></div>
        <div class="table-wrap card-surface"><table class="results">
          <thead><tr><th>Change</th><th>Before</th><th>After</th></tr></thead>
          <tbody>${results.map(([change, before, after]) => `<tr><td>${esc(change)}</td><td>${esc(before)}</td><td><b>${esc(after)}</b></td></tr>`).join("")}</tbody>
        </table></div>
      </section>

      <section class="section">
        <div class="section__head"><div><h2>Stack</h2><p>No paid services. 200+ automated tests on every push.</p></div><a class="link" href="https://github.com/sangamesh-Lingshetty/job-finding-agent" target="_blank" rel="noopener">Source on GitHub ${I.arrow}</a></div>
        <div class="stack">${["Node.js", "PostgreSQL", "Supabase Auth", "Playwright", "SQLite", "Vercel serverless", "GitHub Actions", "Vanilla JS, no build step"].map((name) => `<span class="mini-chip">${esc(name)}</span>`).join("")}</div>
      </section>

      <section class="section built-by card-surface">
        <div><p class="eyebrow">Designed and built by</p><h2>Sangamesh Lingshetty</h2><p>Backend and full-stack engineer. I built NextOffer end to end: crawler, matching, queue, browser agent, product and operations.</p></div>
        <div class="built-by__links">
          <a class="btn btn--primary" href="https://sangamesh.vercel.app/" target="_blank" rel="noopener">Portfolio ${I.external}</a>
          <a class="btn" href="https://www.linkedin.com/in/sangamesh-lingshetty-5a6647279/" target="_blank" rel="noopener">LinkedIn ${I.external}</a>
          <a class="btn" href="https://github.com/sangamesh-Lingshetty/job-finding-agent" target="_blank" rel="noopener">View the code ${I.external}</a>
        </div>
      </section>
      <p class="resume-again"><a class="link" href="#/start">Try it with a sample resume ${I.arrow}</a> &nbsp;·&nbsp; <a class="link" href="https://github.com/sangamesh-Lingshetty/job-finding-agent" target="_blank" rel="noopener">Read the code, README and design docs on GitHub ${I.external}</a></p>
    </div>`;
    animateIn(main);
  }

  // ---------- router ----------
  const ROUTES = { start: viewStart, review: viewReview, matches: viewMatches, apply: viewApply, today: viewToday, jobs: viewJobs, tracker: viewTracker, how: viewHow, profile: viewProfile };
  // The guest flow's three steps all light up the "Find jobs" nav item.
  const NAV_GROUP = { start: "find", review: "find", matches: "find" };
  const DEFAULT_ROUTE = SERVER ? "start" : "today";
  if (SERVER) ROUTES.rate = viewRate;
  if (PUBLIC) for (const key of ["today", "jobs", "tracker", "how", "profile", "apply", "rate"]) delete ROUTES[key];
  // Accounts exist only on the live site; opening any of your pages while
  // logged out lands here.
  if (PUBLIC && SERVER) {
    ROUTES.login = viewLogin;
    for (const key of ["today", "jobs", "tracker", "profile", "apply", "rate"]) ROUTES[key] = viewLogin;
  }
  ROUTES.privacy = viewPrivacy;
  ROUTES.numbers = viewNumbers;
  ROUTES.built = viewBuilt;
  if (S.admin) ROUTES.admin = viewAdmin;

  // Log in, or create an account: the same page, two modes.
  function viewLogin(mode = location.hash.includes("signup") ? "signup" : "login") {
    const signup = mode === "signup";
    main.innerHTML = `<div class="auth-wrap"><div class="auth">
      <div class="auth__head">
        <span class="auth__mark" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M9 22V10l14 12V10"/></svg></span>
        <h1>${signup ? "Create your account" : "Welcome back"}</h1>
        <p>${signup ? "Free. Upload your resume once: your own matched jobs every morning, auto-apply, and a tracker of every application." : "Your matched jobs, auto-apply and tracker."}</p>
      </div>
      <div class="panel card-surface auth__card">
        <a class="btn btn--google" id="googleBtn" href="/api/google"${S.google === false ? ' aria-disabled="true"' : ""}><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg> Continue with Google</a>
        <div class="divider">or with email</div>
        <form id="loginForm" class="login__form-inner" novalidate>
          <label class="form-field"><span>Email</span><input class="input" id="loginEmail" name="email" type="email" autocomplete="email" required></label>
          <label class="form-field"><span>Password${signup ? " (8+ characters)" : ""}</span><input class="input" id="loginPassword" name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" minlength="8" required></label>
          ${signup ? `<label class="auto-switch"><input type="checkbox" id="loginConsent"><span>I agree that my resume and the details I enter are stored to match me with jobs and apply on my behalf, as described in <a href="#/privacy">Privacy</a>. I can delete my account and all of it at any time.</span></label>` : ""}
          <p class="form-error" id="loginError" role="alert" hidden></p>
          <p class="form-ok" id="loginInfo" role="status" hidden></p>
          <button class="btn btn--primary" type="submit">${signup ? "Create account" : "Log in"}</button>
          <p class="muted login__switch">${signup ? `Already have an account? <a href="#/login" data-mode="login">Log in</a>` : `New here? <a href="#/login?signup" data-mode="signup">Create an account</a>`}</p>
        </form>
      </div>
      <p class="auth__legal">By continuing you agree to <a href="#/privacy">how your data is used</a>.</p>
    </div></div>`;
    animateIn(main);
    const form = document.getElementById("loginForm");
    const box = document.getElementById("loginError");
    const info = document.getElementById("loginInfo");
    document.getElementById("loginEmail").focus();
    form.querySelector("[data-mode]")?.addEventListener("click", (e) => {
      e.preventDefault();
      viewLogin(e.currentTarget.dataset.mode);
    });
    const show = (el, html) => { el.innerHTML = html; el.hidden = false; };
    document.getElementById("googleBtn").addEventListener("click", (e) => {
      if (S.google === false) {
        e.preventDefault();
        show(info, `${I.info}<span>Google sign-in isn't switched on yet. Use your email for now.</span>`);
        return;
      }
      e.currentTarget.classList.add("is-busy");
    });
    if (window.__AUTH_ERROR__) {
      show(box, `${I.warn}<span>${esc(window.__AUTH_ERROR__)}</span>`);
      window.__AUTH_ERROR__ = "";
    }
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const button = form.querySelector("button[type=submit]");
      box.hidden = true;
      info.hidden = true;
      if (signup && !document.getElementById("loginConsent").checked) return show(box, `${I.warn}<span>Please agree to how your data is used to create an account.</span>`);
      button.disabled = true;
      try {
        const res = await busy(fetch(signup ? "/api/signup" : "/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: document.getElementById("loginEmail").value, password: document.getElementById("loginPassword").value, consent: signup ? true : undefined }),
        }));
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.confirm) {
          show(info, `${I.checkCircle}<span>Check your email and open the link we sent to finish creating your account.</span>`);
        } else if (res.ok) {
          // Your pages, after the reload; new accounts start by adding a resume.
          if (!location.hash || /^#\/login/.test(location.hash)) location.hash = signup ? "#/apply" : "#/today";
          location.reload();
          return;
        } else {
          show(box, `${I.warn}<span>${esc(data.error || "Couldn't do that. Please try again.")}</span>`);
        }
      } catch (_) {
        show(box, `${I.warn}<span>Couldn't reach the site. Check your connection and try again.</span>`);
      }
      button.disabled = false;
    });
  }

  // Is the product healthy? Totals and times only, never anyone's data (admin only).
  async function viewAdmin() {
    main.innerHTML = `<div class="view"><p class="eyebrow">Admin</p><h1>Product health</h1><div class="skel-grid"><div class="skel skel--card"></div><div class="skel skel--card"></div><div class="skel skel--card"></div></div></div>`;
    let d;
    try {
      d = await api("/api/admin/stats");
    } catch (error) {
      main.innerHTML = `<div class="view"><p class="eyebrow">Admin</p><h1>Product health</h1><p class="form-error">${I.warn}<span>${esc(error.message)}</span></p></div>`;
      return;
    }
    const tile = (value, label, note = "", bad = false) => `<div class="stat card-surface${bad ? " stat--bad" : ""}"><b class="stat__n" data-count="${Number(value) || 0}">0</b><span class="stat__label">${esc(label)}</span>${note ? `<span class="stat__note">${esc(note)}</span>` : ""}</div>`;
    const step = (name, label) => {
      const s = d.steps[name];
      return `<li><b>${esc(label)}</b> <span class="muted">${s ? esc(timeAgo(s.at)) : "has not run yet"}</span>${s ? ` <span class="muted">· ${esc(Object.entries(s).filter(([k]) => k !== "at").map(([k, v]) => k + " " + v).join(", "))}</span>` : ""}</li>`;
    };
    const queue = Object.entries(d.applications).map(([k, v]) => `<span class="chip">${esc(STATUS_LABEL[k] || k)} ${fmt(v)}</span>`).join("");
    main.innerHTML = `<div class="view">
      <p class="eyebrow">Admin</p>
      <h1>Product health</h1>
      <p class="lede">Counts and times only. Nothing here shows who anyone is or what they applied to.</p>
      <div class="stat-grid">
        ${tile(d.accounts, "accounts", fmt(d.withResume) + " with a resume")}
        ${tile(d.lists.count, "daily lists", d.lists.newest ? "newest built " + timeAgo(d.lists.newest) : "none yet")}
        ${tile(d.lists.stale, "lists older than 36 hours", d.lists.stale ? "the daily run is not reaching them" : "all fresh", d.lists.stale > 0)}
        ${tile(d.autoSubmitOn, "people with Auto-submit on")}
        ${tile(d.appliedToday, "applications sent in 24 hours")}
        ${tile(d.applyRuns24h.failed, "apply failures in 24 hours", fmt(d.applyRuns24h.runs) + " runs, " + fmt(d.applyRuns24h.applied) + " applied", d.applyRuns24h.failed > 0)}
      </div>
      <h2 class="section-title">The daily run</h2>
      <ul class="plain-list">${step("crawl", "Crawl, feeds and new company boards")}${step("refresh", "Refresh lists")}${step("alerts", "Alerts")}${step("apply", "Auto-apply")}</ul>
      <h2 class="section-title">Apply queue</h2>
      <div class="stat-grid">
        ${tile(d.queue.pending, "waiting")}
        ${tile(d.queue.running, "running now")}
        ${tile(d.queue.dead, "in the dead-letter queue", d.queue.dead ? "gave up after every attempt" : "none", d.queue.dead > 0)}
        ${tile(Math.round(d.queue.oldestDueWaitMs / 60000), "minutes the oldest job has waited", "0 when nothing is due")}
      </div>
      <h2 class="section-title">All applications by status</h2>
      <div class="chips">${queue || '<span class="muted">None yet</span>'}</div>
      <h2 class="section-title">Latest failures</h2>
      ${d.failures.length ? `<ul class="plain-list">${d.failures.map((f) => `<li><b>${esc(f.ats || "?")}</b> <span class="muted">${esc(timeAgo(f.at))}</span> ${esc(f.reason)}</li>`).join("")}</ul>` : '<p class="muted">No failures.</p>'}
    </div>`;
    animateIn(main);
  }

  // Rate your matches: "fits" or "not for me". The jobs are the top 20 of two
  // rankings, shuffled; the ratings measure which ranking puts better jobs first.
  async function viewRate() {
    main.innerHTML = `<div class="view"><p class="eyebrow">Help the ranking</p><h1>Rate your matches</h1><div class="skel-grid"><div class="skel skel--card"></div><div class="skel skel--card"></div></div></div>`;
    let data;
    try {
      data = await api("/api/rate");
    } catch (error) {
      main.innerHTML = `<div class="view"><p class="eyebrow">Help the ranking</p><h1>Rate your matches</h1><p class="form-error">${I.warn}<span>${esc(error.message)}</span></p></div>`;
      return;
    }
    const total = data.jobs.length;
    let done = 0;
    const progress = () => (total ? `${done} of ${total} rated` : "");
    const card = (job) => `<article class="job rate-card" data-rate="${esc(job.id)}">
      ${avatar(job.company)}
      <div class="job__main">
        <h3 class="job__title"><a href="${esc(job.url)}" target="_blank" rel="noopener noreferrer">${esc(job.title)}</a></h3>
        <p class="job__meta"><span>${esc(job.company)}</span><span class="sep">•</span><span>${esc(job.location || job.mode)}</span><span class="sep">•</span><span>${esc(job.age === "today" ? "Posted today" : `Posted ${job.age}`)}</span></p>
        <ul class="why-list rate-why">${(job.reasons || []).slice(0, 3).map((reason) => `<li class="ok">${I.checkCircle}<span>${esc(reason)}</span></li>`).join("")}${(job.cautions || []).slice(0, 2).map((reason) => `<li class="risk">${I.warn}<span>${esc(reason)}</span></li>`).join("")}</ul>
      </div>
      <div class="job__side rate-actions">
        <button class="btn btn--primary" data-label="1">${I.check} Fits</button>
        <button class="btn" data-label="0">Not for me</button>
      </div>
    </article>`;
    main.innerHTML = `<div class="view">
      <p class="eyebrow">Help the ranking</p>
      <h1>Rate your matches</h1>
      <p class="lede">Would you apply? Your answers measure which of two rankings puts better jobs first (precision@10). They're shuffled, so you can't tell which list a job came from. ${fmt(data.labels)} rated or marked so far.</p>
      <p class="result-line" id="rateProgress" role="status">${progress()}</p>
      <div class="list" id="rateList">${total ? data.jobs.map(card).join("") : emptyState("All caught up", `Every job in both rankings' top 20 is judged (${fmt(data.judged)} of ${fmt(data.pooled)}). New matches each morning bring more.`)}</div>
    </div>`;
    animateIn(main);
    main.querySelectorAll("[data-label]").forEach((button) => button.addEventListener("click", async () => {
      const article = button.closest("[data-rate]");
      const label = Number(button.dataset.label);
      try {
        await api("/api/rate", { id: article.dataset.rate, label });
      } catch (error) {
        toast(error.message);
        return;
      }
      if (!article.classList.contains("is-rated")) done += 1;
      article.classList.add("is-rated");
      article.querySelector(".rate-actions").innerHTML = `<span class="chip ${label ? "chip--live" : ""}">${label ? `${I.check} Fits` : "Not for me"}</span>`;
      document.getElementById("rateProgress").textContent = done === total ? `All ${total} rated. Thank you!` : progress();
    }));
  }

  // Anonymous totals, counted from the live database each morning (stats.json).
  async function viewNumbers() {
    main.innerHTML = `<div class="view"><p class="eyebrow">Numbers</p><h1>What NextOffer has done</h1><div class="skel-grid"><div class="skel skel--card"></div><div class="skel skel--card"></div><div class="skel skel--card"></div></div></div>`;
    let d = null;
    try {
      const res = await fetch("/stats.json", { cache: "no-cache" });
      if (res.ok) d = await res.json();
    } catch (_) {
      // Shown below.
    }
    if (!d) {
      main.innerHTML = `<div class="view"><p class="eyebrow">Numbers</p><h1>What NextOffer has done</h1>${emptyState("Numbers aren't available here", "They're published with the live site each morning.")}</div>`;
      return;
    }
    const tile = (value, label, note = "") => `<div class="stat card-surface reveal"><b class="stat__n" data-count="${Number(value) || 0}">0</b><span class="stat__label">${esc(label)}</span>${note ? `<span class="stat__note">${esc(note)}</span>` : ""}</div>`;
    const q = d.search || {};
    const pr = d.product;
    const answered = pr?.answered || 0;
    main.innerHTML = `<div class="view">
      <p class="eyebrow">Numbers</p>
      <h1>What NextOffer has done</h1>
      <p class="lede">Real totals, counted from the live database. They update every morning (last: ${esc(timeAgo(d.generatedAt))}). No names, no companies: counts only.</p>
      <h2 class="section-title">The search</h2>
      <div class="stat-grid">
        ${tile(q.boards, "company career pages watched", `${fmt(q.boardsReachable || 0)} reachable now`)}
        ${tile(q.openJobs, "open jobs found")}
        ${tile(q.newToday, "new in the last 24 hours")}
        ${tile(q.newThisWeek, "new this week")}
      </div>
      <p class="muted">Read straight from ${fmt(q.sources || 0)} applicant-tracking systems (Greenhouse, Lever, Ashby, Workday and more). No job-board scraping, no paid API.</p>
      ${pr ? `<h2 class="section-title">The product</h2>
      <div class="stat-grid">
        ${tile(pr.accounts, "people with an account")}
        ${tile(pr.applications, "applications sent")}
        ${tile(pr.sentByTheAgent, "sent by the agent on its own", "filled from the person's facts, confirmed by the site")}
        ${tile(pr.interviews + pr.offers, "interviews or offers", answered ? `of ${fmt(answered)} answered` : "tracked by each person")}
      </div>
      <p class="muted">Outcomes are marked by the people who applied, so they only count answers people have recorded.</p>` : ""}
      <div class="note">${I.info}<div>Want your own matches and applications tracked? <a href="#/login?signup">Create a free account</a>.</div></div>
    </div>`;
    animateIn(main);
  }

  function viewPrivacy() {
    main.innerHTML = `<div class="view privacy-page">
      <p class="eyebrow">Privacy</p>
      <h1>What happens to your data</h1>
      <div class="panel card-surface prose">
        <h2>Without an account</h2>
        <p>The resume you upload to find jobs is read in memory to work out your role, years and skills, then thrown away. Your answers stay in your browser. Nothing is stored on our side.</p>
        <h2>With an account</h2>
        <p>We store what's needed to match you and apply for you: your email, your resume file, the facts you enter in your apply profile (name, phone, links, notice period, salary), the answers you save, your matched jobs, your alert choices (and your Telegram chat, if you connect it), and every application with its status and a screenshot of the confirmation page.</p>
        <h2>Who sees it</h2>
        <p>Only you. Your data is used to fill job applications you've queued: the details go to the company you're applying to, and nowhere else. It is never sold or shared. Applications are filled by our server (on GitHub) in a browser, the same way you would fill them.</p>
        <h2>Where it lives</h2>
        <p>Accounts and data: Supabase. The website: Vercel. The apply runs: GitHub Actions. All connections are encrypted.</p>
        <h2>Emails and Telegram</h2>
        <p>With an account, we email you new job matches each morning at the address you signed up with, and message you on Telegram if you connect it. Turn either off in Profile → Morning alerts.</p>
        <h2>Deleting it</h2>
        <p>Profile → Delete my account removes your account and everything above, at once and for good.</p>
      </div>
    </div>`;
    animateIn(main);
  }

  function route() {
    main.removeAttribute("aria-busy");
    const requested = location.hash.replace(/^#\/?/, "").split("?")[0];
    const name = ROUTES[requested] ? requested : DEFAULT_ROUTE;
    const view = ROUTES[name];
    const navKey = NAV_GROUP[name] || name;
    document.querySelectorAll("[data-route]").forEach((a) => {
      if (a.dataset.route === navKey) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    view();
    updateCounts();
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  }

  function statusPill() {
    const pill = document.getElementById("statusText");
    if (!pill) return;
    const dot = document.querySelector("#statusPill .dot");
    const hours = S.generatedAt ? (Date.now() - new Date(S.generatedAt).getTime()) / 3600000 : Infinity;
    pill.textContent = S.generatedAt ? `Updated ${timeAgo(S.generatedAt)}` : "No run yet";
    if (hours > 26) { dot.classList.remove("dot--live"); dot.classList.add("dot--stale"); pill.textContent += HOSTED ? " · the daily run updates it at 8:00 IST" : " · run npm run agent"; }
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement?.tagName || "")) {
      e.preventDefault();
      if (!location.hash.startsWith("#/jobs")) { location.hash = "#/jobs"; setTimeout(() => document.getElementById("q")?.focus(), 50); }
      else document.getElementById("q")?.focus();
    }
  });
  // Links that need your freshly saved data (e.g. after saving matches to your account).
  document.addEventListener("click", (e) => {
    const link = e.target.closest("[data-reload]");
    if (!link) return;
    e.preventDefault();
    location.hash = link.getAttribute("href");
    location.reload();
  });
  window.addEventListener("hashchange", route);
  initTheme();
  statusPill();
  route();
}

// System / Light / Dark. "System" follows the device and is the default.
function initTheme() {
  const button = document.getElementById("themeToggle");
  if (!button) return;
  const order = ["system", "light", "dark"];
  const current = () => {
    try {
      const saved = localStorage.getItem("nextoffer-theme");
      return saved === "light" || saved === "dark" ? saved : "system";
    } catch (_) {
      return "system";
    }
  };
  const apply = (pref) => {
    const root = document.documentElement;
    if (pref === "system") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", pref);
    root.setAttribute("data-theme-pref", pref);
    const label = "Theme: " + pref.charAt(0).toUpperCase() + pref.slice(1);
    button.setAttribute("aria-label", label);
    button.title = label + " (click to change)";
  };
  apply(current());
  button.addEventListener("click", () => {
    const next = order[(order.indexOf(current()) + 1) % order.length];
    try {
      if (next === "system") localStorage.removeItem("nextoffer-theme"); else localStorage.setItem("nextoffer-theme", next);
    } catch (_) {
      // The choice still applies until the page is closed.
    }
    apply(next);
  });
}

// The live site serves the public page to everyone. If you're logged in, load
// your own data first and start as your own app: the same app the laptop runs,
// reading and writing your data only.
(() => {
  const S = window.__STATE__ || {};
  if (S.mode !== "public" || !location.protocol.startsWith("http")) return startApp();
  const json = { "Content-Type": "application/json", Accept: "application/json" };
  // Back from the email confirmation link: the login is in the address, once.
  // Back from Google (or the email link) with a problem: show it on the login page.
  if (/error_description=/.test(location.hash)) {
    window.__AUTH_ERROR__ = String(new URLSearchParams(location.hash.replace(/^#/, "")).get("error_description") || "") || "Sign-in didn't work. Please try again.";
    history.replaceState(null, "", location.pathname + "#/login");
  }
  const fromLink = /access_token=/.test(location.hash) ? Object.fromEntries(new URLSearchParams(location.hash.replace(/^#/, ""))) : null;
  const adopted = fromLink
    ? fetch("/api/adopt", { method: "POST", headers: json, body: JSON.stringify({ access_token: fromLink.access_token, refresh_token: fromLink.refresh_token }) })
        .catch(() => {})
        .finally(() => history.replaceState(null, "", `${location.pathname}#/apply`))
    : Promise.resolve();
  // Both asked at once: logged-out visitors just get a quick 401 for the second.
  adopted
    .then(() => Promise.all([
      fetch("/api/session", { headers: json }).then((res) => (res.ok ? res.json() : {})),
      fetch("/api/owner/state", { headers: json }).then((res) => (res.ok ? res.json() : null)).catch(() => null),
    ]))
    .then(([session, state]) => {
      if (typeof session.google === "boolean") window.__STATE__ = { ...window.__STATE__, google: session.google };
      if (!session.user || !state) return;
      window.__STATE__ = { ...state, mode: "private", hosted: true, user: session.user, admin: session.admin, google: typeof session.google === "boolean" ? session.google : S.google, maxUploadMb: S.maxUploadMb };
    })
    .catch(() => {})
    .finally(startApp);
})();
