process.env.JUNIOR_LEADS_CHANNELS =
  process.env.JUNIOR_LEADS_CHANNELS || "remoteOkGlobal,himalayasGlobal,remotiveGlobal";
process.env.JUNIOR_LEADS_REPORT_PATH =
  process.env.JUNIOR_LEADS_REPORT_PATH || "reports/global-remote-india-leads.json";
process.env.JUNIOR_LEADS_QUERY_LIMIT = process.env.JUNIOR_LEADS_QUERY_LIMIT || "10";
process.env.JUNIOR_LEADS_RESULT_LIMIT = process.env.JUNIOR_LEADS_RESULT_LIMIT || "50";

require("./discover-junior-source-leads");
