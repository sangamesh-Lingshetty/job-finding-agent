"use strict";

// Builds real resume files for tests: a minimal single-font PDF and a DOCX.

function makePdf(lines) {
  const ascii = (text) => String(text).replace(/[–—]/g, "-").replace(/[•·]/g, "*").replace(/[^\x20-\x7e]/g, "");
  const escape = (text) => ascii(text).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const pages = [];
  for (let i = 0; i < lines.length; i += 60) pages.push(lines.slice(i, i + 60));
  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  const catalog = add("");
  const pagesObj = add("");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const pageIds = [];
  for (const pageLines of pages) {
    const stream = `BT /F1 10 Tf 12 TL 50 800 Td ${pageLines.map((line) => `(${escape(line)}) Tj T*`).join(" ")} ET`;
    const content = add(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
    pageIds.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  let out = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(out));
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

async function makeDocx(lines) {
  const JSZip = require("jszip");
  const zip = new JSZip();
  const esc = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${lines.map((line) => `<w:p><w:r><w:t xml:space="preserve">${esc(line)}</w:t></w:r></w:p>`).join("")}</w:body></w:document>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

// Synthetic resumes covering different shapes of career.
const RESUMES = {
  backend: [
    "Priya Sharma",
    "Backend Engineer | Node.js, TypeScript, AWS",
    "Pune, India | priya@example.com | +91 90000 00000",
    "SUMMARY",
    "Backend engineer with 3+ years of experience building APIs.",
    "SKILLS",
    "Languages: TypeScript, JavaScript, SQL",
    "Backend: Node.js, NestJS, Express, REST APIs, Microservices",
    "Cloud: AWS (Lambda, SQS), Docker",
    "Databases: PostgreSQL, Redis, MongoDB",
    "EXPERIENCE",
    "Software Engineer | Acme Payments, Pune | Jul 2024 - Present",
    "- Built payment APIs in Node.js and TypeScript on AWS.",
    "Associate Software Engineer | Beta Labs | Jan 2023 - Jun 2024",
    "- Maintained NestJS microservices backed by PostgreSQL.",
    "Software Engineering Intern | Gamma Tech | Jun 2022 - Dec 2022",
    "- Wrote REST endpoints.",
    "EDUCATION",
    "B.Tech Computer Science | Some University | 2018 - 2022",
  ],
  frontendFresher: [
    "Arjun Rao",
    "Frontend Developer",
    "Hyderabad, Telangana",
    "OBJECTIVE",
    "Fresher frontend developer looking for my first full-time role.",
    "TECHNICAL SKILLS",
    "React, Next.js, JavaScript, TypeScript, HTML, CSS, Tailwind CSS, Redux, Git",
    "INTERNSHIPS",
    "Frontend Intern, Delta Apps (Remote) | May 2025 - Aug 2025",
    "- Built React dashboards with Redux.",
    "PROJECTS",
    "Portfolio site | Next.js, Tailwind | 2025 - 2026",
    "EDUCATION",
    "B.E. Information Technology | 2022 - 2026",
  ],
  dataOverlap: [
    "Kiran Das",
    "Bengaluru",
    "PROFESSIONAL EXPERIENCE",
    "Senior Data Engineer, Omega Analytics",
    "03/2021 - Present",
    "Spark, Airflow, Python, SQL, Snowflake, AWS",
    "Data Engineer (consulting, part-time), Sigma Co",
    "06/2020 - 12/2021",
    "Built ETL pipelines with PySpark.",
    "Data Analyst, Theta Corp | 2018 - 2020",
    "EDUCATION",
    "M.Sc Statistics | 2016 - 2018",
  ],
};

module.exports = { RESUMES, makeDocx, makePdf };
