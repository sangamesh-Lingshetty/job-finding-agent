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

test("decision queue keeps Apply Today exact, direct, remote, and company-capped", () => {
  const now = new Date().toISOString();
  const recentBackup = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const exactJob = (id, specialty) => ({
    id,
    title: `Backend Engineer - ${specialty}`,
    company: "Anchor Systems",
    location: "Remote India",
    description: "Build Node.js and TypeScript APIs for a product engineering team.",
    source: "ProductCompanyRadar",
    url: `https://example.com/${id}`,
    posted: now,
    first_seen: now,
    last_seen: now,
  });
  const queue = engine.buildUserDecisionQueue(
    [
      exactJob("exact-one", "Payments"),
      exactJob("exact-two", "Platform"),
      exactJob("exact-three", "Data Services"),
      {
        id: "full-stack-backup",
        title: "Full Stack Engineer",
        company: "Backup Co",
        location: "Remote India",
        description: "Build Node.js, TypeScript APIs, and product workflows.",
        source: "Ashby",
        url: "https://example.com/full-stack-backup",
        posted: recentBackup,
        first_seen: now,
        last_seen: now,
      },
      {
        id: "onsite-backup",
        title: "Backend Engineer",
        company: "India Product Co",
        location: "Bengaluru, India",
        description: "Build Node.js and TypeScript platform APIs.",
        source: "Greenhouse",
        url: "https://example.com/onsite-backup",
        posted: recentBackup,
        first_seen: now,
        last_seen: now,
      },
    ],
    juniorIndiaUser,
  );

  assert.equal(queue.applyToday.length, 2);
  assert.ok(queue.applyToday.every((item) => item.roleMatch === "exact"));
  assert.ok(queue.applyToday.every((item) => item.directAts));
  assert.ok(queue.applyToday.every((item) => item.locationFit.status === "india_remote_verified"));
  assert.ok(queue.goodBackup.some((item) => item.job.id === "full-stack-backup"));
  assert.equal(queue.goodBackup.some((item) => item.job.id === "onsite-backup"), false);
  assert.equal(queue.breakdown.location, 1);
});

test("onsite India jobs require explicit onsite user preference", () => {
  const now = new Date().toISOString();
  const onsiteJob = {
    id: "onsite-explicit",
    title: "Backend Engineer",
    company: "India Product Co",
    location: "Bengaluru, India",
    description: "Build Node.js and TypeScript platform APIs.",
    source: "Greenhouse",
    url: "https://example.com/onsite-explicit",
    posted: now,
    first_seen: now,
    last_seen: now,
  };

  assert.equal(engine.isVerifiedLocationEligibleForUser(onsiteJob, juniorIndiaUser), false);
  assert.equal(
    engine.isVerifiedLocationEligibleForUser(onsiteJob, {
      ...juniorIndiaUser,
      location: "Onsite India",
    }),
    true,
  );
});

test("blocked staffing-style companies cannot leak from cache into delivery", () => {
  const now = new Date().toISOString();
  const job = {
    id: "blocked-smart-working",
    title: "Full-Stack Web Engineer (Remote, Full-Time)",
    company: "Smart Working Solutions",
    location: "Remote India",
    description: "Build Node.js and TypeScript software for remote product work.",
    source: "ProductCompanyRadar",
    url: "https://jobs.lever.co/smart-working-solutions/blocked-smart-working",
    posted: now,
    first_seen: now,
    last_seen: now,
  };

  const queue = engine.buildUserDecisionQueue([job], juniorIndiaUser);

  assert.equal(engine.getProfileRejectionReason(job, juniorIndiaUser, { skipFresh: true }), "blocked");
  assert.equal(engine.scoreOpportunityForUser(job, juniorIndiaUser, { skipFresh: true }), 0);
  assert.equal(queue.applyToday.length, 0);
  assert.equal(queue.goodBackup.length, 0);
  assert.equal(queue.breakdown.blocked, 1);
});

test("decision queue reports stale, wrong-role, and location rejects without filling the queue", () => {
  const now = new Date();
  const fresh = now.toISOString();
  const stale = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000).toISOString();
  const queue = engine.buildUserDecisionQueue(
    [
      {
        id: "stale-job",
        title: "Backend Engineer",
        company: "Old Co",
        location: "Remote India",
        description: "Build Node.js APIs.",
        source: "Lever",
        url: "https://example.com/stale-job",
        posted: stale,
        first_seen: stale,
        last_seen: fresh,
      },
      {
        id: "wrong-role",
        title: "Account Executive",
        company: "Sales Co",
        location: "Remote India",
        description: "Sell enterprise software to customers.",
        source: "Lever",
        url: "https://example.com/wrong-role",
        posted: fresh,
        first_seen: fresh,
        last_seen: fresh,
      },
      {
        id: "wrong-location",
        title: "Backend Engineer",
        company: "US Co",
        location: "Remote USA",
        description: "Build Node.js APIs for the US market.",
        source: "Lever",
        url: "https://example.com/wrong-location",
        posted: fresh,
        first_seen: fresh,
        last_seen: fresh,
      },
    ],
    juniorIndiaUser,
  );

  assert.equal(queue.applyToday.length, 0);
  assert.equal(queue.goodBackup.length, 0);
  assert.equal(queue.report.show, true);
  assert.equal(queue.breakdown.freshness, 1);
  assert.equal(queue.breakdown.role, 1);
  assert.equal(queue.breakdown.location, 1);
});

test("decision queue accepts software engineer titles with internship in parentheses", () => {
  const now = new Date().toISOString();
  const queue = engine.buildUserDecisionQueue(
    [
      {
        id: "matrice-go-internship",
        title: "Software Engineer (Go - Internship)",
        company: "Matrice AI",
        location: "India (Remote)",
        description: "Official remote India software engineering internship building Go product systems.",
        source: "ProductCompanyRadar",
        url: "https://matrice.ai/careers#software-engineer-go-internship",
        posted: now,
        first_seen: now,
        last_seen: now,
      },
    ],
    {
      id: "software-junior",
      job_role: "Software Engineer",
      keywords: "software engineer, backend, go",
      location: "India / Remote",
      experience_level: "0-4 years",
    },
    {
      applyTodayLimit: 5,
      goodBackupLimit: 5,
      freshnessWindow: "preview",
    },
  );

  assert.equal(queue.goodBackup.length + queue.applyToday.length, 1);
});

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

test("keeps global remote sendable as no-restriction remote", () => {
  const job = {
    id: "global-unverified",
    title: "Backend Engineer",
    company: "Global Startup",
    location: "Remote Worldwide",
    description: "Work from anywhere in the world on Node.js services.",
    source: "ProductCompanyRadar",
    url: "https://example.com/global",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "no_restriction_remote");
  assert.equal(engine.isLocationEligibleForUser(job, juniorIndiaUser), true);
  assert.equal(engine.isVerifiedLocationEligibleForUser(job, juniorIndiaUser), true);
  assert.equal(engine.getTrustBadges(job, juniorIndiaUser)[0].label, "No-Restriction Remote");
});

