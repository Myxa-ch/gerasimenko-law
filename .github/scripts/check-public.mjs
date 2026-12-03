import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const pages = [
  'index.html', '404.html', 'ob-advokate/index.html', 'praktika/index.html',
  'praktika/grazhdanskie-dela/index.html', 'praktika/semejnye-spory/index.html',
  'praktika/nasledstvennye-spory/index.html', 'praktika/zhilishchnye-i-zemelnye-spory/index.html',
  'praktika/arbitrazhnye-dela/index.html', 'praktika/pomoshch-biznesu/index.html',
  'praktika/yuridicheskie-dokumenty/index.html', 'stoimost/index.html',
  'onlayn-konsultatsii/index.html', 'voprosy/index.html', 'kontakty/index.html',
  'podgotovka-k-konsultatsii/index.html', 'pravovaya-informatsiya/index.html',
];
const approvedImages = new Map([
  ['assets/hero.jpg', '56ecd8abf5b6e99fe4c3b9f5ca7e6dd2850f4e57b723ce40bc433ed1a6646133'],
  ['assets/hero.webp', 'd49aa98eb3b89b54eee90e5ffc9f2834e2c204a0426b411d59e62d2cb4edd765'],
  ['assets/hero-640.webp', '72c060e02aab89b42fadacc5520ebfb491fb9a34c70bc96154071c0f308b73f6'],
]);
const historicalHeroJpeg = 'fcf4ae21f120852eb0c834319713db4f82f7d3a5e64a98aa649ba7bcf76ff1f9';
const siteFiles = new Set([
  ...pages, ...approvedImages.keys(), '.nojekyll', 'robots.txt', 'assets/favicon.svg',
  'assets/site.css', 'assets/site.js', 'assets/boot.js', 'assets/consultation-checklist.txt',
]);
const repoFiles = new Set([
  '.gitignore', 'README.md', '.github/dependabot.yml', '.github/scripts/check-public.mjs',
  '.github/workflows/public-site.yml', ...[...siteFiles].map(name => 'docs/' + name),
]);
const prefix = '/gerasimenko-law/';
const base = new URL(prefix, 'https://myxa-ch.github.io');
const secret = /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----|\b(?:gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{25,}|(?:AKIA|ASIA)[A-Z0-9]{16}|sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{24,}|xox[baprs]-[a-z0-9-]{12,})\b|\b(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\s*[:=]\s*['"][^'"\r\n]{12,}['"]/i;
const contact = /\b(?:mailto|tel):|(?:[a-z0-9.!#$%&'*+/=?^_${|}~-]+@[a-z0-9.-]+\.[a-z]{2,})|(?:\+7|8)[\s().\u00a0-]*(?:\d[\s().\u00a0-]*){10}(?!\d)|"(?:telephone|email|streetAddress|postalCode)"\s*:|\b(?:t\.me|wa\.me|web\.max\.ru|zoom\.us)\//i;
const limit = 1_048_576;

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/\s([a-z][a-z0-9:_-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)]
    .map(([, name, double, single, bare]) => [name.toLowerCase(), double ?? single ?? bare]));
}

function decoded(value) {
  return value.normalize('NFKC').replace(/&#(x[0-9a-f]+|\d+);/gi, (entity, code) => {
    const n = code[0].toLowerCase() === 'x' ? Number.parseInt(code.slice(1), 16) : Number(code);
    return n <= 0x10ffff ? String.fromCodePoint(n) : entity;
  }).replace(/&commat;/gi, '@').replace(/&colon;/gi, ':').replace(/&amp;/gi, '&')
    .replace(/(?:%[0-9a-f]{2})+/gi, sequence => {
      try { return decodeURIComponent(sequence); } catch { return sequence; }
    });
}

