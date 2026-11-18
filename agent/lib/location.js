"use strict";

// Canonical Indian cities with their common spellings. Keys are what profiles use.
const INDIA_CITIES = {
  bengaluru: ["bengaluru", "bangalore", "blr", "bengalore", "banglore"],
  hyderabad: ["hyderabad", "secunderabad", "hitec city", "gachibowli"],
  pune: ["pune", "hinjewadi"],
  mumbai: ["mumbai", "navi mumbai", "thane", "bombay", "powai"],
  chennai: ["chennai", "madras"],
  "delhi-ncr": ["delhi", "new delhi", "ncr", "gurgaon", "gurugram", "noida", "greater noida", "ghaziabad", "faridabad"],
  kolkata: ["kolkata", "calcutta"],
  ahmedabad: ["ahmedabad", "gandhinagar", "gift city"],
  kochi: ["kochi", "cochin", "kerala"],
  thiruvananthapuram: ["thiruvananthapuram", "trivandrum", "technopark"],
  coimbatore: ["coimbatore"],
  jaipur: ["jaipur"],
  chandigarh: ["chandigarh", "mohali"],
  indore: ["indore"],
  mysuru: ["mysore", "mysuru"],
  visakhapatnam: ["visakhapatnam", "vizag"],
  bhubaneswar: ["bhubaneswar"],
  nagpur: ["nagpur"],
  lucknow: ["lucknow"],
};

const INDIA_REGION_TERMS = ["india", "karnataka", "telangana", "maharashtra", "tamil nadu", "haryana", "uttar pradesh", "west bengal", "gujarat"];

const GLOBAL_TERMS = ["worldwide", "anywhere", "global", "work from anywhere", "remote anywhere", "any location", "all locations"];
const APAC_TERMS = ["apac", "asia pacific", "asia", "south asia", "ist timezone", "ist time zone", "indian standard time"];

// A location naming one of these (without an Indian location alongside) scopes the role elsewhere.
const FOREIGN_LOCATION_TERMS = [
  "united states", "usa", "us", "u s", "america", "americas", "north america", "latam", "latin america", "south america",
  "canada", "mexico", "brazil", "argentina", "colombia", "chile", "peru",
  "united kingdom", "uk", "england", "scotland", "ireland", "europe", "eu", "emea", "eea", "dach",
  "germany", "france", "spain", "portugal", "italy", "netherlands", "belgium", "poland", "romania", "sweden", "norway",
  "denmark", "finland", "switzerland", "austria", "czech", "czechia", "greece", "hungary", "ukraine", "serbia", "croatia",
  "bulgaria", "estonia", "lithuania", "latvia", "turkey", "israel", "uae", "united arab emirates", "dubai", "saudi",
  "qatar", "egypt", "nigeria", "kenya", "south africa", "australia", "new zealand", "japan", "korea", "china", "taiwan",
  "hong kong", "singapore", "malaysia", "philippines", "indonesia", "vietnam", "thailand", "pakistan", "bangladesh", "sri lanka",
  "london", "berlin", "paris", "amsterdam", "dublin", "madrid", "barcelona", "lisbon", "warsaw", "munich", "zurich",
  "stockholm", "toronto", "vancouver", "montreal", "new york", "nyc", "san francisco", "bay area", "seattle", "austin",
  "boston", "chicago", "los angeles", "denver", "atlanta", "miami", "dallas", "washington", "sydney", "melbourne", "tokyo",
  "tel aviv", "sao paulo", "remote us", "us remote", "remote usa",
  "slovakia", "slovenia", "luxembourg", "iceland", "malta", "cyprus", "belarus", "moldova", "georgia", "armenia",
  "azerbaijan", "kazakhstan", "uzbekistan", "bosnia", "montenegro", "albania", "macedonia", "kosovo", "morocco",
  "tunisia", "algeria", "ghana", "ethiopia", "uganda", "rwanda", "tanzania", "zambia", "zimbabwe", "senegal",
  "cameroon", "venezuela", "ecuador", "bolivia", "uruguay", "paraguay", "costa rica", "panama", "guatemala",
  "honduras", "el salvador", "nicaragua", "dominican republic", "puerto rico", "jamaica", "nepal", "cambodia",
  "myanmar", "mongolia", "jordan", "lebanon", "kuwait", "bahrain", "oman", "bratislava", "prague", "budapest",
  "bucharest", "sofia", "belgrade", "zagreb", "kyiv", "kiev", "vilnius", "riga", "tallinn", "athens", "istanbul",
  "copenhagen", "oslo", "helsinki", "vienna", "brussels", "milan", "rome", "krakow", "wroclaw", "porto",
  // Regions and big cities a remote role is often tied to ("Software Engineer -
  // North Africa", location "Algiers": an Algeria role, not open to India).
  "africa", "north africa", "west africa", "east africa", "sub saharan africa", "middle east", "mena",
  "algiers", "casablanca", "rabat", "tunis", "cairo", "lagos", "abuja", "nairobi", "accra", "kampala", "kigali",
  "addis ababa", "johannesburg", "cape town", "dakar", "riyadh", "jeddah", "doha", "abu dhabi", "amman", "beirut",
  "karachi", "lahore", "islamabad", "dhaka", "colombo", "kathmandu", "manila", "cebu", "jakarta", "kuala lumpur",
  "ho chi minh", "hanoi", "bangkok", "seoul", "shanghai", "beijing", "shenzhen", "taipei", "osaka", "auckland",
  "perth", "brisbane", "mexico city", "guadalajara", "monterrey", "bogota", "medellin", "lima", "santiago",
  "buenos aires", "montevideo", "rio de janeiro", "curitiba", "belo horizonte",
];

