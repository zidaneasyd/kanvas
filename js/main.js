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
  let polygon = null;
  let anchor, fittedCenter;
  document.getElementById('polygon').onclick = () => {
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
    cut.hidden = false;
  };

  cut.onclick = () => {
    if (!polygon || tools.hidden) return;
    renderer.setCut(true);
    tools.hidden = true;
  };

  function restoreGrid() {
    if (!tools.hidden) return;
    renderer.setCut(false);
    tools.hidden = false;
  }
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
  fullscreen.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      notice.textContent = 'Layar penuh tidak tersedia di peramban ini.';
      setTimeout(() => { notice.textContent = ''; }, 3000);
    }
  };
  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    fullscreen.setAttribute('aria-pressed', String(active));
    fullscreen.title = active ? 'Keluar dari layar penuh' : 'Layar penuh';
  });
})();