function scanFile(name, bytes, history = false) {
  requireCondition(bytes.length <= limit, 'Public file exceeds size budget: ' + name);
  requireCondition(bytes.length > 0 || name === 'docs/.nojekyll', 'Empty public file: ' + name);
  const asset = name.slice(5);
  if (name.startsWith('docs/') && approvedImages.has(asset)) {
    const hash = createHash('sha256').update(bytes).digest('hex');
    const legacyImage = history && asset === 'assets/hero.jpg' && hash === historicalHeroJpeg;
    requireCondition(hash === approvedImages.get(asset) || legacyImage, 'Image differs from approved demo material: ' + name);
    return;
  }
  const input = decoded(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  requireCondition(!input.includes('\0'), 'Public text file contains binary data: ' + name);
  requireCondition(!secret.test(input), 'Possible secret in ' + name);
  if (name.startsWith('docs/')) requireCondition(!contact.test(input), 'Possible private contact in ' + name);
}

async function filesAt(root, directory = '') {
  const found = [];
  for (const entry of await readdir(path.join(root, directory), { withFileTypes: true })) {
    if (!directory && entry.name === '.git') continue;
    const name = directory ? directory + '/' + entry.name : entry.name;
    if (entry.isDirectory()) {
      requireCondition([...repoFiles].some(file => file.startsWith(name + '/')), 'Unexpected public directory; inspect the pending export');
      found.push(...await filesAt(root, name));
    } else {
      requireCondition(entry.isFile() && repoFiles.has(name), 'Unexpected file or symlink; inspect the pending export');
      found.push(name);
    }
  }
  return found;
}

function htmlMetadata(text, name, { csp = true } = {}) {
  const meta = [...text.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => attributes(tag));
  const robots = meta.find(item => item.name?.toLowerCase() === 'robots')?.content;
  requireCondition(robots?.toLowerCase().split(/[\s,]+/).includes('noindex'), 'Missing noindex: ' + name);
  const title = text.match(/<title>([^<]+)<\/title>/i)?.[1].trim();
  const description = meta.find(item => item.name?.toLowerCase() === 'description')?.content?.trim();
  requireCondition(title && description, 'Missing title or description: ' + name);
  const policies = meta.filter(item => item['http-equiv']?.toLowerCase() === 'content-security-policy');
  const policy = policies[0]?.content;
  if (csp) {
    requireCondition(policies.length === 1 && policy && !/unsafe-inline|unsafe-eval/i.test(policy), 'Missing or weak CSP: ' + name);
    const entries = policy.split(';').map(item => item.trim().split(/\s+/)).filter(parts => parts[0]).map(([key, ...values]) => [key, values.join(' ')]);
    const rules = new Map(entries);
    requireCondition(rules.size === entries.length, 'Repeated CSP directive: ' + name);
    for (const [directive, value] of Object.entries({
      'default-src': "'none'", 'script-src': "'self'", 'style-src': "'self'",
      'base-uri': "'none'", 'form-action': "'none'", 'object-src': "'none'",
    })) {
      requireCondition(rules.get(directive) === value, 'Unexpected CSP directive ' + directive + ': ' + name);
    }
    const optional = new Map([
      ['connect-src', ["'none'"]], ['frame-src', ["'none'"]], ['font-src', ["'none'", "'self'"]],
      ['img-src', ["'self'"]], ['worker-src', ["'none'"]], ['manifest-src', ["'none'"]],
      ['media-src', ["'none'"]],
    ]);
    const required = new Set(['default-src', 'script-src', 'style-src', 'base-uri', 'form-action', 'object-src']);
    for (const [directive, value] of rules) {
      requireCondition(required.has(directive) || optional.get(directive)?.includes(value),
        'Unexpected CSP directive or value: ' + name);
    }
  }
  return { title, description };
}

function checkLink(value, name, files, fragments = false) {
  const candidate = value.replace(/&amp;/g, '&');
  requireCondition(!/^\s|\s$|\\/.test(candidate), 'Malformed reference: ' + name);
  if (candidate.startsWith('/')) {
    requireCondition(name === '404.html' && candidate.startsWith(prefix), 'Unexpected root link: ' + name);
  }
  if (name === '404.html' && !candidate.startsWith('#')) {
    requireCondition(candidate.startsWith(prefix), 'Deep 404 requires full project paths');
  }
  const location = name === 'index.html' ? base : new URL(name.replace(/\/index\.html$/, '/'), base);
  const target = new URL(candidate, location);
  requireCondition(target.origin === base.origin && target.pathname.startsWith(prefix), 'Non-demo link: ' + name);
  const relative = decodeURIComponent(target.pathname.slice(prefix.length));
  const file = relative.endsWith('/') || !relative ? relative + 'index.html' : relative;
  requireCondition(files.has(file), 'Target missing for a reference in ' + name);
  if (fragments && target.hash) {
    const id = decodeURIComponent(target.hash.slice(1));
    requireCondition(/^[a-z0-9_-]+$/i.test(id) && /.+\.html$/i.test(file), 'Invalid anchor: ' + name);
    const escapeRegex = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    requireCondition(new RegExp('\\bid\\s*=\\s*["\']' + escapeRegex + '["\']').test(files.get(file)), 'Missing anchor in ' + file);
  }
}

function checkHtml(text, name, files) {
  const metadata = htmlMetadata(text, name);
  requireCondition(!/<(?:base|iframe|object|embed|style)\b/i.test(text), 'Disallowed active element: ' + name);
  for (const [tag] of text.matchAll(/<[a-z][^<>]*>/gi)) {
    const attrs = attributes(tag);
    requireCondition(!Object.keys(attrs).some(key => /^on|^style$|^ping$|^srcdoc$/.test(key)), 'Disallowed HTML attribute: ' + name);
    requireCondition(!/^<meta\b/i.test(tag) || attrs['http-equiv']?.toLowerCase() !== 'refresh', 'Unexpected refresh: ' + name);
    if (/^<form\b/i.test(tag)) {
      requireCondition(attrs.method === 'dialog' && !('action' in attrs), 'Unexpected form request: ' + name);
    }
    for (const key of ['href', 'src', 'poster', 'data', 'action', 'formaction']) {
      if (key in attrs) checkLink(attrs[key], name, files, key === 'href');
    }
    if (attrs.srcset) {
      for (const source of attrs.srcset.split(',')) checkLink(source.trim().split(/\s+/)[0], name, files);
    }
  }
  for (const [, raw, body] of text.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi)) {
    requireCondition(attributes(raw).src && !body.trim(), 'Unexpected inline script: ' + name);
  }
  return metadata;
}