const US_STATE_CODES = "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC";
const US_STATE_PATTERN = new RegExp(`,\\s*(?:${US_STATE_CODES})\\b(?!\\s*,\\s*(?:india|IN)\\b)`);

// Phrases in a job description that close a remote role to India-based candidates.
const DESCRIPTION_RESTRICTIONS = [
  /\b(?:must|need to|required to|should)\s+(?:be\s+)?(?:legally\s+)?(?:authori[sz]ed|eligible)\s+to\s+work\s+in\s+(?:the\s+)?(?:u\.?s\.?a?|united states|uk|united kingdom|canada|eu|europe|australia)/i,
  /\b(?:u\.?s\.?|uk|eu|canada)[- ]?(?:based|only)\s+(?:candidates|applicants|role|position)/i,
  /\b(?:remote|open)\s*(?:\(|-|–|—|,|within|in)?\s*(?:the\s+)?(?:u\.?s\.?a?|united states|uk|united kingdom|canada|europe|eu|emea|latam|americas)\s*(?:only|\)|-|,|\.)/i,
  /\bmust\s+(?:be\s+)?(?:located|based|reside|residing|live)\s+in\s+(?:the\s+)?(?:u\.?s\.?a?|united states|uk|united kingdom|canada|europe|eu|emea|latam|americas|australia|germany|spain|poland|portugal|brazil|mexico)/i,
  /\b(?:us|u\.s\.)\s+citizens?\s+(?:only|required)/i,
  /\b(?:security|government)\s+clearance\b/i,
  /\bvisa\s+sponsorship\s+is\s+not\s+(?:available|provided)\b/i,
  /\b(?:est|pst|cst|mst|et|pt|ct)\s+(?:time\s*zone|business\s+hours)\s+(?:required|only)/i,
  // UK contractor tax status: the role is a UK contract.
  /\b(?:inside|outside)\s+(?:of\s+)?ir35\b/i,
];

