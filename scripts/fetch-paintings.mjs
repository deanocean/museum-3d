#!/usr/bin/env node
/**
 * Downloads every painting listed in src/content/paintings.ts from its
 * canonical public-domain source, resizes it for the web, and writes
 * public/paintings/<id>.jpg plus src/content/generated/image-manifest.json.
 *
 * Sources:
 *   commons → Wikimedia Commons API (original file, PD-Art)
 *   met     → The Met Collection API (Open Access, CC0)
 *
 * Usage: npm run fetch-paintings [-- --force]
 * Runs in CI (.github/workflows/fetch-paintings.yml); needs open internet.
 */
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'public', 'paintings');
const MANIFEST = path.join(ROOT, 'src', 'content', 'generated', 'image-manifest.json');
const MAX_EDGE = 3072;
const QUALITY = 88;
const USER_AGENT = 'museum-3d-fetcher/0.1 (static site build script; node)';
const force = process.argv.includes('--force');

const sharp = (await import('sharp')).default;

/** Reads id + source of each painting without compiling TypeScript. */
async function readPaintingSources() {
  const text = await readFile(path.join(ROOT, 'src', 'content', 'paintings.ts'), 'utf8');
  const entries = [];
  const re = /id:\s*'([^']+)'[\s\S]*?source:\s*\{([^}]*)\}/g;
  for (const m of text.matchAll(re)) {
    const body = m[2];
    const kind = body.match(/kind:\s*'(commons|met)'/)?.[1];
    const trim = /trimBorder:\s*true/.test(body);
    if (kind === 'commons') {
      entries.push({ id: m[1], trim, source: { kind, file: body.match(/file:\s*'([^']+)'/)[1] } });
    } else if (kind === 'met') {
      entries.push({ id: m[1], trim, source: { kind, objectId: Number(body.match(/objectId:\s*(\d+)/)[1]) } });
    } else {
      throw new Error(`Painting ${m[1]} has an unknown source: ${body}`);
    }
  }
  if (entries.length === 0) throw new Error('No paintings found in src/content/paintings.ts');
  return entries;
}

/** fetch with retries: Wikimedia answers 429 when downloads come too fast. */
async function politeFetch(url, attempts = 5) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (res.ok) return res;
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= attempts) throw new Error(`${res.status} ${res.statusText} for ${url}`);
    const waitS = Number(res.headers.get('retry-after')) || 5 * 2 ** (attempt - 1);
    console.log(`      ${res.status}, retrying in ${waitS}s`);
    await new Promise((r) => setTimeout(r, waitS * 1000));
  }
}

async function getJson(url) {
  return (await politeFetch(url)).json();
}

async function resolveCommons(file) {
  const api = new URL('https://commons.wikimedia.org/w/api.php');
  api.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    titles: `File:${file}`,
    prop: 'imageinfo',
    iiprop: 'url|size|extmetadata',
  }).toString();
  const data = await getJson(api);
  const page = Object.values(data.query.pages)[0];
  const info = page?.imageinfo?.[0];
  if (!info) throw new Error(`Commons file not found: ${file}`);
  const licence = info.extmetadata?.LicenseShortName?.value ?? 'unknown';
  return { url: info.url, pageUrl: info.descriptionurl, licence };
}

async function resolveMet(objectId) {
  const data = await getJson(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${objectId}`);
  if (!data.isPublicDomain) throw new Error(`Met object ${objectId} is not Open Access`);
  if (!data.primaryImage) throw new Error(`Met object ${objectId} has no primary image`);
  return { url: data.primaryImage, pageUrl: data.objectURL, licence: 'CC0 (Met Open Access)' };
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(path.dirname(MANIFEST), { recursive: true });
  const manifest = (await exists(MANIFEST)) ? JSON.parse(await readFile(MANIFEST, 'utf8')) : {};
  const failures = [];

  for (const { id, source, trim } of await readPaintingSources()) {
    const outFile = path.join(OUT_DIR, `${id}.jpg`);
    if (!force && manifest[id] && Boolean(manifest[id].trimmed) === trim && (await exists(outFile))) {
      console.log(`skip  ${id} (already downloaded)`);
      continue;
    }
    try {
      const resolved =
        source.kind === 'commons' ? await resolveCommons(source.file) : await resolveMet(source.objectId);
      const res = await politeFetch(resolved.url);
      const original = Buffer.from(await res.arrayBuffer());
      const meta = await sharp(original, { limitInputPixels: false }).metadata();
      // Some museum photos include a dark margin around the canvas; trim it when asked.
      const base = trim
        ? await sharp(original, { limitInputPixels: false }).rotate().trim({ threshold: 40 }).toBuffer()
        : original;
      const image = sharp(base, { limitInputPixels: false }).rotate();
      const out = await image
        .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: QUALITY, mozjpeg: true, chromaSubsampling: '4:4:4' })
        .toBuffer({ resolveWithObject: true });
      await writeFile(outFile, out.data);
      manifest[id] = {
        file: `paintings/${id}.jpg`,
        width: out.info.width,
        height: out.info.height,
        originalWidth: meta.width,
        originalHeight: meta.height,
        trimmed: trim,
        sha256: createHash('sha256').update(out.data).digest('hex'),
        sourceUrl: resolved.pageUrl,
        licence: resolved.licence,
        fetchedAt: new Date().toISOString().slice(0, 10),
      };
      console.log(`ok    ${id} ${meta.width}×${meta.height} → ${out.info.width}×${out.info.height}`);
    } catch (err) {
      failures.push(id);
      console.error(`FAIL  ${id}: ${err.message}`);
    }
    // Be polite to the source APIs.
    await new Promise((r) => setTimeout(r, 2000));
  }

  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(MANIFEST, `${JSON.stringify(sorted, null, 2)}\n`);
  if (failures.length) {
    console.error(`\n${failures.length} painting(s) failed: ${failures.join(', ')}`);
    process.exitCode = 1;
  }
}

await main();
