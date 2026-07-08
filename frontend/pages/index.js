import { useEffect, useState } from "react";
import Head from "next/head";
import { ROLE_OPTIONS } from "../lib/roleOptions";

const EXPERIENCE_OPTIONS = [
  "0-4 years",
  "4+ years",
  "Any experience",
];

const FEEDBACK_OPTIONS = [
  { rating: 1, emoji: "😕", label: "Off" },
  { rating: 2, emoji: "😐", label: "Okay" },
  { rating: 3, emoji: "🙂", label: "Useful" },
  { rating: 4, emoji: "😍", label: "Loved" },
];

const FEEDBACK_STORAGE_KEY = "nextoffer_landing_feedback_done";

const initialForm = {
  name: "",
  email: "",
  job_role: "",
  experience_level: "0-4 years",
  keywords: "",
  location: "India / Remote",
};

export default function Home() {
  const [pRole, setPRole] = useState("");
  const [pKeywords, setPKeywords] = useState("");
  const [pLocation, setPLocation] = useState("India / Remote");
  const [pExperience, setPExperience] = useState("0-4 years");
  const [pLoading, setPLoading] = useState(false);
  const [pJobs, setPJobs] = useState([]);
  const [pStats, setPStats] = useState(null);
  const [pDone, setPDone] = useState(false);
  const [pError, setPError] = useState("");
  const [scanLine, setScanLine] = useState("");
  const [form, setForm] = useState(initialForm);
  const [telegramUrl, setTelegramUrl] = useState("");
  const [telegramAppUrl, setTelegramAppUrl] = useState("");
  const [startCommand, setStartCommand] = useState("");
  const [signupToken, setSignupToken] = useState("");
  const [activationStatus, setActivationStatus] = useState("idle");
  const [copyStatus, setCopyStatus] = useState("");
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackDone, setFeedbackDone] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState(0);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackStatus, setFeedbackStatus] = useState("");
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!pLoading) {
      setScanLine("");
      return undefined;
    }

    const lines = [
      "Checking fresh company roles...",
      "Removing location traps...",
      "Ranking direct ATS opportunities...",
      "Finding your strongest matches...",
      "Building your preview...",
    ];
    let index = 0;

    setScanLine(lines[0]);
    const intervalId = window.setInterval(() => {
      index = (index + 1) % lines.length;
      setScanLine(lines[index]);
    }, 1400);

    return () => window.clearInterval(intervalId);
  }, [pLoading]);

  useEffect(() => {
    if (!signupToken || activationStatus === "active") return undefined;

    let cancelled = false;

    async function checkActivation() {
      try {
        const response = await fetch(
          `/api/signup-status?token=${encodeURIComponent(signupToken)}`,
        );
        const data = await response.json();

        if (!cancelled && response.ok && data.active) {
          setActivationStatus("active");
        }
      } catch (_) {}
    }

    checkActivation();
    const intervalId = window.setInterval(checkActivation, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [activationStatus, signupToken]);

  useEffect(() => {
    const alreadyDone =
      window.localStorage.getItem(FEEDBACK_STORAGE_KEY) === "true";

    if (alreadyDone) {
      setFeedbackDone(true);
      return undefined;
    }

    const delay = pDone ? 25000 : 120000;
    const timerId = window.setTimeout(() => {
      setFeedbackOpen(true);
    }, delay);

    return () => window.clearTimeout(timerId);
  }, [pDone]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function handlePreview() {
    if (!pRole) {
      setPError("Select a role first.");
      return;
    }

    setPLoading(true);
    setPError("");
    setPJobs([]);
    setPStats(null);
    setPDone(false);

    try {
      const response = await fetch("/api/preview-jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          job_role: pRole,
          keywords: pKeywords,
          location: pLocation,
          experience_level: pExperience,
        }),
      });
      const data = await response.json();

      if (response.status === 429) {
        setPError("Too many searches. Try again in an hour.");
        return;
      }

      if (!response.ok) {
        setPError(data.error || "Something went wrong.");
        return;
      }

      if (data.message) {
        setPError(data.message);
        return;
      }

      setPJobs(data.jobs || []);
      setPStats({
        cacheTotal: data.cacheTotal || 0,
        scanned: data.totalScanned || 0,
        rejected: data.totalRejected || 0,
        experienceHidden: data.totalExperienceHidden || 0,
        breakdown: data.breakdown || {},
        matched: data.totalMatched || 0,
        displayed: data.displayedMatched || (data.jobs || []).length,
      });
      setPDone(true);
    } catch (_) {
      setPError("Something went wrong. Try again.");
    } finally {
      setPLoading(false);
    }
  }

  function postedLabel(posted) {
    if (!posted) return null;

    const time = new Date(posted).getTime();
    if (Number.isNaN(time)) return null;

    const diff = Date.now() - time;
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (hours < 1) return { text: "Just seen", fresh: true };
    if (hours < 6) return { text: `${hours}h ago`, fresh: true };
    if (hours < 24) return { text: `${hours}h ago`, fresh: false };
    if (days === 1) return { text: "Yesterday", fresh: false };
    return { text: `${days}d ago`, fresh: false };
  }

  function scrollToPreview() {
    document.getElementById("preview")?.scrollIntoView({ behavior: "smooth" });
  }

  function scrollToSignup() {
    document.getElementById("signup")?.scrollIntoView({ behavior: "smooth" });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setTelegramUrl("");
    setTelegramAppUrl("");
    setStartCommand("");
    setSignupToken("");
    setActivationStatus("idle");
    setCopyStatus("");
    setLoading(true);

    try {
      const response = await fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Signup failed. Please try again.");
      }

      if (data.alreadyActive) {
        setTelegramUrl("");
        setTelegramAppUrl("");
        setStartCommand("");
        setSignupToken("");
        setActivationStatus("active");
        setForm(initialForm);
        return;
      }

      setTelegramUrl(data.telegramUrl);
      setTelegramAppUrl(data.telegramAppUrl || data.telegramUrl);
      setStartCommand(data.startCommand || `/start ${data.signupToken || ""}`);
      setSignupToken(data.signupToken || "");
      setActivationStatus("pending");
      setForm(initialForm);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function copyStartCommand() {
    if (!startCommand) return;

    try {
      await window.navigator.clipboard.writeText(startCommand);
      setCopyStatus("Copied");
    } catch (_) {
      setCopyStatus("Select and copy the command");
    }
  }

  function closeFeedback() {
    window.localStorage.setItem(FEEDBACK_STORAGE_KEY, "true");
    setFeedbackDone(true);
    setFeedbackOpen(false);
  }

  async function submitFeedback(event) {
    event.preventDefault();

    if (!feedbackRating && !feedbackMessage.trim()) {
      setFeedbackStatus("Pick a face or write one line.");
      return;
    }

    setFeedbackLoading(true);
    setFeedbackStatus("");

    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: feedbackRating,
          message: feedbackMessage,
          context: {
            role: pRole,
            keywords: pKeywords,
            location: pLocation,
            experienceLevel: pExperience,
            previewStats: pStats,
            previewDone: pDone,
            userAgent: window.navigator.userAgent,
          },
        }),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error || "Could not send feedback.");
      }

      setFeedbackStatus("Thanks. I read every note.");
      window.localStorage.setItem(FEEDBACK_STORAGE_KEY, "true");
      window.setTimeout(() => {
        setFeedbackDone(true);
        setFeedbackOpen(false);
      }, 1200);
    } catch (err) {
      setFeedbackStatus(err.message);
    } finally {
      setFeedbackLoading(false);
    }
  }

  return (
    <>
      <Head>
        <title>NextOffer - Fresh India-eligible jobs worth applying to</title>
        <meta
          name="description"
          content="NextOffer tracks verified company career pages, removes stale and fake-remote roles, and sends a short India-eligible job shortlist."
        />
      </Head>

      <header className="site-header">
        <a className="logo" href="#top" aria-label="NextOffer home">
          <img src="/nextoffer-icon.svg" alt="" />
          <span>NextOffer</span>
        </a>
        <nav aria-label="Primary navigation">
          <a href="#preview">View Jobs</a>
          <a href="#why">Why It Works</a>
          <a href="#faq">FAQ</a>
          <a className="nav-button" href="#signup">
            Start Free
          </a>
        </nav>
      </header>

      <main id="top">
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow">Fresh direct-company jobs for India</div>
            <h1>Do not apply to noise. Apply to jobs still worth it.</h1>
            <p className="hero-sub">
              NextOffer tracks verified company career pages, removes stale
              roles, fake-remote traps, and wrong-location jobs, then sends a
              short India-eligible shortlist for Engineering, AI, Sales, and
              Marketing.
            </p>
            <div className="hero-actions">
              <button type="button" onClick={scrollToPreview}>
                Check My Preview
              </button>
              <a href="#signup">Start Free</a>
            </div>
            <div className="proof-row" aria-label="NextOffer proof points">
              <span>Verified company sources</span>
              <span>Direct ATS apply links</span>
              <span>India eligibility checked</span>
              <span>No stale job-board noise</span>
            </div>
          </div>

          <div className="product-shot" aria-label="NextOffer preview">
            <div className="shot-header">
              <span>Today&apos;s trusted shortlist</span>
              <strong>Apply signal</strong>
            </div>
            <div className="job-row featured">
              <div>
                <span className="tag">Apply Today</span>
                <h2>Backend Engineer</h2>
                <p>Direct ATS - India eligible - fresh role</p>
              </div>
              <strong>91</strong>
            </div>
            <div className="job-row">
              <div>
                <span className="tag">Good Backup</span>
                <h2>Full Stack Engineer</h2>
                <p>Verified company - role and stack overlap</p>
              </div>
              <strong>88</strong>
            </div>
            <div className="job-row">
              <div>
                <span className="tag danger">Rejected</span>
                <h2>Location trap removed</h2>
                <p>US-only, foreign-only, and stale roles stay out</p>
              </div>
              <strong>0</strong>
            </div>
            <div className="shot-footer">
              <span>Only fresh, India-valid, direct-source jobs reach the shortlist</span>
            </div>
          </div>
        </section>

        <section className="source-strip" aria-label="Sources">
          <strong>
            Built for trust first: direct company sources, clear India fit, and freshness before volume.
          </strong>
          <span>Verified sources</span>
          <span>Greenhouse</span>
          <span>Ashby</span>
          <span>Lever</span>
          <span>Workday</span>
          <span>Company career pages</span>
        </section>

        <section className="compare" id="why">
          <div className="section-heading">
            <p>Why this is different</p>
            <h2>Not another job board. A daily decision layer.</h2>
          </div>
          <div className="compare-grid">
            <div className="compare-col muted">
              <h3>Job boards</h3>
              <ul>
                <li>Hundreds of applicants within hours.</li>
                <li>Reposted and stale jobs waste time.</li>
                <li>Remote roles often hide location restrictions.</li>
                <li>You still decide which roles are actually worth applying.</li>
              </ul>
            </div>
            <div className="compare-col strong">
              <h3>NextOffer</h3>
              <ul>
                <li>Finds roles posted directly by companies.</li>
                <li>Ranks by freshness, source quality, and fit.</li>
                <li>Removes impossible locations before scoring.</li>
                <li>Sends only a small shortlist with clear apply priority.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="preview" id="preview">
          <div className="section-heading">
            <p>Free preview</p>
            <h2>Check your role before signing up.</h2>
            <span>
              Pick a role and add your stack if you want ranking help.
              NextOffer shows fresh India-eligible roles from trusted sources first.
            </span>
          </div>

          <div className="preview-panel">
            <div className="preview-form">
              <select
                aria-label="Preview role"
                value={pRole}
                onChange={(event) => {
                  setPRole(event.target.value);
                  setPError("");
                }}
              >
                <option value="">Select your role...</option>
                {ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>

              <input
                aria-label="Preview keywords"
                type="text"
                value={pKeywords}
                onChange={(event) => setPKeywords(event.target.value)}
                placeholder="nodejs, typescript, react, aws"
                maxLength={200}
                onKeyDown={(event) => {
                  if (event.key === "Enter") handlePreview();
                }}
              />

              <select
                aria-label="Preview location"
                value={pLocation}
                onChange={(event) => {
                  setPLocation(event.target.value);
                  setPError("");
                }}
              >
                <option value="India / Remote">India / Remote</option>
              </select>

              <select
                aria-label="Preview experience"
                value={pExperience}
                onChange={(event) => {
                  setPExperience(event.target.value);
                  setPError("");
                }}
              >
                {EXPERIENCE_OPTIONS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>

              <button type="button" onClick={handlePreview} disabled={pLoading}>
                {pLoading ? "Finding..." : "View Jobs"}
              </button>
            </div>

            {pLoading ? <p className="preview-loading">{scanLine}</p> : null}
            {pError ? <p className="preview-error">{pError}</p> : null}

            {pDone && pStats ? (
              <div className="preview-stats">
                <span>{pStats.cacheTotal.toLocaleString()} jobs in cache</span>
                <span>{pStats.scanned.toLocaleString()} checked from last 4 days</span>
                <span>{pStats.matched} profile-fit opportunities</span>
                <span>{pStats.displayed} shown in preview</span>
              </div>
            ) : null}

            {pDone && pStats?.breakdown ? (
              <div className="preview-breakdown">
                <span>Location {pStats.breakdown.location || 0}</span>
                <span>Freshness {pStats.breakdown.freshness || 0}</span>
                <span>Level {pStats.breakdown.level || 0}</span>
                <span>Role {pStats.breakdown.role || 0}</span>
                <span>India verified {pStats.breakdown.indiaVerified || 0}</span>
                <span>No-restriction remote {pStats.breakdown.noRestrictionRemote || 0}</span>
                <span>India possible {pStats.breakdown.indiaPossible || 0}</span>
                <span>Low signal {pStats.breakdown.lowScore || 0}</span>
              </div>
            ) : null}

            {pDone && pJobs.length === 0 ? (
              <p className="preview-empty">
                No strong roles passed your filters. Try a broader role.
              </p>
            ) : null}
          </div>

          {pJobs.length > 0 ? (
            <div className="preview-results">
              {pJobs.map((job, index) => {
                const posted = job.freshnessLabel
                  ? {
                      text: job.freshnessLabel,
                      fresh: ["hot", "fresh", "newly_discovered"].includes(
                        job.freshnessBucket,
                      ),
                    }
                  : postedLabel(job.posted);

                return (
                  <article className="preview-job" key={`${job.url}-${index}`}>
                    <div className="preview-job-top">
                      <div className="preview-tags">
                        {posted ? (
                          <span className={posted.fresh ? "fresh tag" : "tag"}>
                            {posted.text}
                          </span>
                        ) : null}
                        <span className="tag">{job.source}</span>
                      </div>
                      <span className="score">
                        {job.tier || "Fit"} {job.score}
                      </span>
                    </div>

                    <h3>{job.title}</h3>
                    <p className="company">
                      {job.company || "Company not listed"} -{" "}
                      {job.location || "Remote"}
                    </p>

                    {job.salary ? <p className="salary">{job.salary}</p> : null}

                    {job.badges?.length ? (
                      <div className="trust-badges">
                        {job.badges.map((badge) => (
                          <span
                            key={`${job.url}-${badge.type}-${badge.label}`}
                            className={`trust-badge ${badge.level || ""}`}
                            title={badge.detail || badge.label}
                          >
                            {badge.label}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    {job.matched ? (
                      <p className="why">Why: {job.matched}</p>
                    ) : null}

                    <a href={job.url} target="_blank" rel="noreferrer">
                      Apply directly
                    </a>
                  </article>
                );
              })}

              <div className="preview-cta">
                <div>
                  <h3>Want this every morning?</h3>
                  <p>Set your profile once. Telegram gets the shortlist.</p>
                </div>
                <button type="button" onClick={scrollToSignup}>
                  Start daily alerts
                </button>
              </div>
            </div>
          ) : null}
        </section>

        <section className="steps">
          <div className="section-heading">
            <p>How it works</p>
            <h2>Set your target once. Get the shortlist daily.</h2>
          </div>
          <div className="step-grid">
            <article>
              <span>01</span>
              <h3>Set your target</h3>
              <p>Choose your role and optional stack preferences.</p>
            </article>
            <article>
              <span>02</span>
              <h3>Watch direct sources</h3>
              <p>NextOffer checks company career pages, ATS boards, and trusted sources.</p>
            </article>
            <article>
              <span>03</span>
              <h3>Remove bad fits</h3>
              <p>Stale, duplicate, and impossible-location roles are filtered out.</p>
            </article>
            <article>
              <span>04</span>
              <h3>Send the shortlist</h3>
              <p>You get the best opportunities in Telegram.</p>
            </article>
          </div>
        </section>

        <section className="founder" id="founder">
          <div className="founder-inner">
            <div className="founder-card">
              <div className="founder-avatar" aria-label="Sangamesh profile">
                S
              </div>

              <div className="founder-content">
                <p className="section-kicker">Built by San in Bengaluru</p>
                <div className="founder-name">Sangamesh (San)</div>
                <div className="founder-meta">
                  <span>Backend Engineer</span>
                  <span>Bengaluru, India</span>
                </div>

                <div className="founder-links" aria-label="Founder links">
                  <a
                    href="https://x.com/SanguLingshetty"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    X @SanguLingshetty
                  </a>
                  <a
                    href="https://linkedin.com/in/sangamesh-lingshetty-5a6647279"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    LinkedIn
                  </a>
                  <a
                    href="https://sangamesh.vercel.app"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Portfolio
                  </a>
                </div>

                <blockquote className="founder-story">
                  "Applied to 50+ jobs on LinkedIn. Got 2 replies. Both
                  rejections. So I built this instead."
                </blockquote>

                <p className="founder-note">
                  Backend engineer working with Node.js, AWS, and LLM APIs.
                  Also building DeepLock and GetQuest. NextOffer is the tool I
                  needed and could not find.
                </p>
              </div>
            </div>

            <div className="founder-stats" aria-label="Founder proof points">
              <div>
                <strong>1,610</strong>
                <span>LinkedIn followers</span>
              </div>
              <div>
                <strong>9,500+</strong>
                <span>jobs scanned daily</span>
              </div>
              <div>
                <strong>287</strong>
                <span>companies monitored</span>
              </div>
            </div>
          </div>
        </section>

        <section className="faq" id="faq">
          <div className="section-heading">
            <p>FAQ</p>
            <h2>Simple answers before you try it.</h2>
          </div>
          <div className="faq-list">
            <details>
              <summary>What roles do you support?</summary>
              <p>
                Software, backend, full stack, frontend, AI/ML, data, DevOps,
                SRE, cloud, platform, mobile, QA/SDET, security, sales, business
                development, marketing, and growth roles.
              </p>
            </details>
            <details>
              <summary>Do you scrape LinkedIn or Indeed?</summary>
              <p>
                No. The agent focuses on company career pages, ATS boards, and
                trusted job sources with direct apply links.
              </p>
            </details>
            <details>
              <summary>Why Telegram?</summary>
              <p>
                The product is meant to be a daily job-search habit, not another
                dashboard you have to remember.
              </p>
            </details>
          </div>
        </section>

        <section className="signup" id="signup">
          <div className="section-heading">
            <p>Start free</p>
            <h2>Wake up to your shortlist.</h2>
            <span>No credit card. Activate with Telegram after signup.</span>
          </div>

          <form className="signup-form" onSubmit={handleSubmit}>
            <label>
              Your name
              <input
                name="name"
                value={form.name}
                onChange={updateField}
                placeholder="Sangamesh"
                required
              />
            </label>

            <label>
              Email
              <input
                name="email"
                type="email"
                value={form.email}
                onChange={updateField}
                placeholder="you@email.com"
                required
              />
            </label>

            <label>
              Primary job role
              <select
                name="job_role"
                value={form.job_role}
                onChange={updateField}
                required
              >
                <option value="" disabled>
                  Select your role
                </option>
                {ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Experience level
              <select
                name="experience_level"
                value={form.experience_level}
                onChange={updateField}
                required
              >
                {EXPERIENCE_OPTIONS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Tech keywords
              <input
                name="keywords"
                value={form.keywords}
                onChange={updateField}
                placeholder="optional: nodejs, typescript, react, aws"
              />
            </label>

            <label>
              Remote India lane
              <select
                name="location"
                value={form.location}
                onChange={updateField}
                required
              >
                <option value="India / Remote">India / Remote</option>
              </select>
            </label>

            <button type="submit" disabled={loading}>
              {loading ? "Saving..." : "Start my job agent"}
            </button>

            {error ? <p className="form-error">{error}</p> : null}

            {telegramUrl ? (
              <div className="telegram-success">
                <p>Your profile is saved. Activate Telegram to receive jobs.</p>
                <div className="telegram-actions">
                  <a href={telegramAppUrl || telegramUrl}>Open Telegram</a>
                  <button type="button" onClick={copyStartCommand}>
                    Copy command
                  </button>
                </div>
                {startCommand ? (
                  <code>{startCommand}</code>
                ) : null}
                {copyStatus ? <span>{copyStatus}</span> : null}
              </div>
            ) : null}

            {activationStatus === "active" ? (
              <div className="telegram-success active">
                <p>Telegram is active. Your daily shortlist is ready.</p>
              </div>
            ) : null}
          </form>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-brand">
          <a className="footer-logo" href="#top" aria-label="NextOffer home">
            <img src="/nextoffer-icon.svg" alt="" />
            <strong>NextOffer</strong>
          </a>
          <p>Fresh India-eligible jobs worth applying to today.</p>
        </div>

        <div className="footer-links" aria-label="Footer links">
          <a href="#preview">Preview Jobs</a>
          <a href="#signup">Start Free</a>
          <a href="mailto:hello@nextoffer.dev">Contact</a>
          <a href="/privacy">Privacy Policy</a>
          <a href="/terms">Terms of Service</a>
          <a href="https://x.com/SanguLingshetty" target="_blank" rel="noopener noreferrer">
            X
          </a>
          <a
            href="https://linkedin.com/in/sangamesh-lingshetty-5a6647279"
            target="_blank"
            rel="noopener noreferrer"
          >
            LinkedIn
          </a>
          <a href="https://sangamesh.vercel.app" target="_blank" rel="noopener noreferrer">
            Portfolio
          </a>
          <a href="#top">Back to top</a>
        </div>

        <div className="footer-bottom">
          <span>© 2026 NextOffer</span>
          <p>
            We use lightweight product analytics and feedback to understand what
            is useful, fix confusing flows, and improve matching quality. See the
            privacy policy for details.
          </p>
        </div>
      </footer>

      {!feedbackDone ? (
        <aside className={feedbackOpen ? "feedback-widget open" : "feedback-widget"}>
          {feedbackOpen ? (
            <form className="feedback-panel" onSubmit={submitFeedback}>
              <div className="feedback-head">
                <div>
                  <strong>How did this feel?</strong>
                  <span>One quick note helps tune NextOffer.</span>
                </div>
                <button type="button" aria-label="Close feedback" onClick={closeFeedback}>
                  ×
                </button>
              </div>

              <div className="feedback-faces" aria-label="Feedback rating">
                {FEEDBACK_OPTIONS.map((item) => (
                  <button
                    key={item.rating}
                    type="button"
                    className={feedbackRating === item.rating ? "selected" : ""}
                    onClick={() => {
                      setFeedbackRating(item.rating);
                      setFeedbackStatus("");
                    }}
                    aria-label={item.label}
                  >
                    <span>{item.emoji}</span>
                  </button>
                ))}
              </div>

              <textarea
                value={feedbackMessage}
                onChange={(event) => setFeedbackMessage(event.target.value)}
                placeholder="Too senior, wrong stack, useful, missing something..."
                maxLength={1000}
              />

              <div className="feedback-actions">
                <button type="button" onClick={closeFeedback}>
                  Later
                </button>
                <button type="submit" disabled={feedbackLoading}>
                  {feedbackLoading ? "Sending..." : "Send"}
                </button>
              </div>

              {feedbackStatus ? <p>{feedbackStatus}</p> : null}
            </form>
          ) : (
            <button
              className="feedback-tab"
              type="button"
              onClick={() => setFeedbackOpen(true)}
            >
              Feedback
            </button>
          )}
        </aside>
      ) : null}

      <style jsx>{`
        :global(*) {
          box-sizing: border-box;
        }

        :global(html) {
          scroll-behavior: smooth;
        }

        :global(body) {
          margin: 0;
          background: #f5f7f8;
          color: #111417;
          font-family:
            "Segoe UI", Roboto, "Helvetica Neue", Arial, ui-sans-serif,
            system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
          text-rendering: optimizeLegibility;
        }

        a {
          color: inherit;
        }

        button,
        input,
        select {
          font: inherit;
        }

        button {
          border: 0;
          cursor: pointer;
        }

        .site-header {
          position: sticky;
          top: 0;
          z-index: 20;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 24px;
          padding: 14px min(5vw, 56px);
          border-bottom: 1px solid #dfe5e9;
          background: rgba(245, 247, 248, 0.94);
          backdrop-filter: blur(12px);
        }

        .logo {
          display: inline-flex;
          align-items: center;
          gap: 9px;
          color: #111417;
          font-size: 1.15rem;
          font-weight: 900;
          text-decoration: none;
        }

        .logo img {
          width: 32px;
          height: 32px;
          border-radius: 8px;
          box-shadow: 0 8px 18px rgba(15, 87, 74, 0.14);
        }

        nav {
          display: flex;
          align-items: center;
          gap: 18px;
          color: #505b64;
          font-size: 0.92rem;
          font-weight: 800;
        }

        nav a {
          text-decoration: none;
        }

        .nav-button,
        .hero-actions button,
        .preview-form button,
        .preview-cta button,
        .signup-form > button,
        .telegram-actions a,
        .telegram-actions button {
          display: inline-flex;
          min-height: 44px;
          align-items: center;
          justify-content: center;
          padding: 0 18px;
          border-radius: 8px;
          background: #0f6f5c;
          color: #ffffff;
          font-weight: 900;
          text-decoration: none;
          box-shadow: 0 10px 24px rgba(15, 111, 92, 0.18);
        }

        main {
          overflow: hidden;
        }

        .hero,
        .compare,
        .preview,
        .steps,
        .founder,
        .faq,
        .signup {
          width: min(1120px, calc(100% - 32px));
          margin: 0 auto;
        }

        .hero {
          display: grid;
          grid-template-columns: minmax(0, 1.03fr) minmax(380px, 0.86fr);
          gap: clamp(30px, 5vw, 64px);
          align-items: center;
          min-height: calc(88vh - 68px);
          padding: 54px 0 34px;
        }

        .eyebrow,
        .section-heading p,
        .section-kicker {
          margin: 0 0 12px;
          color: #0f6f5c;
          font-size: 0.78rem;
          font-weight: 900;
          text-transform: uppercase;
          letter-spacing: 0;
        }

        h1,
        h2,
        h3,
        p {
          margin-top: 0;
        }

        h1 {
          max-width: 820px;
          margin-bottom: 22px;
          color: #111417;
          font-size: clamp(2.85rem, 6.2vw, 5.5rem);
          line-height: 1.02;
          letter-spacing: 0;
        }

        .hero-sub {
          max-width: 660px;
          color: #3f4a53;
          font-size: clamp(1.05rem, 1.5vw, 1.24rem);
          line-height: 1.65;
        }

        .hero-actions,
        .proof-row,
        .preview-tags,
        .preview-job-top,
        footer {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 12px;
        }

        .hero-actions {
          margin-top: 28px;
        }

        .hero-actions a {
          color: #1e2a32;
          font-weight: 900;
          text-decoration: none;
        }

        .proof-row {
          margin-top: 26px;
        }

        .proof-row span,
        .source-strip span,
        .tag,
        .score {
          display: inline-flex;
          align-items: center;
          min-height: 30px;
          padding: 0 11px;
          border: 1px solid #d9e1e6;
          border-radius: 999px;
          background: #ffffff;
          color: #4c5861;
          font-size: 0.78rem;
          font-weight: 900;
        }

        .product-shot {
          border: 1px solid #d8e0e6;
          border-radius: 8px;
          background: #ffffff;
          box-shadow: 0 24px 64px rgba(31, 42, 51, 0.13);
          overflow: hidden;
        }

        .shot-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 17px 18px;
          border-bottom: 1px solid #202a33;
          background: #14191f;
          color: #ffffff;
        }

        .shot-header span {
          color: #c6d0d8;
          font-size: 0.82rem;
          font-weight: 800;
        }

        .job-row {
          display: flex;
          justify-content: space-between;
          gap: 18px;
          padding: 18px 18px 17px;
          border-bottom: 1px solid #e4e9ee;
          background: #ffffff;
        }

        .job-row:last-child {
          border-bottom: 0;
        }

        .job-row.featured {
          background: #eef8f5;
        }

        .job-row h2 {
          margin: 8px 0 4px;
          color: #12171c;
          font-size: 1rem;
        }

        .job-row p {
          margin: 0;
          color: #64717b;
          font-size: 0.88rem;
        }

        .job-row strong {
          color: #0f6f5c;
          font-size: 2rem;
          line-height: 1;
        }

        .tag.danger {
          border-color: #ffd3d0;
          background: #fff5f4;
          color: #a13a33;
        }

        .shot-footer {
          padding: 13px 18px;
          background: #f7f9fa;
          color: #59646d;
          font-size: 0.82rem;
          font-weight: 800;
        }

        .source-strip {
          width: min(1120px, calc(100% - 32px));
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 10px;
          margin: 0 auto;
          padding: 18px 0 66px;
        }

        .source-strip strong {
          flex-basis: 100%;
          margin-bottom: 6px;
          color: #14191f;
          font-size: 1rem;
          text-align: center;
        }

        .section-heading {
          max-width: 760px;
          margin-bottom: 28px;
        }

        .section-heading h2 {
          margin-bottom: 10px;
          color: #111417;
          font-size: clamp(2rem, 4vw, 3.25rem);
          line-height: 1.08;
          letter-spacing: 0;
        }

        .section-heading span,
        .section-heading + p {
          color: #626f79;
          line-height: 1.7;
        }

        .compare,
        .preview,
        .steps,
        .founder,
        .faq,
        .signup {
          padding: 74px 0;
        }

        .compare-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
        }

        .compare-col,
        .preview-panel,
        .preview-job,
        .preview-cta,
        .step-grid article,
        .founder-card,
        details,
        .signup-form,
        .telegram-success {
          border: 1px solid #dfe7ef;
          border-radius: 8px;
          background: #ffffff;
        }

        .compare-col {
          padding: 28px;
        }

        .compare-col.strong {
          border-color: #b8ddd4;
          background: #eff8f5;
        }

        .compare-col h3 {
          margin-bottom: 16px;
        }

        ul {
          display: grid;
          gap: 12px;
          margin: 0;
          padding-left: 20px;
          color: #4e5b64;
          line-height: 1.6;
        }

        .preview-panel {
          padding: 18px;
          background: #f8fafb;
        }

        .preview-form {
          display: grid;
          grid-template-columns: 1fr 1.2fr 1fr 1fr auto;
          gap: 10px;
        }

        input,
        select {
          width: 100%;
          min-height: 46px;
          padding: 0 12px;
          border: 1px solid #ccd7de;
          border-radius: 8px;
          outline: none;
          background: #ffffff;
          color: #111417;
        }

        input:focus,
        select:focus {
          border-color: #0f6f5c;
          box-shadow: 0 0 0 3px rgba(15, 111, 92, 0.12);
        }

        .preview-form button:disabled,
        .signup-form > button:disabled {
          cursor: wait;
          opacity: 0.68;
        }

        .preview-loading,
        .preview-error,
        .preview-empty {
          margin: 14px 0 0;
          font-weight: 800;
        }

        .preview-error,
        .form-error {
          color: #bb2b2b;
        }

        .preview-stats {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 10px;
          margin-top: 16px;
        }

        .preview-stats span {
          padding: 14px;
          border-radius: 8px;
          background: #ffffff;
          color: #52616b;
          font-weight: 900;
          text-align: center;
        }

        .preview-breakdown {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 10px;
        }

        .preview-breakdown span {
          display: inline-flex;
          min-height: 28px;
          align-items: center;
          padding: 0 9px;
          border-radius: 999px;
          background: #eef3f6;
          color: #5f6d77;
          font-size: 0.76rem;
          font-weight: 900;
        }

        .preview-results {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
          margin-top: 18px;
        }

        .preview-job {
          padding: 18px;
        }

        .preview-job-top {
          justify-content: space-between;
          margin-bottom: 12px;
        }

        .tag.fresh,
        .score {
          border-color: #b8ddd4;
          background: #eff8f5;
          color: #0f6f5c;
        }

        .preview-job h3 {
          margin-bottom: 6px;
          font-size: 1.08rem;
          line-height: 1.35;
        }

        .company,
        .salary,
        .why,
        .preview-cta p,
        details p,
        footer span {
          color: #626f79;
          line-height: 1.6;
        }

        .why {
          white-space: pre-line;
        }

        .preview-job a {
          display: inline-flex;
          margin-top: 12px;
          color: #0f6f5c;
          font-weight: 900;
          text-decoration: none;
        }

        .trust-badges {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin: 12px 0 2px;
        }

        .trust-badge {
          display: inline-flex;
          min-height: 28px;
          align-items: center;
          padding: 0 9px;
          border: 1px solid #dce4ea;
          border-radius: 999px;
          background: #f8fafb;
          color: #53616b;
          font-size: 0.74rem;
          font-weight: 900;
        }

        .trust-badge.verified {
          border-color: #b8ddd4;
          background: #eff8f5;
          color: #0f6f5c;
        }

        .trust-badge.possible,
        .trust-badge.stretch {
          border-color: #f2d69a;
          background: #fff9e8;
          color: #8a5d00;
        }

        .trust-badge.open {
          border-color: #cbd8ff;
          background: #f2f5ff;
          color: #3151a3;
        }

        .preview-cta {
          grid-column: 1 / -1;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 18px;
          padding: 22px;
          background: #14191f;
          color: #ffffff;
        }

        .preview-cta h3 {
          margin-bottom: 4px;
        }

        .preview-cta p {
          margin-bottom: 0;
          color: #c7d1dc;
        }

        .step-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 16px;
        }

        .step-grid article {
          padding: 22px;
        }

        .step-grid span {
          color: #0f6f5c;
          font-weight: 900;
        }

        .step-grid h3 {
          margin: 12px 0 8px;
        }

        .step-grid p {
          margin-bottom: 0;
          color: #626f79;
          line-height: 1.6;
        }

        .founder-inner {
          width: min(720px, 100%);
          margin: 0 auto;
        }

        .founder-card {
          display: flex;
          gap: 20px;
          align-items: flex-start;
          padding: 28px;
          background: #ffffff;
        }

        .founder-avatar {
          display: grid;
          width: 62px;
          height: 62px;
          flex: 0 0 62px;
          place-items: center;
          border: 1px solid #b8ddd4;
          border-radius: 50%;
          background: #eff8f5;
          color: #0f6f5c;
          font-size: 1.35rem;
          font-weight: 900;
        }

        .founder-content {
          min-width: 0;
        }

        .founder-card .section-kicker {
          margin-bottom: 10px;
          color: #0f6f5c;
        }

        .founder-name {
          margin-bottom: 4px;
          color: #111417;
          font-size: 1.15rem;
          font-weight: 900;
        }

        .founder-meta,
        .founder-links {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
        }

        .founder-meta {
          gap: 8px;
          margin-bottom: 14px;
          color: #626f79;
          font-size: 0.9rem;
          font-weight: 800;
        }

        .founder-meta span + span::before {
          content: "";
          display: inline-block;
          width: 4px;
          height: 4px;
          margin: 0 8px 2px 0;
          border-radius: 50%;
          background: #b8c4d0;
        }

        .founder-links {
          gap: 8px;
          margin-bottom: 16px;
        }

        .founder-links a {
          display: inline-flex;
          min-height: 32px;
          align-items: center;
          justify-content: center;
          padding: 0 10px;
          border: 1px solid #dfe5e9;
          border-radius: 8px;
          background: #f8fafb;
          color: #273849;
          font-size: 0.78rem;
          font-weight: 900;
          text-decoration: none;
        }

        .founder-links a:hover {
          border-color: #b8ddd4;
          color: #0f6f5c;
        }

        .founder-story {
          margin: 0 0 14px;
          padding: 14px 16px;
          border-left: 3px solid #0f6f5c;
          border-radius: 8px;
          background: #f1f8f5;
          color: #142016;
          font-size: 0.98rem;
          font-style: italic;
          font-weight: 800;
          line-height: 1.65;
        }

        .founder-note {
          margin: 0;
          color: #626f79;
          font-size: 0.9rem;
          line-height: 1.65;
        }

        .founder-stats {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 12px;
          margin-top: 14px;
        }

        .founder-stats div {
          display: grid;
          gap: 4px;
          padding: 14px 16px;
          border: 1px solid #dfe5e9;
          border-radius: 8px;
          background: #ffffff;
          text-align: center;
        }

        .founder-stats strong {
          color: #111417;
          font-size: 1.25rem;
          line-height: 1.1;
        }

        .founder-stats span {
          color: #626f79;
          font-size: 0.78rem;
          font-weight: 800;
        }

        .faq-list {
          display: grid;
          gap: 12px;
        }

        details {
          padding: 18px 20px;
        }

        summary {
          cursor: pointer;
          font-weight: 900;
        }

        details p {
          margin: 12px 0 0;
        }

        .signup {
          max-width: 720px;
        }

        .signup-form {
          display: grid;
          gap: 16px;
          padding: 24px;
          background: #f8fafb;
        }

        .signup-form label {
          display: grid;
          gap: 8px;
          color: #405060;
          font-size: 0.9rem;
          font-weight: 900;
        }

        .signup-form > button {
          width: 100%;
        }

        .telegram-success {
          display: grid;
          gap: 12px;
          padding: 16px;
          border-color: #b8ddd4;
          background: #f1f8f5;
        }

        .telegram-success p {
          margin: 0;
          color: #1e5f45;
          font-weight: 900;
        }

        .telegram-actions {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }

        .telegram-actions button {
          border: 0;
        }

        code {
          display: block;
          padding: 10px;
          border-radius: 8px;
          background: #ffffff;
          color: #111417;
          overflow-wrap: anywhere;
        }

        .site-footer {
          justify-content: center;
          padding: 34px min(5vw, 56px);
          border-top: 1px solid #e8edf2;
          color: #111417;
        }

        .site-footer {
          display: grid;
          gap: 22px;
          background: #f8fafb;
        }

        .footer-brand,
        .footer-bottom {
          width: min(1120px, 100%);
          margin: 0 auto;
        }

        .footer-logo {
          display: inline-flex;
          align-items: center;
          gap: 9px;
          color: #111417;
          text-decoration: none;
        }

        .footer-logo img {
          width: 30px;
          height: 30px;
          border-radius: 8px;
        }

        .footer-brand p,
        .footer-bottom p {
          max-width: 760px;
          margin: 10px 0 0;
          color: #626f79;
          line-height: 1.6;
        }

        .footer-links {
          width: min(1120px, 100%);
          display: flex;
          flex-wrap: wrap;
          gap: 10px 16px;
          margin: 0 auto;
        }

        .footer-links a,
        .site-footer a {
          color: #0f6f5c;
          font-weight: 900;
          text-decoration: none;
        }

        .footer-bottom {
          display: grid;
          gap: 6px;
          padding-top: 18px;
          border-top: 1px solid #e1e8ef;
        }

        .footer-bottom span {
          color: #111417;
          font-weight: 900;
        }

        .feedback-widget {
          position: fixed;
          right: 18px;
          bottom: 18px;
          z-index: 30;
        }

        .feedback-tab {
          min-height: 42px;
          padding: 0 14px;
          border: 1px solid #cdd9e4;
          border-radius: 999px;
          background: #14191f;
          color: #ffffff;
          box-shadow: 0 14px 34px rgba(18, 28, 38, 0.18);
          font-size: 0.85rem;
          font-weight: 900;
        }

        .feedback-panel {
          width: min(330px, calc(100vw - 32px));
          display: grid;
          gap: 12px;
          padding: 14px;
          border: 1px solid #dce6ef;
          border-radius: 8px;
          background: #ffffff;
          box-shadow: 0 22px 58px rgba(18, 28, 38, 0.22);
        }

        .feedback-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
        }

        .feedback-head div {
          display: grid;
          gap: 4px;
        }

        .feedback-head strong {
          color: #111417;
          font-size: 0.96rem;
        }

        .feedback-head span,
        .feedback-panel p {
          margin: 0;
          color: #647383;
          font-size: 0.82rem;
          line-height: 1.45;
        }

        .feedback-head button {
          width: 30px;
          min-height: 30px;
          border-radius: 50%;
          background: #f3f6f9;
          color: #536273;
          font-size: 1.2rem;
          line-height: 1;
        }

        .feedback-faces {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
        }

        .feedback-faces button {
          min-height: 44px;
          border: 1px solid #dce4ea;
          border-radius: 8px;
          background: #f8fafb;
          color: #111417;
        }

        .feedback-faces button.selected {
          border-color: #0f6f5c;
          background: #eff8f5;
          box-shadow: 0 0 0 3px rgba(15, 111, 92, 0.12);
        }

        .feedback-faces span {
          font-size: 1.28rem;
        }

        textarea {
          width: 100%;
          min-height: 82px;
          resize: vertical;
          padding: 10px 11px;
          border: 1px solid #ccd7de;
          border-radius: 8px;
          outline: none;
          color: #111417;
          font: inherit;
          line-height: 1.45;
        }

        textarea:focus {
          border-color: #0f6f5c;
          box-shadow: 0 0 0 3px rgba(15, 111, 92, 0.12);
        }

        .feedback-actions {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
        }

        .feedback-actions button {
          min-height: 40px;
          border-radius: 8px;
          font-weight: 900;
        }

        .feedback-actions button:first-child {
          border: 1px solid #dce6ef;
          background: #ffffff;
          color: #51606f;
        }

        .feedback-actions button:last-child {
          background: #0f6f5c;
          color: #ffffff;
        }

        .feedback-actions button:disabled {
          cursor: wait;
          opacity: 0.7;
        }

        @media (max-width: 900px) {
          .hero,
          .compare-grid,
          .preview-form,
          .preview-results,
          .step-grid,
          .founder-card {
            grid-template-columns: 1fr;
          }

          .hero {
            min-height: auto;
            padding-top: 46px;
          }

          .preview-cta {
            align-items: stretch;
            flex-direction: column;
          }

          .founder-card {
            flex-direction: column;
          }

          .founder-stats {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 680px) {
          .site-header {
            align-items: flex-start;
            flex-direction: column;
          }

          nav {
            width: 100%;
            overflow-x: auto;
            padding-bottom: 2px;
          }

          h1 {
            font-size: 3.3rem;
          }

          .preview-stats,
          .telegram-actions {
            grid-template-columns: 1fr;
          }

          .feedback-widget {
            right: 12px;
            bottom: 12px;
          }
        }
      `}</style>
    </>
  );
}
