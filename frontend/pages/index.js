import { useEffect, useState } from "react";

const initialForm = {
  name: "",
  email: "",
  job_role: "",
  keywords: "",
  location: "Remote worldwide",
};

export default function Home() {
  const [pRole, setPRole] = useState("");
  const [pKeywords, setPKeywords] = useState("");
  const [pLocation, setPLocation] = useState("India / Remote");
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
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!pLoading) {
      setScanLine("");
      return undefined;
    }

    const lines = [
      "Preparing your job shortlist...",
      "Reviewing fresh opportunities...",
      "Scoring matches for your stack...",
      "Sorting by freshness...",
      "Almost ready...",
    ];
    let index = 0;

    setScanLine(lines[0]);
    const intervalId = window.setInterval(() => {
      index = (index + 1) % lines.length;
      setScanLine(lines[index]);
    }, 1500);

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
        scanned: data.totalScanned || 0,
        rejected: data.totalRejected || 0,
        matched: data.totalMatched || 0,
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

    if (hours < 1) return { text: "Just posted", fresh: true };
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

  return (
    <>
      <nav>
        <a className="logo" href="#top" aria-label="NextOffer home">
          Next<span>Offer</span>
        </a>
        <a href="#preview" className="nav-cta">
          Get my jobs
        </a>
      </nav>

      <main id="top">
        <section className="hero">
          <div className="eyebrow">Your personal job agent</div>
          <h1>
            Stop searching
            <br />
            for jobs.
            <br />
            Wake up to
            <br />
            <span className="highlight">jobs worth applying to</span>.
          </h1>
          <p className="hero-sub">
            NextOffer searches while you sleep, filters the noise, and brings
            back a fresh shortlist matched to your stack, role, and location.
          </p>
          <div className="hero-cta-group">
            <button type="button" className="btn-primary" onClick={scrollToPreview}>
              Get my jobs
            </button>
            <a href="#how" className="btn-ghost">
              See how it works
            </a>
          </div>
          <div className="value-strip" aria-label="Product value">
            <span>No endless scrolling</span>
            <span>No stale reposts</span>
            <span>No fake remote traps</span>
          </div>
          <div className="hero-stats">
            <div className="stat">
              <div className="stat-num">Daily</div>
              <div className="stat-label">Search handled for you</div>
            </div>
            <div className="stat">
              <div className="stat-num">15</div>
              <div className="stat-label">Best preview matches</div>
            </div>
            <div className="stat">
              <div className="stat-num">0</div>
              <div className="stat-label">Duplicate-job headache</div>
            </div>
            <div className="stat">
              <div className="stat-num">Free</div>
              <div className="stat-label">Start without a card</div>
            </div>
          </div>
        </section>

        <div className="divider" />

        <section className="preview" id="preview">
          <h2>Try your job agent now</h2>
          <p className="preview-sub">
            Pick your role and stack. NextOffer will show a fresh shortlist
            before asking you to create anything.
          </p>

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
                <option value="Backend Engineer">Backend Engineer</option>
                <option value="Full Stack Engineer">Full Stack Engineer</option>
                <option value="Frontend Engineer">Frontend Engineer</option>
                <option value="DevOps Engineer">DevOps Engineer</option>
                <option value="SRE">SRE / Platform Engineer</option>
                <option value="Embedded Engineer">Embedded Engineer</option>
                <option value="Firmware Engineer">Firmware Engineer</option>
                <option value="Hardware Engineer">Hardware Engineer</option>
                <option value="IoT Engineer">IoT Engineer</option>
                <option value="Data Engineer">Data Engineer</option>
                <option value="Mobile Developer">Mobile Developer</option>
                <option value="Software Engineer">Software Engineer</option>
              </select>

              <input
                aria-label="Preview keywords"
                type="text"
                value={pKeywords}
                onChange={(event) => setPKeywords(event.target.value)}
                placeholder="node.js, typescript, api, backend"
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
                <option value="Remote worldwide">Remote worldwide</option>
                <option value="APAC / Asia Remote">APAC / Asia Remote</option>
                <option value="United States / Remote">United States / Remote</option>
                <option value="Europe / Remote">Europe / Remote</option>
              </select>

              <button type="button" onClick={handlePreview} disabled={pLoading}>
                {pLoading ? "Finding..." : "Get my jobs"}
              </button>
            </div>

            {pLoading ? <p className="preview-loading">{scanLine}</p> : null}

            {pError ? <p className="preview-error">{pError}</p> : null}

            {pDone && pStats ? (
              <div className="preview-stats">
                <span>
                  {pStats.scanned.toLocaleString()} fresh roles checked
                </span>
                <span>{pStats.rejected.toLocaleString()} filtered out</span>
                <span>{pStats.matched} worth applying to</span>
              </div>
            ) : null}

            {pDone && pJobs.length === 0 ? (
              <p className="preview-empty">
                No fresh matches passed your role and location filters. Try broader
                keywords or a wider remote region.
              </p>
            ) : null}
          </div>

          {pJobs.length > 0 ? (
            <div className="preview-results">
              {pJobs.map((job, index) => {
                const posted = postedLabel(job.posted);

                return (
                  <article className="preview-job" key={`${job.url}-${index}`}>
                    <div className="preview-job-top">
                      <div className="preview-tags">
                        {posted ? (
                          <span
                            className={`preview-posted ${
                              posted.fresh ? "fresh" : ""
                            }`}
                          >
                            {posted.text}
                          </span>
                        ) : null}
                        <span className="preview-source">{job.source}</span>
                      </div>
                      <span className="preview-score">Score {job.score}</span>
                    </div>

                    <h3>{job.title}</h3>
                    <p className="preview-company">
                      {job.company || "Company not listed"} ·{" "}
                      {job.location || "Remote"}
                    </p>

                    <div className="preview-meta">
                      {job.salary ? <span>{job.salary}</span> : null}
                      <span>{job.source}</span>
                    </div>

                    {job.matched ? (
                      <p className="preview-why">Why matched: {job.matched}</p>
                    ) : null}

                    <a
                      className="preview-apply"
                      href={job.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Apply directly
                    </a>
                  </article>
                );
              })}

              <div className="preview-cta">
                <p>Want to wake up to this shortlist?</p>
                <span>Set it once. Get your best matches every morning.</span>
                <button type="button" onClick={scrollToSignup}>
                  Set up my job agent
                </button>
              </div>
            </div>
          ) : null}
        </section>

        <div className="divider" />

        <section className="pain">
          <div className="section-label">The real problem</div>
          <div className="pain-quote">
            <p>
              "I do not need another job board. I need someone to search,
              filter, remove the junk, and bring me the jobs actually worth
              applying to."
            </p>
            <cite>- Every developer tired of doing the same search again</cite>
          </div>
          <div className="pain-grid">
            <article className="pain-card">
              <div className="pain-icon">01</div>
              <h3>Searching steals your morning</h3>
              <p>
                You open five sites, repeat the same filters, and still wonder
                whether you missed the good roles.
              </p>
            </article>
            <article className="pain-card">
              <div className="pain-icon">02</div>
              <h3>Remote does not always mean remote</h3>
              <p>
                Too many listings say remote, then quietly require a country,
                timezone, or work authorization you do not have.
              </p>
            </article>
            <article className="pain-card">
              <div className="pain-icon">03</div>
              <h3>Most alerts ignore your stack</h3>
              <p>
                Generic alerts send every engineer the same feed instead of
                understanding what you actually want to build with.
              </p>
            </article>
            <article className="pain-card">
              <div className="pain-icon">04</div>
              <h3>Old jobs waste real energy</h3>
              <p>
                Applying to stale, reposted, or duplicate roles burns momentum
                you should spend on strong applications.
              </p>
            </article>
          </div>
        </section>

        <div className="divider" />

        <section className="demo" id="demo">
          <h2>Your morning shortlist</h2>
          <p className="demo-sub">
            A small set of roles that match your stack, with the reason included.
          </p>
          <div className="tg-window">
            <div className="tg-header">
              <div className="tg-avatar">NO</div>
              <div>
                <div className="tg-name">NextOffer Bot</div>
                <div className="tg-status">online</div>
              </div>
            </div>
            <div className="tg-body">
              <div className="tg-msg">
                <div className="job-fresh">Posted 3h ago - you are early</div>
                <div className="job-title">Backend Engineer - Node.js</div>
                <div className="job-meta">Resend - Remote worldwide</div>
                <div className="job-score">Match 94 - Ashby</div>
                $100k - $140k
                <br />
                Why matched: backend, node, api
                <br />
                <a className="apply-link" href="#signup">
                  Apply directly
                </a>
                <div className="tg-actions">
                  <span>Applied</span>
                  <span>Skip</span>
                </div>
                <div className="tg-time">9:01 AM</div>
              </div>
              <div className="tg-msg">
                <div className="job-title">
                  Full Stack Engineer - TypeScript
                </div>
                <div className="job-meta">PostHog - Remote, India OK</div>
                <div className="job-score">Match 88 - Greenhouse</div>
                $90k - $120k
                <br />
                Why matched: full stack, typescript
                <br />
                <a className="apply-link" href="#signup">
                  Apply directly
                </a>
                <div className="tg-actions">
                  <span>Applied</span>
                  <span>Skip</span>
                </div>
                <div className="tg-time">9:01 AM</div>
              </div>
              <div className="tg-summary">
                Today's run complete
                <br />
                Scanned fresh roles
                <br />
                Matched your stack
                <br />
                Sent only jobs you have not seen before
              </div>
            </div>
          </div>
        </section>

        <div className="divider" />

        <section className="vs">
          <h2>A job agent, not another board</h2>
          <div className="vs-grid">
            <div className="vs-col">
              <div className="vs-col-label bad">Crowded boards</div>
              <div className="vs-item">
                <span className="icon x">x</span>
                <p>You search manually whenever you remember.</p>
              </div>
              <div className="vs-item">
                <span className="icon x">x</span>
                <p>You sort through duplicate, stale, and irrelevant roles.</p>
              </div>
              <div className="vs-item">
                <span className="icon x">x</span>
                <p>You still need to check whether each role fits your location.</p>
              </div>
              <div className="vs-item">
                <span className="icon x">x</span>
                <p>You leave the site with more tabs than decisions.</p>
              </div>
            </div>
            <div className="vs-col good">
              <div className="vs-col-label good">NextOffer</div>
              <div className="vs-item">
                <span className="icon check">+</span>
                <p>It searches daily while you are focused elsewhere.</p>
              </div>
              <div className="vs-item">
                <span className="icon check">+</span>
                <p>It filters for your stack, role, and location.</p>
              </div>
              <div className="vs-item">
                <span className="icon check">+</span>
                <p>It removes duplicate noise before the shortlist reaches you.</p>
              </div>
              <div className="vs-item">
                <span className="icon check">+</span>
                <p>It gives you jobs worth applying to, not another feed to browse.</p>
              </div>
            </div>
          </div>
        </section>

        <div className="divider" />

        <section className="how" id="how">
          <h2>Tell it once. Let it search every day.</h2>
          <div className="steps">
            <article className="step">
              <div className="step-num">01</div>
              <div className="step-icon">Tell</div>
              <h3>Describe your target</h3>
              <p>Choose your role, stack, and location once.</p>
            </article>
            <article className="step">
              <div className="step-num">02</div>
              <div className="step-icon">Search</div>
              <h3>The agent searches</h3>
              <p>
                NextOffer checks company career pages and trusted job sources
                every morning.
              </p>
            </article>
            <article className="step">
              <div className="step-num">03</div>
              <div className="step-icon">Filter</div>
              <h3>Noise gets removed</h3>
              <p>
                Duplicate, irrelevant, outdated, and location-restricted jobs
                stay out of your shortlist.
              </p>
            </article>
            <article className="step">
              <div className="step-num">04</div>
              <div className="step-icon">Wake</div>
              <h3>You get the shortlist</h3>
              <p>
                Wake up to a small set of fresh roles with direct apply links.
              </p>
            </article>
          </div>
        </section>

        <div className="divider" />

        <section className="founder">
          <div className="founder-card">
            <div className="founder-top">
              <div className="founder-avatar">S</div>
              <div>
                <div className="founder-name">Sangamesh (San)</div>
                <div className="founder-handle">
                  Backend developer - Bengaluru, India
                </div>
                <div className="founder-links">
                  <a
                    className="founder-link"
                    href="https://x.com/SanguLingshetty"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Twitter/X
                  </a>
                  <a
                    className="founder-link"
                    href="https://sangamesh.vercel.app"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Portfolio
                  </a>
                  <a
                    className="founder-link"
                    href="https://deeplock.tech"
                    target="_blank"
                    rel="noreferrer"
                  >
                    DeepLock
                  </a>
                </div>
              </div>
            </div>
            <div className="founder-story">
              <p>
                I built NextOffer because searching for jobs started to feel
                like a second job.
              </p>
              <p>
                The idea is simple: tell an agent what you want, let it search
                daily, and only look at roles that are actually worth your time.
              </p>
              <p>
                This is for developers who want momentum: fewer tabs, fewer bad
                applications, and a better shot at the jobs that fit.
              </p>
            </div>
          </div>
        </section>

        <div className="divider" />

        <section className="pricing" id="pricing">
          <h2>Start free</h2>
          <p className="pricing-sub">
            Let the agent prove itself before you commit to anything.
          </p>
          <div className="pricing-grid">
            <article className="price-card">
              <div className="price-amount">
                $0<span>/forever</span>
              </div>
              <div className="price-desc">Free while the MVP is learning</div>
              <ul className="price-features">
                <li>Fresh roles reviewed daily</li>
                <li>Shortlist matched to your stack</li>
                <li>Duplicate and irrelevant roles filtered out</li>
                <li>Direct apply links in your daily drop</li>
                <li>No credit card required</li>
              </ul>
              <a href="#signup" className="price-btn ghost">
                Set up my agent
              </a>
            </article>
            <article className="price-card featured">
              <div className="price-badge">Coming soon</div>
              <div className="price-amount">
                Pro<span>/later</span>
              </div>
              <div className="price-desc">Not available yet</div>
              <ul className="price-features">
                <li>Custom scoring controls</li>
                <li>Saved jobs and application tracking</li>
                <li>Weekly summary report</li>
                <li>More personalization after MVP feedback</li>
              </ul>
              <span className="price-btn primary disabled">Coming soon</span>
            </article>
          </div>
        </section>

        <div className="divider" />

        <section className="signup" id="signup">
          <h2>Wake up to your shortlist</h2>
          <p className="signup-sub">
            Fill this once. NextOffer will search every morning and send only
            your strongest matches.
          </p>

          <div className="form-card">
            <div className="tg-help">
              <strong>No chat ID needed.</strong>
              <br />
              After the form is saved, click the Telegram button. The bot will
              activate your account automatically using your private signup
              token.
            </div>

            <form onSubmit={handleSubmit}>
              <div className="form-field">
                <label htmlFor="name">Your name</label>
                <input
                  id="name"
                  name="name"
                  type="text"
                  placeholder="Sangamesh"
                  value={form.name}
                  onChange={updateField}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="email">Email</label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="san@email.com"
                  value={form.email}
                  onChange={updateField}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="job_role">Primary job role</label>
                <select
                  id="job_role"
                  name="job_role"
                  value={form.job_role}
                  onChange={updateField}
                  required
                >
                  <option value="" disabled>
                    Select your role
                  </option>
                  <option value="Backend Engineer">Backend Engineer</option>
                  <option value="Full Stack Engineer">Full Stack Engineer</option>
                  <option value="Frontend Engineer">Frontend Engineer</option>
                  <option value="DevOps / SRE">DevOps / SRE</option>
                  <option value="Data Engineer">Data Engineer</option>
                  <option value="Mobile Developer">Mobile Developer</option>
                  <option value="Software Engineer">Software Engineer</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="keywords">Your tech keywords</label>
                <input
                  id="keywords"
                  name="keywords"
                  type="text"
                  placeholder="node.js, typescript, backend, api"
                  value={form.keywords}
                  onChange={updateField}
                  required
                />
                <div className="form-hint">
                  Comma separated. Jobs are filtered against these words.
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="location">Preferred location</label>
                <select
                  id="location"
                  name="location"
                  value={form.location}
                  onChange={updateField}
                  required
                >
                  <option value="Remote worldwide">Remote worldwide</option>
                  <option value="India / Remote">India / Remote</option>
                  <option value="Asia / APAC">Asia / APAC</option>
                  <option value="US / Canada">US / Canada</option>
                  <option value="Europe">Europe</option>
                  <option value="Anywhere">Anywhere</option>
                </select>
              </div>

              <button type="submit" className="form-submit" disabled={loading}>
                {loading ? "Setting you up..." : "Start my job agent"}
              </button>

              {error ? <div className="form-error">{error}</div> : null}

              {telegramUrl || activationStatus === "active" ? (
                <div
                  className={`telegram-success ${
                    activationStatus === "active" ? "active" : ""
                  }`}
                >
                  {activationStatus === "active" ? (
                    <>
                      <p>Telegram is connected.</p>
                      <div className="telegram-next">
                        Your job agent is active. Your strongest matches will
                        arrive every morning.
                      </div>
                    </>
                  ) : (
                    <>
                      <p>Your account is saved. Connect Telegram to activate alerts.</p>
                      <div className="telegram-actions">
                        <a href={telegramAppUrl} className="telegram-primary">
                          Open Telegram app
                        </a>
                        <a
                          href={telegramUrl}
                          className="telegram-secondary"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open in browser
                        </a>
                      </div>
                      {startCommand ? (
                        <div className="manual-command">
                          <div>
                            <span>Manual activation</span>
                            <code>{startCommand}</code>
                          </div>
                          <button type="button" onClick={copyStartCommand}>
                            {copyStatus || "Copy"}
                          </button>
                        </div>
                      ) : null}
                      <div className="telegram-next">
                        If Telegram shows only Start or Join on laptop, paste
                        the manual command into the bot chat.
                      </div>
                    </>
                  )}
                </div>
              ) : null}

              <div className="form-note">Free to start. No spam. Stop anytime.</div>
            </form>
          </div>
        </section>
      </main>

      <footer>
        <p>
          Built by{" "}
          <a
            href="https://x.com/SanguLingshetty"
            target="_blank"
            rel="noreferrer"
          >
            San
          </a>{" "}
          in Bengaluru
        </p>
        <p>NextOffer - your personal job agent while you sleep.</p>
      </footer>

      <style jsx>{`
        :global(*) {
          box-sizing: border-box;
        }

        :global(html) {
          scroll-behavior: smooth;
        }

        :global(body) {
          margin: 0;
          background: #0a0a0a;
          color: #ffffff;
          font-family:
            "Trebuchet MS", "Segoe UI", Arial, ui-sans-serif, system-ui,
            sans-serif;
          font-size: 16px;
          line-height: 1.6;
          -webkit-font-smoothing: antialiased;
        }

        nav {
          position: sticky;
          top: 0;
          z-index: 100;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 1.2rem 2rem;
          border-bottom: 1px solid #1e1e1e;
          background: rgba(10, 10, 10, 0.92);
          backdrop-filter: blur(12px);
        }

        .logo {
          color: #ffffff;
          font-size: 1.2rem;
          font-weight: 900;
          letter-spacing: 0;
          text-decoration: none;
        }

        .logo span,
        .highlight {
          color: #00c47d;
        }

        .nav-cta,
        .btn-primary,
        .form-submit,
        .price-btn.primary,
        .telegram-primary,
        .manual-command button {
          border: 0;
          border-radius: 8px;
          background: #00c47d;
          color: #0a0a0a;
          font: inherit;
          font-weight: 800;
          text-decoration: none;
          cursor: pointer;
          transition: opacity 0.2s ease;
        }

        .nav-cta {
          padding: 0.5rem 1.2rem;
          font-size: 0.85rem;
        }

        .nav-cta:hover,
        .btn-primary:hover,
        .form-submit:hover,
        .price-btn:hover,
        .telegram-primary:hover,
        .telegram-secondary:hover,
        .manual-command button:hover {
          opacity: 0.85;
        }

        .hero {
          max-width: 860px;
          margin: 0 auto;
          padding: 6rem 2rem 4rem;
          text-align: center;
        }

        .eyebrow {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 2rem;
          padding: 0.4rem 1rem;
          border: 1px solid rgba(0, 196, 125, 0.28);
          border-radius: 100px;
          background: rgba(0, 196, 125, 0.13);
          color: #00c47d;
          font-size: 0.78rem;
          font-weight: 700;
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }

        .eyebrow::before {
          content: "";
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #00c47d;
          animation: pulse 2s infinite;
        }

        @keyframes pulse {
          0%,
          100% {
            opacity: 1;
          }
          50% {
            opacity: 0.3;
          }
        }

        h1,
        h2,
        .stat-num,
        .step-num,
        .price-amount {
          margin: 0;
          font-family: Georgia, "Times New Roman", serif;
          font-weight: 800;
          letter-spacing: 0;
        }

        h1 {
          margin-bottom: 1.5rem;
          font-size: clamp(2.4rem, 6vw, 4.4rem);
          line-height: 1.08;
        }

        h2 {
          margin-bottom: 0.75rem;
          font-size: clamp(1.7rem, 4vw, 2.5rem);
          line-height: 1.16;
          text-align: center;
        }

        .strike {
          color: #4d4d4d;
          text-decoration: line-through;
          text-decoration-color: #ff4444;
        }

        .hero-sub {
          max-width: 600px;
          margin: 0 auto 2.5rem;
          color: #999999;
          font-size: 1.1rem;
          line-height: 1.7;
        }

        .hero-cta-group {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: 1rem;
        }

        .value-strip {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: 0.6rem;
          margin-top: 1.5rem;
        }

        .value-strip span {
          padding: 0.35rem 0.75rem;
          border: 1px solid #242424;
          border-radius: 999px;
          background: #101010;
          color: #a7a7a7;
          font-size: 0.76rem;
          font-weight: 800;
        }

        .btn-primary {
          padding: 0.9rem 2rem;
          font-size: 1rem;
        }

        .btn-ghost {
          color: #777777;
          font-size: 0.95rem;
          text-decoration: none;
        }

        .btn-ghost:hover {
          color: #ffffff;
        }

        .hero-stats {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: 2rem;
          margin-top: 3rem;
        }

        .stat {
          min-width: 112px;
          text-align: center;
        }

        .stat-num {
          color: #00c47d;
          font-size: 1.8rem;
        }

        .stat-label {
          margin-top: 2px;
          color: #666666;
          font-size: 0.78rem;
        }

        .divider {
          max-width: 860px;
          height: 1px;
          margin: 0 auto;
          background: #1e1e1e;
        }

        .preview {
          max-width: 980px;
          margin: 0 auto;
          padding: 5rem 2rem;
        }

        .preview-sub {
          max-width: 620px;
          margin: 0 auto 2rem;
          color: #888888;
          text-align: center;
        }

        .preview-panel {
          padding: 1rem;
          border: 1px solid #1f2b25;
          border-radius: 8px;
          background: #0f1411;
        }

        .preview-form {
          display: grid;
          grid-template-columns:
            minmax(170px, 0.85fr)
            minmax(220px, 1fr)
            minmax(170px, 0.85fr)
            auto;
          gap: 10px;
        }

        .preview-form select,
        .preview-form input {
          min-height: 48px;
          width: 100%;
          padding: 0.75rem 1rem;
          border: 1px solid #2a2a2a;
          border-radius: 8px;
          outline: none;
          background: #0a0a0a;
          color: #ffffff;
          font: inherit;
          font-size: 0.9rem;
        }

        .preview-form select:focus,
        .preview-form input:focus {
          border-color: rgba(0, 196, 125, 0.5);
        }

        .preview-form button,
        .preview-cta button {
          min-height: 48px;
          padding: 0 1.2rem;
          border: 0;
          border-radius: 8px;
          background: #00c47d;
          color: #0a0a0a;
          font: inherit;
          font-weight: 900;
          cursor: pointer;
        }

        .preview-form button:disabled {
          cursor: wait;
          opacity: 0.66;
        }

        .preview-loading,
        .preview-error,
        .preview-empty {
          margin: 1rem 0 0;
          font-size: 0.88rem;
          font-weight: 800;
          text-align: center;
        }

        .preview-loading {
          color: #8bdcbf;
          animation: pulse 1.8s infinite;
        }

        .preview-error {
          color: #ff7777;
        }

        .preview-empty {
          color: #999999;
        }

        .preview-stats {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 0.7rem;
          margin-top: 1rem;
        }

        .preview-stats span {
          padding: 0.45rem 0.75rem;
          border: 1px solid rgba(0, 196, 125, 0.2);
          border-radius: 8px;
          background: rgba(0, 196, 125, 0.08);
          color: #9be7c6;
          font-size: 0.82rem;
          font-weight: 900;
        }

        .preview-results {
          display: grid;
          gap: 1rem;
          margin-top: 1.2rem;
        }

        .preview-job,
        .preview-cta {
          border: 1px solid #1f2b25;
          border-radius: 8px;
          background: #101010;
        }

        .preview-job {
          padding: 1.2rem;
        }

        .preview-job-top,
        .preview-tags,
        .preview-meta {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
        }

        .preview-job-top {
          justify-content: space-between;
          margin-bottom: 0.75rem;
        }

        .preview-posted,
        .preview-source,
        .preview-score,
        .preview-meta span {
          display: inline-flex;
          align-items: center;
          min-height: 26px;
          padding: 0.2rem 0.55rem;
          border-radius: 999px;
          background: #1a1a1a;
          color: #a7a7a7;
          font-size: 0.72rem;
          font-weight: 900;
        }

        .preview-posted.fresh {
          background: rgba(0, 196, 125, 0.13);
          color: #00c47d;
        }

        .preview-score {
          background: rgba(0, 196, 125, 0.1);
          color: #8bdcbf;
        }

        .preview-job h3 {
          margin: 0 0 0.35rem;
          color: #ffffff;
          font-size: 1.05rem;
          line-height: 1.35;
        }

        .preview-company,
        .preview-why {
          margin: 0;
          color: #8f8f8f;
          font-size: 0.9rem;
        }

        .preview-meta {
          margin: 0.85rem 0;
        }

        .preview-why {
          white-space: pre-line;
        }

        .preview-apply {
          display: inline-flex;
          margin-top: 0.9rem;
          color: #00c47d;
          font-size: 0.88rem;
          font-weight: 900;
          text-decoration: none;
        }

        .preview-cta {
          display: grid;
          justify-items: center;
          gap: 0.5rem;
          padding: 1.5rem;
          text-align: center;
        }

        .preview-cta p {
          margin: 0;
          color: #ffffff;
          font-weight: 900;
        }

        .preview-cta span {
          color: #888888;
          font-size: 0.9rem;
        }

        .pain,
        .demo,
        .vs,
        .how,
        .founder,
        .pricing,
        .signup {
          max-width: 900px;
          margin: 0 auto;
          padding: 5rem 2rem;
        }

        .section-label {
          margin-bottom: 1.5rem;
          color: #666666;
          font-size: 0.75rem;
          font-weight: 800;
          letter-spacing: 0.12em;
          text-transform: uppercase;
        }

        .pain-quote {
          margin: 0 0 3rem;
          padding: 2rem;
          border-left: 3px solid #ff4444;
          border-radius: 0 12px 12px 0;
          background: rgba(255, 68, 68, 0.05);
        }

        .pain-quote p {
          margin: 0;
          color: #cccccc;
          font-size: 1.05rem;
          font-style: italic;
          line-height: 1.7;
        }

        .pain-quote cite {
          display: block;
          margin-top: 1rem;
          color: #666666;
          font-size: 0.82rem;
          font-style: normal;
        }

        .pain-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
          gap: 1px;
          overflow: hidden;
          border-radius: 12px;
          background: #1e1e1e;
        }

        .pain-card,
        .vs-col,
        .step,
        .founder-card,
        .price-card,
        .form-card {
          background: #111111;
          border: 1px solid #1e1e1e;
        }

        .pain-card {
          position: relative;
          padding: 2rem;
          border: 0;
          background: #0a0a0a;
        }

        .pain-card::before {
          content: "";
          position: absolute;
          inset: 0 0 auto;
          height: 2px;
          background: #ff4444;
        }

        .pain-icon,
        .step-icon {
          margin-bottom: 1rem;
          color: #00c47d;
          font-size: 0.82rem;
          font-weight: 900;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }

        .pain-card h3,
        .step h3 {
          margin: 0 0 0.5rem;
          color: #ffffff;
          font-size: 1rem;
        }

        .pain-card p,
        .step p,
        .vs-item p,
        .founder-story p,
        .pricing-sub,
        .signup-sub {
          margin: 0;
          color: #888888;
        }

        .demo {
          max-width: 700px;
        }

        .demo-sub,
        .pricing-sub,
        .signup-sub {
          margin-bottom: 2.5rem;
          text-align: center;
        }

        .tg-window {
          max-width: 410px;
          margin: 0 auto;
          overflow: hidden;
          border: 1px solid #1e2c3a;
          border-radius: 16px;
          background: #17212b;
          box-shadow: 0 40px 80px rgba(0, 0, 0, 0.6);
        }

        .tg-header {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 1rem 1.2rem;
          border-bottom: 1px solid #1e2c3a;
          background: #232e3c;
        }

        .tg-avatar {
          display: flex;
          width: 36px;
          height: 36px;
          align-items: center;
          justify-content: center;
          border-radius: 50%;
          background: #00c47d;
          color: #0a0a0a;
          font-size: 0.85rem;
          font-weight: 900;
        }

        .tg-name {
          font-size: 0.9rem;
          font-weight: 800;
        }

        .tg-status {
          color: #00c47d;
          font-size: 0.72rem;
        }

        .tg-body {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 1rem;
        }

        .tg-msg,
        .tg-summary {
          max-width: 92%;
          padding: 0.9rem 1rem;
          border-radius: 4px 12px 12px 12px;
          background: #232e3c;
          font-size: 0.82rem;
          line-height: 1.6;
        }

        .tg-summary {
          background: #1a2a1a;
          color: #6dbf8a;
        }

        .job-title {
          margin-bottom: 6px;
          color: #ffffff;
          font-size: 0.92rem;
          font-weight: 900;
        }

        .job-fresh {
          margin-bottom: 6px;
          color: #00c47d;
          font-size: 0.72rem;
          font-weight: 900;
        }

        .job-meta {
          margin-bottom: 6px;
          color: #8ba3b8;
          font-size: 0.78rem;
        }

        .job-score {
          display: inline-block;
          margin-bottom: 8px;
          padding: 2px 8px;
          border-radius: 100px;
          background: rgba(0, 196, 125, 0.13);
          color: #00c47d;
          font-size: 0.72rem;
          font-weight: 800;
        }

        .apply-link {
          color: #00c47d;
          font-size: 0.8rem;
          font-weight: 800;
          text-decoration: none;
        }

        .tg-actions {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 6px;
          margin-top: 8px;
        }

        .tg-actions span {
          display: flex;
          min-height: 28px;
          align-items: center;
          justify-content: center;
          border: 1px solid #2d4154;
          border-radius: 6px;
          color: #b7c7d6;
          font-size: 0.72rem;
          font-weight: 900;
        }

        .tg-time {
          margin-top: 4px;
          color: #4a6070;
          font-size: 0.68rem;
          text-align: right;
        }

        .vs {
          max-width: 860px;
        }

        .vs h2,
        .how h2 {
          margin-bottom: 3rem;
        }

        .vs-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 1px;
          overflow: hidden;
          border-radius: 12px;
          background: #1e1e1e;
        }

        .vs-col {
          padding: 2rem;
          border: 0;
          background: #0a0a0a;
        }

        .vs-col.good {
          background: #001a0e;
        }

        .vs-col-label {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 1.5rem;
          font-size: 0.75rem;
          font-weight: 900;
          letter-spacing: 0.1em;
          text-transform: uppercase;
        }

        .vs-col-label.bad {
          color: #ff4444;
        }

        .vs-col-label.good {
          color: #00c47d;
        }

        .vs-item {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          margin-bottom: 1rem;
          font-size: 0.88rem;
          line-height: 1.5;
        }

        .icon {
          display: flex;
          flex-shrink: 0;
          width: 18px;
          height: 18px;
          align-items: center;
          justify-content: center;
          margin-top: 1px;
          border-radius: 50%;
          font-size: 0.65rem;
          font-weight: 900;
        }

        .icon.x {
          background: rgba(255, 68, 68, 0.13);
          color: #ff4444;
        }

        .icon.check {
          background: rgba(0, 196, 125, 0.13);
          color: #00c47d;
        }

        .steps {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
          gap: 1.5rem;
        }

        .step {
          position: relative;
          min-height: 210px;
          padding: 1.8rem;
          border-radius: 12px;
        }

        .step-num {
          position: absolute;
          top: 1rem;
          right: 1.2rem;
          color: #1f1f1f;
          font-size: 2.5rem;
          line-height: 1;
        }

        .founder {
          max-width: 700px;
        }

        .founder-card {
          position: relative;
          overflow: hidden;
          padding: 2.5rem;
          border-radius: 20px;
        }

        .founder-card::before {
          content: "";
          position: absolute;
          inset: 0 0 auto;
          height: 2px;
          background: linear-gradient(90deg, #00c47d, transparent);
        }

        .founder-top {
          display: flex;
          align-items: center;
          gap: 1.2rem;
          margin-bottom: 1.5rem;
        }

        .founder-avatar {
          display: flex;
          width: 56px;
          height: 56px;
          flex-shrink: 0;
          align-items: center;
          justify-content: center;
          border-radius: 50%;
          background: #00c47d;
          color: #0a0a0a;
          font-family: Georgia, "Times New Roman", serif;
          font-size: 1.3rem;
          font-weight: 900;
        }

        .founder-name {
          font-weight: 900;
        }

        .founder-handle {
          color: #777777;
          font-size: 0.82rem;
        }

        .founder-links {
          display: flex;
          flex-wrap: wrap;
          gap: 0.5rem;
          margin-top: 6px;
        }

        .founder-link {
          padding: 2px 8px;
          border: 1px solid rgba(0, 196, 125, 0.28);
          border-radius: 100px;
          color: #00c47d;
          font-size: 0.72rem;
          text-decoration: none;
        }

        .founder-story {
          display: grid;
          gap: 1rem;
          font-size: 0.95rem;
          line-height: 1.75;
        }

        .pricing {
          max-width: 760px;
        }

        .pricing-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
          gap: 1rem;
          text-align: left;
        }

        .price-card {
          position: relative;
          padding: 2rem;
          border-radius: 12px;
        }

        .price-card.featured {
          border-color: rgba(0, 196, 125, 0.4);
          background: #001a0e;
        }

        .price-badge {
          position: absolute;
          top: -12px;
          left: 50%;
          transform: translateX(-50%);
          padding: 4px 14px;
          border-radius: 100px;
          background: #00c47d;
          color: #0a0a0a;
          font-size: 0.72rem;
          font-weight: 900;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          white-space: nowrap;
        }

        .price-amount {
          margin-bottom: 0.25rem;
          font-size: 2.4rem;
        }

        .price-amount span {
          color: #777777;
          font-family:
            "Trebuchet MS", "Segoe UI", Arial, ui-sans-serif, system-ui,
            sans-serif;
          font-size: 1rem;
          font-weight: 400;
        }

        .price-desc {
          margin-bottom: 1.5rem;
          color: #777777;
          font-size: 0.82rem;
        }

        .price-features {
          display: flex;
          flex-direction: column;
          gap: 0.6rem;
          margin: 0 0 1.8rem;
          padding: 0;
          list-style: none;
        }

        .price-features li {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #cccccc;
          font-size: 0.85rem;
        }

        .price-features li::before {
          content: "+";
          color: #00c47d;
          font-weight: 900;
        }

        .price-btn {
          display: flex;
          min-height: 44px;
          align-items: center;
          justify-content: center;
          width: 100%;
          border-radius: 8px;
          font-size: 0.9rem;
          font-weight: 900;
          text-align: center;
          text-decoration: none;
          transition: opacity 0.2s ease;
        }

        .price-btn.ghost {
          border: 1px solid #2a2a2a;
          color: #ffffff;
        }

        .price-btn.disabled {
          cursor: not-allowed;
          opacity: 0.62;
        }

        .signup {
          max-width: 520px;
          padding-bottom: 6rem;
          text-align: center;
        }

        .form-card {
          padding: 2.5rem;
          border-radius: 20px;
          text-align: left;
        }

        .form-field {
          margin-bottom: 1.2rem;
        }

        .form-field label {
          display: block;
          margin-bottom: 6px;
          color: #999999;
          font-size: 0.8rem;
          font-weight: 800;
          letter-spacing: 0.03em;
        }

        .form-field input,
        .form-field select {
          width: 100%;
          min-height: 46px;
          padding: 0.75rem 1rem;
          border: 1px solid #2a2a2a;
          border-radius: 8px;
          outline: none;
          background: #0d0d0d;
          color: #ffffff;
          font: inherit;
          font-size: 0.9rem;
          transition: border-color 0.2s ease;
        }

        .form-field input:focus,
        .form-field select:focus {
          border-color: rgba(0, 196, 125, 0.5);
        }

        .form-hint {
          margin-top: 5px;
          color: #666666;
          font-size: 0.75rem;
          line-height: 1.5;
        }

        .tg-help {
          margin-bottom: 1.5rem;
          padding: 0.8rem 1rem;
          border: 1px solid rgba(0, 196, 125, 0.14);
          border-radius: 8px;
          background: rgba(0, 196, 125, 0.05);
          color: #6dbf8a;
          font-size: 0.8rem;
          line-height: 1.6;
        }

        .tg-help strong {
          color: #00c47d;
        }

        .form-submit {
          width: 100%;
          min-height: 50px;
          margin-top: 0.5rem;
          padding: 1rem;
        }

        .form-submit:disabled {
          cursor: wait;
          opacity: 0.65;
        }

        .form-error {
          margin-top: 1rem;
          padding: 0.85rem 1rem;
          border: 1px solid rgba(255, 68, 68, 0.3);
          border-radius: 8px;
          background: rgba(255, 68, 68, 0.08);
          color: #ff7777;
          font-size: 0.86rem;
          font-weight: 800;
        }

        .telegram-success {
          display: grid;
          gap: 12px;
          margin-top: 1rem;
          padding: 1rem;
          border: 1px solid rgba(0, 196, 125, 0.25);
          border-radius: 10px;
          background: rgba(0, 196, 125, 0.08);
        }

        .telegram-success.active {
          border-color: rgba(0, 196, 125, 0.45);
          background: rgba(0, 196, 125, 0.12);
        }

        .telegram-success p {
          margin: 0;
          color: #d7f5e8;
          font-size: 0.9rem;
          font-weight: 800;
        }

        .telegram-actions {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }

        .telegram-primary,
        .telegram-secondary {
          display: flex;
          min-height: 46px;
          align-items: center;
          justify-content: center;
          padding: 0.8rem 1rem;
          border-radius: 8px;
          font-size: 0.86rem;
          font-weight: 900;
          text-align: center;
          text-decoration: none;
        }

        .telegram-secondary {
          border: 1px solid rgba(0, 196, 125, 0.28);
          color: #d7f5e8;
          background: rgba(0, 196, 125, 0.08);
        }

        .manual-command {
          display: grid;
          grid-template-columns: 1fr auto;
          gap: 10px;
          align-items: center;
          padding: 0.75rem;
          border: 1px solid rgba(0, 196, 125, 0.18);
          border-radius: 8px;
          background: rgba(0, 0, 0, 0.16);
        }

        .manual-command span {
          display: block;
          margin-bottom: 2px;
          color: #8bdcbf;
          font-size: 0.72rem;
          font-weight: 900;
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }

        .manual-command code {
          display: block;
          max-width: 100%;
          overflow-wrap: anywhere;
          color: #ffffff;
          font-family:
            "Trebuchet MS", "Segoe UI", Arial, ui-sans-serif, system-ui,
            sans-serif;
          font-size: 0.78rem;
          line-height: 1.45;
        }

        .manual-command button {
          min-height: 38px;
          padding: 0 0.9rem;
        }

        .telegram-next {
          color: #8bdcbf;
          font-size: 0.82rem;
          line-height: 1.5;
          text-align: center;
        }

        .form-note {
          margin-top: 1rem;
          color: #666666;
          font-size: 0.75rem;
          text-align: center;
        }

        footer {
          padding: 2rem;
          border-top: 1px solid #1e1e1e;
          color: #666666;
          font-size: 0.8rem;
          text-align: center;
        }

        footer p {
          margin: 0.25rem 0;
        }

        footer a {
          color: #888888;
          text-decoration: none;
        }

        footer a:hover {
          color: #ffffff;
        }

        @media (max-width: 680px) {
          nav {
            padding: 1rem;
          }

          .hero {
            padding: 4rem 1.2rem 3rem;
          }

          .pain,
          .preview,
          .demo,
          .vs,
          .how,
          .founder,
          .pricing,
          .signup {
            padding-right: 1.2rem;
            padding-left: 1.2rem;
          }

          .vs-grid {
            grid-template-columns: 1fr;
          }

          .preview-form {
            grid-template-columns: 1fr;
          }

          .preview-job-top {
            align-items: flex-start;
            flex-direction: column;
          }

          .founder-card,
          .form-card {
            padding: 1.6rem;
          }

          .telegram-actions,
          .manual-command {
            grid-template-columns: 1fr;
          }

          .founder-top {
            align-items: flex-start;
          }

          .hero-stats {
            gap: 1.2rem;
          }
        }
      `}</style>
    </>
  );
}