// Explicit India openness makes a remote role "yes"; generic openness only "likely".
const DESCRIPTION_INDIA_OPEN = [
  /\b(?:open to|hiring|accepting)\s+(?:candidates|applicants|talent)\s+(?:from|in|based in)\s+(?:india|apac|asia)\b/i,
  /\bremote\s*(?:\(|-|–|—|,|in)?\s*india\b/i,
  /\bindia\s*(?:\(|-|–|—|,)?\s*remote\b/i,
];
const DESCRIPTION_ANYWHERE_OPEN = [
  /\b(?:work|working)\s+from\s+anywhere\b/i,
  /\b(?:open to|hiring|accepting)\s+(?:candidates|applicants|talent)\s+(?:from\s+)?anywhere\b/i,
  /\bfully\s+distributed\s+(?:team|company)\s+across\s+(?:the\s+)?(?:world|globe)/i,
];

function normalizeText(value = "") {
  return ` ${String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
}

function hasTerm(normalized, term) {
  return normalized.includes(` ${term} `);
}

function findIndianCities(normalized) {
  return Object.entries(INDIA_CITIES)
    .filter(([, aliases]) => aliases.some((alias) => hasTerm(normalized, alias)))
    .map(([city]) => city);
}

function locationTextOf(job) {
  return [job.location, ...(job.locations || [])].filter(Boolean).join(" | ");
}

// Cheap check used at crawl time to decide whether a listing is worth storing.
function isPotentiallyRelevant(job) {
  const raw = locationTextOf(job);
  const normalized = normalizeText(raw);
  if ((job.countryCodes || []).includes("IN")) return true;
  if (findIndianCities(normalized).length || INDIA_REGION_TERMS.some((term) => hasTerm(normalized, term))) return true;
  if (job.workplaceType === "remote" || job.remote === true) return true;
  return /\b(remote|anywhere|worldwide|global|distributed|wfh|work from home)\b/i.test(raw);
}

function analyzeLocation(job) {
  const raw = locationTextOf(job);
  const loc = normalizeText(raw);
  const description = String(job.description || "");
  const descNorm = normalizeText(description.slice(0, 6000));
  const countryCodes = (job.countryCodes || []).map((code) => String(code).toUpperCase());

  const cities = findIndianCities(loc);
  const inIndia =
    countryCodes.includes("IN") || cities.length > 0 || INDIA_REGION_TERMS.some((term) => hasTerm(loc, term));
  const foreignInLocation =
    FOREIGN_LOCATION_TERMS.filter((term) => hasTerm(loc, term)).slice(0, 3).join(", ") ||
    (US_STATE_PATTERN.test(raw) ? "US state" : "") ||
    countryCodes.filter((code) => code !== "IN").join(", ");

  const locationSaysRemote = /\b(remote|anywhere|worldwide|wfh|work from home|distributed|telecommute)\b/i.test(raw);
  const locationSaysHybrid = /\bhybrid\b/i.test(raw);
  const descSaysHybrid = /\bhybrid\b/i.test(description);
  const descSaysRemote = /\b(fully remote|100% remote|remote[- ]first|remote position|remote role|this role is remote|work from home|work remotely)\b/i.test(description);

  let mode = job.workplaceType || null;
  if (!mode) {
    if (locationSaysHybrid) mode = "hybrid";
    else if (locationSaysRemote || job.remote === true) mode = "remote";
    else if (inIndia && descSaysHybrid && !descSaysRemote) mode = "hybrid";
    else if (inIndia && descSaysRemote && !descSaysHybrid) mode = "remote";
    else if (inIndia) mode = "onsite";
    else mode = "unknown";
  }

  const result = {
    mode,
    inIndia,
    cities,
    remoteScope: null,
    indiaEligible: "no",
    reason: "",
  };

  if (inIndia) {
    result.indiaEligible = "yes";
    if (mode === "remote") result.remoteScope = "india";
    result.reason = cities.length ? `India location: ${cities.join(", ")}` : "India location";
    return result;
  }

  if (mode !== "remote") {
    result.reason = foreignInLocation ? `Located outside India (${foreignInLocation})` : "No India location";
    return result;
  }

  // Remote role with no Indian location: work out where it is open. Restrictions
  // can sit in the title too ("contract outside of IR35").
  const restrictionText = `${job.title || ""}\n${description}`;
  // A country in the title scopes the role like one in the location field:
  // "Software Engineer - Algeria" with location "Algiers" is not open to India.
  // "us" is also an English word, so "Join us" / "with us" doesn't count.
  const titleNorm = normalizeText(String(job.title || "").replace(/\b(join|with|help|about|contact|let)\s+us\b/gi, " "));
  const foreignInTitle = hasTerm(titleNorm, "india")
    ? ""
    : FOREIGN_LOCATION_TERMS.filter((term) => hasTerm(titleNorm, term)).slice(0, 3).join(", ");
  const restriction = DESCRIPTION_RESTRICTIONS.find((pattern) => pattern.test(restrictionText));
  const descIndiaOpen = DESCRIPTION_INDIA_OPEN.find((pattern) => pattern.test(description));
  const descAnywhereOpen = DESCRIPTION_ANYWHERE_OPEN.find((pattern) => pattern.test(description));
  const descOpen = descIndiaOpen || descAnywhereOpen;
  const locGlobal = GLOBAL_TERMS.some((term) => hasTerm(loc, term));
  const locApac = APAC_TERMS.some((term) => hasTerm(loc, term));
  // "Anywhere in France, Spain" names countries; only explicit worldwide/global overrides that.
  const locExplicitWorldwide = ["worldwide", "global", "work from anywhere", "remote anywhere"].some((term) => hasTerm(loc, term));

  if (foreignInLocation && !locExplicitWorldwide && !locApac) {
    result.remoteScope = "restricted";
    result.reason = `Remote, scoped to ${foreignInLocation}`;
  } else if (foreignInTitle && !locExplicitWorldwide && !descIndiaOpen) {
    result.remoteScope = "restricted";
    result.reason = `Remote, title names ${foreignInTitle}`;
  } else if (restriction && !descOpen) {
    result.remoteScope = "restricted";
    result.reason = `Remote, posting restricts location (${restrictionText.match(restriction)[0].slice(0, 80)})`;
  } else if (locGlobal) {
    result.remoteScope = "global";
    result.indiaEligible = "likely";
    result.reason = "Remote worldwide";
  } else if (locApac) {
    result.remoteScope = "apac";
    result.indiaEligible = "likely";
    result.reason = "Remote APAC/Asia";
  } else if (descOpen) {
    result.remoteScope = "global";
    result.indiaEligible = descIndiaOpen ? "yes" : "likely";
    result.reason = descIndiaOpen ? "Remote, description says open to India" : "Remote, description says work from anywhere";
  } else {
    result.remoteScope = "unspecified";
    result.indiaEligible = description ? "likely" : "unknown";
    result.reason = description
      ? "Remote with no country restriction found"
      : "Remote, country not stated (description not checked yet)";
  }

  if (result.remoteScope === "restricted") result.indiaEligible = "no";
  if (descNorm.includes(" india ") && result.indiaEligible === "likely") result.indiaEligible = "yes";
  return result;
}

module.exports = { INDIA_CITIES, analyzeLocation, isPotentiallyRelevant, normalizeText };
