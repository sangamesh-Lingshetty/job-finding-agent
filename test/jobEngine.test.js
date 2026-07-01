const test = require("node:test");
const assert = require("node:assert/strict");

const engine = require("../frontend/lib/jobEngine");

const juniorIndiaUser = {
  id: "u1",
  job_role: "Backend Engineer",
  keywords: ["node", "typescript"],
  location: "India / Remote",
  experience_level: "0-2 years",
};

test("rejects Dublin jobs for India remote users before scoring", () => {
  const job = {
    id: "stripe-dublin",
    title: "Backend Engineer",
    company: "Stripe",
    location: "Dublin, Ireland",
    description: "Build backend services with Node.js and TypeScript.",
    source: "Greenhouse",
    url: "https://example.com/stripe",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
  assert.equal(engine.isLocationEligibleForUser(job, juniorIndiaUser), false);
  assert.equal(engine.matchesJobForUser(job, juniorIndiaUser), false);
});

test("keeps vague APAC roles possible but not verified for delivery", () => {
  const job = {
    id: "binance-apac",
    title: "Java Backend Engineer",
    company: "Binance",
    location: "APAC Remote",
    description: "Remote backend role for APAC time zones.",
    source: "Lever",
    url: "https://example.com/binance",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_possible");
  assert.equal(engine.isLocationEligibleForUser(job, juniorIndiaUser), true);
  assert.equal(engine.isVerifiedLocationEligibleForUser(job, juniorIndiaUser), false);
});

test("rejects senior titles for 0-2 YOE users", () => {
  const job = {
    id: "senior-backend",
    title: "Senior Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Node.js, TypeScript, APIs.",
    source: "Ashby",
    url: "https://example.com/senior",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, juniorIndiaUser);
  assert.equal(fit.status, "experience_rejected");
  assert.equal(fit.hidden, true);
  assert.equal(engine.matchesJobForUser(job, juniorIndiaUser), false);
});

test("rejects explicit 8 YOE roles for 0-2 YOE users", () => {
  const job = {
    id: "eight-yoe",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Must have 8+ YOE building distributed backend systems.",
    source: "Greenhouse",
    url: "https://example.com/eight",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, juniorIndiaUser);
  assert.equal(engine.extractRequiredYears(job).min, 8);
  assert.equal(fit.status, "experience_rejected");
  assert.equal(engine.matchesJobForUser(job, juniorIndiaUser), false);
});

test("labels jobs with no hard YOE as open level instead of fake fit", () => {
  const job = {
    id: "open-level",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Work on Node.js APIs and TypeScript services.",
    source: "Ashby",
    url: "https://example.com/open",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, juniorIndiaUser);
  const badges = engine.getTrustBadges(job, juniorIndiaUser).map((badge) => badge.label);

  assert.equal(fit.status, "open_level");
  assert.ok(badges.includes("India Remote Verified"));
  assert.ok(badges.includes("Open-Level Role"));
});

test("rejects non-engineering business roles even when a full stack keyword matches", () => {
  const fullStackIndiaUser = {
    id: "u2",
    job_role: "Full Stack Engineer",
    keywords: ["node.js", "express.js", "aws", "llm", "database", "mongodb"],
    location: "India / Remote",
    experience_level: "0-2 years",
  };

  const job = {
    id: "startup-partnerships",
    title: "Startup Partnerships - India",
    company: "Example",
    location: "India",
    description: "Work with AI startups and developer communities.",
    source: "Lever",
    url: "https://example.com/partnerships",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, fullStackIndiaUser), "role");
  assert.equal(engine.matchesJobForUser(job, fullStackIndiaUser), false);
});

test("rejects finance roles from full stack previews", () => {
  const fullStackIndiaUser = {
    id: "u3",
    job_role: "Full Stack Engineer",
    keywords: ["node", "database", "aws"],
    location: "India / Remote",
    experience_level: "0-2 years",
  };

  const job = {
    id: "tax-analyst",
    title: "Indirect Tax Analyst",
    company: "Example",
    location: "Remote India",
    description: "Own tax systems, database checks, and reporting workflows.",
    source: "Greenhouse",
    url: "https://example.com/tax",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, fullStackIndiaUser), "role");
});

