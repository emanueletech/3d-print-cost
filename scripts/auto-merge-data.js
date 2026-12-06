#!/usr/bin/env node
'use strict';
/*
 * Auto-merge for data contributions (.github/workflows/contributi-dati.yml).
 *
 * A pull request is merged by itself when:
 *   - it only ADDS new files in data/printers/ or data/filaments/
 *     (edits to existing files, translations and anything else wait for the owner);
 *   - all of data/, with the new files in it, passes scripts/validate-data.js;
 *   - the values are in sensible ranges (prices, density, wear, setup cost);
 *   - the only name in "contributors" is the PR author, so credits are honest.
 * Otherwise the PR gets a comment that says why (and, when only the owner can
 * decide, the "needs review" label). The bot keeps ONE comment per PR and edits it.
 *
 * Security: the workflow runs on pull_request_target with a write token, so this
 * script NEVER runs code from the pull request. It reads the new files through
 * the API as plain text, writes them into a copy of data/ and only parses JSON.
 *
 * Env: PR_NUMBER, GITHUB_REPOSITORY (owner/repo), GITHUB_TOKEN,
 *      DRY_RUN=1 to print the decision without writing anything on GitHub.
 * Messages are in English: contributors come from everywhere.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const REPO = process.env.GITHUB_REPOSITORY || 'emanueletech/3d-print-cost';
const PR = Number(process.env.PR_NUMBER);
const DRY = process.env.DRY_RUN === '1';
const TOKEN = process.env.GITHUB_TOKEN || '';
const MARK = '<!-- data-bot -->';
const LABEL = 'needs review';

const ALLOWED = /^data\/(printers|filaments)\/[a-z0-9]+(-[a-z0-9]+)*\.json$/;
const MAX_FILES = 5;
const MAX_BYTES = 50_000;
// sensible ranges: outside them a human looks first (the validator already checks watts 20–1500)
const RANGES = {
  costPerKg: [5, 200],
  density: [0.8, 3.5],
  wearPerHour: [0, 2],
  setupCost: [0, 5],
};
const MAX_MATERIALS = 80;

async function api(method, url, body) {
  const res = await fetch(`https://api.github.com/${url}`, {
    method,
    headers: {
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'data-bot',
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status}: ${data && data.message}`);
  return data;
}
const get = (url) => api('GET', url);

async function prFiles() {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const batch = await get(`repos/${REPO}/pulls/${PR}/files?per_page=100&page=${page}`);
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

/** the bot's single comment on the PR: created once, then edited */
async function say(text) {
  const body = `${MARK}\n${text}\n\n<sub>Automatic check by the data bot.</sub>`;
  if (DRY) { console.log(`--- comment ---\n${body}\n---`); return; }
  const comments = await get(`repos/${REPO}/issues/${PR}/comments?per_page=100`);
  const mine = comments.find((c) => c.user && c.user.type === 'Bot' && c.body.includes(MARK));
  if (mine) await api('PATCH', `repos/${REPO}/issues/comments/${mine.id}`, { body });
  else await api('POST', `repos/${REPO}/issues/${PR}/comments`, { body });
}

async function label(on) {
  if (DRY) { console.log(`label "${LABEL}": ${on ? 'add' : 'remove'}`); return; }
  if (on) await api('POST', `repos/${REPO}/issues/${PR}/labels`, { labels: [LABEL] });
  else await api('DELETE', `repos/${REPO}/issues/${PR}/labels/${encodeURIComponent(LABEL)}`).catch(() => {});
}

/** the issues a PR body closes with GitHub's keywords ("Closes #11", "fixes #3") */
function closedIssues(body) {
  const out = new Set();
  for (const m of String(body || '').matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)\b/gi)) out.add(Number(m[1]));
  return [...out];
}

