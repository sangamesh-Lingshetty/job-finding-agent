const urls = process.argv.slice(2);

if (!urls.length) {
  console.error("Usage: node scripts\\inspect-startup-careers-signals.js <url> [url...]");
  process.exit(1);
}

const linkPattern =
  /https?:\/\/[^"'\s<>]+|[a-z0-9-]+\.keka\.com[^"'\s<>]*|[a-z0-9.-]*darwinbox[^"'\s<>]*/gi;

async function inspect(url) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "NextOfferBot/4.0 CareersSignalInspector",
    },
  });
  const html = await res.text();
  const hits = [];

  for (const match of html.matchAll(linkPattern)) {
    const value = match[0];
    if (/keka|darwinbox|career|job|greenhouse|ashby|lever|workday/i.test(value)) {
      hits.push(value.slice(0, 240));
    }
  }

  console.log(`\n${url}`);
  console.log(`status=${res.status} bytes=${html.length} hits=${hits.length}`);
  for (const hit of [...new Set(hits)].slice(0, 30)) {
    console.log(`- ${hit}`);
  }
}

(async () => {
  for (const url of urls) {
    try {
      await inspect(url);
    } catch (err) {
      console.log(`\n${url}`);
      console.log(`error=${err.message}`);
    }
  }
})();
