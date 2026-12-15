// The AI key art. It is published as base64 text because the only door we have
// into the repo (the web editor) takes text, not binaries. Each file is decoded
// once at boot into a data URL and hung on the loader, the menu and the icon.
const cache = new Map();

export async function artUrl(path, mime) {
  if (cache.has(path)) return cache.get(path);
  const p = (async () => {
    try {
      const res = await fetch(path, { cache: 'force-cache' });
      if (!res.ok) return null;
      const b64 = (await res.text()).trim();
      if (!b64) return null;
      return 'data:' + mime + ';base64,' + b64;
    } catch (e) {
      return null;
    }
  })();
  cache.set(path, p);
  return p;
}

function setLinkIcon(url) {
  ['icon', 'apple-touch-icon', 'shortcut icon'].forEach((rel) => {
    let l = document.querySelector('link[rel="' + rel + '"]');
    if (!l) {
      l = document.createElement('link');
      l.rel = rel;
      document.head.appendChild(l);
    }
    l.href = url;
  });
}

function setManifestIcon(url) {
  try {
    const link = document.querySelector('link[rel="manifest"]');
    if (!link) return;
    const m = {
      name: 'Car Destruction Arena',
      short_name: 'CD Arena',
      description: 'ساحة تدمير السيارات',
      lang: 'ar',
      dir: 'rtl',
      start_url: './index.html',
      scope: './',
      display: 'fullscreen',
      orientation: 'landscape',
      background_color: '#0b0f14',
      theme_color: '#0b0f14',
      icons: [{ src: url, sizes: '192x192', type: 'image/png', purpose: 'any' }],
    };
    const blob = new Blob([JSON.stringify(m)], { type: 'application/manifest+json' });
    link.href = URL.createObjectURL(blob);
  } catch (e) {
    /* the static manifest stays in place */
  }
}

export async function applyArt() {
  const [start, menu, icon] = await Promise.all([
    artUrl('art/start.b64', 'image/jpeg'),
    artUrl('art/menu.b64', 'image/jpeg'),
    artUrl('art/icon.b64', 'image/png'),
  ]);
  if (start) {
    const el = document.getElementById('loader');
    if (el) {
      el.style.backgroundImage =
        'linear-gradient(rgba(6,9,13,0.30), rgba(6,9,13,0.86)), url("' + start + '")';
      el.style.backgroundSize = 'cover';
      el.style.backgroundPosition = 'center';
    }
  }
  if (menu) {
    const el = document.getElementById('menu');
    if (el) {
      el.style.backgroundImage =
        'linear-gradient(180deg, rgba(6,9,13,0.42), rgba(6,9,13,0.80)), url("' + menu + '")';
      el.style.backgroundSize = 'cover';
      el.style.backgroundPosition = 'center';
    }
  }
  if (icon) {
    setLinkIcon(icon);
    setManifestIcon(icon);
  }
  return { start: !!start, menu: !!menu, icon: !!icon };
}
