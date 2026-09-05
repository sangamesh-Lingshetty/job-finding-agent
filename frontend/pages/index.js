import { useEffect, useState } from "react";
import Head from "next/head";
import { PUBLIC_LAUNCH_ROLE_OPTIONS } from "../lib/roleOptions";

const EXPERIENCE_OPTIONS = ["0-4 years", "4+ years", "Senior / Manager"];

const initialForm = {
  name: "",
  email: "",
  job_role: "",
  experience_level: "0-4 years",
  keywords: "",
  location: "India / Remote",
};

const DEFAULT_PREVIEW_FORM = {
  job_role: "Software Engineer",
  keywords: "software engineer, java, python, javascript, react, node",
  location: "India / Remote",
  experience_level: "0-4 years",
};

const PREVIEW_LOCATION_OPTIONS = [
  { value: "India / Remote", label: "Remote + Hybrid backup" },
  { value: "Remote India", label: "Remote India" },
  { value: "Hybrid India", label: "Hybrid India" },
  { value: "Onsite India", label: "Onsite India" },
];

const PREVIEW_WORK_MODE_SECTIONS = [
  {
    key: "remote",
    title: "Remote India",
    description: "Fresh remote-first matches that cleared every gate.",
  },
  {
    key: "hybrid",
    title: "Hybrid India",
    description: "Fresh hybrid backups after the remote tier.",
  },
  {
    key: "onsite",
    title: "Onsite India",
    description: "Fresh onsite matches shown only when you ask for onsite.",
  },
  {
    key: "other",
    title: "Other India-Eligible",
    description: "Fresh India-eligible matches with unclear work mode.",
  },
];

const EMPTY_PREVIEW_LANES = {
  topMatches: [],
  applyToday: [],
  goodBackup: [],
  recentStrongRemote: [],
  exploreOlder: [],
  verifiedWeb: [],
};

const PREVIEW_LOADING_STEPS = [
  "Fetching direct company jobs",
  "Checking India and remote eligibility",
  "Filtering by selected experience",
  "Ranking the strongest matches",
  "Still working through fresh roles",
  "Checking verified startup sources",
  "Preparing your preview jobs",
];
const MIN_PREVIEW_LOADING_MS = 1200;
const PREVIEW_VISIBLE_TARGET = 15;
const PREVIEW_FILL_MESSAGES = [
  "Finding more verified matches",
  "Checking verified startup sources",
  "Preparing more preview jobs",
];
const CHROME_EXTENSION_URL =
  "https://chromewebstore.google.com/detail/job-autofill-%E2%80%93-auto-fill/akhdfjffjddifcfhaipljokokfkdjibh?hl=en-GB";
const PREVIEW_FEEDBACK_DELAY_MS = 120000;
const PREVIEW_FEEDBACK_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;
const PREVIEW_FEEDBACK_NEXT_AT_KEY = "nextoffer_preview_feedback_next_at";

function getDynamicPreviewMessage(messages, step) {
  const message = messages[step % messages.length];
  const dots = ".".repeat((step % 3) + 1);
  return `${message}${dots}`;
}

function getPreviewLoadingMessage(step) {
  return getDynamicPreviewMessage(PREVIEW_LOADING_STEPS, step);
}

function getPreviewFillMessage(step) {
  return getDynamicPreviewMessage(PREVIEW_FILL_MESSAGES, step);
}

function getPreviewTextValue(value, fallback = "") {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") return value.trim() || fallback;
  if (typeof value === "number" || typeof value === "boolean") return String(value);

  if (typeof value === "object") {
    return getPreviewTextValue(
      value.label || value.name || value.title || value.text || value.value,
      fallback,
    );
  }

  return fallback;
}

function normalizePreviewBadge(badge) {
  return getPreviewTextValue(badge);
}

function normalizePreviewJob(job = {}) {
  const badges = Array.isArray(job.badges)
    ? job.badges.map(normalizePreviewBadge).filter(Boolean)
    : [];
  const score = Number(job.score);

  return {
    ...job,
    score: Number.isFinite(score) ? score : 0,
    tier: getPreviewTextValue(job.tier),
    freshnessLabel: getPreviewTextValue(job.freshnessLabel),
    source: getPreviewTextValue(job.source),
    workMode: getPreviewTextValue(job.workMode),
    lastVerifiedLabel: getPreviewTextValue(job.lastVerifiedLabel),
    badges,
    company: getPreviewTextValue(job.company, "Company not listed"),
    title: getPreviewTextValue(job.title, "Untitled role"),
    location: getPreviewTextValue(job.location, "India / Remote"),
    url: typeof job.url === "string" ? job.url : "",
  };
}

function normalizePreviewLane(lane) {
  return Array.isArray(lane) ? lane.filter(Boolean).map(normalizePreviewJob) : [];
}

function groupPreviewJobsByWorkMode(jobs) {
  const groups = {
    remote: [],
    hybrid: [],
    onsite: [],
    other: [],
  };

  for (const job of jobs || []) {
    const key = groups[job.workMode] ? job.workMode : "other";
    groups[key].push(job);
  }

  return groups;
}

function getPreviewJobLabel(job) {
  const tier = getPreviewTextValue(job.tier);
  const source = getPreviewTextValue(job.source);

  if (/apply today/i.test(tier)) return "Apply Today";
  if (/strong match/i.test(tier)) return "Strong Match";
  if (/verified/i.test(tier) || /verified/i.test(source)) return "Verified Source";
  if (/direct ats/i.test(source)) return "Direct ATS";

  return tier || source || "Matched";
}

