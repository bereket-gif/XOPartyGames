/* Always-on force update — EXACTLY the RedUOG method.
   RedUOG never downloads/installs an APK. Its native updater
   fetches the live website index.html, compares the build token,
   downloads the website files into app storage (staging -> swap),
   and reloads the WebView, which then serves the downloaded site
   first and bundled assets as fallback. No installer, no
   REQUEST_INSTALL_PACKAGES, no browser. This file is the lock
   screen half, same as RedUOG's apkForceEvaluate: APK only
   (native bridge present), website never locked, cached lock
   stays offline, auto-run Update now, unlocks by itself once
   the running build is the latest website build. */
const SOURCES = [
  'https://bereket-gif.github.io/XOPartyGames/version.json',
  'https://raw.githubusercontent.com/bereket-gif/XOPartyGames/main/version.json',
];
const CACHE = 'gwadegnaye-force-update';
let blocked = null;

function currentBuild() {
  return document.querySelector('meta[name="gwadegnaye-build"]')
    ?.content || '';
}
function currentVersion() {
  return document.querySelector('meta[name="gwadegnaye-version"]')
    ?.content || window.GwadegnayeApp?.getVersionName?.() || '';
}
function compareBuilds(a, b) {
  const pa = String(a || '').split(/[.-]/), pb = String(b || '').split(/[.-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = parseInt(pa[i], 10) || 0, y = parseInt(pb[i], 10) || 0;
    if (x !== y) return x - y;
  }
  return 0;
}
function parseConfig(j) {
  const code = +j?.latestVersionCode;
  if (!code || j.forceUpdate === false) return null;
  return {code, name: String(j.latestVersionName || code),
    build: String(j.latestBuild || ''),
    message: String(j.message || '')};
}
async function fetchSource(url) {
  const r = await fetch(url + '?t=' + Date.now(), {cache: 'no-store'});
  if (!r.ok) throw new Error(r.status);
  return parseConfig(await r.json());
}
function showBlock(info) {
  if (blocked?.code === info.code) return;
  blocked = info;
  document.getElementById('force-update')?.remove();
  const el = document.createElement('div');
  el.id = 'force-update';
  el.setAttribute('style', 'position:fixed;inset:0;z-index:99999;'
    + 'background:#14102e;color:#fff;display:flex;flex-direction:column;'
    + 'align-items:center;justify-content:center;gap:16px;padding:28px;'
    + 'text-align:center;font-family:system-ui,sans-serif');
  el.innerHTML = '<div style="font-size:64px">🔒</div>'
    + '<div style="font-size:26px;font-weight:800">Update required</div>'
    + '<div style="opacity:.85;max-width:340px">'
    + 'A new version of ጓደኛዬ is ready. Updating inside the app '
    + 'to keep playing — no download, no install.</div>'
    + '<div style="opacity:.6;font-size:14px">You have '
    + (currentVersion() ? 'v' + currentVersion() : (currentBuild() || 'old version'))
    + ' · Latest v' + info.name + '</div>'
    + '<div id="force-update-status" style="opacity:.9;font-size:15px">'
    + 'Checking for updates…</div>'
    + '<button id="force-update-btn" style="background:#7c5cff;'
    + 'color:#fff;border:0;border-radius:999px;padding:16px 36px;'
    + 'font-size:18px;font-weight:800">⬆️ Update now</button>';
  document.body.appendChild(el);
  const st = el.querySelector('#force-update-status');
  const btn = el.querySelector('#force-update-btn');
  // Native updater status, exactly like RedUOG __reduogUpdateStatus.
  window.__gwadegnayeUpdateStatus = msg => {
    st.textContent = msg;
    if (/already have the latest|updated to/i.test(msg)) {
      try { localStorage.removeItem(CACHE); } catch {}
      blocked = null;
      el.remove(); // unlock by itself, RedUOG style
    }
  };
  const start = () => {
    st.textContent = 'Checking for updates…';
    // Native: fetch website index, download site files, swap, reload.
    try { window.GwadegnayeApp.checkForUpdates(); }
    catch (e) { st.textContent = 'Update failed: ' + e.message; }
  };
  btn.addEventListener('click', start);
  setTimeout(start, 900); // auto-run, like RedUOG lock screen
}
export function initForceUpdate() {
  const bridge = window.GwadegnayeApp;
  if (!bridge?.checkForUpdates) return; // website: never locked
  const apply = info => {
    if (!info) return;
    const behind = info.build
      ? compareBuilds(info.build, currentBuild()) > 0
      : info.code > (+bridge.getVersionCode?.() || 0);
    if (behind) {
      try { localStorage.setItem(CACHE, JSON.stringify(info)); } catch {}
      showBlock(info);
    } else {
      try { localStorage.removeItem(CACHE); } catch {}
    }
  };
  try { apply(JSON.parse(localStorage.getItem(CACHE))); } catch {}
  const check = async () => {
    const results = await Promise.allSettled(SOURCES.map(fetchSource));
    const infos = results.filter(r => r.status === 'fulfilled' && r.value)
      .map(r => r.value).sort((a, b) => b.code - a.code);
    if (infos[0]) apply(infos[0]);
  };
  check();
  setInterval(check, 60000);
  addEventListener('online', check);
  document.addEventListener('visibilitychange',
    () => { if (!document.hidden) check(); });
}
