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

  assert.equal(engine.getIndiaEligibility(job).status, "india_onsite_verified");
  assert.equal(engine.getProfileRejectionReason(job, juniorIndiaUser), "");
  assert.equal(engine.isStrictIndiaCacheJob(job), true);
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

test("cache rejects 8-30 day jobs instead of storing old active rows", () => {
  const olderActive = {
    id: "older-active",
    title: "Backend Engineer",
    company: "Example",
    location: "Remote India",
    description: "Build Node.js APIs.",
    source: "Ashby",
    url: "https://example.com/older-active",
    posted: new Date(Date.now() - 21 * 86400000).toISOString(),
    first_seen: new Date(Date.now() - 2 * 86400000).toISOString(),
    last_seen: new Date().toISOString(),
  };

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

  const fit = engine.getExperienceFit(job, juniorIndiaUser);

  assert.equal(engine.classifyExperienceLevel(job), "mid");
  assert.equal(fit.eligible, true);
  assert.equal(fit.label, "0-4 fit");
  assert.equal(engine.getProfileRejectionReason(job, juniorIndiaUser), "");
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

test("relative posted labels from ATS feeds count as real freshness", () => {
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

  assert.equal(freshness.bucket, "fresh");
  assert.ok(freshness.source_posted_at);
  assert.equal(engine.isCacheFreshnessEligible(job), true);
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

test("0-4 users reject lead and sde iii titles", () => {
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

  assert.equal(engine.getExperienceFit(leadJob, juniorFriendlyIndiaUser).status, "experience_rejected");
  assert.equal(engine.getExperienceFit(sdeThreeJob, juniorFriendlyIndiaUser).status, "experience_rejected");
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
  const posted = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString();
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