function checkRobots(text) {
  requireCondition(/^user-agent:\s*\*$/im.test(text), 'Missing crawler group in robots.txt');
  requireCondition(!/^disallow:[^\S\r\n]*\S/im.test(text), 'Crawler must be able to read demo noindex');
}

function scanHistory(root) {
  function git(...args) {
    return execFileSync('git', args, { cwd: root, maxBuffer: 8 * limit });
  }
  requireCondition(git('rev-parse', '--is-shallow-repository').toString().trim() === 'false',
    'Complete checked-out history is required for the history scan');
  const commits = git('rev-list', '--all', 'HEAD').toString().trim().split(/\r?\n/);
  const seen = new Set();
  for (const commit of commits) {
    for (const record of git('ls-tree', '-rz', commit).toString().split('\0').filter(Boolean)) {
      const match = /^100(?:644|755) blob ([a-f0-9]{40,64})\t(.+)$/s.exec(record);
      requireCondition(match, 'Non-regular entry in public Git history: ' + commit.slice(0, 12));
      const [, id, name] = match;
      requireCondition(repoFiles.has(name), 'Unexpected path in public Git history: ' + commit.slice(0, 12));
      const key = name + ':' + id;
      if (!seen.has(key)) {
        scanFile(name, git('cat-file', 'blob', id), true);
        seen.add(key);
      }
    }
  }
  return commits.length;
}

async function verifyLocal(root, history) {
  const files = new Map();
  for (const name of await filesAt(root)) {
    const bytes = await readFile(path.join(root, name));
    scanFile(name, bytes);
    if (name.startsWith('docs/')) files.set(name.slice(5), bytes.toString('utf8'));
  }
  for (const name of siteFiles) requireCondition(files.has(name), 'Missing public artifact: ' + name);
  const titles = new Set();
  const descriptions = new Set();
  for (const name of pages) {
    const { title, description } = checkHtml(files.get(name), name, files);
    requireCondition(!titles.has(title) && !descriptions.has(description), 'Duplicate metadata: ' + name);
    titles.add(title);
    descriptions.add(description);
  }
  checkRobots(files.get('robots.txt'));
  const css = files.get('assets/site.css');
  requireCondition(!/@import\b/i.test(css), 'Unexpected CSS import');
  for (const [, value] of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) {
    checkLink(value.trim(), 'assets/site.css', files);
  }
  const favicon = files.get('assets/favicon.svg');
  requireCondition(!/(?:<script\b|<foreignObject\b|\s(?:xlink:)?href\s*=|\son[a-z]+\s*=)/i.test(favicon), 'Unexpected active SVG content');
  const scannedHistory = history ? ' · ' + scanHistory(root) + ' Git commits' : '';
  console.log('Public export: ' + pages.length + ' HTML documents · ' + files.size + ' published files' + scannedHistory);
}

async function responseAt(route, expected, contentType) {
  const url = new URL(route, base);
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(12_000) });
  requireCondition(response.status === expected, route + ' returned HTTP ' + response.status);
  requireCondition(response.headers.get('content-type')?.startsWith(contentType), 'Unexpected content type: ' + route);
  return response;
}

async function verifyPublished() {
  const routes = ['', 'praktika/semejnye-spory/', 'podgotovka-k-konsultatsii/'];
  for (const route of routes) {
    const response = await responseAt(route, 200, 'text/html');
    const text = await response.text();
    htmlMetadata(text, route || '/');
    requireCondition(!contact.test(decoded(text)), 'Possible private contact on the published demo');
  }
  const missing = await responseAt('verification-missing-route/deep/page/', 404, 'text/html');
  const missingPage = await missing.text();
  htmlMetadata(missingPage, 'deep 404');
  requireCondition(missingPage.includes('href="' + prefix + '"'), 'Deep 404 does not link back to the project');
  for (const [route, type] of [['assets/site.css', 'text/css'], ['assets/site.js', 'application/javascript'], ['assets/hero.webp', 'image/webp']]) {
    const response = await responseAt(route, 200, type === 'application/javascript' ? '' : type);
    if (type === 'application/javascript') requireCondition(/javascript/.test(response.headers.get('content-type') ?? ''), 'Unexpected JavaScript content type');
    await response.body?.cancel();
  }
  const robots = await responseAt('robots.txt', 200, 'text/plain');
  checkRobots(await robots.text());
  console.log('GitHub Pages HTTPS smoke: 3 pages · deep 404 · scripts, styles, photo and robots');
}

try {
  const args = process.argv.slice(2);
  if (args[0] === '--live' && args.length === 1) {
    await verifyPublished();
  } else {
    const history = args[0] === '--history';
    if (history) args.shift();
    requireCondition(!args.length || args[0] === '--root' && args.length === 2, 'Usage: check-public.mjs [--history] [--root PATH] | --live');
    await verifyLocal(path.resolve(args[1] ?? '.'), history);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Public verification failed');
  process.exitCode = 1;
}