test("rejects devops roles for full stack users", () => {
  const fullStackIndiaUser = {
    id: "u4",
    job_role: "Full Stack Engineer",
    keywords: ["node", "aws"],
    location: "India / Remote",
    experience_level: "0-2 years",
  };

  const job = {
    id: "devops-platform",
    title: "DevOps & Platform Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build AWS infrastructure, CI/CD, Kubernetes, and internal tooling.",
    source: "Ashby",
    url: "https://example.com/devops",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, fullStackIndiaUser), "role");
});

test("accepts a real full stack India remote job", () => {
  const fullStackIndiaUser = {
    id: "u5",
    job_role: "Full Stack Engineer",
    keywords: ["node", "react", "mongodb", "aws"],
    location: "India / Remote",
    experience_level: "0-2 years",
  };

  const job = {
    id: "full-stack-india",
    title: "Full Stack Engineer",
    company: "Example",
    location: "Remote India",
    description:
      "Build React, Node.js, Express APIs, MongoDB data models, and AWS services.",
    source: "Greenhouse",
    url: "https://example.com/full-stack",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, fullStackIndiaUser), "");
  assert.equal(engine.matchesJobForUser(job, fullStackIndiaUser), true);
});

test("accepts India API jobs only when the profile gates are strong", () => {
  const fullStackIndiaUser = {
    id: "u6",
    job_role: "Full Stack Engineer",
    keywords: ["node", "react", "mongodb"],
    location: "India / Remote",
    experience_level: "0-2 years",
  };

  const job = {
    id: "adzuna-in-full-stack",
    title: "Full Stack Developer",
    company: "Example India",
    location: "Bengaluru, Karnataka, India",
    description: "Build React web apps, Node.js APIs, and MongoDB features.",
    source: "AdzunaIndia",
    url: "https://example.com/india-full-stack",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_verified");
  assert.equal(engine.getProfileRejectionReason(job, fullStackIndiaUser), "");
  assert.equal(engine.matchesJobForUser(job, fullStackIndiaUser), true);
});

test("software engineer profile accepts backend and frontend engineering roles", () => {
  const softwareIndiaUser = {
    id: "u7",
    job_role: "Software Engineer",
    keywords: ["node", "react", "typescript"],
    location: "India / Remote",
    experience_level: "0-2 years",
  };

  const backendJob = {
    id: "software-backend",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build Node.js, TypeScript APIs, and React-facing services.",
    source: "Greenhouse",
    url: "https://example.com/backend",
    posted: new Date().toISOString(),
  };
  const frontendJob = {
    id: "software-frontend",
    title: "Frontend Developer",
    company: "Example",
    location: "Bengaluru, India",
    description: "Build React and TypeScript user experiences with API integrations.",
    source: "Ashby",
    url: "https://example.com/frontend",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(backendJob, softwareIndiaUser), "");
  assert.equal(engine.getProfileRejectionReason(frontendJob, softwareIndiaUser), "");
  assert.equal(engine.matchesJobForUser(backendJob, softwareIndiaUser), true);
  assert.equal(engine.matchesJobForUser(frontendJob, softwareIndiaUser), true);
});

test("software engineer profile does not accept devops unless explicitly requested", () => {
  const softwareIndiaUser = {
    id: "u8",
    job_role: "Software Engineer",
    keywords: ["node", "react", "typescript"],
    location: "India / Remote",
    experience_level: "0-2 years",
  };

  const job = {
    id: "software-devops",
    title: "DevOps Engineer",
    company: "Example",
    location: "Remote India",
    description: "Own Kubernetes, Terraform, AWS, CI/CD, and infrastructure.",
    source: "Lever",
    url: "https://example.com/devops-software",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, softwareIndiaUser), "role");
});

test("explicit backend keyword broadens frontend profile to backend matches", () => {
  const frontendIndiaUser = {
    id: "u9",
    job_role: "Frontend Engineer",
    keywords: ["backend", "node", "react"],
    location: "India / Remote",
    experience_level: "0-2 years",
  };

  const job = {
    id: "frontend-user-backend-keyword",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build Node.js APIs that power React frontend workflows.",
    source: "Greenhouse",
    url: "https://example.com/backend-keyword",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, frontendIndiaUser), "");
  assert.equal(engine.matchesJobForUser(job, frontendIndiaUser), true);
});