function getPreviewJobTags(job) {
  const seen = new Set();
  return [
    job.workMode,
    job.source,
    job.tier,
    job.freshnessLabel,
    job.lastVerifiedLabel,
    ...job.badges,
  ]
    .map((tag) => getPreviewTextValue(tag))
    .filter((tag) => {
      if (!tag) return false;
      const key = tag.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

async function readJsonResponse(response) {
  const text = await response.text();
  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch (_) {
    if (!response.ok) {
      return { error: "Could not load preview. Try again." };
    }
    throw new Error("Preview returned an invalid response. Try again.");
  }
}

function wait(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

const problemRows = [
  ["200+ applicants in first hour", "Direct from company ATS"],
  ["Stale reposts from weeks ago", "Freshness verified daily"],
  ["US-only jobs hiding as remote", "India eligibility confirmed"],
  ["No India eligibility check", "All gated preview matches, never filler"],
];

const steps = [
  {
    number: "01",
    title: "Set your role once",
    body: "Tell us your role and experience level.",
  },
  {
    number: "02",
    title: "We scan every day",
    body: "287 company career pages checked daily.",
  },
  {
    number: "03",
    title: "Get up to 10 strong jobs on Telegram",
    body: "Fresh, India-valid jobs from direct ATS and verified startup sources. Never filler.",
  },
];

const freePlanFeatures = [
  "Fresh daily jobs with the top 3 matched first",
  "Preview every strong 7-day match that clears the gate",
  "Delivery through Telegram",
  "A useful shortlist every 24 hours",
];

const proPlanFeatures = [
  "Fresh arrivals every 2 hours delivered to Telegram",
  "Unlimited strong-match preview with Telegram and email delivery",
  "Top-ranked jobs first, without crowding your list",
  "Top 3 auto-apply recommendations based on your stack match",
];

function keywordsForPreviewRole(role) {
  const roleKeywords = {
    "Remote India Engineering":
      "software engineer, engineer, backend, frontend, full stack, platform, cloud, devops",
    "Software Engineer":
      "software engineer, associate software engineer, sde 1, java, python, javascript, react, node",
    "Backend Engineer":
      "backend engineer, backend developer, software engineer, node, java, python, api, spring boot, django",
    "Full Stack Engineer":
      "full stack engineer, fullstack developer, software engineer, react, node, javascript, typescript, mongodb",
    "Frontend Engineer":
      "frontend engineer, frontend developer, software engineer, react, next.js, javascript, typescript, html, css",
  };

  if (roleKeywords[role]) {
    return roleKeywords[role];
  }

  return roleKeywords["Software Engineer"];
}

export default function Home() {
  const [previewForm, setPreviewForm] = useState(DEFAULT_PREVIEW_FORM);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewLoadingStep, setPreviewLoadingStep] = useState(0);
  const [previewFilling, setPreviewFilling] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [previewDone, setPreviewDone] = useState(false);
  const [previewNotice, setPreviewNotice] = useState("");
  const [previewStats, setPreviewStats] = useState(null);
  const [previewLanes, setPreviewLanes] = useState(EMPTY_PREVIEW_LANES);
  const [form, setForm] = useState(initialForm);
  const [telegramUrl, setTelegramUrl] = useState("");
  const [telegramAppUrl, setTelegramAppUrl] = useState("");
  const [startCommand, setStartCommand] = useState("");
  const [signupToken, setSignupToken] = useState("");
  const [activationStatus, setActivationStatus] = useState("idle");
  const [copyStatus, setCopyStatus] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [proWaitlistEmail, setProWaitlistEmail] = useState("");
  const [proWaitlistStatus, setProWaitlistStatus] = useState("");
  const [proWaitlistLoading, setProWaitlistLoading] = useState(false);
  const [previewFeedbackRunId, setPreviewFeedbackRunId] = useState(0);
  const [previewFeedbackDismissedRunId, setPreviewFeedbackDismissedRunId] =
    useState(0);
  const [previewFeedbackVisible, setPreviewFeedbackVisible] = useState(false);
  const [previewFeedbackSubmitting, setPreviewFeedbackSubmitting] =
    useState(false);
  const [previewFeedbackStatus, setPreviewFeedbackStatus] = useState("");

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
    if (!previewLoading && !previewFilling) {
      setPreviewLoadingStep(0);
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      setPreviewLoadingStep((current) => current + 1);
    }, 900);

    return () => window.clearInterval(intervalId);
  }, [previewFilling, previewLoading]);

  useEffect(() => {
    if (
      previewLoading ||
      previewFilling ||
      !previewDone ||
      !previewStats?.visibleCount ||
      previewFeedbackDismissedRunId === previewFeedbackRunId
    ) {
      return undefined;
    }

    const nextAskAt = Number(
      window.localStorage.getItem(PREVIEW_FEEDBACK_NEXT_AT_KEY) || 0,
    );
    if (nextAskAt && Date.now() < nextAskAt) return undefined;

    const timerId = window.setTimeout(() => {
      setPreviewFeedbackStatus("");
      setPreviewFeedbackVisible(true);
    }, PREVIEW_FEEDBACK_DELAY_MS);

    return () => window.clearTimeout(timerId);
  }, [
    previewDone,
    previewFeedbackDismissedRunId,
    previewFeedbackRunId,
    previewFilling,
    previewLoading,
    previewStats?.visibleCount,
  ]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({
      ...current,
      [name]: value,
      ...(name === "job_role" ? { keywords: keywordsForPreviewRole(value) } : {}),
    }));
  }

  function updatePreviewField(event) {
    const { name, value } = event.target;
    setPreviewForm((current) => ({
      ...current,
      [name]: value,
      ...(name === "job_role" ? { keywords: keywordsForPreviewRole(value) } : {}),
    }));
  }

  async function fetchPreviewData(nextPreviewForm, options = {}) {
    const response = await fetch("/api/preview-jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...nextPreviewForm,
        keywords: keywordsForPreviewRole(nextPreviewForm.job_role),
        fast_only: Boolean(options.fastOnly),
      }),
    });
    const data = await readJsonResponse(response);

    if (!response.ok) {
      throw new Error(data.error || data.message || "Could not load preview.");
    }

    return data;
  }

  function applyPreviewData(data) {
    const topMatches = normalizePreviewLane(data.jobs);
    const lanes = {
      topMatches,
      applyToday: normalizePreviewLane(data.applyToday),
      goodBackup: normalizePreviewLane(data.goodBackup),
      recentStrongRemote: normalizePreviewLane(data.recentStrongRemote),
      exploreOlder: normalizePreviewLane(data.exploreOlder),
      verifiedWeb: normalizePreviewLane(data.verifiedWeb),
    };
    const fallbackJobs = topMatches;
    if (
      fallbackJobs.length &&
      !lanes.applyToday.length &&
      !lanes.goodBackup.length &&
      !lanes.recentStrongRemote.length &&
      !lanes.exploreOlder.length &&
      !lanes.verifiedWeb.length
    ) {
      lanes.goodBackup = fallbackJobs;
    }
    const freshVisibleCount =
      lanes.topMatches.length ||
      (lanes.applyToday.length +
        lanes.goodBackup.length +
        lanes.verifiedWeb.length);
    const recentStrongRemoteCount =
      Number(data.recentStrongRemoteCount) || lanes.recentStrongRemote.length;
    const olderCount = recentStrongRemoteCount + lanes.exploreOlder.length;
    const visibleCount = freshVisibleCount + olderCount;

    setPreviewLanes(lanes);
    setPreviewStats({
      visibleCount,
      freshVisibleCount,
      olderCount,
      scanned: Number(data.totalScanned) || 0,
      matched: Number(data.totalMatched) || 0,
      eligiblePool: Number(data.eligiblePool || data.totalMatched) || 0,
      olderEligiblePool: Number(data.olderEligiblePool) || olderCount,
      recentStrongRemoteCount,
      newArrivalCount: Number(data.newArrivalCount) || 0,
      stillFreshCount: Number(data.stillFreshCount) || Math.max(0, freshVisibleCount),
      remoteMatchCount:
        Number(data.remoteMatchCount) ||
        Number(data.workModeCounts?.remote) ||
        lanes.topMatches.filter((job) => job.workMode === "remote").length,
      backupMatchCount:
        Number(data.backupMatchCount) ||
        Number(data.workModeCounts?.hybrid || 0) +
          Number(data.workModeCounts?.onsite || 0) +
          Number(data.workModeCounts?.other || 0),
      hiddenAfterCap: Number(data.hiddenAfterCap) || 0,
      freshnessWindowDays: Number(data.freshnessWindowDays) || 7,
      rejected: Number(data.totalRejected) || 0,
      targetVisible: Number(data.targetVisible) || PREVIEW_VISIBLE_TARGET,
      sourceMix: data.sourceMix || {},
      workModeCounts: data.workModeCounts || {},
    });
    setPreviewNotice(getPreviewTextValue(data.message));
    setPreviewDone(true);

    return visibleCount;
  }

  async function loadPreview(nextPreviewForm) {
    const startedAt = Date.now();
    let shouldFillInBackground = false;
    setPreviewLoading(true);
    setPreviewFilling(false);
    setPreviewLoadingStep(0);
    setPreviewError("");
    setPreviewNotice("");
    setPreviewDone(false);
    setPreviewStats(null);
    setPreviewLanes(EMPTY_PREVIEW_LANES);
    setPreviewFeedbackVisible(false);
    setPreviewFeedbackStatus("");
    setPreviewFeedbackRunId((current) => current + 1);

    try {
      const fastData = await fetchPreviewData(nextPreviewForm, { fastOnly: true });
      let visibleCount = applyPreviewData(fastData);
      const targetVisible = Number(fastData.targetVisible) || PREVIEW_VISIBLE_TARGET;

      if (visibleCount === 0) {
        const filledData = await fetchPreviewData(nextPreviewForm);
        visibleCount = applyPreviewData(filledData);
      }

      shouldFillInBackground = visibleCount > 0 && visibleCount < targetVisible;
    } catch (err) {
      setPreviewError(err.message || "Could not load preview.");
      setPreviewStats(null);
      setPreviewLanes(EMPTY_PREVIEW_LANES);
      setPreviewDone(true);
    } finally {
      const remainingMs = MIN_PREVIEW_LOADING_MS - (Date.now() - startedAt);
      if (remainingMs > 0) {
        await wait(remainingMs);
      }
      setPreviewLoading(false);
    }

    if (shouldFillInBackground) {
      setPreviewFilling(true);
      try {
        const filledData = await fetchPreviewData(nextPreviewForm);
        applyPreviewData(filledData);
      } catch (_) {
        setPreviewNotice("Showing the first matches while more sources catch up.");
      } finally {
        setPreviewFilling(false);
      }
    }
  }

  async function handlePreview(event) {
    event.preventDefault();
    await loadPreview(previewForm);
  }

  function scrollToSignup() {
    document.getElementById("signup")?.scrollIntoView({ behavior: "smooth" });
  }

  function scrollToPreview() {
    document.getElementById("preview")?.scrollIntoView({ behavior: "smooth" });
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

  async function submitProWaitlist(event) {
    event.preventDefault();
    if (proWaitlistLoading) return;

    const email = proWaitlistEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setProWaitlistStatus("Enter a valid email.");
      return;
    }

    setProWaitlistStatus("");
    setProWaitlistLoading(true);

    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: 4,
          message: "pro_waitlist_signup",
          context: {
            type: "pro_waitlist_signup",
            section: "pricing",
            page: "landing",
            plan: "pro",
            email,
          },
        }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Could not save feedback.");
      }

      setProWaitlistEmail("");
      setProWaitlistStatus("You are on the waitlist.");
    } catch (err) {
      setProWaitlistStatus(err.message || "Could not save waitlist.");
    } finally {
      setProWaitlistLoading(false);
    }
  }

  function dismissPreviewFeedback() {
    setPreviewFeedbackVisible(false);
    setPreviewFeedbackStatus("");
    setPreviewFeedbackDismissedRunId(previewFeedbackRunId);
  }

  function getPreviewFeedbackContext(response) {
    const previewJobs = (
      previewLanes.topMatches.length
        ? previewLanes.topMatches
        : [
            ...previewLanes.applyToday,
            ...previewLanes.goodBackup,
            ...previewLanes.exploreOlder,
            ...previewLanes.verifiedWeb,
          ]
    )
      .slice(0, 5)
      .map((job) => ({
        title: job.title || "",
        company: job.company || "",
        source: job.source || "",
        workMode: job.workMode || "",
      }));

    return {
      type: "preview_job_quality_feedback",
      response,
      question: "Do these preview jobs look worth applying to?",
      page: "landing",
      role: previewForm.job_role,
      keywords: keywordsForPreviewRole(previewForm.job_role),
      location: previewForm.location,
      experienceLevel: previewForm.experience_level,
      previewStats,
      previewDone,
      previewJobs,
    };
  }

  async function submitPreviewFeedback(response) {
    if (previewFeedbackSubmitting) return;

    const isPositive = response === "yes";
    setPreviewFeedbackSubmitting(true);
    setPreviewFeedbackStatus("");

    try {
      const feedbackResponse = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: isPositive ? 4 : 1,
          message: isPositive
            ? "preview_jobs_worth_applying_yes"
            : "preview_jobs_worth_applying_no",
          context: getPreviewFeedbackContext(response),
        }),
      });
      const data = await feedbackResponse.json().catch(() => ({}));

      if (!feedbackResponse.ok) {
        throw new Error(data.error || "Could not save feedback.");
      }

      window.localStorage.setItem(
        PREVIEW_FEEDBACK_NEXT_AT_KEY,
        String(Date.now() + PREVIEW_FEEDBACK_COOLDOWN_MS),
      );
      setPreviewFeedbackStatus("Thanks. This helps tune the shortlist.");
      window.setTimeout(() => {
        setPreviewFeedbackVisible(false);
        setPreviewFeedbackStatus("");
      }, 1300);
    } catch (err) {
      setPreviewFeedbackStatus(err.message || "Could not save feedback.");
    } finally {
      setPreviewFeedbackSubmitting(false);
    }
  }

  function renderPreviewJob(job, index) {
    const safeJob = normalizePreviewJob(job);
    const tags = getPreviewJobTags(safeJob);

    return (
      <article className="preview-job" key={`${safeJob.url || safeJob.title}-${index}`}>
        <div className="preview-job-top">
          <span>{safeJob.freshnessLabel || "Fresh role"}</span>
          <strong>{getPreviewJobLabel(safeJob)}</strong>
        </div>
        <p>{safeJob.company}</p>
        <h3>{safeJob.title}</h3>
        <div className="preview-job-meta">
          <span>{safeJob.location}</span>
          {safeJob.lastVerifiedLabel ? <span>{safeJob.lastVerifiedLabel}</span> : null}
        </div>
        <div className="preview-tags">
          {tags.slice(0, 3).map((tag, tagIndex) => (
            <span key={`${tag}-${tagIndex}`}>{tag}</span>
          ))}
        </div>
        {safeJob.url ? (
          <a href={safeJob.url} target="_blank" rel="noreferrer">
            View job
          </a>
        ) : null}
      </article>
    );
  }

  function renderPreviewLane(title, description, jobs) {
    const safeJobs = Array.isArray(jobs) ? jobs : [];
    if (!safeJobs.length) return null;

    return (
      <div className="preview-lane" key={title}>
        <div className="preview-lane-head">
          <div>
            <p>{title}</p>
            <h3>{description}</h3>
          </div>
          <span>{safeJobs.length} shown</span>
        </div>
        <div className="preview-grid">{safeJobs.map(renderPreviewJob)}</div>
      </div>
    );
  }

  const previewFreshJobs = previewLanes.topMatches.length
    ? previewLanes.topMatches
    : [
        ...previewLanes.applyToday,
        ...previewLanes.goodBackup,
        ...previewLanes.verifiedWeb,
      ];
  const previewFreshJobsByWorkMode = groupPreviewJobsByWorkMode(previewFreshJobs);
  const proWaitlistHasError =
    proWaitlistStatus.startsWith("Enter") || proWaitlistStatus.startsWith("Could");

  return (
    <>
      <Head>
        <title>NextOffer - Fresh India engineering jobs, remote first</title>
        <meta
          name="description"
          content="Fresh India engineering jobs - remote first. Direct company sources plus verified startup platforms. Up to 10 strong daily matches and all gated preview matches. Free forever, Pro coming soon."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div className="page-shell">
        <header className="topbar">
          <a className="brand" href="#top" aria-label="NextOffer home">
            <img src="/nextoffer-icon.svg" alt="" />
            <span>NextOffer</span>
          </a>
          <button className="topbar-cta" type="button" onClick={scrollToSignup}>
            Start Free
          </button>
        </header>

        <main id="top">
          <section className="hero section">
            <div className="hero-inner">
              <h1>
                <span>50 applications.</span>
                <span>2 replies.</span>
                <span>There's a better way.</span>
              </h1>
              <p className="hero-copy">
                Fresh India engineering jobs - remote first. Direct company
                sources plus verified startup platforms. Up to 10 strong
                daily matches, with all gated preview matches visible. Free
                forever, Pro coming soon.
              </p>
              <button className="primary-cta" type="button" onClick={scrollToPreview}>
                Preview jobs <span aria-hidden="true">&rarr;</span>
              </button>
              <p className="hero-note">
                No credit card. Fresh first. Recent active roles separate.
              </p>
            </div>
          </section>

          <section className="proof-bar" aria-label="NextOffer proof">
            <div>
              <strong>9,500+</strong>
              <span>jobs scanned daily</span>
            </div>
            <div>
              <strong>287</strong>
              <span>companies monitored</span>
            </div>
            <div>
              <strong>All gated</strong>
              <span>preview matches, never filler</span>
              <small>Recent active jobs stay separate.</small>
            </div>
          </section>

          <section className="preview section" id="preview" aria-labelledby="preview-title">
            <div className="section-heading">
              <p className="eyebrow">Live preview</p>
              <h2 id="preview-title">Check the jobs before you trust the agent.</h2>
            </div>

            <div className="preview-panel">
              <form className="preview-form" onSubmit={handlePreview}>
                <label>
                  <span>Role</span>
                  <select
                    name="job_role"
                    value={previewForm.job_role}
                    onChange={updatePreviewField}
                  >
                    {PUBLIC_LAUNCH_ROLE_OPTIONS.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                  <small className="role-availability-note">More roles coming soon</small>
                </label>
                <label>
                  <span>Experience</span>
                  <select
                    name="experience_level"
                    value={previewForm.experience_level}
                    onChange={updatePreviewField}
                  >
                    {EXPERIENCE_OPTIONS.map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Location</span>
                  <select
                    name="location"
                    value={previewForm.location}
                    onChange={updatePreviewField}
                  >
                    {PREVIEW_LOCATION_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="submit" disabled={previewLoading || previewFilling}>
                  {previewLoading
                    ? "Scanning..."
                    : previewFilling
                      ? "Finding more..."
                      : "Search jobs"}
                </button>
              </form>

              {!previewLoading && previewError ? (
                <p className="preview-error">{previewError}</p>
              ) : null}

              {!previewLoading && previewNotice ? (
                <p className="preview-notice">{previewNotice}</p>
              ) : null}

              {previewLoading ? (
                <div className="preview-loading-state" aria-live="polite">
                  <span>{getPreviewLoadingMessage(previewLoadingStep)}</span>
                </div>
              ) : null}

              {!previewLoading && previewStats ? (
                <div className="preview-stats">
                  <div>
                    <strong>{previewStats.newArrivalCount || 0}</strong>
                    <span>newly found</span>
                  </div>
                  <div>
                    <strong>{previewStats.remoteMatchCount || 0}</strong>
                    <span>remote-first jobs</span>
                  </div>
                  <div>
                    <strong>{previewStats.workModeCounts?.hybrid || 0}</strong>
                    <span>hybrid backups</span>
                  </div>
                  <div>
                    <strong>{previewStats.recentStrongRemoteCount || 0}</strong>
                    <span>recent remote</span>
                  </div>
                  <div>
                    <strong>0</strong>
                    <span>filler jobs</span>
                  </div>
                </div>
              ) : null}

              {!previewLoading && previewFilling ? (
                <p className="preview-fill-state" aria-live="polite">
                  {getPreviewFillMessage(previewLoadingStep)}
                </p>
              ) : null}

              {!previewLoading && previewDone && !previewStats?.visibleCount ? (
                <p className="preview-empty">
                  No strong match cleared the preview yet. Try Software Engineer or
                  Remote India Engineering.
                </p>
              ) : null}

              {!previewLoading && !previewDone ? (
                <p className="preview-empty">
                  Select a role and experience level, then search to see the current
                  jobs that cleared every gate.
                </p>
              ) : null}

              {!previewLoading && previewDone && previewStats?.visibleCount ? (
                <div className="preview-results">
                  {renderPreviewLane(
                    PREVIEW_WORK_MODE_SECTIONS[0].title,
                    PREVIEW_WORK_MODE_SECTIONS[0].description,
                    previewFreshJobsByWorkMode.remote,
                  )}
                  {renderPreviewLane(
                    "Recent Strong Remote",
                    "Active 8-21 day remote roles, re-verified recently and kept out of fresh counts.",
                    previewLanes.recentStrongRemote,
                  )}
                  {PREVIEW_WORK_MODE_SECTIONS.slice(1).map((section) =>
                    renderPreviewLane(
                      section.title,
                      section.description,
                      previewFreshJobsByWorkMode[section.key],
                    ),
                  )}
                  {renderPreviewLane(
                    "More Valid Jobs",
                    "Active older matches kept separate so you can decide.",
                    previewLanes.exploreOlder,
                  )}
                </div>
              ) : null}
            </div>
          </section>

          <section className="comparison section" aria-labelledby="comparison-title">
            <div className="section-heading">
              <p className="eyebrow">The problem</p>
              <h2 id="comparison-title">Job boards make freshness hard to trust.</h2>
            </div>
            <div className="compare-grid">
              <div className="compare-column bad">
                <h3>Job boards</h3>
                <ul>
                  {problemRows.map(([bad]) => (
                    <li key={bad}>
                      <span aria-hidden="true">x</span>
                      {bad}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="compare-column good">
                <h3>NextOffer</h3>
                <ul>
                  {problemRows.map(([, good]) => (
                    <li key={good}>
                      <span aria-hidden="true">✓</span>
                      {good}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <section className="how section" aria-labelledby="how-title">
            <div className="section-heading">
              <p className="eyebrow">How it works</p>
              <h2 id="how-title">Set it once. Wake up to better jobs.</h2>
            </div>
            <div className="steps-grid">
              {steps.map((step) => (
                <article className="step" key={step.number}>
                  <span>{step.number}</span>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="pricing section" aria-labelledby="pricing-title">
            <div className="section-heading">
              <p className="eyebrow">Pricing</p>
              <h2 id="pricing-title">Start free. Pro is coming soon.</h2>
            </div>

            <div className="pricing-grid">
              <article className="pricing-card">
                <div className="pricing-card-head">
                  <p>Free</p>
                  <strong>Rs 0</strong>
                </div>
                <ul>
                  {freePlanFeatures.map((feature) => (
                    <li key={feature}>
                      <span aria-hidden="true">+</span>
                      {feature}
                    </li>
                  ))}
                </ul>
              </article>

              <article className="pricing-card pro">
                <div className="pricing-card-head">
                  <div>
                    <p>Pro</p>
                    <strong>Coming soon</strong>
                  </div>
                  <span className="coming-soon-badge">Coming soon</span>
                </div>
                <ul>
                  {proPlanFeatures.map((feature) => (
                    <li key={feature}>
                      <span aria-hidden="true">+</span>
                      {feature}
                    </li>
                  ))}
                </ul>

                <form className="pro-waitlist-form" onSubmit={submitProWaitlist}>
                  <label htmlFor="pro-waitlist-email">Join the Pro waitlist</label>
                  <div className="pro-waitlist-row">
                    <input
                      id="pro-waitlist-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      required
                      placeholder="you@example.com"
                      value={proWaitlistEmail}
                      disabled={proWaitlistLoading}
                      onChange={(event) => setProWaitlistEmail(event.target.value)}
                    />
                    <button type="submit" disabled={proWaitlistLoading}>
                      {proWaitlistLoading ? "Saving..." : "Submit"}
                    </button>
                  </div>
                  {proWaitlistStatus ? (
                    <p
                      className={`pro-waitlist-status ${
                        proWaitlistHasError ? "error" : "success"
                      }`}
                      aria-live="polite"
                    >
                      {proWaitlistStatus}
                    </p>
                  ) : null}
                </form>
              </article>
            </div>
          </section>

          <section className="sample section" aria-labelledby="sample-title">
            <div className="section-heading">
              <p className="eyebrow">Sample job card</p>
              <h2 id="sample-title">This is what reaches Telegram.</h2>
            </div>
            <article className="telegram-card">
              <div className="telegram-head">
                <span>NextOffer shortlist</span>
                <strong>Score 98 - Strong Match</strong>
              </div>
              <div className="telegram-body">
                <p>GoKwik</p>
                <h3>Software Development Engineer - I</h3>
                <div className="tag-row" aria-label="Job trust signals">
                  <span>Direct ATS</span>
                  <span>India eligible</span>
                  <span>Posted 1 day ago</span>
                </div>
              </div>
              <a href="#signup">Apply link</a>
            </article>
          </section>

          <section className="extension section" aria-labelledby="extension-title">
            <div className="extension-copy">
              <p className="eyebrow">Chrome autofill</p>
              <h2 id="extension-title">Found a strong job? Apply faster.</h2>
              <p>
                Save your profile once, then autofill job applications in one
                click across company ATS forms and hiring platforms.
              </p>
            </div>
            <a
              className="extension-cta"
              href={CHROME_EXTENSION_URL}
              target="_blank"
              rel="noreferrer"
            >
              Install Chrome extension <span aria-hidden="true">&rarr;</span>
            </a>
          </section>

          <section className="builder section" aria-labelledby="builder-title">
            <div className="builder-avatar" aria-hidden="true">SS</div>
            <div className="builder-copy">
              <p className="eyebrow">Builder story</p>
              <h2 id="builder-title">Built by someone who got tired of the same pain.</h2>
              <blockquote>
                "Applied to 50+ jobs on LinkedIn. Got 2 replies. Both rejections.
                So I built the tool I needed."
              </blockquote>
              <div className="builder-meta">
                <strong>Sangamesh (San)</strong>
                <span>Backend Engineer, Bengaluru</span>
              </div>
              <div className="builder-links">
                <a href="https://x.com/SanguLingshetty" target="_blank" rel="noreferrer">
                  Twitter
                </a>
                <a href="https://www.linkedin.com/" target="_blank" rel="noreferrer">
                  LinkedIn
                </a>
              </div>
            </div>
          </section>

          <section className="signup section" id="signup" aria-labelledby="signup-title">
            <div className="signup-copy">
              <p className="eyebrow">Start free</p>
              <h2 id="signup-title">Wake up to your shortlist.</h2>
              <p>Free for engineers. No credit card.</p>
            </div>

            <form className="signup-form" onSubmit={handleSubmit}>
              <label>
                <span>Name</span>
                <input
                  name="name"
                  type="text"
                  value={form.name}
                  onChange={updateField}
                  placeholder="Your name"
                  autoComplete="name"
                  required
                />
              </label>

              <label>
                <span>Email</span>
                <input
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={updateField}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </label>

              <label>
                <span>Role</span>
                <select
                  name="job_role"
                  value={form.job_role}
                  onChange={updateField}
                  required
                >
                  <option value="">Select your role</option>
                  {PUBLIC_LAUNCH_ROLE_OPTIONS.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
                <small className="role-availability-note">More roles coming soon</small>
              </label>

              <label>
                <span>Experience</span>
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

              <button type="submit" disabled={loading}>
                {loading ? "Starting..." : "Start my job agent"}
                <span aria-hidden="true">&rarr;</span>
              </button>
              <p className="form-note">Delivered via Telegram. Cancel anytime.</p>

              {error ? <p className="form-error">{error}</p> : null}

              {telegramUrl ? (
                <div className="telegram-success">
                  <strong>Almost done. Connect Telegram.</strong>
                  <p>
                    Open the bot with your signup token. If Telegram drops the token,
                    paste the command below.
                  </p>
                  <div className="telegram-actions">
                    <a href={telegramAppUrl || telegramUrl}>Open Telegram</a>
                    <button type="button" onClick={copyStartCommand}>
                      {copyStatus || "Copy command"}
                    </button>
                  </div>
                  <code>{startCommand}</code>
                </div>
              ) : null}

              {activationStatus === "active" ? (
                <div className="telegram-success active">
                  <strong>Telegram connected.</strong>
                  <p>Your first shortlist will arrive in Telegram.</p>
                </div>
              ) : null}
            </form>
          </section>
        </main>
      </div>

      {previewFeedbackVisible ? (
        <div className="feedback-popover" role="dialog" aria-live="polite">
          <button
            className="feedback-close"
            type="button"
            aria-label="Close feedback"
            onClick={dismissPreviewFeedback}
            disabled={previewFeedbackSubmitting}
          >
            Not now
          </button>
          <p>Quick check</p>
          <h2>Do these jobs look worth applying to?</h2>
          <div className="feedback-actions">
            <button
              type="button"
              onClick={() => submitPreviewFeedback("yes")}
              disabled={previewFeedbackSubmitting}
            >
              Yes
            </button>
            <button
              type="button"
              onClick={() => submitPreviewFeedback("no")}
              disabled={previewFeedbackSubmitting}
            >
              No
            </button>
          </div>
          {previewFeedbackStatus ? (
            <span className="feedback-status">{previewFeedbackStatus}</span>
          ) : null}
        </div>
      ) : null}

      <style jsx>{`
        :global(*) {
          box-sizing: border-box;
        }

        :global(html) {
          scroll-behavior: smooth;
          background: #071113;
          overflow-x: hidden;
        }

        :global(body) {
          margin: 0;
          background: #071113;
          color: #f8fafc;
          font-family:
            Inter, "Segoe UI", Roboto, "Helvetica Neue", Arial, ui-sans-serif,
            system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
          font-size: 16px;
          line-height: 1.6;
          overflow-x: hidden;
        }

        :global(a) {
          color: inherit;
        }

        :global(button),
        :global(input),
        :global(select) {
          font: inherit;
        }

        .role-availability-note {
          color: #64748b;
          font-size: 0.78rem;
          font-weight: 700;
        }

        .page-shell {
          min-height: 100vh;
          overflow: hidden;
          width: 100%;
          max-width: 100%;
          background: #071113;
          animation: fade-in 0.42s ease both;
        }

        .topbar {
          display: flex;
          width: calc(100% - 32px);
          max-width: 1100px;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          margin: 0 auto;
          padding: 22px 0;
        }

        .brand {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          color: #ffffff;
          font-size: 0.98rem;
          font-weight: 800;
          text-decoration: none;
        }

        .brand img {
          width: 30px;
          height: 30px;
          border-radius: 8px;
        }

        .topbar-cta,
        .primary-cta,
        .extension-cta,
        .preview-form button,
        .pro-waitlist-form button,
        .signup-form button,
        .telegram-actions a,
        .telegram-actions button {
          display: inline-flex;
          min-height: 46px;
          align-items: center;
          justify-content: center;
          gap: 8px;
          border: 1px solid #22c55e;
          border-radius: 8px;
          background: #22c55e;
          color: #04130a;
          cursor: pointer;
          font-weight: 850;
          letter-spacing: 0;
          text-decoration: none;
        }

        .topbar-cta {
          min-height: 40px;
          padding: 0 16px;
          font-size: 0.92rem;
        }

        .section {
          width: calc(100% - 32px);
          max-width: 1100px;
          margin: 0 auto;
          padding: 92px 0;
        }

        .hero {
          display: grid;
          min-height: calc(100vh - 84px);
          place-items: center;
          padding-top: 44px;
          text-align: center;
        }

        .hero-inner {
          width: 100%;
          max-width: 860px;
        }

        .eyebrow {
          margin: 0 0 14px;
          color: #22c55e;
          font-size: 0.78rem;
          font-weight: 850;
          letter-spacing: 0;
          text-transform: uppercase;
        }

        h1,
        h2,
        h3,
        p {
          margin-top: 0;
        }

        h1 {
          display: grid;
          gap: 4px;
          max-width: 880px;
          margin-bottom: 22px;
          color: #ffffff;
          font-size: 56px;
          font-weight: 850;
          letter-spacing: 0;
          line-height: 1.02;
        }

        .hero-copy {
          max-width: 680px;
          margin: 0 auto 30px;
          color: #cbd5e1;
          font-size: 18px;
          line-height: 1.65;
          overflow-wrap: break-word;
        }

        .primary-cta {
          min-height: 54px;
          padding: 0 24px;
          font-size: 1rem;
        }

        .hero-note {
          margin: 18px 0 0;
          color: #94a3b8;
          font-size: 0.94rem;
          overflow-wrap: break-word;
        }

        .proof-bar {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          width: 100%;
          border-block: 1px solid rgba(255, 255, 255, 0.08);
          background: #0b181b;
        }

        .proof-bar div {
          display: grid;
          min-height: 116px;
          place-items: center;
          gap: 4px;
          padding: 22px;
          border-right: 1px solid rgba(255, 255, 255, 0.08);
          text-align: center;
        }

        .proof-bar div:last-child {
          border-right: 0;
        }

        .proof-bar strong {
          color: #ffffff;
          font-size: 44px;
          line-height: 1;
        }

        .proof-bar span {
          color: #94a3b8;
          font-size: 0.95rem;
        }

        .proof-bar small {
          color: #5eead4;
          font-size: 0.78rem;
          font-weight: 800;
        }

        .preview-panel {
          overflow: hidden;
          max-width: 100%;
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 8px;
          background: #0b181b;
        }

        .preview-form {
          display: grid;
          grid-template-columns: minmax(190px, 1.1fr) minmax(160px, 0.85fr) minmax(150px, 0.8fr) auto;
          gap: 12px;
          min-width: 0;
          padding: 20px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        }

        .preview-form label {
          display: grid;
          gap: 7px;
        }

        .preview-form label span {
          color: #94a3b8;
          font-size: 0.78rem;
          font-weight: 850;
          text-transform: uppercase;
        }

        .preview-form input,
        .preview-form select {
          width: 100%;
          min-height: 48px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 8px;
          background: #071113;
          color: #ffffff;
          outline: none;
          padding: 0 12px;
        }

        .preview-form input:focus,
        .preview-form select:focus {
          border-color: #22c55e;
          box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.16);
        }

        .preview-form button {
          align-self: end;
          min-height: 48px;
          padding: 0 18px;
        }

        .preview-form button:disabled {
          cursor: not-allowed;
          opacity: 0.65;
        }

        .preview-error,
        .preview-notice,
        .preview-empty {
          margin: 18px 20px 0;
          color: #fca5a5;
          font-weight: 760;
        }

        .preview-notice {
          color: #86efac;
          overflow-wrap: anywhere;
        }

        .preview-fill-state {
          margin: 16px 20px 0;
          color: #a7f3d0;
          font-size: 0.92rem;
          font-weight: 850;
          overflow-wrap: anywhere;
        }

        .preview-empty {
          color: #cbd5e1;
        }

        .preview-loading-state {
          display: flex;
          min-height: 78px;
          align-items: center;
          margin: 20px;
          padding: 18px;
          border: 1px solid rgba(34, 197, 94, 0.22);
          border-radius: 8px;
          background: rgba(34, 197, 94, 0.06);
        }

        .preview-loading-state span {
          color: #ffffff;
          font-size: 0.98rem;
          font-weight: 850;
          line-height: 1.4;
          overflow-wrap: anywhere;
        }

        .preview-stats {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        }

        .preview-stats div {
          display: grid;
          min-height: 92px;
          place-items: center;
          gap: 2px;
          padding: 14px;
          border-right: 1px solid rgba(255, 255, 255, 0.1);
          text-align: center;
        }

        .preview-stats div:last-child {
          border-right: 0;
        }

        .preview-stats strong {
          color: #ffffff;
          font-size: 30px;
          line-height: 1;
        }

        .preview-stats span {
          color: #94a3b8;
          font-size: 0.84rem;
        }

        .preview-results {
          display: grid;
          gap: 28px;
          min-width: 0;
          padding: 24px;
        }

        .preview-lane {
          display: grid;
          gap: 14px;
        }

        .preview-lane-head {
          display: flex;
          align-items: end;
          justify-content: space-between;
          gap: 16px;
        }

        .preview-lane-head p {
          margin-bottom: 5px;
          color: #22c55e;
          font-size: 0.78rem;
          font-weight: 850;
          text-transform: uppercase;
        }

        .preview-lane-head h3 {
          margin-bottom: 0;
          color: #ffffff;
          font-size: 24px;
          line-height: 1.18;
        }

        .preview-lane-head > span {
          min-width: max-content;
          min-height: 34px;
          padding: 6px 10px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 8px;
          color: #ffffff;
          font-size: 0.84rem;
          font-weight: 850;
        }

        .preview-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
          gap: 14px;
        }

        .preview-job {
          display: grid;
          gap: 14px;
          min-height: 278px;
          padding: 20px;
          border: 1px solid #d1d5db;
          border-radius: 8px;
          background: #ffffff;
          color: #071113;
        }

        .preview-job-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .preview-job-top span,
        .preview-job-top strong {
          min-height: 28px;
          padding: 4px 9px;
          border: 1px solid #d1d5db;
          border-radius: 8px;
          color: #071113;
          font-size: 0.76rem;
          font-weight: 850;
        }

        .preview-job p {
          margin: 0;
          color: #111827;
          font-weight: 850;
        }

        .preview-job h3 {
          margin: 0;
          color: #020617;
          font-size: 24px;
          line-height: 1.15;
        }

        .preview-job-meta {
          color: #334155;
          font-size: 0.95rem;
          line-height: 1.45;
        }

        .preview-tags {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .preview-tags span {
          padding: 4px 9px;
          border: 1px solid #d1d5db;
          border-radius: 999px;
          color: #111827;
          font-size: 0.76rem;
          font-weight: 800;
        }

        .preview-job a {
          display: inline-flex;
          min-height: 42px;
          align-items: center;
          justify-content: center;
          align-self: end;
          justify-self: start;
          margin-top: auto;
          padding: 0 18px;
          border-radius: 8px;
          background: #071113;
          color: #ffffff;
          font-weight: 850;
          text-decoration: none;
        }

        :global(.preview-lane) {
          box-sizing: border-box;
          display: grid;
          gap: 14px;
          min-width: 0;
        }

        :global(.preview-lane-head) {
          box-sizing: border-box;
          display: flex;
          align-items: end;
          justify-content: space-between;
          gap: 16px;
        }

        :global(.preview-lane-head p) {
          margin: 0 0 5px;
          color: #22c55e;
          font-size: 0.78rem;
          font-weight: 850;
          text-transform: uppercase;
        }

        :global(.preview-lane-head h3) {
          margin: 0;
          color: #ffffff;
          font-size: 24px;
          line-height: 1.18;
        }

        :global(.preview-lane-head > span) {
          min-width: max-content;
          min-height: 34px;
          padding: 6px 10px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 8px;
          color: #ffffff;
          font-size: 0.84rem;
          font-weight: 850;
        }

        :global(.preview-grid) {
          box-sizing: border-box;
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
          gap: 14px;
          min-width: 0;
        }

        :global(.preview-job) {
          box-sizing: border-box;
          display: grid;
          gap: 14px;
          width: 100%;
          min-width: 0;
          max-width: 100%;
          min-height: 278px;
          padding: 20px;
          border: 1px solid #d1d5db;
          border-radius: 8px;
          background: #ffffff;
          color: #071113;
        }

        :global(.preview-job *) {
          box-sizing: border-box;
          min-width: 0;
        }

        :global(.preview-job-top) {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        :global(.preview-job-top span),
        :global(.preview-job-top strong) {
          min-height: 28px;
          padding: 4px 9px;
          border: 1px solid #d1d5db;
          border-radius: 8px;
          color: #071113;
          font-size: 0.76rem;
          font-weight: 850;
        }

        :global(.preview-job p) {
          margin: 0;
          color: #111827;
          font-weight: 850;
        }

        :global(.preview-job h3) {
          margin: 0;
          color: #020617;
          font-size: 24px;
          line-height: 1.15;
          overflow-wrap: anywhere;
        }

        :global(.preview-job-meta) {
          color: #334155;
          font-size: 0.95rem;
          line-height: 1.45;
          overflow-wrap: anywhere;
        }

        :global(.preview-tags) {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        :global(.preview-tags span) {
          padding: 4px 9px;
          border: 1px solid #d1d5db;
          border-radius: 999px;
          color: #111827;
          font-size: 0.76rem;
          font-weight: 800;
        }

        :global(.preview-job a) {
          display: inline-flex;
          min-height: 42px;
          align-items: center;
          justify-content: center;
          align-self: end;
          justify-self: start;
          margin-top: auto;
          padding: 0 18px;
          border-radius: 8px;
          background: #071113;
          color: #ffffff;
          font-weight: 850;
          text-decoration: none;
        }

        .section-heading {
          width: 100%;
          max-width: 680px;
          margin-bottom: 34px;
        }

        .section-heading h2,
        .signup-copy h2,
        .builder-copy h2 {
          margin-bottom: 0;
          color: #ffffff;
          font-size: 32px;
          font-weight: 820;
          letter-spacing: 0;
          line-height: 1.06;
          overflow-wrap: break-word;
        }

        .compare-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          overflow: hidden;
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 8px;
          background: #0b181b;
        }

        .compare-column {
          padding: 34px;
        }

        .compare-column + .compare-column {
          border-left: 1px solid rgba(255, 255, 255, 0.1);
        }

        .compare-column h3 {
          margin-bottom: 24px;
          color: #ffffff;
          font-size: 1.25rem;
        }

        .compare-column ul {
          display: grid;
          gap: 18px;
          margin: 0;
          padding: 0;
          list-style: none;
        }

        .compare-column li {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          color: #cbd5e1;
        }

        .compare-column li span {
          display: inline-grid;
          width: 24px;
          height: 24px;
          flex: 0 0 24px;
          place-items: center;
          border-radius: 999px;
          font-size: 0.82rem;
          font-weight: 900;
          line-height: 1;
        }

        .bad li span {
          border: 1px solid rgba(248, 113, 113, 0.5);
          color: #f87171;
        }

        .good li span {
          border: 1px solid rgba(34, 197, 94, 0.55);
          color: #22c55e;
        }

        .steps-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 8px;
          background: #0b181b;
        }

        .step {
          min-height: 230px;
          padding: 30px;
        }

        .step + .step {
          border-left: 1px solid rgba(255, 255, 255, 0.1);
        }

        .step span {
          color: #22c55e;
          font-size: 0.82rem;
          font-weight: 850;
        }

        .step h3 {
          margin: 46px 0 10px;
          color: #ffffff;
          font-size: 1.35rem;
          line-height: 1.2;
        }

        .step p {
          margin-bottom: 0;
          color: #94a3b8;
        }

        .pricing {
          display: grid;
          gap: 28px;
        }

        .pricing-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          overflow: hidden;
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 8px;
          background: #0b181b;
        }

        .pricing-card {
          display: grid;
          align-content: start;
          gap: 28px;
          min-height: 380px;
          padding: 34px;
        }

        .pricing-card + .pricing-card {
          border-left: 1px solid rgba(255, 255, 255, 0.1);
        }

        .pricing-card.pro {
          background: rgba(34, 197, 94, 0.04);
        }

        .pricing-card-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 18px;
        }

        .pricing-card-head p {
          margin-bottom: 8px;
          color: #94a3b8;
          font-size: 0.82rem;
          font-weight: 850;
          text-transform: uppercase;
        }

        .pricing-card-head strong {
          display: block;
          color: #ffffff;
          font-size: 34px;
          line-height: 1.05;
        }

        .coming-soon-badge {
          min-width: max-content;
          padding: 6px 10px;
          border: 1px solid rgba(34, 197, 94, 0.55);
          border-radius: 999px;
          color: #86efac;
          font-size: 0.74rem;
          font-weight: 850;
          text-transform: uppercase;
        }

        .pricing-card ul {
          display: grid;
          gap: 16px;
          margin: 0;
          padding: 0;
          list-style: none;
        }

        .pricing-card li {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          color: #cbd5e1;
          line-height: 1.45;
        }

        .pricing-card li span {
          display: inline-grid;
          width: 24px;
          height: 24px;
          flex: 0 0 24px;
          place-items: center;
          border: 1px solid rgba(34, 197, 94, 0.55);
          border-radius: 999px;
          color: #22c55e;
          font-size: 0.82rem;
          font-weight: 900;
          line-height: 1;
        }

        .pro-waitlist-form {
          display: grid;
          gap: 10px;
          margin-top: 4px;
          padding-top: 24px;
          border-top: 1px solid rgba(255, 255, 255, 0.1);
        }

        .pro-waitlist-form label {
          color: #ffffff;
          font-size: 0.94rem;
          font-weight: 850;
        }

        .pro-waitlist-row {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 10px;
        }

        .pro-waitlist-form input {
          width: 100%;
          min-height: 46px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 8px;
          background: #071113;
          color: #ffffff;
          outline: none;
          padding: 0 14px;
        }

        .pro-waitlist-form input:focus {
          border-color: #22c55e;
          box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.16);
        }

        .pro-waitlist-form input::placeholder {
          color: #64748b;
        }

        .pro-waitlist-form button {
          min-width: 96px;
          padding: 0 16px;
        }

        .pro-waitlist-form button:disabled,
        .pro-waitlist-form input:disabled {
          cursor: not-allowed;
          opacity: 0.7;
        }

        .pro-waitlist-status {
          margin: 0;
          font-size: 0.9rem;
          font-weight: 800;
        }

        .pro-waitlist-status.success {
          color: #86efac;
        }

        .pro-waitlist-status.error {
          color: #fca5a5;
        }

        .sample {
          display: grid;
          grid-template-columns: minmax(0, 0.8fr) minmax(320px, 1fr);
          align-items: center;
          gap: 42px;
        }

        .telegram-card {
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 8px;
          background: #f8fafc;
          color: #071113;
          overflow: hidden;
        }

        .telegram-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          padding: 18px 20px;
          border-bottom: 1px solid #dbe3ea;
          background: #ffffff;
        }

        .telegram-head span {
          color: #475569;
          font-size: 0.86rem;
          font-weight: 800;
        }

        .telegram-head strong {
          color: #15803d;
          font-size: 0.86rem;
        }

        .telegram-body {
          padding: 28px 24px;
        }

        .telegram-body p {
          margin-bottom: 6px;
          color: #334155;
          font-weight: 850;
        }

        .telegram-body h3 {
          margin-bottom: 22px;
          color: #071113;
          font-size: 40px;
          line-height: 1.05;
        }

        .tag-row {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .tag-row span {
          min-height: 30px;
          padding: 5px 10px;
          border: 1px solid #cbd5e1;
          border-radius: 999px;
          color: #0f172a;
          font-size: 0.82rem;
          font-weight: 750;
        }

        .telegram-card > a {
          display: flex;
          min-height: 58px;
          align-items: center;
          justify-content: center;
          border-top: 1px solid #dbe3ea;
          background: #071113;
          color: #ffffff;
          font-weight: 850;
          text-decoration: none;
        }

        .extension {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          align-items: center;
          gap: 28px;
          padding-top: 50px;
          padding-bottom: 50px;
          border-top: 1px solid rgba(255, 255, 255, 0.1);
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        }

        .extension-copy {
          max-width: 700px;
        }

        .extension-copy h2 {
          margin-bottom: 14px;
          color: #ffffff;
          font-size: 32px;
          font-weight: 820;
          letter-spacing: 0;
          line-height: 1.06;
          overflow-wrap: break-word;
        }

        .extension-copy p:last-child {
          margin: 0;
          color: #94a3b8;
          line-height: 1.6;
        }

        .extension-cta {
          min-width: max-content;
          min-height: 52px;
          padding: 0 20px;
        }

        .builder {
          display: grid;
          grid-template-columns: 168px minmax(0, 1fr);
          align-items: start;
          gap: 34px;
        }

        .builder-avatar {
          display: grid;
          width: 144px;
          aspect-ratio: 1;
          place-items: center;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 999px;
          background: #0b181b;
          color: #22c55e;
          font-size: 2rem;
          font-weight: 900;
        }

        .builder-copy {
          max-width: 760px;
        }

        blockquote {
          margin: 28px 0;
          color: #e2e8f0;
          font-size: 30px;
          font-weight: 700;
          line-height: 1.25;
        }

        .builder-meta {
          display: grid;
          gap: 2px;
          color: #cbd5e1;
        }

        .builder-meta strong {
          color: #ffffff;
        }

        .builder-links {
          display: flex;
          gap: 12px;
          margin-top: 18px;
        }

        .builder-links a {
          min-height: 38px;
          padding: 7px 12px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 8px;
          color: #e2e8f0;
          font-size: 0.92rem;
          font-weight: 760;
          text-decoration: none;
        }

        .signup {
          display: grid;
          grid-template-columns: minmax(0, 0.8fr) minmax(340px, 1fr);
          align-items: start;
          gap: 42px;
          padding-bottom: 112px;
        }

        .signup-copy p:last-child {
          margin: 16px 0 0;
          color: #94a3b8;
        }

        .signup-form {
          display: grid;
          gap: 16px;
          padding: 26px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 8px;
          background: #0b181b;
        }

        .signup-form label {
          display: grid;
          gap: 8px;
        }

        .signup-form label span {
          color: #cbd5e1;
          font-size: 0.88rem;
          font-weight: 800;
        }

        .signup-form input,
        .signup-form select {
          width: 100%;
          min-height: 50px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 8px;
          background: #071113;
          color: #ffffff;
          outline: none;
          padding: 0 14px;
        }

        .signup-form input:focus,
        .signup-form select:focus {
          border-color: #22c55e;
          box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.16);
        }

        .signup-form input::placeholder {
          color: #64748b;
        }

        .signup-form > button {
          width: 100%;
          margin-top: 4px;
        }

        .signup-form > button:disabled {
          cursor: not-allowed;
          opacity: 0.65;
        }

        .form-note {
          margin: -4px 0 0;
          color: #94a3b8;
          font-size: 0.9rem;
          text-align: center;
        }

        .form-error {
          margin: 0;
          color: #fca5a5;
          font-weight: 760;
        }

        .telegram-success {
          display: grid;
          gap: 12px;
          margin-top: 8px;
          padding: 18px;
          border: 1px solid rgba(34, 197, 94, 0.32);
          border-radius: 8px;
          background: rgba(34, 197, 94, 0.08);
        }

        .telegram-success strong {
          color: #ffffff;
        }

        .telegram-success p {
          margin: 0;
          color: #cbd5e1;
        }

        .telegram-actions {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }

        .telegram-actions button {
          min-height: 44px;
        }

        code {
          display: block;
          overflow-wrap: anywhere;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 8px;
          background: #071113;
          color: #e2e8f0;
          padding: 12px;
          font-size: 0.9rem;
        }

        .feedback-popover {
          position: fixed;
          right: 20px;
          bottom: 20px;
          z-index: 50;
          display: grid;
          width: min(360px, calc(100vw - 32px));
          gap: 12px;
          padding: 18px;
          border: 1px solid rgba(34, 197, 94, 0.34);
          border-radius: 8px;
          background: #0b181b;
          box-shadow: 0 18px 50px rgba(0, 0, 0, 0.32);
        }

        .feedback-popover p {
          margin: 0;
          color: #22c55e;
          font-size: 0.78rem;
          font-weight: 850;
          text-transform: uppercase;
        }

        .feedback-popover h2 {
          margin: 0;
          color: #ffffff;
          font-size: 20px;
          line-height: 1.2;
        }

        .feedback-close {
          justify-self: end;
          border: 0;
          background: transparent;
          color: #94a3b8;
          cursor: pointer;
          font-size: 0.82rem;
          font-weight: 850;
        }

        .feedback-actions {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }

        .feedback-actions button {
          min-height: 42px;
          border: 1px solid rgba(34, 197, 94, 0.55);
          border-radius: 8px;
          background: #22c55e;
          color: #04130a;
          cursor: pointer;
          font-weight: 850;
        }

        .feedback-actions button:last-child {
          border-color: rgba(255, 255, 255, 0.16);
          background: #071113;
          color: #e2e8f0;
        }

        .feedback-actions button:disabled,
        .feedback-close:disabled {
          cursor: not-allowed;
          opacity: 0.65;
        }

        .feedback-status {
          color: #86efac;
          font-size: 0.88rem;
          font-weight: 800;
        }

        @keyframes fade-in {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @media (max-width: 900px) {
          .section {
            padding: 72px 0;
          }

          .hero {
            min-height: auto;
            padding-top: 78px;
            padding-bottom: 96px;
          }

          .proof-bar {
            grid-template-columns: 1fr;
          }

          .proof-bar div {
            border-right: 0;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          }

          .proof-bar div:last-child {
            border-bottom: 0;
          }

          .preview-form {
            grid-template-columns: 1fr 1fr;
          }

          .preview-form button {
            grid-column: 1 / -1;
          }

          .compare-grid,
          .steps-grid,
          .pricing-grid,
          .sample,
          .extension,
          .builder,
          .signup {
            grid-template-columns: 1fr;
          }

          .compare-column + .compare-column,
          .step + .step,
          .pricing-card + .pricing-card {
            border-left: 0;
            border-top: 1px solid rgba(255, 255, 255, 0.1);
          }

          .pro-waitlist-row {
            grid-template-columns: 1fr;
          }

          .builder-avatar {
            width: 112px;
          }
        }

        @media (max-width: 560px) {
          .topbar {
            width: calc(100% - 24px);
            padding: 16px 0;
          }

          .brand img {
            width: 28px;
            height: 28px;
          }

          .topbar-cta {
            display: none;
          }

          .section {
            width: calc(100% - 24px);
            padding: 58px 0;
          }

          h1 {
            max-width: 330px;
            margin-right: auto;
            margin-left: auto;
            font-size: 32px;
            line-height: 1.06;
            overflow-wrap: normal;
          }

          .hero-copy {
            max-width: 330px;
            font-size: 16px;
          }

          .hero-note {
            max-width: 310px;
            margin-right: auto;
            margin-left: auto;
          }

          .proof-bar strong {
            font-size: 36px;
          }

          .preview-form,
          .preview-stats {
            grid-template-columns: 1fr;
          }

          .preview-form {
            padding: 18px;
          }

          .preview-results {
            padding: 16px 10px;
          }

          .preview-lane-head {
            align-items: flex-start;
            flex-direction: column;
          }

          :global(.preview-lane-head) {
            align-items: flex-start;
            flex-direction: column;
          }

          .preview-grid {
            grid-template-columns: 1fr;
          }

          :global(.preview-grid) {
            grid-template-columns: 1fr;
          }

          .preview-job {
            min-height: 0;
          }

          :global(.preview-job) {
            min-height: 0;
            padding: 18px;
          }

          :global(.preview-job h3) {
            font-size: 21px;
            line-height: 1.18;
          }

          .preview-job-top {
            align-items: flex-start;
            flex-direction: column;
          }

          :global(.preview-job-top) {
            align-items: flex-start;
            flex-direction: column;
          }

          .section-heading h2,
          .extension-copy h2,
          .signup-copy h2,
          .builder-copy h2 {
            max-width: 330px;
            font-size: 28px;
            overflow-wrap: normal;
          }

          .telegram-body h3 {
            font-size: 32px;
          }

          blockquote {
            font-size: 22px;
          }

          .hero {
            padding-top: 56px;
            padding-bottom: 82px;
          }

          .compare-column,
          .step,
          .pricing-card,
          .signup-form {
            padding: 22px;
          }

          .pricing-card {
            min-height: 0;
          }

          .pricing-card-head {
            flex-direction: column;
          }

          .pricing-card-head strong {
            font-size: 30px;
          }

          .extension-cta {
            width: 100%;
            min-width: 0;
          }

          .telegram-head,
          .telegram-actions {
            display: grid;
            grid-template-columns: 1fr;
          }

          .telegram-head {
            align-items: flex-start;
          }

          .signup {
            padding-bottom: 78px;
          }

          .feedback-popover {
            right: 12px;
            bottom: 12px;
            width: calc(100vw - 24px);
          }
        }
      `}</style>
    </>
  );
}
