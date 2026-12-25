/* Always-on force update (APK only, exactly RedUOG mode).
   The APK always syncs to the CURRENT WEBSITE version: it checks
   the website version.json (plus raw GitHub + Firestore mirrors),
   and if newer, locks the app and AUTOMATICALLY downloads the APK
   hosted on the website itself, inside the app with a progress
   bar, then opens the system installer. No browser, no Chrome,
   no Drive. Checks on launch, every 60s, on reconnect/resume.
   Last seen newer version is cached, so it stays forced offline.
   Website (no native bridge) is never blocked. */
const WEBSITE_APK =
  'https://bereket-gif.github.io/XOPartyGames/XOPartyGames.apk';
const SOURCES = [
  'https://bereket-gif.github.io/XOPartyGames/version.json',
  'https://raw.githubusercontent.com/bereket-gif/XOPartyGames/main/version.json',
  'https://firestore.googleapis.com/v1/projects/online-game-86239/databases/(default)/documents/xoApp/config',
];
const CACHE = 'gwadegnaye-force-update';
let blocked = null;

function parseConfig(j) {
  if (!j || typeof j !== 'object') return null;
  if (j.fields) { // Firestore REST document
    const f = j.fields, v = k => f[k]?.integerValue ?? f[k]?.stringValue
      ?? f[k]?.booleanValue;
    j = {latestVersionCode: +v('latestVersionCode'),
      latestVersionName: v('latestVersionName'), apkUrl: v('apkUrl'),
      forceUpdate: v('forceUpdate'), message: v('message')};
  }
  const code = +j.latestVersionCode;
  if (!code || j.forceUpdate === false) return null;
  // Always the website APK, whatever an old cached config says.
  return {code, name: String(j.latestVersionName || code),
    apkUrl: WEBSITE_APK, message: String(j.message || '')};
}
async function fetchSource(url) {
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(),
    {cache: 'no-store'});
  if (!r.ok) throw new Error(r.status);
  return parseConfig(await r.json());
}
function showBlock(info, currentName) {
  if (blocked?.code === info.code) return;
  blocked = info;
  document.getElementById('force-update')?.remove();
  const el = document.createElement('div');
  el.id = 'force-update';
  el.setAttribute('style', 'position:fixed;inset:0;z-index:99999;'
    + 'background:#14102e;color:#fff;display:flex;flex-direction:column;'
    + 'align-items:center;justify-content:center;gap:16px;padding:28px;'
    + 'text-align:center;font-family:system-ui,sans-serif');
  el.innerHTML = '<div style="font-size:64px">⬆️</div>'
    + '<div style="font-size:26px;font-weight:800">Update required</div>'
    + '<div style="opacity:.85;max-width:340px">'
    + (info.message || 'A new version of ጓደኛዬ is ready. '
      + 'Downloading it now to keep playing.') + '</div>'
    + '<div style="opacity:.6;font-size:14px">You have v' + currentName
    + ' · Latest v' + info.name + '</div>'
    + '<div style="width:min(320px,85vw);height:14px;border-radius:999px;'
    + 'background:rgba(255,255,255,.15);overflow:hidden">'
    + '<div id="force-update-bar" style="height:100%;width:0%;'
    + 'background:#7c5cff;border-radius:999px;transition:width .2s">'
    + '</div></div>'
    + '<div id="force-update-status" style="opacity:.85;font-size:15px">'
    + 'Downloading update… 0%</div>'
    + '<button id="force-update-btn" style="display:none;background:#7c5cff;'
    + 'color:#fff;border:0;border-radius:999px;padding:16px 36px;'
    + 'font-size:18px;font-weight:800">⬇️ Download update</button>';
  document.body.appendChild(el);
  const bar = el.querySelector('#force-update-bar');
  const st = el.querySelector('#force-update-status');
  const btn = el.querySelector('#force-update-btn');
  const start = () => {
    btn.style.display = 'none';
    bar.style.width = '0%';
    st.textContent = 'Downloading update… 0%';
    // Native in-app download + installer. Never a browser.
    window.GwadegnayeApp.downloadUpdate(WEBSITE_APK);
  };
  btn.addEventListener('click', start);
  window.__forceUpdateProgress = (pct, state, msg) => {
    if (state === 'downloading') {
      bar.style.width = Math.max(0, pct) + '%';
      st.textContent = msg || ('Downloading update… ' + Math.max(0, pct) + '%');
    } else if (state === 'installing') {
      bar.style.width = '100%';
      st.textContent = 'Downloaded — tap Install to finish.';
    } else if (state === 'permission') {
      st.textContent = 'Allow install for ጓደኛዬ, then tap Download.';
      btn.style.display = '';
    } else if (state === 'error') {
      st.textContent = msg || 'Download failed — check internet and retry.';
      btn.style.display = '';
    }
  };
  start(); // automatic sync/download, RedUOG mode
}
export function initForceUpdate() {
  const bridge = window.GwadegnayeApp;
  if (!bridge?.getVersionCode) return; // website: never blocked
  const current = +bridge.getVersionCode();
  const currentName = bridge.getVersionName?.() || current;
  const apply = info => {
    if (info && info.code > current) {
      try { localStorage.setItem(CACHE, JSON.stringify(info)); } catch {}
      showBlock(info, currentName);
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
