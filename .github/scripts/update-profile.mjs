#!/usr/bin/env node
// Refreshes the "Latest releases" block in README.md and the terminal HUD SVG.
// Runs from GitHub Actions with GITHUB_TOKEN; can also be run locally with `gh auth token`.

import { readFile, writeFile } from "node:fs/promises";

const owner = process.env.PROFILE_OWNER || "bhanuprassad";
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.error("GITHUB_TOKEN is required");
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "User-Agent": `${owner}-profile-refresh`,
};

async function api(path) {
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

const repos = (await api(`/users/${owner}/repos?per_page=100&sort=pushed`))
  .filter((r) => !r.fork && r.name !== owner)
  .sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at));

const releases = [];
for (const repo of repos) {
  const rel = await api(`/repos/${owner}/${repo.name}/releases/latest`);
  if (rel && !rel.draft) {
    releases.push({
      repo: repo.name,
      tag: rel.tag_name,
      name: rel.name,
      url: rel.html_url,
      published: new Date(rel.published_at),
    });
  }
}
releases.sort((a, b) => b.published - a.published);

const month = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const stars = repos.reduce((sum, r) => sum + r.stargazers_count, 0);

// Release titles often repeat the repo name and tag (e.g. "R10 Lights v0.1.1 — Optional restore").
// Keep only the human part after the dash, or strip the leading "<name> <tag>" prefix.
function releaseTitle(r) {
  const name = r.name.trim();
  const dash = name.indexOf(" — ");
  if (dash !== -1) return name.slice(dash + 3).trim();
  const prefix = new RegExp(`^${r.repo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+${r.tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[-—:]?\\s*`, "i");
  return name.replace(prefix, "").trim() || name;
}

const releaseLines = releases.slice(0, 5).map((r) => {
  const title = releaseTitle(r);
  const suffix = title && title.toLowerCase() !== r.tag.toLowerCase() ? ` — ${title}` : "";
  return `- **[${r.repo}](https://github.com/${owner}/${r.repo})** [\`${r.tag}\`](${r.url})${suffix} _(${month.format(r.published)})_`;
});
const releaseBlock = releaseLines.join("\n") || "_No releases yet._";

let readme = await readFile("README.md", "utf8");
const start = "<!-- NOW:START -->";
const end = "<!-- NOW:END -->";
const pattern = new RegExp(`${start}[\\s\\S]*?${end}`);
if (!pattern.test(readme)) throw new Error("README.md is missing NOW markers");
readme = readme.replace(pattern, `${start}\n${releaseBlock}\n${end}`);
await writeFile("README.md", readme);

// Terminal HUD
const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clip = (s, n) => {
  if (s.length <= n) return s;
  const cut = s.slice(0, n - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > n * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
};

const latest = releases[0];
const released = new Set(releases.map((r) => r.repo));
// "building" = most recently pushed repo that hasn't cut a release yet.
const active = repos.find((r) => !released.has(r.name)) || repos.find((r) => r.name !== latest?.repo) || repos[0];
const rows = [
  {
    label: "shipping",
    repo: latest ? `${latest.repo} ${latest.tag}` : "…",
    desc: latest ? releaseTitle(latest) : "",
  },
  {
    label: "building",
    repo: active ? active.name : "…",
    desc: active ? (active.description || "public repo").replace(/\s+/g, " ") : "",
  },
  {
    label: "toolkit",
    repo: "Rust · Linux",
    desc: "Quickshell · COSMIC · Omarchy · CLI · MCP",
  },
  {
    label: "off-clock",
    repo: "cricket in the GTA",
    desc: "COSMIC applet · Omarchy bar widget · Omarchy patron",
  },
  {
    label: "stats",
    repo: `${repos.length} public repos`,
    desc: `${stars} stars earned across the Rust and Linux tools`,
  },
];

const rowSvg = rows
  .map(
    (r, i) =>
      `  <text x="28" y="${112 + i * 28}" fill="#ffc659">▸</text>` +
      `<text x="48" y="${112 + i * 28}" fill="#f5f4f0">${esc(r.label.padEnd(10))}</text>` +
      `<text x="144" y="${112 + i * 28}" fill="#38d5a3">${esc(clip(r.repo, 22))}</text>` +
      `<text x="330" y="${112 + i * 28}" fill="#7d8b99">— ${esc(clip(r.desc, 92))}</text>`,
  )
  .join("\n");

const hud = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="264" viewBox="0 0 1200 264" font-family="DejaVu Sans Mono, ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16">
  <rect width="1200" height="264" rx="12" fill="#0f1419"/>
  <rect width="1200" height="42" rx="12" fill="#182029"/>
  <rect y="30" width="1200" height="12" fill="#182029"/>
  <circle cx="26" cy="21" r="6" fill="#e06c60"/>
  <circle cx="48" cy="21" r="6" fill="#ffc659"/>
  <circle cx="70" cy="21" r="6" fill="#38d5a3"/>
  <text x="600" y="27" fill="#7d8b99" text-anchor="middle">bhanu@sre: ~/github</text>
  <text x="28" y="78" fill="#38d5a3">bhanu@sre</text><text x="100" y="78" fill="#7d8b99">:</text><text x="108" y="78" fill="#5aa9e6">~/github</text><text x="176" y="78" fill="#7d8b99">$</text><text x="196" y="78" fill="#f5f4f0">cat now.txt</text>
${rowSvg}
  <text x="28" y="246" fill="#38d5a3">bhanu@sre</text><text x="100" y="246" fill="#7d8b99">:</text><text x="108" y="246" fill="#5aa9e6">~/github</text><text x="176" y="246" fill="#7d8b99">$</text><rect x="196" y="232" width="10" height="18" fill="#ffc659"/>
</svg>
`;
await writeFile("assets/hud.svg", hud);
console.log(`Updated README (${releases.length} releases) and assets/hud.svg`);
