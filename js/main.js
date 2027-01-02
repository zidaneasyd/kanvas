'use strict';

(() => {
  const canvas = document.getElementById('kanvas');
  const ctx = canvas.getContext('2d', {alpha: false});
  const camera = createCamera(canvas, (tile, changed) => renderer.setTile(tile, changed));
  const renderer = createRenderer(ctx, camera, document.getElementById('fps'), document.getElementById('render'));

  let density;
  function resize() {
    const {width, height} = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    if (width === camera.width && height === camera.height && ratio === density) return;
    density = ratio;
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    ctx.setTransform(density, 0, 0, density, 0, 0);
    camera.resize(width, height);
  }

  function watchDensity() {
    resize();
    matchMedia('(resolution: ' + density + 'dppx)').addEventListener('change', watchDensity, {once:true});
  }
  watchDensity();
  new ResizeObserver(resize).observe(canvas);

  const tools = document.getElementById('tools');
  const cut = document.getElementById('cut');
  const back = document.getElementById('back');
  const editing = ['cut', 'polygon', 'run', 'animate', 'fps', 'render'].map(id => document.getElementById(id));
  let polygon = null;
  const {player} = renderer;
  const follow = document.getElementById('follow');
  const footprint = document.getElementById('footprint');
  const followLabel = 'Ikuti karakter pada zoom ' + Math.round(camera.followZoom * 100) + '%';
  follow.setAttribute('aria-label', followLabel);
  let following = false;
  function updateControls() {
    follow.disabled = footprint.disabled = !player.ready;
    if (!player.ready) following = false;
    follow.setAttribute('aria-pressed', String(following));
    follow.title = following ? 'Kembali ke kamera manual (C)' : followLabel + ' (C)';
    camera.setFollow(following);
  }
  follow.onclick = () => {
    if (!player.ready) return;
    following = !following;
    updateControls();
  };
  footprint.onclick = () => {
    const enabled = footprint.getAttribute('aria-pressed') !== 'true';
    footprint.setAttribute('aria-pressed', String(enabled));
    renderer.setFootprint(enabled);
  };
  bindCharacterControls(player, follow.onclick, footprint.onclick);
  updateControls();

  const upload = document.getElementById('upload');
  const inspector = createCharacterInspector(document.getElementById('inspect'),
    document.getElementById('spriteInspector'), document.getElementById('inspectPreview'),
    Object.fromEntries(['name','dimensions','bounds','pixels','center','centroid','foot','silhouette',
      'anatomy','regions','palette','swatches','close'].map(key =>
      [key, document.getElementById('inspect' + key[0].toUpperCase() + key.slice(1))])));
  const fileInput = document.getElementById('characterFile');
  upload.onclick = () => {
    player.stop();
    fileInput.click();
  };
  fileInput.onchange = async () => {
    const file = fileInput.files[0];
    if (!file) return;
    fileInput.value = '';
    upload.disabled = true;
    try {
      const asset = readCharacterAsset(JSON.parse(await file.text()));
      player.setAppearance(asset);
      inspector.setAsset(asset);
      updateControls();
      const label = asset.name + ' · ' + asset.image.width + ' × ' + asset.image.height + ' px';
      upload.title = 'Ganti karakter · ' + label;
      notify(label + (player.ready ? ' · WASD / panah · C untuk kamera' : ' · Buat poligon untuk bermain'));
    } catch (error) {
      notify(error instanceof SyntaxError ? 'Berkas JSON tidak valid.' : error.message);
    } finally {
      upload.disabled = false;
    }
  };

  let anchor, fittedCenter;
  document.getElementById('polygon').onclick = () => {
    if (following) camera.setFollow(false);
    const center = camera.world(camera.width / 2, camera.height / 2);
    // Mengacak ulang di lokasi yang sama tidak boleh menggeser poligon sedikit demi sedikit.
    if (!fittedCenter || center.some((v, i) => Math.abs(v - fittedCenter[i]) > 1e-6)) {
      anchor = center;
    }
    polygon = Polygon.random(anchor, polygon);
    camera.fit(polygon);
    fittedCenter = camera.world(camera.width / 2, camera.height / 2);
    document.getElementById('area').textContent = 'Luas ' + Polygon.area(polygon) + ' petak';
    renderer.setPolygon(polygon);
    updateControls();
    cut.hidden = false;
  };

  let cropped = false;
  function setCut(active) {
    if (!polygon || active === cropped) return;
    cropped = active;
    for (const control of editing) control.hidden = active;
    back.hidden = !active;
    tools.setAttribute('data-cut', String(active));
    renderer.setCut(active);
    camera.setLimits(active ? polygon : null);
  }
  cut.onclick = () => setCut(true);
  function restoreGrid() {
    setCut(false);
  }
  back.onclick = restoreGrid;
  document.addEventListener('keyup', e => {
    if (e.key === 'Escape') restoreGrid();
  });
  canvas.addEventListener('dblclick', restoreGrid);

  const animation = document.getElementById('animate');
  animation.onclick = () => {
    const active = animation.getAttribute('aria-pressed') !== 'true';
    animation.setAttribute('aria-pressed', String(active));
    animation.title = active ? 'Kembali ke mode sesuai kebutuhan' : 'Aktifkan animasi berkelanjutan';
    renderer.setAnimating(active);
  };

  const fullscreen = document.getElementById('fullscreen');
  const notice = document.getElementById('notice');
  let noticeTimer;
  function notify(message) {
    clearTimeout(noticeTimer);
    notice.textContent = message;
    noticeTimer = setTimeout(() => { notice.textContent = ''; }, 3500);
  }
  fullscreen.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      notify('Layar penuh tidak tersedia di peramban ini.');
    }
  };
  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    fullscreen.setAttribute('aria-pressed', String(active));
    fullscreen.title = active ? 'Keluar dari layar penuh' : 'Layar penuh';
  });
})();