/** the request issues a PR title points to, like "data: add Polymaker filament presets (#10)" */
function titleIssues(title) {
  return [...String(title || '').matchAll(/\(#(\d+)\)/g)].map((m) => Number(m[1]));
}
// only issues opened from the request templates are closed through a title reference
const REQUEST = /^add (printer|filament brand)\s*:/i;

const list = (items) => items.map((s) => `- ${s}`).join('\n');

/** every string in a value, to look for markup */
function strings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}

/** checks on top of validate-data.js: ranges, plain text and honest credits */
function extraChecks(file, json, author) {
  const out = [];
  const where = `\`${file}\``;
  for (const s of strings(json)) {
    if (/[<>]/.test(s)) out.push(`${where}: please don't use \`<\` or \`>\` in texts`);
    if (s.length > 600) out.push(`${where}: a text is longer than 600 characters`);
  }
  const inRange = (key, v, label) => {
    const [lo, hi] = RANGES[key];
    if (typeof v === 'number' && (v < lo || v > hi)) out.push(`${where}: ${label} ${v} is outside ${lo}–${hi}, so the owner will check it`);
  };
  if (file.startsWith('data/filaments/')) {
    const mats = Array.isArray(json.materials) ? json.materials : [];
    if (mats.length > MAX_MATERIALS) out.push(`${where}: more than ${MAX_MATERIALS} materials`);
    mats.forEach((m, i) => {
      inRange('costPerKg', m && m.costPerKg, `material ${i + 1}: costPerKg`);
      inRange('density', m && m.density, `material ${i + 1}: density`);
    });
  } else {
    inRange('wearPerHour', json.wearPerHour, 'wearPerHour');
    inRange('setupCost', json.setupCost, 'setupCost');
  }
  const who = Array.isArray(json.contributors) ? json.contributors : [];
  if (who.length !== 1 || String(who[0]).toLowerCase() !== author.toLowerCase()) {
    out.push(`${where}: \`"contributors"\` should be exactly \`["${author}"]\` (your GitHub username), so the credit in the app goes to you`);
  }
  return out;
}

async function main() {
  if (!PR) throw new Error('PR_NUMBER is missing');
  const pr = await get(`repos/${REPO}/pulls/${PR}`);
  const author = pr.user.login;
  console.log(`PR #${PR} "${pr.title}" by ${author}, head ${pr.head.sha.slice(0, 7)}`);
  if (pr.state !== 'open' || pr.draft) { console.log('Closed or draft: nothing to do.'); return; }

  const repo = await get(`repos/${REPO}`);
  const files = await prFiles();
  const owner = [];
  if (pr.base.ref !== repo.default_branch) owner.push(`the PR targets \`${pr.base.ref}\` instead of \`${repo.default_branch}\``);
  if (!files.length) owner.push('the PR changes no files');
  if (files.length > MAX_FILES) owner.push(`the PR changes ${files.length} files (automatic merge handles up to ${MAX_FILES})`);
  for (const f of files) {
    if (f.status !== 'added' || !ALLOWED.test(f.filename)) owner.push(`\`${f.filename}\` (${f.status})`);
  }
  if (owner.length) {
    await label(true);
    await say(`Thanks @${author}! 🙌\n\nOnly **new** printers and filament brands are merged automatically. This pull request also changes things the owner checks by hand, so it will be reviewed soon:\n\n${list(owner)}`);
    console.log('Needs the owner:', owner);
    return;
  }

  // a copy of data/ with the new files in it
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'data-pr-'));
  fs.cpSync(path.join(ROOT, 'data'), tmp, { recursive: true });
  const fixes = [];
  const added = [];
  for (const f of files) {
    const rel = f.filename.slice('data/'.length);
    const dest = path.join(tmp, rel);
    if (fs.existsSync(dest)) { fixes.push(`\`${f.filename}\` already exists on ${repo.default_branch}: pick another file name or edit the existing file`); continue; }
    const blob = await get(`repos/${REPO}/git/blobs/${f.sha}`);
    if (blob.size > MAX_BYTES) { fixes.push(`\`${f.filename}\` is larger than ${MAX_BYTES / 1000} KB`); continue; }
    const text = Buffer.from(blob.content, blob.encoding === 'base64' ? 'base64' : 'utf8').toString('utf8');
    fs.writeFileSync(dest, text);
    added.push({ file: f.filename, text });
  }

  let report = '';
  try {
    report = execFileSync(process.execPath, [path.join(ROOT, 'scripts/validate-data.js'), tmp], { encoding: 'utf8', stdio: 'pipe' });
  } catch (e) {
    fixes.push(`the data check found problems:\n\n\`\`\`\n${String(e.stdout || '').trim()}\n${String(e.stderr || '').trim()}\n\`\`\``);
  }
  console.log(report.trim());

  const ranges = [];
  for (const { file, text } of added) {
    let json;
    try { json = JSON.parse(text); } catch { continue; } // the validator already explained it
    for (const msg of extraChecks(file, json, author)) (msg.includes('owner will check') ? ranges : fixes).push(msg);
  }
  if (fixes.length) {
    await label(false);
    await say(`Thanks @${author}! 🙌 Almost there: please fix these points in your branch and the pull request will be checked again by itself.\n\n${list(fixes)}\n\nThe guide is in [CONTRIBUTING.md](https://github.com/${REPO}/blob/${repo.default_branch}/CONTRIBUTING.md).`);
    console.log('To fix:', fixes);
    process.exitCode = 1;
    return;
  }
  if (ranges.length) {
    await label(true);
    await say(`Thanks @${author}! 🙌 The data check passed, but some values are unusual, so the owner will have a quick look before merging:\n\n${list(ranges)}`);
    console.log('Unusual values:', ranges);
    return;
  }

  // GitHub may still be computing whether the PR can be merged
  let state = pr;
  for (let i = 0; i < 6 && state.mergeable === null; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    state = await get(`repos/${REPO}/pulls/${PR}`);
  }
  if (state.mergeable === false) {
    await label(true);
    await say(`Thanks @${author}! 🙌 The data check passed, but GitHub can't merge this pull request automatically (it conflicts with ${repo.default_branch}). The owner will take care of it.`);
    return;
  }

  const names = added.map(({ text }) => { try { const j = JSON.parse(text); return j.name || j.brand; } catch { return null; } }).filter(Boolean);
  if (DRY) {
    console.log(`DRY RUN: would squash-merge #${PR} at ${pr.head.sha.slice(0, 7)} (${names.join(', ')})`);
  } else {
    // sha: merge exactly the commit that was checked, not a newer push.
    // Two PRs opened together race: if the other one lands first GitHub answers 405
    // "Base branch was modified", so wait a moment and try again.
    for (let attempt = 1; ; attempt++) {
      try {
        await api('PUT', `repos/${REPO}/pulls/${PR}/merge`, { merge_method: 'squash', sha: pr.head.sha, commit_title: `${pr.title} (#${PR})` });
        break;
      } catch (e) {
        if (attempt >= 4 || !/→ 405: Base branch was modified/.test(e.message)) throw e;
        console.log(`Base branch moved, retrying the merge (${attempt})…`);
        await new Promise((r) => setTimeout(r, 5000 * attempt));
      }
    }
    await label(false);
    // l'elenco dei contributori Pro (pro/contributors.json) si aggiorna con un push su main,
    // ma i merge fatti dal token di Actions non fanno partire i workflow: lo si lancia a mano
    await api('POST', `repos/${REPO}/actions/workflows/contributori-pro.yml/dispatches`, { ref: repo.default_branch })
      .catch((e) => console.log(`contributori-pro non avviato: ${e.message}`));
    // "Closes #11" non chiude la issue quando il merge lo fa il token di Actions: la chiude il bot.
    // Anche "(#10)" nel titolo, ma solo per le issue di richiesta (titolo "Add printer: …" / "Add filament brand: …")
    const byTitle = new Set(titleIssues(pr.title));
    for (const n of new Set([...closedIssues(pr.body), ...byTitle])) {
      const issue = await get(`repos/${REPO}/issues/${n}`).catch(() => null);
      if (!issue || issue.pull_request || issue.state !== 'open') continue;
      if (!closedIssues(pr.body).includes(n) && !REQUEST.test(issue.title)) continue;
      await api('POST', `repos/${REPO}/issues/${n}/comments`, { body: `Done in #${PR}, thanks @${author}! 🎉` });
      await api('PATCH', `repos/${REPO}/issues/${n}`, { state: 'closed', state_reason: 'completed' });
    }
  }
  await say(`Thanks @${author}! 🎉 **${names.join(', ')}** passed every check and was merged automatically.\n\nIt reaches the apps with the next release: data updates go out every week. Your name will appear in the app's **Thanks to** card (Costs & Setup).\n\n🎁 As a thank-you you also get **3D Print Cost Pro** (quotes without watermark): in the app open **Quote**, then **Contributed? Sign in with GitHub**. It's active within a few minutes.`);
  console.log('Merged.');
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { ALLOWED, extraChecks, closedIssues, titleIssues, REQUEST };