test("rejects country-scoped remote jobs when India is not explicit", () => {
  const job = {
    id: "honeywell-morocco-remote",
    title: "Software Engineer II - Digital Solutions",
    company: "Honeywell",
    location: "Morocco, Remote",
    description: "Remote software engineering role for digital solutions.",
    source: "ProductCompanyRadar",
    url: "https://example.com/honeywell-morocco-remote",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
  assert.equal(engine.isVerifiedLocationEligibleForUser(job, juniorIndiaUser), false);
  assert.equal(engine.getProfileRejectionReason(job, juniorIndiaUser), "location");
});

test("keeps worldwide remote jobs eligible after country-scoped remote guard", () => {
  const job = {
    id: "worldwide-remote-after-country-guard",
    title: "Software Engineer",
    company: "Global Product Co",
    location: "Remote - Worldwide",
    description: "Work from anywhere in the world with distributed teams.",
    source: "ProductCompanyRadar",
    url: "https://example.com/worldwide-remote-after-country-guard",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "no_restriction_remote");
  assert.equal(engine.isVerifiedLocationEligibleForUser(job, juniorIndiaUser), true);
});

test("keeps plain remote jobs sendable only when no country restriction is found", () => {
  const job = {
    id: "plain-remote-open",
    title: "Backend Engineer",
    company: "Open Remote Startup",
    location: "Remote",
    description: "Remote role building Node.js services with TypeScript.",
    source: "Ashby",
    url: "https://example.com/open-remote",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "no_restriction_remote");
  assert.equal(engine.isVerifiedLocationEligibleForUser(job, juniorIndiaUser), true);
});

test("rejects specific non-India onsite locations even when description mentions remote", () => {
  const job = {
    id: "warsaw-onsite-remote-copy",
    title: "Backend Engineer",
    company: "Remote Copy Co",
    location: "Warsaw, OnSite",
    description: "Remote-first team building Node.js services across global markets.",
    source: "Ashby",
    url: "https://example.com/warsaw-onsite",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
  assert.equal(engine.isVerifiedLocationEligibleForUser(job, juniorIndiaUser), false);
  assert.equal(engine.getProfileRejectionReason(job, juniorIndiaUser), "location");
});

test("rejects specific non-India office countries despite generic remote-first copy", () => {
  const job = {
    id: "saudi-specific-remote-copy",
    title: "Software Engineer",
    company: "Remote Copy Co",
    location: "Saudi Arabia",
    description: "Join a remote-first engineering culture building APIs.",
    source: "Ashby",
    url: "https://example.com/saudi-specific",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
  assert.equal(engine.isVerifiedLocationEligibleForUser(job, juniorIndiaUser), false);
});

test("rejects plain remote jobs with US-only restrictions", () => {
  const job = {
    id: "plain-remote-us-only",
    title: "Backend Engineer",
    company: "US Remote Startup",
    location: "Remote",
    description:
      "Remote role building Node.js services. Candidates must be authorized to work in the US.",
    source: "Ashby",
    url: "https://example.com/us-remote",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
  assert.equal(engine.isVerifiedLocationEligibleForUser(job, juniorIndiaUser), false);
});

test("rejects US-Remote location labels for India users", () => {
  const job = {
    id: "stripe-privy-us-remote",
    title: "Fullstack Engineer, Privy",
    company: "Stripe",
    location: "NYC-Privy, US-Remote",
    description: "Build product systems with React, TypeScript, and APIs.",
    source: "ProductCompanyRadar",
    url: "https://example.com/stripe-privy-us-remote",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
  assert.equal(engine.isVerifiedLocationEligibleForUser(job, juniorIndiaUser), false);
  assert.equal(engine.getProfileRejectionReason(job, juniorIndiaUser), "location");
});

test("verifies global remote only when registry has India hiring proof", () => {
  const job = {
    id: "global-verified-company",
    title: "Backend Engineer",
    company: "Verified Product Company",
    location: "Remote Worldwide",
    description: "Work from anywhere in the world on Node.js services.",
    source: "ProductCompanyRadar",
    company_india_hiring: "verified",
    india_hiring_verified: true,
    url: "https://example.com/global-verified",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "global_india_eligible");
  assert.equal(engine.isVerifiedLocationEligibleForUser(job, juniorIndiaUser), true);
});

test("rejects region/timezone restricted roles even when company has India proof", () => {
  const job = {
    id: "global-company-us-timezone",
    title: "Backend Engineer",
    company: "Verified Product Company",
    location: "Remote",
    description:
      "Global team with India offices. This role must work US timezone and North America timezone.",
    source: "ProductCompanyRadar",
    company_india_hiring: "verified",
    india_hiring_verified: true,
    url: "https://example.com/us-timezone",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
  assert.equal(engine.matchesJobForUser(job, juniorIndiaUser), false);

  const amerRemoteJob = {
    ...job,
    id: "global-company-amer-remote",
    location: "AMER, Remote",
    description: "Remote engineering role for the AMER region.",
    url: "https://example.com/amer-remote",
  };

  assert.equal(engine.getIndiaEligibility(amerRemoteJob).status, "india_rejected");
  assert.equal(engine.matchesJobForUser(amerRemoteJob, juniorIndiaUser), false);
});

test("rejects non-India remote locations even when company text mentions India", () => {
  const job = {
    id: "remote-mexico-global-company",
    title: "Frontend Engineer",
    company: "Example",
    location: "Remote - Mexico",
    description: "Global engineering team with offices in India, Mexico, and the US.",
    source: "ProductCompanyRadar",
    url: "https://example.com/mexico",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
  assert.equal(engine.isLocationEligibleForUser(job, juniorIndiaUser), false);
  assert.equal(engine.matchesJobForUser(job, juniorIndiaUser), false);
});

test("rejects country-scoped remote Europe roles for India users", () => {
  const job = {
    id: "remote-spain",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote - Spain",
    description: "Build Node.js and TypeScript services.",
    source: "ProductCompanyRadar",
    url: "https://example.com/spain",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
  assert.equal(engine.getProfileRejectionReason(job, juniorIndiaUser), "location");
  assert.equal(engine.matchesJobForUser(job, juniorIndiaUser), false);
});

test("rejects Romania onsite locations for India users even when the role is software", () => {
  const job = {
    id: "cluj-romania-fullstack",
    title: "Fullstack Developer",
    company: "Example",
    location: "Cluj Napoca, Romania",
    description: "Build React and Node.js product systems with a distributed team.",
    source: "ProductCompanyRadar",
    url: "https://example.com/cluj-romania",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
  assert.equal(engine.getProfileRejectionReason(job, juniorIndiaUser), "location");
  assert.equal(engine.matchesJobForUser(job, juniorIndiaUser), false);
});

test("rejects generic country-scoped remote locations outside India", () => {
  const locations = [
    "Remote, Italy",
    "Remote - Japan",
    "Remote - California, USA",
    "Remote, United Arab Emirates",
  ];

  for (const location of locations) {
    const job = {
      id: `remote-${location}`,
      title: "Software Engineer",
      company: "Example",
      location,
      description: "Build product features with JavaScript and cloud services.",
      source: "ProductCompanyRadar",
      url: `https://example.com/${encodeURIComponent(location)}`,
      posted: new Date().toISOString(),
    };

    assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
    assert.equal(engine.isStrictIndiaCacheJob(job), false);
  }
});

test("rejects foreign location labels that put Remote after the country or city", () => {
  const locations = [
    "Austria, Remote",
    "Seoul, Korea, Remote",
    "Stockholm, Remote",
    "Dallas, Hybrid",
  ];

  for (const location of locations) {
    const job = {
      id: `foreign-prefix-${location}`,
      title: "Backend Engineer",
      company: "Example",
      location,
      description: "Build backend product services with Python and APIs.",
      source: "Ashby",
      url: `https://example.com/${encodeURIComponent(location)}`,
      posted: new Date().toISOString(),
    };

    assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
    assert.equal(engine.isStrictIndiaCacheJob(job), false);
    assert.equal(engine.getProfileRejectionReason(job, juniorIndiaUser), "location");
  }
});

test("keeps India and open-region remote suffixes eligible for the right trust tier", () => {
  const indiaJob = {
    id: "remote-bangalore",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote, Bangalore",
    description: "Remote role building APIs.",
    source: "ProductCompanyRadar",
    url: "https://example.com/remote-bangalore",
    posted: new Date().toISOString(),
  };
  const worldwideJob = {
    id: "remote-worldwide",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote - Worldwide",
    description: "Remote role building APIs.",
    source: "ProductCompanyRadar",
    url: "https://example.com/remote-worldwide",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(indiaJob).status, "india_remote_verified");
  assert.equal(engine.getIndiaEligibility(worldwideJob).status, "no_restriction_remote");
});

test("rejects country-only remote locations in the location field", () => {
  const job = {
    id: "united-states-remote",
    title: "Product Marketing Manager",
    company: "Example",
    location: "United States (Remote)",
    description: "Own product marketing for a global SaaS product.",
    source: "ProductCompanyRadar",
    url: "https://example.com/united-states-remote",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
  assert.equal(engine.isStrictIndiaCacheJob(job), false);
});

test("rejects foreign onsite locations even when company has India proof", () => {
  const job = {
    id: "malaysia-company-india-proof",
    title: "Senior Software Development Engineer",
    company: "Verified India Company",
    location: "Malaysia",
    description: "Global company with India offices and engineering teams.",
    source: "ProductCompanyRadar",
    company_india_hiring: "verified",
    india_hiring_verified: true,
    url: "https://example.com/malaysia-company-india-proof",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_rejected");
  assert.equal(engine.isStrictIndiaCacheJob(job), false);
});

test("accepts explicit India onsite jobs as lower-priority verified supply", () => {
  const job = {
    id: "india-onsite",
    title: "Software Engineer",
    company: "Example",
    location: "Bengaluru, India",
    description: "Build Node.js and TypeScript services from the Bengaluru office.",
    source: "Greenhouse",
    url: "https://example.com/india-onsite",
    posted: new Date().toISOString(),
  };
  const onsiteUser = {
    ...juniorIndiaUser,
    location: "Onsite India",
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_onsite_verified");
  assert.equal(engine.getProfileRejectionReason(job, onsiteUser), "");
  assert.equal(engine.isVerifiedLocationEligibleForUser(job, juniorIndiaUser), false);
  assert.equal(engine.isVerifiedLocationEligibleForUser(job, onsiteUser), true);
});

test("does not mislabel an India office role as remote from a generic JD mention", () => {
  const job = {
    id: "india-office-generic-remote-text",
    title: "Software Engineer",
    company: "Example",
    location: "Noida / Pune, India",
    description: "Build services with a distributed team and support remote stakeholders.",
    source: "Ashby",
    url: "https://example.com/india-office",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_onsite_verified");
  assert.equal(engine.getTrustBadges(job, juniorIndiaUser)[0].label, "Onsite India");
});

test("does not mislabel an India office role as remote from generic global company text", () => {
  const job = {
    id: "india-office-generic-global-text",
    title: "Software Engineer",
    company: "Example",
    location: "Bengaluru",
    description:
      "Build product systems for a global marketplace used by customers in hundreds of cities.",
    source: "Greenhouse",
    url: "https://example.com/india-office-global",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_onsite_verified");
  assert.equal(engine.getTrustBadges(job, juniorIndiaUser)[0].label, "Onsite India");
});

test("accepts explicit India hybrid jobs with a clear hybrid badge", () => {
  const job = {
    id: "india-hybrid",
    title: "Frontend Engineer",
    company: "Example",
    location: "Bengaluru, India",
    description: "Hybrid role building React dashboards from our Bengaluru office.",
    source: "Greenhouse",
    url: "https://example.com/india-hybrid",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_hybrid_verified");
  assert.equal(engine.getTrustBadges(job, juniorIndiaUser)[0].label, "Hybrid India");
  assert.equal(engine.isStrictIndiaCacheJob(job), true);
});

test("freshness separates source posted date from cache date", () => {
  const oldPostedFreshCache = {
    id: "old-posted-fresh-cache",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build Node.js APIs.",
    source: "Greenhouse",
    url: "https://example.com/old-posted-fresh-cache",
    posted: new Date(Date.now() - 45 * 86400000).toISOString(),
    first_seen: new Date().toISOString(),
    last_seen: new Date().toISOString(),
    cached_at: new Date().toISOString(),
  };

  const freshness = engine.getFreshnessInfo(oldPostedFreshCache);

  assert.equal(freshness.bucket, "archive");
  assert.equal(engine.isCacheFreshnessEligible(oldPostedFreshCache), false);
  assert.equal(engine.isPreviewFreshnessEligible(oldPostedFreshCache), false);
  assert.equal(engine.isFreshActiveJob(oldPostedFreshCache), false);
});

test("cache keeps active 8-21 day jobs for recent preview but not delivery", () => {
  const recentActive = {
    id: "recent-active",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build Node.js APIs.",
    source: "Ashby",
    url: "https://example.com/recent-active",
    posted: new Date(Date.now() - 10 * 86400000).toISOString(),
    first_seen: new Date(Date.now() - 2 * 86400000).toISOString(),
    last_seen: new Date().toISOString(),
  };
  const olderActive = {
    ...recentActive,
    id: "older-active",
    url: "https://example.com/older-active",
    posted: new Date(Date.now() - 22 * 86400000).toISOString(),
  };

  assert.equal(engine.getFreshnessInfo(recentActive).bucket, "recent");
  assert.equal(engine.isCacheFreshnessEligible(recentActive), true);
  assert.equal(engine.isPreviewFreshnessEligible(recentActive), true);
  assert.equal(engine.isFreshActiveJob(recentActive), false);

  assert.equal(engine.getFreshnessInfo(olderActive).bucket, "older");
  assert.equal(engine.isCacheFreshnessEligible(olderActive), false);
  assert.equal(engine.isPreviewFreshnessEligible(olderActive), false);
  assert.equal(engine.isFreshActiveJob(olderActive), false);
});

test("0-4 users do not see senior ladder titles without explicit years", () => {
  const job = {
    id: "l4-backend",
    title: "Software Engineer L4",
    company: "Example",
    location: "Remote India",
    description: "Build Node.js and TypeScript backend systems.",
    source: "Greenhouse",
    url: "https://example.com/l4-backend",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, juniorIndiaUser);

  assert.equal(engine.classifyExperienceLevel(job), "senior");
  assert.equal(fit.eligible, false);
  assert.equal(fit.hidden, true);
  assert.equal(engine.getProfileRejectionReason(job, juniorIndiaUser), "level");
});

test("0-4 users can still see level two software engineering roles", () => {
  const zeroToFourIndiaUser = {
    ...juniorIndiaUser,
    id: "u1-0-4-level-two",
    experience_level: "0-4 years",
  };
  const job = {
    id: "software-engineer-l3",
    title: "Software Engineer L3",
    company: "Example",
    location: "Bengaluru, India",
    description: "Build Node.js and TypeScript backend systems.",
    source: "ProductCompanyRadar",
    url: "https://example.com/software-engineer-l3",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, zeroToFourIndiaUser);

  assert.equal(engine.classifyExperienceLevel(job), "mid");
  assert.equal(fit.eligible, true);
  assert.equal(fit.label, "0-4 fit");
  assert.equal(engine.getProfileRejectionReason(job, zeroToFourIndiaUser), "");
});

test("jobs without posted date are fresh only when newly discovered", () => {
  const newlyDiscovered = {
    id: "newly-discovered",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build Node.js APIs.",
    source: "Lever",
    url: "https://example.com/newly-discovered",
    first_seen: new Date().toISOString(),
    last_seen: new Date().toISOString(),
  };
  const unknownOld = {
    ...newlyDiscovered,
    id: "unknown-old",
    url: "https://example.com/unknown-old",
    first_seen: new Date(Date.now() - 2 * 86400000).toISOString(),
  };

  assert.equal(engine.getFreshnessInfo(newlyDiscovered).bucket, "newly_discovered");
  assert.equal(engine.isPreviewFreshnessEligible(newlyDiscovered), true);
  assert.equal(engine.getFreshnessInfo(unknownOld).bucket, "unknown_old");
  assert.equal(engine.isPreviewFreshnessEligible(unknownOld), false);
});

test("relative ATS posted labels can reach Telegram backup but stay out of Apply Today", () => {
  const job = {
    id: "workday-relative-posted",
    title: "Sales Development Representative",
    company: "BrowserStack",
    location: "Mumbai Remote",
    description: "Remote India sales role.",
    source: "ProductCompanyRadar",
    url: "https://example.com/workday-relative-posted",
    posted: "Posted 3 Days Ago",
    first_seen: new Date().toISOString(),
    last_seen: new Date().toISOString(),
  };
  const freshness = engine.getFreshnessInfo(job);

  assert.equal(freshness.bucket, "recent");
  assert.ok(freshness.source_posted_at);
  assert.equal(engine.isCacheFreshnessEligible(job), true);
  assert.equal(engine.isDeliveryFreshnessEligible(job), true);
  assert.equal(engine.isApplyTodayFreshnessEligible(job), false);
});

test("Apply Today, Good Backup, and direct preview use bounded freshness windows", () => {
  const baseJob = {
    id: "two-day-ttl",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build Node.js APIs.",
    source: "Greenhouse",
    url: "https://example.com/two-day-ttl",
    first_seen: new Date(Date.now() - 47 * 60 * 60 * 1000).toISOString(),
    last_seen: new Date().toISOString(),
  };
  const stillFresh = {
    ...baseJob,
    posted: new Date(Date.now() - 47 * 60 * 60 * 1000).toISOString(),
  };
  const recentDelivery = {
    ...baseJob,
    id: "four-day-delivery",
    url: "https://example.com/four-day-delivery",
    posted: new Date(Date.now() - 49 * 60 * 60 * 1000).toISOString(),
  };
  const deliveryBackup = {
    ...baseJob,
    id: "five-day-delivery-backup",
    url: "https://example.com/five-day-delivery-backup",
    posted: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
  };
  const previewOnly = {
    ...baseJob,
    id: "thirteen-day-preview",
    url: "https://example.com/thirteen-day-preview",
    posted: new Date(Date.now() - 13 * 24 * 60 * 60 * 1000).toISOString(),
  };

  assert.equal(engine.isFreshActiveJob(stillFresh), true);
  assert.equal(engine.isPreviewFreshnessEligible(stillFresh), true);
  assert.equal(engine.isApplyTodayFreshnessEligible(stillFresh), true);
  assert.equal(engine.isFreshActiveJob(recentDelivery), true);
  assert.equal(engine.isApplyTodayFreshnessEligible(recentDelivery), false);
  assert.equal(engine.isPreviewFreshnessEligible(recentDelivery), true);
  assert.equal(engine.isFreshActiveJob(deliveryBackup), true);
  assert.equal(engine.isApplyTodayFreshnessEligible(deliveryBackup), false);
  assert.equal(engine.isPreviewActiveJob(deliveryBackup), true);
  assert.equal(engine.isFreshActiveJob(previewOnly), false);
  assert.equal(engine.isPreviewGoodBackupFreshnessEligible(previewOnly), false);
  assert.equal(engine.isPreviewActiveJob(previewOnly), true);
  assert.equal(engine.isPreviewFreshnessEligible(previewOnly), true);
});

test("preview shows 2-7 day direct matches as Good Backup, never Apply Today", () => {
  const now = new Date().toISOString();
  const backupJob = {
    id: "preview-good-backup",
    title: "Backend Engineer",
    company: "Direct India Co",
    location: "Remote India",
    description: "Build Node.js and TypeScript APIs for a product engineering team.",
    source: "ProductCompanyRadar",
    url: "https://example.com/preview-good-backup",
    posted: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    first_seen: now,
    last_seen: now,
  };

  const previewQueue = engine.buildUserDecisionQueue([backupJob], juniorIndiaUser, {
    freshnessWindow: "preview",
  });
  const telegramQueue = engine.buildUserDecisionQueue([backupJob], juniorIndiaUser);

  assert.equal(previewQueue.applyToday.length, 0);
  assert.equal(previewQueue.goodBackup.length, 1);
  assert.equal(previewQueue.goodBackup[0].job.id, backupJob.id);
  assert.equal(telegramQueue.applyToday.length, 0);
  assert.equal(telegramQueue.goodBackup.length, 1);
  assert.equal(telegramQueue.goodBackup[0].job.id, backupJob.id);
});

test("preview separates 8-14 day direct matches into Explore Older", () => {
  const now = new Date().toISOString();
  const recentBackup = {
    id: "preview-recent-backup",
    title: "Backend Engineer",
    company: "Recent Direct Co",
    location: "Remote India",
    description: "Build Node.js and TypeScript APIs for product teams.",
    source: "Ashby",
    url: "https://example.com/preview-recent-backup",
    posted: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    first_seen: now,
    last_seen: now,
  };
  const olderMatch = {
    id: "preview-explore-older",
    title: "Backend Engineer",
    company: "Older Direct Co",
    location: "Remote India",
    description: "Build Node.js and TypeScript APIs for product teams. 2-4 years of experience.",
    source: "Greenhouse",
    url: "https://example.com/preview-explore-older",
    posted: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
    first_seen: now,
    last_seen: now,
  };
  const tooOldMatch = {
    ...olderMatch,
    id: "preview-too-old",
    company: "Too Old Direct Co",
    url: "https://example.com/preview-too-old",
    posted: new Date(Date.now() - 21 * 24 * 60 * 60 * 1000).toISOString(),
  };
  const fourteenDayMatch = {
    ...olderMatch,
    id: "preview-explore-fourteen-day",
    company: "Fourteen Day Direct Co",
    url: "https://example.com/preview-explore-fourteen-day",
    posted: new Date(Date.now() - 13 * 24 * 60 * 60 * 1000).toISOString(),
  };

  const previewQueue = engine.buildUserDecisionQueue(
    [recentBackup, olderMatch, fourteenDayMatch, tooOldMatch],
    juniorIndiaUser,
    {
      freshnessWindow: "preview",
      exploreOlderLimit: 5,
    },
  );

  assert.equal(engine.isPreviewFreshnessEligible(olderMatch), true);
  assert.equal(engine.isPreviewFreshnessEligible(fourteenDayMatch), true);
  assert.equal(engine.isPreviewFreshnessEligible(tooOldMatch), false);
  assert.equal(engine.isPreviewGoodBackupFreshnessEligible(olderMatch), false);
  assert.equal(engine.isPreviewExploreOlderFreshnessEligible(olderMatch), true);
  assert.equal(engine.isPreviewExploreOlderFreshnessEligible(fourteenDayMatch), true);
  assert.equal(engine.isPreviewExploreOlderFreshnessEligible(tooOldMatch), false);
  assert.deepEqual(
    previewQueue.goodBackup.map((item) => item.job.id),
    [recentBackup.id],
  );
  assert.deepEqual(
    previewQueue.exploreOlder.map((item) => item.job.id),
    [olderMatch.id, fourteenDayMatch.id],
  );
});

test("preview Explore Older hides open-level jobs for strict 0-4 software users", () => {
  const now = new Date().toISOString();
  const olderOpenLevel = {
    id: "preview-open-level-older",
    title: "Backend Engineer",
    company: "Older Open Level Co",
    location: "Remote India",
    description: "Build Node.js and TypeScript APIs for product teams.",
    source: "Greenhouse",
    url: "https://example.com/preview-open-level-older",
    posted: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
    first_seen: now,
    last_seen: now,
  };

  const previewQueue = engine.buildUserDecisionQueue([olderOpenLevel], juniorIndiaUser, {
    freshnessWindow: "preview",
    exploreOlderLimit: 5,
  });

  assert.equal(engine.getExperienceFit(olderOpenLevel, juniorIndiaUser).status, "open_level");
  assert.equal(previewQueue.exploreOlder.length, 0);
});

test("preview Recent Strong Remote keeps active 8-21 day remote roles separate from fresh counts", () => {
  const now = new Date().toISOString();
  const postedDaysAgo = (days) =>
    new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const makeJob = (id, overrides = {}) => ({
    id,
    title: "Backend Engineer",
    company: `Recent Remote Co ${id}`,
    location: "Remote India",
    description: "Build Node.js and TypeScript APIs for product engineering teams.",
    source: "Ashby",
    url: `https://example.com/${id}`,
    posted: postedDaysAgo(10),
    first_seen: now,
    last_seen: now,
    ...overrides,
  });

  const freshRemote = makeJob("fresh-remote", { posted: postedDaysAgo(6) });
  const recentOpenLevelRemote = makeJob("recent-open-level-remote");
  const recentVerifiedRemote = makeJob("recent-verified-remote", {
    posted: postedDaysAgo(20),
    description:
      "2-4 years building Node.js and TypeScript APIs for product engineering teams.",
  });
  const recentHybrid = makeJob("recent-hybrid", {
    location: "Hybrid - Bengaluru, India",
  });
  const staleLastSeen = makeJob("stale-last-seen", {
    last_seen: postedDaysAgo(2),
  });
  const tooOldRemote = makeJob("too-old-remote", {
    posted: postedDaysAgo(22),
  });

  const previewQueue = engine.buildUserDecisionQueue(
    [
      freshRemote,
      recentOpenLevelRemote,
      recentVerifiedRemote,
      recentHybrid,
      staleLastSeen,
      tooOldRemote,
    ],
    juniorIndiaUser,
    {
      freshnessWindow: "preview",
      applyTodayLimit: 0,
      goodBackupLimit: 10,
      recentStrongRemoteLimit: 10,
      exploreOlderLimit: 10,
      maxPerCompany: 1,
    },
  );

  assert.deepEqual(
    previewQueue.goodBackup.map((item) => item.job.id),
    ["fresh-remote"],
  );
  assert.deepEqual(
    previewQueue.recentStrongRemote.map((item) => item.job.id),
    ["recent-open-level-remote", "recent-verified-remote"],
  );
  assert.equal(engine.isRecentStrongRemoteFreshnessEligible(freshRemote), false);
  assert.equal(engine.isRecentStrongRemoteFreshnessEligible(recentOpenLevelRemote), true);
  assert.equal(engine.isRecentStrongRemoteFreshnessEligible(tooOldRemote), false);
  assert.equal(engine.isRecentlyVerifiedForRecentStrongRemote(staleLastSeen), false);
});

test("0-4 users reject senior year wording written as words or loose plus formats", () => {
  const cases = [
    "Minimum of five years of experience building backend services.",
    "4 or more years experience with distributed systems.",
    "5 years+ professional experience with React and Node.",
  ];

  for (const description of cases) {
    const job = {
      title: "Backend Engineer",
      company: "Experience Heavy Co",
      location: "Remote India",
      description,
      source: "Greenhouse",
      url: `https://example.com/${description.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      posted: new Date().toISOString(),
      first_seen: new Date().toISOString(),
      last_seen: new Date().toISOString(),
    };

    assert.equal(engine.getExperienceFit(job, juniorIndiaUser).eligible, false);
    assert.equal(engine.getProfileRejectionReason(job, juniorIndiaUser), "level");
  }
});

test("0-4 users reject staff scientist titles even when Remote India", () => {
  const job = {
    title: "Staff Data Scientist, Machine Learning - India",
    company: "Senior Remote Co",
    location: "Bangalore, India - Remote",
    description: "Build machine learning systems for product teams.",
    source: "Lever",
    url: "https://example.com/staff-data-scientist",
    posted: new Date().toISOString(),
    first_seen: new Date().toISOString(),
    last_seen: new Date().toISOString(),
  };

  assert.equal(engine.getExperienceFit(job, juniorIndiaUser).eligible, false);
  assert.ok(["level", "role"].includes(engine.getProfileRejectionReason(job, juniorIndiaUser)));
  assert.equal(engine.scoreOpportunityForUser(job, juniorIndiaUser), 0);
});

test("preview keeps verified web growth jobs separate from direct ATS lanes", () => {
  const now = new Date().toISOString();
  const verifiedWebJob = {
    id: "verified-web-software-i",
    title: "Software Engineer I",
    company: "Verified Web Co",
    location: "Remote India",
    description:
      "0-2 years experience building Java, Python, and API features for product engineering teams.",
    source: "AdzunaVerifiedIndia",
    url: "https://example.com/verified-web-software-i",
    posted: now,
    first_seen: now,
    last_seen: now,
  };

  const softwareJuniorUser = {
    id: "u1-software-junior-web-separate",
    job_role: "Software Engineer",
    keywords: ["software engineer", "java", "python"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };

  const previewQueue = engine.buildUserDecisionQueue([verifiedWebJob], softwareJuniorUser, {
    freshnessWindow: "preview",
    verifiedWebLimit: 5,
  });

  assert.equal(engine.isDirectAtsJob(verifiedWebJob), false);
  assert.equal(engine.isVerifiedWebSourceJob(verifiedWebJob), true);
  assert.equal(previewQueue.goodBackup.length, 0);
  assert.equal(previewQueue.verifiedWeb.length, 1);
  assert.equal(previewQueue.verifiedWeb[0].job.id, verifiedWebJob.id);
});

test("verified junior backup can fill adjacent software-family roles for Software Engineer users", () => {
  const now = new Date().toISOString();
  const verifiedWebJob = {
    id: "cutshort-junior-backend",
    title: "Junior Backend Engineer",
    company: "Remote Startup Co",
    location: "Remote India",
    description:
      "1-3 years experience building software products, APIs, JavaScript, Python, and backend services.",
    source: "CutshortVerifiedIndia",
    url: "https://cutshort.io/job/junior-backend-example",
    posted: now,
    first_seen: now,
    last_seen: now,
  };
  const softwareJuniorUser = {
    id: "u1-software-junior-cutshort",
    job_role: "Software Engineer",
    keywords: ["software engineer", "javascript", "python", "api"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };

  const previewQueue = engine.buildUserDecisionQueue([verifiedWebJob], softwareJuniorUser, {
    freshnessWindow: "preview",
    verifiedWebLimit: 5,
  });

  assert.equal(engine.isVerifiedWebSourceJob(verifiedWebJob), true);
  assert.equal(previewQueue.goodBackup.length, 0);
  assert.equal(previewQueue.verifiedWeb.length, 1);
  assert.equal(previewQueue.verifiedWeb[0].roleMatch, "adjacent");
});

test("verified board backup sources can fill the verified web lane without becoming direct ATS", () => {
  const now = new Date().toISOString();
  const verifiedBoardJob = {
    id: "jobicyverifiedindia-software-i",
    title: "Software Engineer",
    company: "Remote Board Product Co",
    location: "Worldwide Remote",
    description:
      "Level: Entry-level. 1-3 years experience building React, Node, APIs, and product features.",
    source: "JobicyVerifiedIndia",
    url: "https://jobicy.com/jobs/software-engineer",
    posted: now,
    first_seen: now,
    last_seen: now,
  };
  const softwareJuniorUser = {
    id: "u1-software-junior-jobicy",
    job_role: "Software Engineer",
    keywords: ["software engineer", "react", "node", "api"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };

  const previewQueue = engine.buildUserDecisionQueue([verifiedBoardJob], softwareJuniorUser, {
    freshnessWindow: "preview",
    verifiedWebLimit: 5,
  });

  assert.equal(engine.isDirectAtsJob(verifiedBoardJob), false);
  assert.equal(engine.isVerifiedWebSourceJob(verifiedBoardJob), true);
  assert.equal(previewQueue.goodBackup.length, 0);
  assert.equal(previewQueue.verifiedWeb.length, 1);
  assert.equal(previewQueue.verifiedWeb[0].locationFit.status, "no_restriction_remote");
});

test("source trust labels separate direct ATS from verified startup sources", () => {
  assert.equal(
    engine.getSourceTrustLabel({ source: "ProductCompanyRadar" }),
    "Direct ATS",
  );
  assert.equal(
    engine.getSourceTrustLabel({ source: "official_jsonld" }),
    "Official Company Page",
  );
  assert.equal(
    engine.getSourceTrustLabel({ source: "WellfoundVerifiedResearch" }),
    "Verified Startup Source",
  );
  assert.equal(
    engine.getSourceTrustLabel({ source: "CutshortVerifiedIndia" }),
    "Verified Startup Source",
  );
  assert.equal(
    engine.getSourceTrustLabel({ source: "JobicyVerifiedIndia" }),
    "Verified Remote Source",
  );
});

test("verified junior backup uses a strict 7-day freshness window", () => {
  const softwareJuniorUser = {
    id: "u1-software-junior-web",
    job_role: "Software Engineer",
    keywords: ["software engineer", "java", "python"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const backupJob = (id, ageDays) => ({
    id,
    title: "Associate Software Engineer",
    company: `Verified Backup Co ${id}`,
    location: "Remote India",
    description: "0-2 years experience building software products, APIs, and backend services.",
    source: "AdzunaVerifiedIndia",
    url: `https://example.com/${id}`,
    posted: new Date(Date.now() - ageDays * 24 * 60 * 60 * 1000).toISOString(),
  });

  const previewQueue = engine.buildUserDecisionQueue(
    [backupJob("within-window", 6), backupJob("outside-window", 8)],
    softwareJuniorUser,
    {
      freshnessWindow: "preview",
      verifiedWebLimit: 5,
    },
  );

  assert.deepEqual(
    previewQueue.verifiedWeb.map((item) => item.job.id),
    ["within-window"],
  );
  assert.equal(engine.isVerifiedJuniorBackupFreshnessEligible(backupJob("fresh-check", 6)), true);
  assert.equal(engine.isVerifiedJuniorBackupFreshnessEligible(backupJob("stale-check", 8)), false);
});

test("preview can use verified junior backup from the wider 14-day preview window", () => {
  const softwareJuniorUser = {
    id: "u1-software-junior-web-preview",
    job_role: "Software Engineer",
    keywords: ["software engineer", "java", "python"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const olderBackup = {
    id: "older-preview-verified-backup",
    title: "Associate Software Engineer",
    company: "Verified Preview Backup Co",
    location: "Remote India",
    description: "0-2 years experience building software products, APIs, and backend services.",
    source: "WellfoundVerifiedResearch",
    url: "https://example.com/older-preview-verified-backup",
    posted: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
  };

  const strictQueue = engine.buildUserDecisionQueue([olderBackup], softwareJuniorUser, {
    freshnessWindow: "preview",
    verifiedWebLimit: 5,
  });
  const widerPreviewQueue = engine.buildUserDecisionQueue([olderBackup], softwareJuniorUser, {
    freshnessWindow: "preview",
    verifiedWebFreshnessWindow: "preview",
    verifiedWebLimit: 5,
  });

  assert.deepEqual(strictQueue.verifiedWeb, []);
  assert.deepEqual(
    widerPreviewQueue.verifiedWeb.map((item) => item.job.id),
    ["older-preview-verified-backup"],
  );
});

test("verified preview backup ranks fresher Remote India roles before older backups", () => {
  const softwareJuniorUser = {
    id: "u1-software-junior-web-fresh",
    job_role: "Software Engineer",
    keywords: ["software engineer", "java", "python"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const makeBackup = (id, ageDays, title = "Associate Software Engineer") => ({
    id,
    title,
    company: `Verified Fresh Co ${id}`,
    location: "Remote India",
    description: "0-2 years experience building software products, APIs, and backend services.",
    source: "WellfoundVerifiedResearch",
    url: `https://example.com/${id}`,
    posted: new Date(Date.now() - ageDays * 24 * 60 * 60 * 1000).toISOString(),
  });

  const previewQueue = engine.buildUserDecisionQueue(
    [
      makeBackup("older-intern", 10, "Software Engineer Intern"),
      makeBackup("fresh-fullstack", 2, "Full Stack Engineer"),
    ],
    softwareJuniorUser,
    {
      freshnessWindow: "preview",
      verifiedWebFreshnessWindow: "preview",
      verifiedWebLimit: 5,
    },
  );

  assert.deepEqual(
    previewQueue.verifiedWeb.map((item) => item.job.id),
    ["fresh-fullstack", "older-intern"],
  );
});

test("early career proof accepts no experience required startup roles", () => {
  const softwareJuniorUser = {
    id: "u1-software-junior",
    job_role: "Software Engineer",
    keywords: ["software engineer", "backend", "frontend"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "wellfound-no-experience",
    title: "Software Developer",
    company: "Remote Startup",
    location: "Remote India",
    description:
      "Remote only, hires remotely in India. No experience required. Build product APIs with Python, TypeScript, React, and Next.js.",
    source: "WellfoundVerifiedResearch",
    url: "https://example.com/wellfound-no-experience",
    posted: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  };
  const queue = engine.buildUserDecisionQueue([job], softwareJuniorUser, {
    freshnessWindow: "preview",
    verifiedWebLimit: 5,
  });

  assert.equal(engine.getEarlyCareerFit(job, softwareJuniorUser).matched, true);
  assert.deepEqual(
    queue.verifiedWeb.map((item) => item.job.id),
    ["wellfound-no-experience"],
  );
});

test("verified junior backup rejects onsite-only research rows", () => {
  const softwareJuniorUser = {
    id: "u1-software-junior",
    job_role: "Software Engineer",
    keywords: ["software engineer", "backend", "frontend"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const now = new Date().toISOString();
  const onsiteResearchJob = {
    id: "wellfound-onsite-only",
    title: "Software Developer",
    company: "Onsite Research Co",
    location: "Mumbai, India",
    description: "Wellfound verified research. In-office Mumbai role with 2-4 years building product APIs.",
    source: "WellfoundVerifiedResearch",
    url: "https://example.com/wellfound-onsite-only",
    posted: now,
    first_seen: now,
    last_seen: now,
  };
  const vagueWfhResearchJob = {
    id: "wellfound-vague-wfh",
    title: "Software Developer Intern",
    company: "Vague WFH Research Co",
    location: "Bengaluru, India",
    description:
      "Wellfound verified research. Bengaluru role with work from home flexibility and 0-2 years building product APIs.",
    source: "WellfoundVerifiedResearch",
    url: "https://example.com/wellfound-vague-wfh",
    posted: now,
    first_seen: now,
    last_seen: now,
  };
  const remoteResearchJob = {
    id: "wellfound-remote-india",
    title: "Software Developer",
    company: "Remote Research Co",
    location: "Remote India",
    description: "Wellfound verified research. Remote India role with 2-4 years building product APIs.",
    source: "WellfoundVerifiedResearch",
    url: "https://example.com/wellfound-remote-india",
    posted: now,
    first_seen: now,
    last_seen: now,
  };

  const previewQueue = engine.buildUserDecisionQueue(
    [onsiteResearchJob, vagueWfhResearchJob, remoteResearchJob],
    softwareJuniorUser,
    {
      freshnessWindow: "preview",
      verifiedWebLimit: 5,
      maxPerCompany: 1,
    },
  );

  assert.deepEqual(
    previewQueue.verifiedWeb.map((item) => item.job.id),
    ["wellfound-remote-india"],
  );
  assert.equal(previewQueue.report.verifiedWebCandidates, 1);
});

test("preview dedupes repeated same-company role variants before filling the list", () => {
  const now = new Date().toISOString();
  const duplicateRole = (id, specialty, location = "Remote India") => ({
    id,
    title: `Associate Software Engineer - ${specialty}`,
    company: "Repeat Co",
    location,
    description: "0-2 years building JavaScript and APIs for product engineering teams.",
    source: "ProductCompanyRadar",
    url: `https://example.com/${id}`,
    posted: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    first_seen: now,
    last_seen: now,
  });
  const otherCompanyJob = {
    id: "other-company-software",
    title: "Software Engineer I",
    company: "Different Co",
    location: "Remote India",
    description: "0-2 years building Python and APIs for product engineering teams.",
    source: "ProductCompanyRadar",
    url: "https://example.com/other-company-software",
    posted: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    first_seen: now,
    last_seen: now,
  };

  const previewQueue = engine.buildUserDecisionQueue(
    [
      duplicateRole("repeat-one", "Frontend"),
      duplicateRole("repeat-two", "Backend", "Hybrid - Hyderabad, India"),
      duplicateRole("repeat-three", "Platform", "Remote India"),
      otherCompanyJob,
    ],
    {
      ...juniorIndiaUser,
      job_role: "Software Engineer",
      keywords: ["software engineer", "javascript", "python", "api"],
      experience_level: "0-4 years",
    },
    {
      freshnessWindow: "preview",
      goodBackupLimit: 5,
      maxPerCompany: 2,
    },
  );

  const shownIds = previewQueue.goodBackup.map((item) => item.job.id);

  assert.equal(shownIds.filter((id) => id.startsWith("repeat-")).length, 1);
  assert.ok(shownIds.includes(otherCompanyJob.id));
  assert.equal(previewQueue.hiddenByCompany["repeat co"], 2);
});

test("preview prioritizes Remote India over onsite backup roles for junior software users", () => {
  const now = new Date().toISOString();
  const posted = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const juniorSoftwareUser = {
    ...juniorIndiaUser,
    job_role: "Software Engineer",
    keywords: ["software engineer", "javascript", "python", "api"],
    experience_level: "0-4 years",
  };
  const remoteJob = {
    id: "remote-india-associate",
    title: "Associate Software Engineer",
    company: "Remote Product Co",
    location: "Remote India",
    description: "0-2 years building APIs and product features.",
    source: "ProductCompanyRadar",
    url: "https://example.com/remote-india-associate",
    posted,
    first_seen: now,
    last_seen: now,
  };
  const onsiteJob = {
    id: "onsite-india-associate",
    title: "Associate Software Engineer",
    company: "Onsite Product Co",
    location: "Bengaluru, India",
    description: "0-2 years building APIs and product features.",
    source: "ProductCompanyRadar",
    url: "https://example.com/onsite-india-associate",
    posted,
    first_seen: now,
    last_seen: now,
  };

  const previewQueue = engine.buildUserDecisionQueue([onsiteJob, remoteJob], juniorSoftwareUser, {
    freshnessWindow: "preview",
    applyTodayLimit: 0,
    goodBackupLimit: 2,
    maxPerCompany: 1,
  });

  assert.deepEqual(
    previewQueue.goodBackup.map((item) => item.job.id),
    ["remote-india-associate"],
  );
  assert.equal(previewQueue.breakdown.location, 1);
});

test("preview rejects onsite exact roles for default remote/hybrid India users", () => {
  const now = new Date().toISOString();
  const posted = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const juniorSoftwareUser = {
    ...juniorIndiaUser,
    job_role: "Software Engineer",
    keywords: ["software engineer", "javascript", "python", "api"],
    experience_level: "0-4 years",
  };
  const remoteFamilyJob = {
    id: "remote-india-fullstack-family",
    title: "Full Stack Engineer",
    company: "Remote Product Co",
    location: "Remote India",
    description: "1-3 years building product APIs, React UI, and backend services.",
    source: "ProductCompanyRadar",
    url: "https://example.com/remote-india-fullstack-family",
    posted,
    first_seen: now,
    last_seen: now,
  };
  const onsiteExactJob = {
    id: "onsite-india-software-exact",
    title: "Software Engineer",
    company: "Onsite Product Co",
    location: "Bengaluru, India",
    description: "1-3 years building APIs and product features.",
    source: "ProductCompanyRadar",
    url: "https://example.com/onsite-india-software-exact",
    posted,
    first_seen: now,
    last_seen: now,
  };

  const previewQueue = engine.buildUserDecisionQueue(
    [onsiteExactJob, remoteFamilyJob],
    juniorSoftwareUser,
    {
      freshnessWindow: "preview",
      applyTodayLimit: 0,
      goodBackupLimit: 2,
      maxPerCompany: 1,
    },
  );

  assert.deepEqual(
    previewQueue.goodBackup.map((item) => item.job.id),
    ["remote-india-fullstack-family"],
  );
  assert.equal(previewQueue.breakdown.location, 1);
});

test("preview ranks hybrid India above weak no-restriction remote and rejects onsite by default", () => {
  const now = new Date().toISOString();
  const posted = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const juniorSoftwareUser = {
    ...juniorIndiaUser,
    job_role: "Software Engineer",
    keywords: ["software engineer", "javascript", "python", "api"],
    experience_level: "0-4 years",
  };
  const baseJob = {
    title: "Associate Software Engineer",
    description: "0-2 years building APIs and product features.",
    source: "ProductCompanyRadar",
    posted,
    first_seen: now,
    last_seen: now,
  };
  const globalRemoteJob = {
    ...baseJob,
    id: "weak-global-remote",
    company: "Open Remote Co",
    location: "Remote",
    url: "https://example.com/weak-global-remote",
  };
  const hybridJob = {
    ...baseJob,
    id: "hybrid-india-associate",
    company: "Hybrid Product Co",
    location: "Hybrid - Bengaluru, India",
    url: "https://example.com/hybrid-india-associate",
  };
  const onsiteJob = {
    ...baseJob,
    id: "onsite-india-associate-order",
    company: "Onsite Product Co",
    location: "Bengaluru, India",
    url: "https://example.com/onsite-india-associate-order",
  };

  const previewQueue = engine.buildUserDecisionQueue(
    [globalRemoteJob, onsiteJob, hybridJob],
    juniorSoftwareUser,
    {
      freshnessWindow: "preview",
      applyTodayLimit: 0,
      goodBackupLimit: 3,
      maxPerCompany: 1,
    },
  );

  assert.deepEqual(
    previewQueue.goodBackup.map((item) => item.job.id),
    ["hybrid-india-associate", "weak-global-remote"],
  );
  assert.equal(previewQueue.breakdown.location, 1);
});

test("preview one-company cap keeps the best job and hides same-company repeats", () => {
  const now = new Date().toISOString();
  const posted = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const juniorSoftwareUser = {
    ...juniorIndiaUser,
    job_role: "Software Engineer",
    keywords: ["software engineer", "javascript", "python", "api"],
    experience_level: "0-4 years",
  };
  const repeatJob = (id, title) => ({
    id,
    title,
    company: "Repeat Product Co",
    location: "Remote India",
    description: "0-2 years building APIs and product features.",
    source: "ProductCompanyRadar",
    url: `https://example.com/${id}`,
    posted,
    first_seen: now,
    last_seen: now,
  });
  const otherCompanyJob = {
    id: "different-company-remote",
    title: "Associate Software Engineer",
    company: "Different Product Co",
    location: "Remote India",
    description: "0-2 years building APIs and product features.",
    source: "ProductCompanyRadar",
    url: "https://example.com/different-company-remote",
    posted,
    first_seen: now,
    last_seen: now,
  };

  const previewQueue = engine.buildUserDecisionQueue(
    [
      repeatJob("repeat-associate", "Associate Software Engineer"),
      repeatJob("repeat-sde-one", "Software Engineer I"),
      otherCompanyJob,
    ],
    juniorSoftwareUser,
    {
      freshnessWindow: "preview",
      applyTodayLimit: 0,
      goodBackupLimit: 3,
      maxPerCompany: 1,
    },
  );

  const shownIds = previewQueue.goodBackup.map((item) => item.job.id);

  assert.equal(shownIds.filter((id) => id.startsWith("repeat-")).length, 1);
  assert.ok(shownIds.includes(otherCompanyJob.id));
  assert.equal(previewQueue.hiddenByCompany["repeat product co"], 1);
});

test("0-4 Software Engineer users reject customer engineering automation testing roles", () => {
  const softwareJuniorUser = {
    id: "u1-software-junior",
    job_role: "Software Engineer",
    keywords: ["software engineer", "backend", "frontend"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "browserstack-customer-engineering-sde",
    title: "SDE - Customer Engineering | Automation Testing - Selenium | Pre-sales & Post-sales |",
    company: "BrowserStack",
    location: "Mumbai Remote",
    description: "Work with customer teams on automation testing, Selenium, pre-sales and post-sales delivery.",
    source: "ProductCompanyRadar",
    url: "https://example.com/browserstack-customer-engineering-sde",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, softwareJuniorUser, { skipFresh: true }), "role");
});

test("QA/SDET users can still accept automation testing roles", () => {
  const qaJuniorUser = {
    id: "u1-qa-junior",
    job_role: "QA / SDET",
    keywords: ["qa", "sdet", "automation testing", "selenium"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "qa-automation",
    title: "SDET - Automation Testing - Selenium",
    company: "Quality Co",
    location: "Remote India",
    description: "Build test automation for product quality teams.",
    source: "ProductCompanyRadar",
    url: "https://example.com/qa-automation",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, qaJuniorUser, { skipFresh: true }), "");
});

test("Any experience users can see senior titles", () => {
  const anyExperienceIndiaUser = {
    ...juniorIndiaUser,
    id: "u1-any-senior",
    experience_level: "Any experience",
  };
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

  const fit = engine.getExperienceFit(job, anyExperienceIndiaUser);
  assert.equal(fit.status, "experience_verified");
  assert.equal(fit.hidden, false);
  assert.equal(engine.getProfileRejectionReason(job, anyExperienceIndiaUser), "");
});

test("Any experience users can see explicit 8 YOE roles", () => {
  const anyExperienceIndiaUser = {
    ...juniorIndiaUser,
    id: "u1-any-8yoe",
    experience_level: "Any experience",
  };
  const job = {
    id: "eight-yoe",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Must have 8+ YOE building Node.js and TypeScript backend systems.",
    source: "Greenhouse",
    url: "https://example.com/eight",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, anyExperienceIndiaUser);
  assert.equal(engine.extractRequiredYears(job).min, 8);
  assert.equal(fit.status, "experience_verified");
  assert.equal(engine.getProfileRejectionReason(job, anyExperienceIndiaUser), "");
});

test("junior-friendly 0-4 users accept software engineer ii roles", () => {
  const juniorFriendlyIndiaUser = {
    id: "u1-0-4",
    job_role: "Backend Engineer",
    keywords: ["node", "typescript"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "se-ii",
    title: "Software Engineer II, Backend",
    company: "Example",
    location: "Remote India",
    description: "Build Node.js and TypeScript APIs for product teams.",
    source: "Lever",
    url: "https://example.com/se-ii",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, juniorFriendlyIndiaUser);
  assert.equal(fit.status, "experience_verified");
  assert.equal(fit.label, "0-4 fit");
  assert.equal(engine.getProfileRejectionReason(job, juniorFriendlyIndiaUser), "");
});

test("0-2 users use the unified 0-4 early-career launch bucket", () => {
  const zeroToTwoIndiaUser = {
    id: "u1-0-2",
    job_role: "Backend Engineer",
    keywords: ["node", "typescript"],
    location: "India / Remote",
    experience_level: "0-2 years",
  };
  const job = {
    id: "se-ii-for-0-2",
    title: "Software Engineer II, Backend",
    company: "Example",
    location: "Remote India",
    description: "Build Node.js and TypeScript APIs for product teams.",
    source: "Lever",
    url: "https://example.com/se-ii-for-0-2",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, zeroToTwoIndiaUser);
  assert.equal(engine.getUserExperienceLevel(zeroToTwoIndiaUser), "0_4");
  assert.equal(fit.status, "experience_verified");
  assert.equal(fit.label, "0-4 fit");
  assert.equal(engine.getProfileRejectionReason(job, zeroToTwoIndiaUser), "");
});

test("0-4 users reject senior and 5+ YOE roles", () => {
  const juniorFriendlyIndiaUser = {
    id: "u1-0-4-senior",
    job_role: "Backend Engineer",
    keywords: ["node", "typescript"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const seniorJob = {
    id: "senior-for-0-4",
    title: "Senior Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build Node.js APIs.",
    source: "Ashby",
    url: "https://example.com/senior-0-4",
    posted: new Date().toISOString(),
  };
  const fiveYearJob = {
    id: "five-year-for-0-4",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Requires 5+ years of experience building TypeScript services.",
    source: "Greenhouse",
    url: "https://example.com/five-year-0-4",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getExperienceFit(seniorJob, juniorFriendlyIndiaUser).status, "experience_rejected");
  assert.equal(engine.getExperienceFit(fiveYearJob, juniorFriendlyIndiaUser).status, "experience_rejected");
  assert.equal(engine.getProfileRejectionReason(seniorJob, juniorFriendlyIndiaUser), "level");
  assert.equal(engine.getProfileRejectionReason(fiveYearJob, juniorFriendlyIndiaUser), "level");
});

test("0-4 users reject abbreviated Sr. titles", () => {
  const juniorFriendlyIndiaUser = {
    id: "u1-0-4-sr",
    job_role: "Backend Engineer",
    keywords: ["node", "typescript"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "sr-title-for-0-4",
    title: "Sr. Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build TypeScript services.",
    source: "Greenhouse",
    url: "https://example.com/sr-title-0-4",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getExperienceFit(job, juniorFriendlyIndiaUser).status, "experience_rejected");
  assert.equal(engine.getProfileRejectionReason(job, juniorFriendlyIndiaUser), "level");
});

test("0-4 users reject senior requirements hidden in normal engineer titles", () => {
  const juniorFriendlyIndiaUser = {
    id: "u1-0-4-hidden-senior",
    job_role: "Full Stack Engineer",
    keywords: ["react", "node"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const sixPlusJob = {
    id: "six-plus-hidden",
    title: "Full Stack Engineer",
    company: "Example",
    location: "Bengaluru",
    description: "You have 6+ yrs experience building React and Node.js products.",
    source: "Ashby",
    url: "https://example.com/six-plus-hidden",
    posted: new Date().toISOString(),
  };
  const minimumFiveJob = {
    id: "minimum-five-hidden",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Minimum 5 years hands-on experience developing backend services.",
    source: "Greenhouse",
    url: "https://example.com/minimum-five-hidden",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getExperienceFit(sixPlusJob, juniorFriendlyIndiaUser).status, "experience_rejected");
  assert.equal(engine.getExperienceFit(minimumFiveJob, juniorFriendlyIndiaUser).status, "experience_rejected");
  assert.equal(engine.getProfileRejectionReason(sixPlusJob, juniorFriendlyIndiaUser), "level");
  assert.equal(engine.getProfileRejectionReason(minimumFiveJob, juniorFriendlyIndiaUser), "level");
});

test("0-4 users reject open-level titles when JD describes a senior IC role", () => {
  const juniorFriendlyIndiaUser = {
    id: "u1-0-4-hidden-senior-ic",
    job_role: "Software Engineer",
    keywords: ["react", "node"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "open-title-senior-ic-description",
    title: "Java Fullstack Engineer with React",
    company: "Example",
    location: "Chennai, India",
    description:
      "The Fullstack Engineer within the product R&D organization is a senior individual contributor role responsible for designing, developing, and scaling backend services.",
    source: "SmartRecruiters",
    url: "https://example.com/open-title-senior-ic-description",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.classifyExperienceLevel(job), "senior");
  assert.equal(engine.getExperienceFit(job, juniorFriendlyIndiaUser).status, "experience_rejected");
  assert.equal(engine.getProfileRejectionReason(job, juniorFriendlyIndiaUser), "level");
  assert.equal(engine.matchesJobForUser(job, juniorFriendlyIndiaUser), false);
});

test("0-4 users reject lead, staff-plus, and sde iii+ titles", () => {
  const juniorFriendlyIndiaUser = {
    id: "u1-0-4-lead",
    job_role: "Backend Engineer",
    keywords: ["node", "typescript"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const leadJob = {
    id: "tech-lead-for-0-4",
    title: "Tech Lead - Backend",
    company: "Example",
    location: "Remote India",
    description: "Build and guide backend systems.",
    source: "Ashby",
    url: "https://example.com/tech-lead-0-4",
    posted: new Date().toISOString(),
  };
  const sdeThreeJob = {
    id: "sde-three-for-0-4",
    title: "SDE III - Platform",
    company: "Example",
    location: "Bengaluru",
    description: "Own platform services.",
    source: "Greenhouse",
    url: "https://example.com/sde-iii-0-4",
    posted: new Date().toISOString(),
  };
  const sdeFourJob = {
    id: "sde-four-for-0-4",
    title: "SDE IV - Platform",
    company: "Example",
    location: "Remote India",
    description: "Own platform services.",
    source: "Greenhouse",
    url: "https://example.com/sde-iv-0-4",
    posted: new Date().toISOString(),
  };
  const mtsThreeJob = {
    id: "mts-three-for-0-4",
    title: "Member of Technical Staff 3",
    company: "Example",
    location: "Bengaluru",
    description: "Build Node.js and TypeScript systems.",
    source: "Lever",
    url: "https://example.com/mts-three-0-4",
    posted: new Date().toISOString(),
  };
  const staffApplicationJob = {
    id: "staff-application-for-0-4",
    title: "Staff Application Engineer",
    company: "Example",
    location: "Pune, India, Remote",
    description: "Build application platform systems.",
    source: "Ashby",
    url: "https://example.com/staff-application-0-4",
    posted: new Date().toISOString(),
  };
  const staffNetworkJob = {
    id: "staff-network-for-0-4",
    title: "Staff Network Reliability Engineer",
    company: "Example",
    location: "Bangalore, India, Hybrid",
    description: "Own network reliability systems.",
    source: "Ashby",
    url: "https://example.com/staff-network-0-4",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getExperienceFit(leadJob, juniorFriendlyIndiaUser).status, "experience_rejected");
  assert.equal(engine.getExperienceFit(sdeThreeJob, juniorFriendlyIndiaUser).status, "experience_rejected");
  assert.equal(engine.getExperienceFit(sdeFourJob, juniorFriendlyIndiaUser).status, "experience_rejected");
  assert.equal(engine.getExperienceFit(mtsThreeJob, juniorFriendlyIndiaUser).status, "experience_rejected");
  assert.equal(engine.getExperienceFit(staffApplicationJob, juniorFriendlyIndiaUser).status, "experience_rejected");
  assert.equal(engine.getExperienceFit(staffNetworkJob, juniorFriendlyIndiaUser).status, "experience_rejected");
});

test("0-4 users still accept explicit 2-4 year ranges", () => {
  const juniorFriendlyIndiaUser = {
    id: "u1-0-4-range",
    job_role: "Software Engineer",
    keywords: ["java", "spring"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "two-four-range",
    title: "Software Engineer II",
    company: "Example",
    location: "Bengaluru",
    description: "Looking for 2-4 years experience building Java and Spring services.",
    source: "Greenhouse",
    url: "https://example.com/two-four-range",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, juniorFriendlyIndiaUser);
  assert.equal(fit.status, "experience_verified");
  assert.equal(fit.label, "0-4 fit");
});

test("0-4 users reject unbounded 4+ year minimums", () => {
  const juniorFriendlyIndiaUser = {
    id: "u1-0-4-four-plus",
    job_role: "Software Engineer",
    keywords: ["java", "spring"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "four-plus-minimum",
    title: "Software Engineer",
    company: "Example",
    location: "Remote India",
    description: "Requires 4+ years of experience building Java and Spring services.",
    source: "Greenhouse",
    url: "https://example.com/four-plus-minimum",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, juniorFriendlyIndiaUser);
  const queue = engine.buildUserDecisionQueue([job], juniorFriendlyIndiaUser, {
    applyTodayLimit: 5,
    goodBackupLimit: 5,
  });

  assert.equal(fit.status, "experience_rejected");
  assert.equal(queue.breakdown.level, 1);
  assert.equal(queue.applyToday.length, 0);
  assert.equal(queue.goodBackup.length, 0);
});

test("0-4 users parse mixed 1-5 year ranges without treating the upper bound as standalone senior proof", () => {
  const juniorFriendlyIndiaUser = {
    id: "u1-0-4-mixed-range",
    job_role: "Software Engineer",
    keywords: ["golang", "backend"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "one-five-range",
    title: "Software Engineer",
    company: "Example",
    location: "Remote India",
    description: "Looking for 1-5 years experience building Golang backend services.",
    source: "ProductCompanyRadar",
    url: "https://example.com/one-five-range",
    posted: new Date().toISOString(),
  };

  const requiredYears = engine.extractRequiredYears(job);
  const fit = engine.getExperienceFit(job, juniorFriendlyIndiaUser);

  assert.equal(requiredYears.min, 1);
  assert.equal(requiredYears.max, 5);
  assert.equal(fit.status, "experience_verified");
  assert.equal(fit.label, "0-4 fit");
});

test("2-4 users reject senior titles even when years are omitted", () => {
  const twoToFourUser = {
    id: "u1-2-4-no-senior",
    job_role: "Backend Engineer",
    keywords: ["node", "typescript", "api"],
    location: "India / Remote",
    experience_level: "2-4 years",
  };
  const seniorJob = {
    id: "senior-backend-no-years",
    title: "Senior Backend Engineer",
    company: "Example Senior Co",
    location: "Remote India",
    description: "Build Node.js and TypeScript APIs for a product platform.",
    source: "ProductCompanyRadar",
    url: "https://example.com/senior-backend-no-years",
    posted: new Date().toISOString(),
  };
  const validTwoToFourJob = {
    id: "backend-two-four-valid",
    title: "Backend Engineer",
    company: "Example Mid Co",
    location: "Remote India",
    description: "Looking for 2-4 years experience building Node.js APIs.",
    source: "ProductCompanyRadar",
    url: "https://example.com/backend-two-four-valid",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.normalizeExperienceLevel("2-4 years"), "2_4");
  assert.equal(engine.normalizeExperienceLevel("2 to 4 years"), "2_4");

  const seniorFit = engine.getExperienceFit(seniorJob, twoToFourUser);
  const validFit = engine.getExperienceFit(validTwoToFourJob, twoToFourUser);
  const queue = engine.buildUserDecisionQueue(
    [seniorJob, validTwoToFourJob],
    twoToFourUser,
    {
      applyTodayLimit: 5,
      goodBackupLimit: 5,
    },
  );
  const sentIds = [...queue.applyToday, ...queue.goodBackup].map((item) => item.job.id);

  assert.equal(seniorFit.status, "experience_rejected");
  assert.equal(validFit.status, "experience_verified");
  assert.equal(queue.breakdown.level, 1);
  assert.deepEqual(sentIds, [validTwoToFourJob.id]);
});

test("2-4 users keep vague non-senior jobs open-level instead of fake verified", () => {
  const twoToFourUser = {
    id: "u1-2-4-vague",
    job_role: "Backend Engineer",
    keywords: ["node", "typescript", "api"],
    location: "India / Remote",
    experience_level: "2-4 years",
  };
  const job = {
    id: "vague-backend-no-years",
    title: "Backend Engineer",
    company: "Example Open Co",
    location: "Remote India",
    description: "Build Node.js and TypeScript APIs for a product platform.",
    source: "ProductCompanyRadar",
    url: "https://example.com/vague-backend-no-years",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, twoToFourUser);

  assert.equal(fit.status, "open_level");
  assert.equal(fit.label, "open level");
});

test("0-4 users treat months-based experience as early-career proof", () => {
  const earlyCareerUser = {
    id: "u1-months-experience",
    job_role: "Software Engineer",
    keywords: "react native, typescript, mobile apps",
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "months-mobile-engineer",
    title: "Software Engineer, Apps",
    company: "Example",
    location: "Bengaluru",
    description:
      "Build mobile app features with React Native and TypeScript. 6+ months of experience building mobile apps is required.",
    source: "Greenhouse",
    url: "https://example.com/months-mobile-engineer",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, earlyCareerUser);
  const earlyFit = engine.getEarlyCareerFit(job, earlyCareerUser);

  assert.equal(engine.classifyExperienceLevel(job), "early");
  assert.equal(fit.status, "experience_verified");
  assert.equal(fit.label, "0-4 fit");
  assert.equal(earlyFit.matched, true);
  assert.equal(engine.getProfileRejectionReason(job, earlyCareerUser), "");
});

test("0-4 software engineer lane recognizes alternate early-career titles", () => {
  const earlyCareerUser = {
    id: "u1-early-software",
    job_role: "Software Engineer",
    keywords: "",
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "product-engineer-early",
    title: "Product Engineer",
    company: "Example Product Co",
    location: "Remote India",
    description:
      "Early career role for 1-3 years experience building Python APIs and customer-facing product systems.",
    source: "Ashby",
    url: "https://example.com/product-engineer-early",
    posted: new Date().toISOString(),
  };

  const earlyFit = engine.getEarlyCareerFit(job, earlyCareerUser);
  const badges = engine.getTrustBadges(job, earlyCareerUser).map((badge) => badge.label);

  assert.equal(engine.classifyJob(job).role, "software");
  assert.equal(engine.getProfileRejectionReason(job, earlyCareerUser), "");
  assert.equal(earlyFit.matched, true);
  assert.ok(badges.includes("Early Career Match"));
  assert.equal(engine.matchesJobForUser(job, earlyCareerUser), true);
});

test("0-4 software engineer lane accepts safe India junior title patterns", () => {
  const earlyCareerUser = {
    id: "u1-safe-junior-patterns",
    job_role: "Software Engineer",
    keywords: "",
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const now = new Date().toISOString();
  const titles = [
    "Member of Technical Staff",
    "Engineer 1",
    "Technology Analyst",
    "Programmer Analyst",
  ];

  for (const [index, title] of titles.entries()) {
    const job = {
      id: `safe-junior-pattern-${index}`,
      title,
      company: `Safe Pattern Co ${index}`,
      location: "Bengaluru, India",
      description: "Build software products, APIs, services, and internal engineering systems.",
      source: "Greenhouse",
      url: `https://example.com/safe-junior-pattern-${index}`,
      posted: now,
    };

    assert.equal(engine.classifyJob(job).role, "software", title);
    assert.equal(engine.getProfileRejectionReason(job, earlyCareerUser), "", title);
    assert.equal(engine.getEarlyCareerFit(job, earlyCareerUser).matched, true, title);
    assert.equal(engine.matchesJobForUser(job, earlyCareerUser), true, title);
  }
});

test("0-4 software engineer lane accepts software engineering internships only", () => {
  const earlyCareerUser = {
    id: "u1-software-internship",
    job_role: "Software Engineer",
    keywords: "software engineer, backend, frontend, full stack, java, python, react, node",
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const now = new Date().toISOString();
  const softwareIntern = {
    id: "software-engineering-intern",
    title: "Software Engineering Intern",
    company: "Scrut Automation",
    location: "Remote India",
    description:
      "6 month software engineering internship for students or recent graduates building product features and APIs.",
    source: "ProductCompanyRadar",
    url: "https://scrut.keka.com/careers/jobdetails/151702",
    posted: now,
  };
  const visualIntern = {
    ...softwareIntern,
    id: "visual-design-intern",
    title: "Visual Design Intern",
    description: "Internship for visual design, brand systems, and creative assets.",
    url: "https://example.com/visual-design-intern",
  };

  assert.equal(engine.classifyJob(softwareIntern).role, "software");
  assert.equal(engine.getProfileRejectionReason(softwareIntern, earlyCareerUser), "");
  assert.equal(engine.getEarlyCareerFit(softwareIntern, earlyCareerUser).matched, true);
  assert.equal(engine.matchesJobForUser(softwareIntern, earlyCareerUser), true);
  assert.equal(engine.getProfileRejectionReason(visualIntern, earlyCareerUser), "role");
  assert.equal(engine.matchesJobForUser(visualIntern, earlyCareerUser), false);
});

test("0-4 software engineer lane rejects non-software generic engineer titles", () => {
  const earlyCareerUser = {
    id: "u1-non-software-engineer-patterns",
    job_role: "Software Engineer",
    keywords: "software engineer, backend, frontend, full stack, java, python, react, node",
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const now = new Date().toISOString();
  const rejectedTitles = [
    "Engineer I - Field Services - Projects",
    "Associate Engineer Mechanical Engineering",
    "Associate Engineer Test",
    "Engineer BIM Management",
    "Graduate Engineer BIM Management",
    "Graduate Engineer Trainee - Purchase PTM",
  ];

  for (const [index, title] of rejectedTitles.entries()) {
    const job = {
      id: `non-software-junior-pattern-${index}`,
      title,
      company: `Industrial Co ${index}`,
      location: "Pune, India",
      description: "Early career engineering role for onsite product operations.",
      source: "ProductCompanyRadar",
      url: `https://example.com/non-software-junior-pattern-${index}`,
      posted: now,
    };

    assert.equal(engine.getProfileRejectionReason(job, earlyCareerUser), "role", title);
    assert.equal(engine.matchesJobForUser(job, earlyCareerUser), false, title);
  }
});

test("0-4 software engineer queue fills ten strong direct early-career roles", () => {
  const earlyCareerUser = {
    id: "u1-early-queue",
    job_role: "Software Engineer",
    keywords: "",
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const now = new Date().toISOString();
  const titles = [
    "Software Engineer I",
    "SDE-1",
    "Associate Software Engineer",
    "Graduate Engineer Trainee",
    "New Grad Software Engineer",
    "Product Engineer",
    "Junior Developer",
    "Software Development Engineer I",
    "Founding Engineer",
    "Software Engineer II",
  ];
  const jobs = titles.map((title, index) => ({
    id: `early-${index}`,
    title,
    company: `Early Co ${index}`,
    location: "Remote India",
    description:
      "0-2 years or 1-3 years experience building APIs, product features, and reliable software systems.",
    source: index % 3 === 0 ? "Greenhouse" : index % 3 === 1 ? "Ashby" : "Lever",
    url: `https://example.com/early-${index}`,
    posted: now,
    first_seen: now,
    last_seen: now,
  }));

  const queue = engine.buildUserDecisionQueue(jobs, earlyCareerUser, {
    applyTodayLimit: 5,
    goodBackupLimit: 5,
    maxPerCompany: 2,
  });
  const shown = [...queue.applyToday, ...queue.goodBackup];

  assert.equal(queue.totalQualified, 10);
  assert.equal(queue.applyToday.length, 5);
  assert.equal(queue.goodBackup.length, 5);
  assert.equal(shown.length, 10);
  assert.ok(shown.every((item) => item.directAts));
  assert.ok(shown.every((item) => item.locationFit.status === "india_remote_verified"));
  assert.ok(shown.filter((item) => item.earlyCareerFit.matched).length >= 8);
});

test("0-4 software engineer preview can show strong professional open-level direct roles as backup", () => {
  const earlyCareerUser = {
    id: "u1-professional-open-level",
    job_role: "Software Engineer",
    keywords: "full stack, react, node, python, api",
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const now = new Date().toISOString();
  const job = {
    id: "professional-open-level-direct",
    title: "Full Stack Engineer",
    company: "Strong Product Co",
    location: "India (Remote)",
    description:
      "Full-time remote product engineering role building production APIs, React applications, internal tools, AI workflows, testing, debugging, and release systems.",
    source: "Ashby",
    url: "https://jobs.ashbyhq.com/strong-product/123",
    posted: now,
    first_seen: now,
    last_seen: now,
  };

  const queue = engine.buildUserDecisionQueue([job], earlyCareerUser, {
    freshnessWindow: "preview",
    applyTodayLimit: 5,
    goodBackupLimit: 5,
    maxPerCompany: 2,
  });

  assert.equal(queue.totalQualified, 1);
  assert.equal(queue.applyToday.length, 0);
  assert.equal(queue.goodBackup.length, 1);
  assert.equal(queue.goodBackup[0].experienceFit.status, "open_level");
  assert.equal(
    engine.hasDecisionQueueEarlyCareerProof(queue.goodBackup[0], earlyCareerUser),
    false,
  );
  assert.equal(
    engine.hasDecisionQueueEarlyCareerProof(queue.goodBackup[0], earlyCareerUser, {
      allowProfessionalOpenLevel: true,
    }),
    true,
  );
});

test("0-4 software engineer preview does not show weak open-level non-direct roles", () => {
  const earlyCareerUser = {
    id: "u1-weak-open-level",
    job_role: "Software Engineer",
    keywords: "react",
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const now = new Date().toISOString();
  const job = {
    id: "weak-open-level-board",
    title: "Full Stack Engineer",
    company: "Board Co",
    location: "Remote India",
    description: "Build product features.",
    source: "Adzuna",
    url: "https://example.com/board/full-stack",
    posted: now,
    first_seen: now,
    last_seen: now,
  };

  const queue = engine.buildUserDecisionQueue([job], earlyCareerUser, {
    freshnessWindow: "preview",
    applyTodayLimit: 5,
    goodBackupLimit: 5,
    maxPerCompany: 2,
  });

  assert.equal(queue.totalQualified, 1);
  assert.equal(queue.applyToday.length, 0);
  assert.equal(queue.goodBackup.length, 0);
});

test("fresher associate lane accepts associate software engineer roles", () => {
  const fresherIndiaUser = {
    id: "u1-fresher-associate",
    job_role: "Fresher / Associate Engineer",
    keywords: "java, spring, react",
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "associate-software-engineer",
    title: "Associate Software Engineer",
    company: "Example",
    location: "Bengaluru",
    description: "Build Java services and React interfaces. 1-2 years experience preferred.",
    source: "Greenhouse",
    url: "https://example.com/associate-software-engineer",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, fresherIndiaUser), "");
  assert.ok(engine.scoreOpportunityForUser(job, fresherIndiaUser) >= 70);
});

test("fresher associate lane still rejects senior roles", () => {
  const fresherIndiaUser = {
    id: "u1-fresher-senior",
    job_role: "Fresher / Associate Engineer",
    keywords: "node, react",
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "senior-software-engineer-for-fresher",
    title: "Software Engineer",
    company: "Example",
    location: "Remote India",
    description: "Requires 5+ years of experience building Node.js and React products.",
    source: "Ashby",
    url: "https://example.com/senior-software-engineer-for-fresher",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, fresherIndiaUser), "level");
});

test("4+ users can see senior IC engineering roles", () => {
  const experiencedIndiaUser = {
    ...juniorIndiaUser,
    id: "u1-4plus",
    experience_level: "4+ years",
  };
  const job = {
    id: "senior-title-for-4-plus",
    title: "Senior Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build TypeScript services.",
    source: "Greenhouse",
    url: "https://example.com/senior-title-4-plus",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, experiencedIndiaUser);
  assert.equal(fit.status, "experience_verified");
  assert.equal(fit.label, "4+ fit");
  assert.equal(engine.getProfileRejectionReason(job, experiencedIndiaUser), "");
});

test("4+ users do not get explicit entry-level jobs", () => {
  const experiencedIndiaUser = {
    ...juniorIndiaUser,
    id: "u1-4plus-entry-hidden",
    experience_level: "4+ years",
  };
  const job = {
    id: "associate-for-4-plus",
    title: "Associate Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "0-2 years experience building Node.js and TypeScript APIs.",
    source: "Greenhouse",
    url: "https://example.com/associate-for-4-plus",
    posted: new Date().toISOString(),
  };

  const fit = engine.getExperienceFit(job, experiencedIndiaUser);
  assert.equal(fit.status, "experience_rejected");
  assert.equal(fit.label, "junior role hidden");
  assert.equal(engine.getProfileRejectionReason(job, experiencedIndiaUser), "level");
});

test("Senior / Manager users see only senior-level engineering jobs", () => {
  const seniorIndiaUser = {
    ...juniorIndiaUser,
    id: "u1-senior-manager",
    experience_level: "Senior / Manager",
  };
  const now = new Date().toISOString();
  const seniorJob = {
    id: "senior-only-fit",
    title: "Senior Backend Engineer",
    company: "Senior Product Co",
    location: "Remote India",
    description:
      "6+ years experience building Node.js, TypeScript APIs, and product engineering systems.",
    source: "Greenhouse",
    url: "https://example.com/senior-only-fit",
    posted: now,
    first_seen: now,
    last_seen: now,
  };
  const sixYearOpenTitleJob = {
    ...seniorJob,
    id: "six-year-open-title",
    title: "Backend Engineer",
    company: "Senior Years Co",
    url: "https://example.com/six-year-open-title",
  };
  const juniorJob = {
    ...seniorJob,
    id: "junior-hidden-from-senior",
    title: "Associate Backend Engineer",
    company: "Junior Product Co",
    description: "0-2 years experience building Node.js and TypeScript APIs.",
    url: "https://example.com/junior-hidden-from-senior",
  };
  const openLevelJob = {
    ...seniorJob,
    id: "open-hidden-from-senior",
    title: "Backend Engineer",
    company: "Open Product Co",
    description: "Build Node.js and TypeScript APIs for product teams.",
    url: "https://example.com/open-hidden-from-senior",
  };

  assert.equal(engine.getExperienceFit(seniorJob, seniorIndiaUser).status, "experience_verified");
  assert.equal(engine.getExperienceFit(seniorJob, seniorIndiaUser).label, "senior fit");
  assert.equal(engine.getExperienceFit(sixYearOpenTitleJob, seniorIndiaUser).status, "experience_verified");
  assert.equal(engine.getExperienceFit(juniorJob, seniorIndiaUser).status, "experience_rejected");
  assert.equal(engine.getExperienceFit(openLevelJob, seniorIndiaUser).status, "experience_rejected");

  const queue = engine.buildUserDecisionQueue(
    [juniorJob, openLevelJob, seniorJob],
    seniorIndiaUser,
    {
      applyTodayLimit: 5,
      goodBackupLimit: 5,
      maxPerCompany: 2,
    },
  );

  assert.equal(queue.totalQualified, 1);
  assert.deepEqual(
    [...queue.applyToday, ...queue.goodBackup].map((item) => item.job.id),
    [seniorJob.id],
  );
  assert.equal(queue.breakdown.level, 2);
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
  assert.ok(badges.includes("Remote India"));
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
    location: "Remote India",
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

test("rejects customer-engineering QA roles for junior full stack users", () => {
  const fullStackIndiaUser = {
    id: "u4-customer-qa",
    job_role: "Full Stack Engineer",
    keywords: ["full stack", "react", "node", "api"],
    location: "India / Remote",
    experience_level: "0-2 years",
  };

  const job = {
    id: "browserstack-customer-engineering",
    title: "SDE - Customer Engineering | Automation Testing - Selenium | Pre-sales & Post-sales |",
    company: "BrowserStack",
    location: "Mumbai Remote",
    description: "Customer engineering role focused on automation testing and pre-sales delivery.",
    source: "ProductCompanyRadar",
    url: "https://example.com/browserstack-customer-engineering",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, fullStackIndiaUser), "role");
});

test("rejects field-service engineer roles for junior full stack users", () => {
  const fullStackIndiaUser = {
    id: "u4-field-service",
    job_role: "Full Stack Engineer",
    keywords: ["full stack", "react", "node", "api"],
    location: "India / Remote",
    experience_level: "0-2 years",
  };

  const job = {
    id: "field-service-engineer",
    title: "Engineer I - Field Service",
    company: "Vertiv Group",
    location: "Chennai, India",
    description: "Field service role for deployed infrastructure systems.",
    source: "ProductCompanyRadar",
    url: "https://example.com/field-service-engineer",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, fullStackIndiaUser), "role");
});

test("rejects generic staff engineer titles for junior full stack users", () => {
  const fullStackIndiaUser = {
    id: "u4-staff-leak",
    job_role: "Full Stack Engineer",
    keywords: ["node", "react", "typescript"],
    location: "India / Remote",
    experience_level: "0-2 years",
  };

  const job = {
    id: "staff-data-privacy-engineer",
    title: "Staff Data Privacy Engineer",
    company: "Example",
    location: "Bengaluru",
    description: "Build full stack privacy tooling with APIs and web dashboards.",
    source: "Greenhouse",
    url: "https://example.com/staff-data-privacy-engineer",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, fullStackIndiaUser), "level");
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
    location: "Remote India",
    description: "Build React web apps, Node.js APIs, and MongoDB features.",
    source: "AdzunaIndia",
    url: "https://example.com/india-full-stack",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getIndiaEligibility(job).status, "india_remote_verified");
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
    location: "Remote India",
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

test("does not reject a good role only because the stack misses", () => {
  const softwareIndiaUser = {
    id: "u8-stack-loose",
    job_role: "Software Engineer",
    keywords: ["node", "react", "typescript"],
    location: "India / Remote",
    experience_level: "Any experience",
  };
  const job = {
    id: "java-software-role",
    title: "Software Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build Java and Spring services for distributed systems.",
    source: "Greenhouse",
    url: "https://example.com/java-software",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getStackMatchWeight(job, softwareIndiaUser), 0);
  assert.equal(engine.getProfileRejectionReason(job, softwareIndiaUser), "");
  assert.ok(engine.scorePreviewOpportunity(job, softwareIndiaUser).score > 0);
});

test("scores fresh direct ATS India roles high enough for Telegram even with thin stack text", () => {
  const fullStackIndiaUser = {
    id: "u8-direct-ats-thin-stack",
    job_role: "Full Stack Engineer",
    keywords: ["node", "react", "typescript", "aws"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "sarvam-forward-deployed",
    title: "Forward Deployed Engineer",
    company: "Sarvam AI",
    location: "Bengaluru",
    description:
      "Build full-stack AI applications, infrastructure, and customer-facing systems for Indian enterprises.",
    source: "ProductCompanyRadar",
    role: "fullstack",
    remote_scope: "india",
    confidence: 0.75,
    url: "https://example.com/sarvam-forward-deployed",
    posted: new Date().toISOString(),
    first_seen: new Date().toISOString(),
    last_seen: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, fullStackIndiaUser), "");
  assert.equal(engine.matchesJobForUser(job, fullStackIndiaUser), true);
  assert.ok(engine.scoreOpportunityForUser(job, fullStackIndiaUser) >= 76);
});

test("exact direct ATS 0-4 onsite roles clear Telegram score even when JD has thin stack text", () => {
  const fullStackIndiaUser = {
    id: "u8-exact-direct-ats-thin-stack-onsite",
    job_role: "Full Stack Engineer",
    keywords: ["nodejs", "aws", "llm", "database"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const now = new Date();
  const posted = new Date(now.getTime() - 36 * 60 * 60 * 1000).toISOString();
  const job = {
    id: "razorpay-full-stack-builder",
    title: "Full Stack Builder",
    company: "Razorpay",
    location: "Bengaluru",
    description:
      "Build customer-facing product workflows with product and design teams.",
    source: "ProductCompanyRadar",
    url: "https://example.com/razorpay-full-stack-builder",
    posted,
    first_seen: now.toISOString(),
    last_seen: now.toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, fullStackIndiaUser), "");
  assert.equal(engine.getExperienceFit(job, fullStackIndiaUser).status, "open_level");
  assert.equal(engine.getStackMatchWeight(job, fullStackIndiaUser), 0);
  assert.ok(engine.scoreOpportunityForUser(job, fullStackIndiaUser) >= 76);
});

test("fresh direct ATS backend roles get freshness credit in delivery scoring", () => {
  const backendIndiaUser = {
    id: "u8-backend-fresh-score",
    job_role: "Backend Engineer",
    keywords: ["java", "spring boot", "api"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const job = {
    id: "fresh-java-backend",
    title: "Java Backend Engineer",
    company: "Example Product Company",
    location: "Remote India",
    description: "Build Java Spring Boot APIs for a product engineering team.",
    source: "Greenhouse",
    url: "https://example.com/fresh-java-backend",
    posted: new Date().toISOString(),
    first_seen: new Date().toISOString(),
    last_seen: new Date().toISOString(),
  };

  assert.equal(engine.getFreshnessBucket(job), "hot");
  assert.equal(engine.matchesJobForUser(job, backendIndiaUser), true);
  assert.ok(engine.scoreOpportunityForUser(job, backendIndiaUser) >= 76);
});

test("one typo-tolerant stack match among many still boosts the job", () => {
  const messyStackUser = {
    id: "u8-messy-stack",
    job_role: "Full Stack Engineer",
    keywords: ["golang", "ract", "pyhton", "ruby", "swift", "rust", "php", "scala", "kotlin", "elixir"],
    location: "India / Remote",
    experience_level: "Any experience",
  };
  const job = {
    id: "react-full-stack",
    title: "Full Stack Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build React dashboards and API integrations for customers.",
    source: "Ashby",
    url: "https://example.com/react-full-stack",
    posted: new Date().toISOString(),
  };

  assert.ok(engine.getStackMatchWeight(job, messyStackUser) > 0);
  assert.equal(engine.getProfileRejectionReason(job, messyStackUser), "");
  assert.ok(engine.formatMatchDetails(engine.getMatchDetails(job, messyStackUser)).includes("stack:"));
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

test("core engineering profiles accept backend frontend fullstack siblings as backup roles", () => {
  const backendIndiaUser = {
    id: "u9-backend-core-sibling",
    job_role: "Backend Engineer",
    keywords: ["node", "aws", "api"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const frontendJob = {
    id: "frontend-backup-for-backend",
    title: "Frontend Engineer",
    company: "Example Product Company",
    location: "Remote India",
    description: "Build React and API-heavy product workflows for customers.",
    source: "Ashby",
    url: "https://example.com/frontend-backup",
    posted: new Date().toISOString(),
    first_seen: new Date().toISOString(),
    last_seen: new Date().toISOString(),
  };
  const frontendIndiaUser = {
    id: "u9-frontend-core-sibling",
    job_role: "Frontend Engineer",
    keywords: ["react", "javascript", "api"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const backendJob = {
    id: "backend-backup-for-frontend",
    title: "Backend Engineer",
    company: "Example Product Company",
    location: "Remote India",
    description: "Build APIs for product surfaces used by web applications.",
    source: "Greenhouse",
    url: "https://example.com/backend-backup",
    posted: new Date().toISOString(),
    first_seen: new Date().toISOString(),
    last_seen: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(frontendJob, backendIndiaUser), "");
  assert.equal(engine.getProfileRejectionReason(backendJob, frontendIndiaUser), "");
  assert.ok(engine.scoreOpportunityForUser(frontendJob, backendIndiaUser) >= 70);
  assert.ok(engine.scoreOpportunityForUser(backendJob, frontendIndiaUser) >= 70);
});

test("core engineering sibling expansion still rejects devops when not selected", () => {
  const backendIndiaUser = {
    id: "u9-backend-not-devops",
    job_role: "Backend Engineer",
    keywords: ["node", "aws", "api"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const devopsJob = {
    id: "devops-not-core-sibling",
    title: "DevOps Engineer",
    company: "Example Product Company",
    location: "Remote India",
    description: "Manage Kubernetes, Terraform, CI/CD, and cloud infrastructure.",
    source: "Ashby",
    url: "https://example.com/devops-not-core-sibling",
    posted: new Date().toISOString(),
    first_seen: new Date().toISOString(),
    last_seen: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(devopsJob, backendIndiaUser), "role");
});

test("sales role accepts Remote India account executive jobs", () => {
  const salesIndiaUser = {
    id: "u10",
    job_role: "Sales / Business Development",
    keywords: ["saas"],
    location: "India / Remote",
    experience_level: "Any experience",
  };

  const job = {
    id: "sales-india",
    title: "Account Executive - India",
    company: "Example",
    location: "Remote India",
    description: "Sell SaaS products to Indian customers and manage CRM pipeline.",
    source: "Lever",
    url: "https://example.com/sales",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, salesIndiaUser), "");
  assert.equal(engine.matchesJobForUser(job, salesIndiaUser), true);
});

test("sales role rejects software engineering jobs", () => {
  const salesIndiaUser = {
    id: "u10-sales-software-reject",
    job_role: "Sales / Business Development",
    keywords: ["saas"],
    location: "India / Remote",
    experience_level: "Any experience",
  };

  const job = {
    id: "sales-user-software-job",
    title: "Principal Software Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build distributed systems and APIs for the product platform.",
    source: "ProductCompanyRadar",
    url: "https://example.com/sales-user-software-job",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, salesIndiaUser), "role");
  assert.equal(engine.matchesJobForUser(job, salesIndiaUser), false);
});

test("sales role rejects stray sales-system engineering titles", () => {
  const salesIndiaUser = {
    id: "u10-sales-system-reject",
    job_role: "Sales / Business Development",
    keywords: ["sales"],
    location: "India / Remote",
    experience_level: "Any experience",
  };

  const job = {
    id: "sales-system-engineering",
    title: "Engineering Manager, Sales Systems",
    company: "Example",
    location: "Remote India",
    description: "Lead engineering delivery for internal sales systems.",
    source: "ProductCompanyRadar",
    url: "https://example.com/sales-system-engineering",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, salesIndiaUser), "role");
  assert.equal(engine.matchesJobForUser(job, salesIndiaUser), false);
});

test("marketing role accepts Remote India growth jobs", () => {
  const marketingIndiaUser = {
    id: "u11",
    job_role: "Marketing / Growth",
    keywords: ["seo", "growth"],
    location: "India / Remote",
    experience_level: "Any experience",
  };

  const job = {
    id: "growth-india",
    title: "Growth Marketing Manager",
    company: "Example",
    location: "Remote India",
    description: "Own SEO, lifecycle campaigns, performance marketing, and growth analytics.",
    source: "Greenhouse",
    url: "https://example.com/growth",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, marketingIndiaUser), "");
  assert.equal(engine.matchesJobForUser(job, marketingIndiaUser), true);
});

test("marketing role rejects software engineering jobs", () => {
  const marketingIndiaUser = {
    id: "u11-marketing-software-reject",
    job_role: "Marketing / Growth",
    keywords: ["seo", "growth"],
    location: "India / Remote",
    experience_level: "Any experience",
  };

  const job = {
    id: "marketing-user-software-job",
    title: "Team Lead - Software Development",
    company: "Example",
    location: "Remote India",
    description: "Lead product engineering delivery and software development.",
    source: "ProductCompanyRadar",
    url: "https://example.com/marketing-user-software-job",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, marketingIndiaUser), "role");
  assert.equal(engine.matchesJobForUser(job, marketingIndiaUser), false);
});

test("marketing role rejects non-marketing consultant titles", () => {
  const marketingIndiaUser = {
    id: "u11-marketing-consultant-reject",
    job_role: "Marketing / Growth",
    keywords: ["marketing"],
    location: "India / Remote",
    experience_level: "Any experience",
  };

  const job = {
    id: "marketing-user-consultant-job",
    title: "Senior Oracle Applications Techno-functional Consultant",
    company: "Example",
    location: "Remote India",
    description: "Support enterprise applications and internal business workflows.",
    source: "ProductCompanyRadar",
    url: "https://example.com/marketing-user-consultant-job",
    posted: new Date().toISOString(),
  };

  assert.equal(engine.getProfileRejectionReason(job, marketingIndiaUser), "role");
  assert.equal(engine.matchesJobForUser(job, marketingIndiaUser), false);
});
