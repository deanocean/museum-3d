/** Wikimedia Commons, for the fetch scripts: polite downloads, and a file's address and licence by its name. */
const USER_AGENT = 'museum-3d-fetcher/0.1 (static site build script; node)';

/** fetch with retries: Wikimedia answers 429 when downloads come too fast. */
export async function politeFetch(url, attempts = 5) {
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

export async function getJson(url) {
  return (await politeFetch(url)).json();
}

/** Finds a file by search words when its exact name is not on Commons (renamed or mistyped). */
async function searchCommons(words) {
  const api = new URL('https://commons.wikimedia.org/w/api.php');
  api.search = new URLSearchParams({ action: 'query', format: 'json', list: 'search', srsearch: `${words} filetype:bitmap`, srnamespace: '6', srlimit: '1' }).toString();
  const hit = (await getJson(api)).query?.search?.[0];
  if (!hit) throw new Error(`Commons search found nothing for "${words}"`);
  console.log(`      found by search: ${hit.title}`);
  return hit.title.replace(/^File:/, '');
}

export async function resolveCommons(file, search) {
  try {
    return await resolveCommonsFile(file);
  } catch (err) {
    if (!search) throw err;
    return resolveCommonsFile(await searchCommons(search));
  }
}

async function resolveCommonsFile(file) {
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
