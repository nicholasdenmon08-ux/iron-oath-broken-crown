// ROUND 155: player-facing mount for the Castle Delmont showcase (knight, horse, castle, smithy, river).
// The gated preview routes authenticate with a Bearer header, which a plain page navigation or module import cannot send, so this
// module fetches the showcase page and its three scripts WITH the header, rewrites the two relative imports to blob: URLs, and runs the
// result in a same-origin iframe (srcdoc). The scene then loads every model through /preview/delmont-3d/asset/, which refuses anything
// that is not in dev/slice/release-assets.json or fails its sha256. Only call this when the server has said preview3d is true for the
// signed-in player (state.preview3d); everyone else never reaches it.
const BASE = '/preview/delmont-3d/';

export function buildShowcaseDocument({html, js, adapter, appearance, makeUrl, origin = ''}) {
  const swap = (src, from, to) => { if (!src.includes(from)) throw Error('showcase import not found: ' + from); return src.replace(from, JSON.stringify(to)); };
  const adapterUrl = makeUrl(adapter), appearanceUrl = makeUrl(appearance);
  let main = swap(js, "'./living-scene-adapter.js'", adapterUrl);
  main = swap(main, "'./character-appearance.js'", appearanceUrl);
  // A module that runs from a blob: URL cannot resolve root-absolute specifiers, so make every dynamic import('/...') absolute to this origin.
  if (origin) main = main.replace(/import\(\s*(['"])\//g, (_, q) => `import(${JSON.stringify(origin)} + ${q}/`);
  const mainUrl = makeUrl(main);
  const tag = '<script type="module" src="./delmont-showcase.js"></script>';
  if (!html.includes(tag)) throw Error('showcase script tag not found');
  const doc = html.replace(tag, `<script>window.__IRON_OATH_SHOWCASE_PREVIEW = true;</script><script type="module" src="${mainUrl}"></script>`);
  return {doc, urls: [adapterUrl, appearanceUrl, mainUrl]};
}

export async function mountShowcase3d(stage, {token = '', onClose = null, fetchImpl = globalThis.fetch, doc = globalThis.document, makeBlobUrl = null} = {}) {
  const headers = token ? {Authorization: 'Bearer ' + token} : {};
  const get = async path => { const r = await fetchImpl(BASE + path, {headers}); if (!r.ok) throw Error('Castle preview unavailable (HTTP ' + r.status + ')'); return r.text(); };
  const cfg = await fetchImpl(BASE + 'config', {headers});
  if (!cfg.ok) throw Error('Castle preview is not enabled for this account (HTTP ' + cfg.status + ')');
  const [html, js, adapter, appearance] = await Promise.all([get('showcase.html'), get('delmont-showcase.js'), get('living-scene-adapter.js'), get('character-appearance.js')]);
  const urls = [];
  const makeUrl = makeBlobUrl ?? (text => { const u = URL.createObjectURL(new Blob([text], {type: 'text/javascript'})); urls.push(u); return u; });
  const built = buildShowcaseDocument({html, js, adapter, appearance, makeUrl, origin: globalThis.location?.origin ?? ''});
  const wrap = doc.createElement('div'); wrap.className = 'ioShowcaseWrap';
  const bar = doc.createElement('div'); bar.className = 'ioShowcaseBar';
  const note = doc.createElement('span'); note.textContent = 'Provisional 3D preview: Castle Delmont. Your game state is unchanged.';
  const back = doc.createElement('button'); back.type = 'button'; back.textContent = 'Return to the map';
  bar.append(note, back);
  const frame = doc.createElement('iframe'); frame.title = 'Castle Delmont (provisional 3D preview)'; frame.srcdoc = built.doc; frame.allow = 'autoplay'; frame.style.cssText = 'width:100%;height:80vh;border:0;border-radius:8px;background:#0d1420';
  wrap.append(bar, frame); stage.replaceChildren(wrap);
  let alive = true;
  const destroy = () => { if (!alive) return; alive = false; wrap.remove(); for (const u of urls) URL.revokeObjectURL?.(u); };
  back.onclick = () => { destroy(); onClose?.(); };
  return {destroy, frame, get multiplayer() { return frame.contentWindow?.__showcaseMultiplayer ?? null; }};
}
