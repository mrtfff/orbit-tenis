// Rapor için 2B çıktılar: ısı haritası (canvas), maç teknik çizimi (SVG + DXF R12) ve indirme yardımcıları.
import { getLang } from '../i18n.js';

const TR = (tr, en) => (getLang() === 'en' ? en : tr);
const fmt = (x, nd = 4) => {
  if (x === null || x === undefined || Number.isNaN(x) || !Number.isFinite(x)) return '—';
  return Number(Number(x).toPrecision(nd)).toString();
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (x, n = 2) => { const v = Number(x); return Number.isFinite(v) ? Number(v.toFixed(n)) : 0; };

const P0_COL = '#1f77b4', P1_COL = '#e4572e';
const HEAT_LOW = [28, 111, 208], HEAT_MID = [55, 214, 160], HEAT_HIGH = [245, 196, 81], HEAT_TOP = [255, 106, 60];
function heatColor(t) {
  // t ∈ [0,1] → düşük mavi → turkuaz → sarı → kırmızı-turuncu
  const lerp = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
  if (t < 0.45) return lerp(HEAT_LOW, HEAT_MID, t / 0.45);
  if (t < 0.75) return lerp(HEAT_MID, HEAT_HIGH, (t - 0.45) / 0.3);
  return lerp(HEAT_HIGH, HEAT_TOP, Math.min(1, (t - 0.75) / 0.25));
}

/** Isı haritası: topun yere değdiği noktalar (engine.heat) üstten görünüm.
 *  opts.transparent: arka planı/çizgileri/etiketleri çizme (3B küre yüzeyi kaplaması için). */
export function drawHeatCanvas(canvas, engine, opts = {}) {
  if (engine.court.shape === 'sphere') return drawHeatCanvasSphere(canvas, engine, opts);
  const g = canvas.getContext('2d'); if (!g) return;
  const W = canvas.width, H = canvas.height;
  const c = engine.court, heat = engine.heat;
  const overlay = !!opts.transparent;
  g.clearRect(0, 0, W, H);
  if (!overlay) { g.fillStyle = '#071021'; g.fillRect(0, 0, W, H); }
  const x0 = heat.x0, x1 = heat.x1, z0 = heat.z0, z1 = heat.z1;
  const m = overlay ? { l: 0, r: 0, t: 0, b: 0 } : { l: 26, r: 26, t: 18, b: 34 };
  const sc = Math.min((W - m.l - m.r) / (x1 - x0), (H - m.t - m.b) / (z1 - z0));
  const cx = W / 2, cy = m.t + (H - m.t - m.b) / 2;
  const px = (x) => cx + x * sc, pz = (z) => cy + z * sc;
  // hücreler → düşük çözünürlüklü tampon → yumuşatılmış büyütme (bloklu görünmesin)
  let maxC = 1; for (let i = 0; i < heat.counts.length; i++) if (heat.counts[i] > maxC) maxC = heat.counts[i];
  const tmp = document.createElement('canvas'); tmp.width = heat.nx; tmp.height = heat.nz;
  const tg = tmp.getContext('2d'); const img = tg.createImageData(heat.nx, heat.nz);
  for (let iz = 0; iz < heat.nz; iz++) {
    for (let ix = 0; ix < heat.nx; ix++) {
      const v = heat.counts[iz * heat.nx + ix]; const o = (iz * heat.nx + ix) * 4;
      if (v <= 0) { img.data[o + 3] = 0; continue; }
      const t = Math.min(1, Math.pow(v / maxC, 0.55)); const col = heatColor(t);
      img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = Math.round(255 * Math.min(1, 0.28 + 0.72 * t));
    }
  }
  tg.putImageData(img, 0, 0);
  g.save(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.globalAlpha = 0.95;
  g.drawImage(tmp, px(x0), pz(z0), (x1 - x0) * sc, (z1 - z0) * sc);
  g.restore();
  if (overlay) return; // 3B kaplama: yalnızca ısı hücreleri (saydam zemin)
  // kort çizgileri
  const hl = c.halfLength, hs = c.halfSingles, hd = c.halfDoubles, sl = c.serviceLine;
  g.strokeStyle = 'rgba(240,246,255,0.85)'; g.lineWidth = 1.3; g.strokeRect(px(-hl), pz(-hd), 2 * hl * sc, 2 * hd * sc);
  g.strokeStyle = 'rgba(240,246,255,0.55)'; g.lineWidth = 1;
  for (const z of [-hs, hs]) { g.beginPath(); g.moveTo(px(-hl), pz(z)); g.lineTo(px(hl), pz(z)); g.stroke(); }
  for (const x of [-sl, sl]) { g.beginPath(); g.moveTo(px(x), pz(-hs)); g.lineTo(px(x), pz(hs)); g.stroke(); }
  g.beginPath(); g.moveTo(px(-sl), pz(0)); g.lineTo(px(sl), pz(0)); g.stroke();
  // file
  g.strokeStyle = '#ffffff'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(px(0), pz(-c.netHalfWidth)); g.lineTo(px(0), pz(c.netHalfWidth)); g.stroke();
  // etiketler
  g.fillStyle = 'rgba(200,220,245,0.75)'; g.font = '600 11px sans-serif';
  g.textAlign = 'left'; g.fillText('ORBIT-1', px(-hl), pz(-hd) - 6);
  g.textAlign = 'right'; g.fillText('ORBIT-2', px(hl), pz(-hd) - 6);
  g.textAlign = 'left'; g.fillStyle = 'rgba(140,160,190,0.85)'; g.font = '10px monospace';
  g.fillText(TR(`Toplam sekme: ${heat.total}`, `Total bounces: ${heat.total}`), m.l, H - 10);
  g.textAlign = 'right';
  if (heat.total === 0) { g.textAlign = 'center'; g.fillStyle = 'rgba(160,180,210,0.8)'; g.font = '12px sans-serif'; g.fillText(TR('Henüz sekme verisi yok', 'No bounce data yet'), W / 2, H / 2); }
}

/** Maç teknik çizimi (SVG 1400×920, katman sınıfları: ly-grid, ly-court, ly-paths, ly-markers, ly-dims, ly-title). */
export function buildTechnicalSvg(engine) {
  if (engine.court.shape === 'sphere') return buildSphereTechnicalSvg(engine);
  const c = engine.court, st = engine.match.stats, m = engine.match;
  const W = 1400, H = 920, left = 70, right = 980, top = 70, bottom = 840;
  const hl = c.halfLength, hs = c.halfSingles, hd = c.halfDoubles, sl = c.serviceLine, nw = c.netHalfWidth;
  const rx0 = -(hl + Math.min(c.runOffBack, 5)), rx1 = -rx0, rz0 = -(hd + Math.min(c.runOffSide, 3.2)), rz1 = -rz0;
  const sc = Math.min((right - left - 16) / (rx1 - rx0), (bottom - top - 16) / (rz1 - rz0));
  const cx = 0.5 * (left + right), cy = 0.5 * (top + bottom);
  const px = (x) => cx + x * sc, py = (z) => cy + z * sc;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="DejaVu Sans, Arial, sans-serif">`);
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>`);
  out.push(`<rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="#222" stroke-width="1.5"/>`);
  out.push(`<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" fill="#fbfbfd" stroke="#333" stroke-width="1"/>`);
  // ---- grid
  out.push('<g class="ly-grid">');
  const span = Math.max(rx1 - rx0, rz1 - rz0);
  const step = span > 80 ? 10 : span > 40 ? 5 : 2;
  for (let x = Math.ceil(rx0 / step) * step; x <= rx1 + 1e-9; x += step) {
    out.push(`<line x1="${px(x).toFixed(2)}" y1="${top}" x2="${px(x).toFixed(2)}" y2="${bottom}" stroke="#e8ecf3" stroke-width="0.8"/>`);
    out.push(`<text x="${(px(x) + 2).toFixed(2)}" y="${bottom - 5}" font-size="9.5" fill="#8a94a6">${fmt(x, 4)}</text>`);
  }
  for (let z = Math.ceil(rz0 / step) * step; z <= rz1 + 1e-9; z += step) {
    out.push(`<line x1="${left}" y1="${py(z).toFixed(2)}" x2="${right}" y2="${py(z).toFixed(2)}" stroke="#e8ecf3" stroke-width="0.8"/>`);
    out.push(`<text x="${left + 4}" y="${(py(z) - 2).toFixed(2)}" font-size="9.5" fill="#8a94a6">${fmt(z, 4)}</text>`);
  }
  out.push(`<text x="${right - 8}" y="${top + 15}" text-anchor="end" font-size="10.5" fill="#6b7686">${c.shape === 'sphere' ? `α [rad] = x/${fmt(c.Rc, 4)} · β [rad] = z/${fmt(c.Rc, 4)}` : 'x [m] → · z [m] ↓'} — ${c.shape === 'sphere' ? TR('küre yüzey açılımı', 'sphere surface unrolling') : TR('üstten görünüm', 'top view')} · ${TR('ızgara', 'grid')} ${step} m</text>`);
  out.push('</g>');
  // ---- court
  out.push('<g class="ly-court">');
  out.push(`<rect x="${px(-hl).toFixed(2)}" y="${py(-hd).toFixed(2)}" width="${(2 * hl * sc).toFixed(2)}" height="${(2 * hd * sc).toFixed(2)}" fill="#e8f0fa" stroke="#2b4c7e" stroke-width="1.6"/>`);
  out.push(`<rect x="${px(-hl).toFixed(2)}" y="${py(-hs).toFixed(2)}" width="${(2 * hl * sc).toFixed(2)}" height="${(2 * hs * sc).toFixed(2)}" fill="none" stroke="#2b4c7e" stroke-width="1"/>`);
  for (const x of [-sl, sl]) out.push(`<line x1="${px(x).toFixed(2)}" y1="${py(-hs).toFixed(2)}" x2="${px(x).toFixed(2)}" y2="${py(hs).toFixed(2)}" stroke="#2b4c7e" stroke-width="1"/>`);
  out.push(`<line x1="${px(-sl).toFixed(2)}" y1="${py(0).toFixed(2)}" x2="${px(sl).toFixed(2)}" y2="${py(0).toFixed(2)}" stroke="#2b4c7e" stroke-width="1"/>`);
  // file (kalın) + direkler
  out.push(`<line x1="${px(0).toFixed(2)}" y1="${py(-nw).toFixed(2)}" x2="${px(0).toFixed(2)}" y2="${py(nw).toFixed(2)}" stroke="#111827" stroke-width="3.4"/>`);
  for (const z of [-nw, nw]) out.push(`<circle cx="${px(0).toFixed(2)}" cy="${py(z).toFixed(2)}" r="3.6" fill="#111827"/>`);
  // arena sınırı (kesikli)
  const ax = c.arenaHalfX, az = c.arenaHalfZ;
  out.push(`<rect x="${px(-ax).toFixed(2)}" y="${py(-az).toFixed(2)}" width="${(2 * ax * sc).toFixed(2)}" height="${(2 * az * sc).toFixed(2)}" fill="none" stroke="#7f93ad" stroke-width="0.9" stroke-dasharray="7 5"/>`);
  out.push('</g>');
  // ---- paths (tüm sayılar; eski sayılar soluk, son sayı kalın)
  out.push('<g class="ly-paths" clip-path="url(#plotClip)">');
  const logs = engine.pointLog || [];
  logs.forEach((p, idx) => {
    const isLast = idx === logs.length - 1;
    const col = p.winner === 0 ? P0_COL : P1_COL;
    const traj = p.traj || [];
    if (traj.length < 2) return;
    const every = Math.max(1, Math.floor(traj.length / 420));
    const pts = [];
    for (let i = 0; i < traj.length; i += every) pts.push(`${px(traj[i].x).toFixed(1)},${py(traj[i].z).toFixed(1)}`);
    const lastP = traj[traj.length - 1]; pts.push(`${px(lastP.x).toFixed(1)},${py(lastP.z).toFixed(1)}`);
    out.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="${isLast ? 2.1 : 1}" stroke-opacity="${isLast ? 0.95 : (logs.length > 14 ? 0.14 : 0.24)}" stroke-linejoin="round" stroke-linecap="round"/>`);
  });
  out.push('</g>');
  // ---- markers (sekme noktaları; son sayı büyük)
  out.push('<g class="ly-markers" clip-path="url(#plotClip)">');
  logs.forEach((p, idx) => {
    const isLast = idx === logs.length - 1;
    for (const b of (p.bounces || [])) {
      const col = b.inCourt ? '#2e9e5b' : '#d62728';
      out.push(`<circle cx="${px(b.x).toFixed(2)}" cy="${py(b.z).toFixed(2)}" r="${isLast ? 4 : 1.7}" fill="${col}" fill-opacity="${isLast ? 0.92 : 0.3}" stroke="${isLast ? '#ffffff' : 'none'}" stroke-width="0.7"/>`);
    }
  });
  out.push('</g>');
  // ---- dims
  out.push('<g class="ly-dims">');
  const dimY = py(-hd) - 22, dimX = px(-hl) - 24;
  out.push(`<line x1="${px(-hl).toFixed(2)}" y1="${dimY}" x2="${px(hl).toFixed(2)}" y2="${dimY}" stroke="#333" stroke-width="0.9" marker-start="url(#arr)" marker-end="url(#arr)"/>`);
  out.push(`<line x1="${px(-hl).toFixed(2)}" y1="${dimY - 5}" x2="${px(-hl).toFixed(2)}" y2="${py(-hd) - 3}" stroke="#999" stroke-width="0.5"/><line x1="${px(hl).toFixed(2)}" y1="${dimY - 5}" x2="${px(hl).toFixed(2)}" y2="${py(-hd) - 3}" stroke="#999" stroke-width="0.5"/>`);
  out.push(`<text x="${((px(-hl) + px(hl)) / 2).toFixed(2)}" y="${dimY - 5}" text-anchor="middle" font-size="11" fill="#222">${c.shape === 'sphere' ? `${fmt(2 * hl, 5)} m ${TR('yay', 'arc')} (R=${fmt(c.Rc, 4)} m, α=±${fmt(c.alphaL * 180 / Math.PI, 3)}°)` : `${fmt(2 * hl, 5)} m (${fmt(c.scale, 3)}×)`}</text>`);
  out.push(`<line x1="${dimX}" y1="${py(-hs).toFixed(2)}" x2="${dimX}" y2="${py(hs).toFixed(2)}" stroke="#333" stroke-width="0.9" marker-start="url(#arr)" marker-end="url(#arr)"/>`);
  out.push(`<line x1="${dimX - 5}" y1="${py(-hs).toFixed(2)}" x2="${px(-hl) - 3}" y2="${py(-hs).toFixed(2)}" stroke="#999" stroke-width="0.5"/><line x1="${dimX - 5}" y1="${py(hs).toFixed(2)}" x2="${px(-hl) - 3}" y2="${py(hs).toFixed(2)}" stroke="#999" stroke-width="0.5"/>`);
  out.push(`<text x="${dimX - 7}" y="${((py(-hs) + py(hs)) / 2).toFixed(2)}" text-anchor="middle" font-size="11" fill="#222" transform="rotate(-90 ${dimX - 7} ${((py(-hs) + py(hs)) / 2).toFixed(2)})">${fmt(2 * hs, 5)} m</text>`);
  // servis çizgisi ölçüsü (net → servis çizgisi) alt tarafta
  const sY = py(hd) + 20;
  out.push(`<line x1="${px(0).toFixed(2)}" y1="${sY}" x2="${px(sl).toFixed(2)}" y2="${sY}" stroke="#333" stroke-width="0.8" marker-start="url(#arr)" marker-end="url(#arr)"/>`);
  out.push(`<text x="${((px(0) + px(sl)) / 2).toFixed(2)}" y="${sY + 13}" text-anchor="middle" font-size="10.5" fill="#222">${fmt(sl, 4)} m</text>`);
  out.push(`<text x="${(px(0) - 6).toFixed(2)}" y="${(py(nw) + 15).toFixed(2)}" text-anchor="end" font-size="10.5" fill="#111">${TR('FİLE', 'NET')} · ${fmt(c.netCenter, 3)} m</text>`);
  // ölçek çubuğu
  const barM = step; const barPx = barM * sc; const bx = left + 13, by = bottom - 22;
  out.push(`<line x1="${bx}" y1="${by}" x2="${(bx + barPx).toFixed(2)}" y2="${by}" stroke="#111" stroke-width="2"/><line x1="${bx}" y1="${by - 4}" x2="${bx}" y2="${by + 4}" stroke="#111" stroke-width="1.3"/><line x1="${(bx + barPx).toFixed(2)}" y1="${by - 4}" x2="${(bx + barPx).toFixed(2)}" y2="${by + 4}" stroke="#111" stroke-width="1.3"/>`);
  out.push(`<text x="${(bx + barPx / 2).toFixed(2)}" y="${by - 6}" text-anchor="middle" font-size="10" fill="#111">${TR('Ölçek', 'Scale')}: ${barM} m</text>`);
  out.push('</g>');
  // ---- title block
  const tx = right + 22, ty = top + 6, tw = W - tx - 34;
  out.push('<g class="ly-title">');
  out.push(`<rect x="${tx - 6}" y="${ty - 4}" width="${tw}" height="${bottom - top + 8}" fill="#f4f7fb" stroke="#333" stroke-width="1"/>`);
  out.push(`<text x="${tx + 4}" y="${ty + 24}" font-size="18" font-weight="bold" fill="#111">${TR('TEKNİK ÇİZİM', 'TECHNICAL DRAWING')}</text>`);
  out.push(`<text x="${tx + 4}" y="${ty + 42}" font-size="10" fill="#555">${c.shape === 'sphere' ? `OrbitTennis — ${TR('küre kort yüzey açılımı (izdüşüm)', 'sphere-court surface unrolling (projection)')}` : `OrbitTennis — ${TR('maç izdüşümü (üstten görünüm)', 'match projection (top view)')}`}</text>`);
  out.push(`<line x1="${tx + 4}" y1="${ty + 50}" x2="${tx + tw - 12}" y2="${ty + 50}" stroke="#333" stroke-width="0.8"/>`);
  const winner = m.winner;
  const durS = (st.matchStartSim !== null && st.matchEndSim !== null) ? st.matchEndSim - st.matchStartSim : (engine.time - (engine.pointLog[0] ? 0 : 0));
  const durTxt = `${Math.floor(durS / 60)} ${TR('dk', 'min')} ${Math.round(durS % 60)} ${TR('sn', 's')}`;
  const speedTxt = `${fmt(st.fastestShot.kmh, 4)} km/${TR('sa', 'h')}${st.fastestShot.by !== null ? ' · ' + (st.fastestShot.by === 0 ? 'ORBIT-1' : 'ORBIT-2') : ''}${st.fastestShot.shotType ? ' · ' + st.fastestShot.shotType : ''}`;
  const surfName = { hard: TR('Sert kort', 'Hard court'), regolith: TR('Ay regoliti', 'Regolith'), clay: TR('Toprak', 'Clay'), grass: TR('Çim', 'Grass'), energy: TR('Enerji zemin', 'Energy floor') }[engine.surface.id] || engine.surface.id;
  const rows = [
    [TR('Kazanan', 'Winner'), winner === null ? '—' : (winner === 0 ? 'ORBIT-1' : 'ORBIT-2')],
    [TR('Skor (oyun)', 'Score (games)'), `${m.games[0]} – ${m.games[1]}`],
    [TR('Süre', 'Duration'), durTxt],
    [TR('Gezegen', 'Planet'), `${engine.planet.name} · ${engine.planet.rotationMode}`],
    [TR('Etkin çekim g', 'Effective g'), `${fmt(engine.g0, 5)} m/s²`],
    [TR('Atmosfer', 'Atmosphere'), engine.phys.atmoOn ? `ρ₀=${fmt(engine.phys.rho0, 4)} kg/m³` : TR('vakum', 'vacuum')],
    [TR('Kort', 'Court'), c.shape === 'sphere' ? `${fmt(2 * hl, 5)} × ${fmt(2 * hs, 5)} m ${TR('yüzey', 'surface')} · R=${fmt(c.Rc, 4)} m · ${TR('file', 'net')} ${fmt(c.netHeight, 3)} m` : `${fmt(2 * hl, 5)} × ${fmt(2 * hs, 5)} m (${fmt(c.scale, 3)}×)`],
    [TR('Zemin', 'Surface'), `${surfName} · e=${fmt(engine.surface.e, 3)} · μ=${fmt(engine.surface.mu, 3)}`],
    [TR('AI', 'AI'), `${engine.settings.ai?.difficulty || 'normal'} · ${TR('İlk', 'First to')} ${m.gamesToWin} ${TR('oyun', 'games')}`],
    [TR('Oynanan sayı', 'Points played'), `${m.history.length}`],
    [TR('Toplam vuruş', 'Total hits'), `${st.totalHits}`],
    [TR('Winner (P1/P2)', 'Winners (P1/P2)'), `${st.winners[0]} / ${st.winners[1]} · ${TR('Ace', 'Aces')} ${st.aces[0]}/${st.aces[1]}`],
    [TR('Hata (P1/P2)', 'Errors (P1/P2)'), `${st.unforcedErrors[0]} / ${st.unforcedErrors[1]}`],
    [TR('En uzun ralli', 'Longest rally'), st.longestRally ? `${st.longestRally.hits} ${TR('vuruş', 'hits')}` : '—'],
    [TR('En hızlı vuruş', 'Fastest shot'), speedTxt],
  ];
  let ry = ty + 72;
  for (const [k, v] of rows) {
    out.push(`<text x="${tx + 4}" y="${ry}" font-size="10" fill="#5a6577">${esc(k)}</text>`);
    out.push(`<text x="${tx + 128}" y="${ry}" font-size="10" fill="#111">${esc(v)}</text>`);
    ry += 17.5;
  }
  ry += 6;
  out.push(`<line x1="${tx + 4}" y1="${ry - 10}" x2="${tx + tw - 12}" y2="${ry - 10}" stroke="#bbb" stroke-width="0.6"/>`);
  const reasons = m.history.reduce((a, p) => { a[p.reason] = (a[p.reason] || 0) + 1; return a; }, {});
  const rTxt = Object.entries(reasons).map(([k, v]) => `${k}:${v}`).join(' · ') || '—';
  out.push(`<text x="${tx + 4}" y="${ry + 2}" font-size="9.5" fill="#444">${TR('Bitiş nedenleri', 'Point endings')}: ${esc(rTxt)}</text>`);
  ry += 22;
  const notes = [
    TR('Notlar:', 'Notes:'),
    c.shape === 'sphere' ? TR('• İzdüşüm: küre yüzeyi açılımı (x=Rα, z=Rβ); α boy, β en.', '• Projection: sphere-surface unrolling (x=Rα, z=Rβ); α length, β width.') : TR('• İzdüşüm: saha düzlemi (x boy, z en), üstten görünüm.', '• Projection: court plane (x length, z width), top view.'),
    TR('• Renk: sayıyı kazanan oyuncu (mavi P1, turuncu P2).', '• Colour: point winner (blue P1, orange P2).'),
    TR('• Kalın iz = son sayı; noktalar = sekme yerleri.', '• Bold path = last point; dots = bounce positions.'),
    TR('• DXF katmanları: COURT, PATHS, MARKERS, LABELS, ANNOT.', '• DXF layers: COURT, PATHS, MARKERS, LABELS, ANNOT.'),
  ];
  if (c.shape === 'sphere') {
    notes.push(TR('• Küre kort: (x,z) = yüzey açılımı; α=x/R, β=z/R.', '• Sphere court: (x,z) = surface unrolling; α=x/R, β=z/R.'));
    notes.push(TR('• File ekvator halkasıdır (360°, tam boy dikey çizgi).', '• The net is an equatorial ring (360°, full-height vertical line).'));
  }
  for (const ln of notes) { out.push(`<text x="${tx + 4}" y="${ry}" font-size="9.5" fill="#5a6577">${esc(ln)}</text>`); ry += 14.5; }
  out.push('</g>');
  out.push(`<defs><marker id="arr" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#333"/></marker><clipPath id="plotClip"><rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}"/></clipPath></defs>`);
  out.push('</svg>');
  return out.join('\n');
}

/** DXF R12 (AC1009), metre, üstten görünüm (X = kort boyu, Y = kort eni). Katmanlar: COURT, PATHS, MARKERS, LABELS, ANNOT. */
export function buildTechnicalDxf(engine) {
  if (engine.court.shape === 'sphere') return buildSphereTechnicalDxf(engine);
  const c = engine.court, st = engine.match.stats, m = engine.match;
  const hl = c.halfLength, hs = c.halfSingles, hd = c.halfDoubles, sl = c.serviceLine, nw = c.netHalfWidth;
  const out = [];
  const pair = (code, v) => { out.push(String(code)); out.push(String(v)); };
  pair(0, 'SECTION'); pair(2, 'HEADER'); pair(9, '$ACADVER'); pair(1, 'AC1009'); pair(9, '$INSUNITS'); pair(70, 6); pair(0, 'ENDSEC');
  pair(0, 'SECTION'); pair(2, 'TABLES'); pair(0, 'TABLE'); pair(2, 'LAYER'); pair(70, 6);
  for (const [name, color] of [['0', 7], ['COURT', 5], ['PATHS', 1], ['MARKERS', 3], ['LABELS', 7], ['ANNOT', 2]]) {
    pair(0, 'LAYER'); pair(2, name); pair(70, 0); pair(62, color); pair(6, 'CONTINUOUS');
  }
  pair(0, 'ENDTAB'); pair(0, 'ENDSEC');
  pair(0, 'SECTION'); pair(2, 'ENTITIES');
  const line = (layer, x1, y1, x2, y2) => { pair(0, 'LINE'); pair(8, layer); pair(10, num(x1, 4)); pair(20, num(y1, 4)); pair(30, 0); pair(11, num(x2, 4)); pair(21, num(y2, 4)); pair(31, 0); };
  const text = (layer, txt, x, y, h) => { pair(0, 'TEXT'); pair(8, layer); pair(10, num(x, 4)); pair(20, num(y, 4)); pair(30, 0); pair(40, num(h, 4)); pair(1, String(txt)); };
  const circle = (layer, x, y, r) => { pair(0, 'CIRCLE'); pair(8, layer); pair(10, num(x, 4)); pair(20, num(y, 4)); pair(30, 0); pair(40, num(r, 4)); };
  // --- COURT
  const rect = (x1, y1, x2, y2) => { line('COURT', x1, y1, x2, y1); line('COURT', x2, y1, x2, y2); line('COURT', x2, y2, x1, y2); line('COURT', x1, y2, x1, y1); };
  rect(-hl, -hd, hl, hd); rect(-hl, -hs, hl, hs);
  for (const x of [-sl, sl]) line('COURT', x, -hs, x, hs);
  line('COURT', -sl, 0, sl, 0);
  line('COURT', 0, -nw, 0, nw); line('COURT', 0.05, -nw, 0.05, nw);
  rect(-c.arenaHalfX, -c.arenaHalfZ, c.arenaHalfX, c.arenaHalfZ);
  // --- PATHS
  const logs = engine.pointLog || [];
  logs.forEach((p, idx) => {
    const traj = p.traj || []; if (traj.length < 2) return;
    const every = Math.max(1, Math.floor(traj.length / 140));
    let prev = traj[0];
    for (let i = every; i < traj.length; i += every) {
      const q = traj[i]; line('PATHS', prev.x, prev.z, q.x, q.z); prev = q;
    }
    const last = traj[traj.length - 1]; line('PATHS', prev.x, prev.z, last.x, last.z);
    void idx;
  });
  // --- MARKERS (son sayının sekmeleri)
  const lastP = logs[logs.length - 1];
  if (lastP) for (const b of (lastP.bounces || [])) circle('MARKERS', b.x, b.z, 0.35);
  // --- LABELS & ANNOT (sahanın sağında)
  const tx = hl + 4; let ty = hd;
  text('ANNOT', c.shape === 'sphere' ? 'OrbitTennis - TECHNICAL DRAWING (sphere surface unrolling)' : 'OrbitTennis - TECHNICAL DRAWING (top view)', tx, ty, 1.1); ty -= 1.8;
  const rows = [
    `Winner: ${m.winner === null ? '-' : (m.winner === 0 ? 'ORBIT-1' : 'ORBIT-2')}  Games: ${m.games[0]}-${m.games[1]}`,
    `Planet: ${engine.planet.name} (${engine.planet.rotationMode})  g=${fmt(engine.g0, 5)} m/s2`,
    `Atmosphere: ${engine.phys.atmoOn ? 'rho0=' + fmt(engine.phys.rho0, 4) + ' kg/m3' : 'vacuum'}`,
    c.shape === 'sphere' ? `Court: SPHERE surface unrolling ${fmt(2 * hl, 5)} x ${fmt(2 * hs, 5)} m  R=${fmt(c.Rc, 4)} m  equatorial net ${fmt(c.netHeight, 3)} m  alpha=x/R beta=z/R` : `Court: ${fmt(2 * hl, 5)} x ${fmt(2 * hs, 5)} m  scale ${fmt(c.scale, 3)}x  net ${fmt(c.netCenter, 3)} m`,
    `Surface: ${engine.surface.id}  e=${fmt(engine.surface.e, 3)}  mu=${fmt(engine.surface.mu, 3)}`,
    `Points: ${m.history.length}  Hits: ${st.totalHits}  Winners: ${st.winners[0]}/${st.winners[1]}`,
    `Errors: ${st.unforcedErrors[0]}/${st.unforcedErrors[1]}  Aces: ${st.aces[0]}/${st.aces[1]}`,
    `Longest rally: ${st.longestRally ? st.longestRally.hits : 0} hits  Fastest: ${fmt(st.fastestShot.kmh, 4)} km/h`,
    `AI: ${engine.settings.ai?.difficulty || 'normal'}  Match: first to ${m.gamesToWin} games`,
    `Layers: COURT, PATHS, MARKERS, LABELS, ANNOT`,
  ];
  for (const r of rows) { text('LABELS', r, tx, ty, 0.55); ty -= 0.95; }
  text('LABELS', 'ORBIT-1', -hl, -hd - 1.0, 0.8);
  text('LABELS', 'ORBIT-2', hl - 3, -hd - 1.0, 0.8);
  pair(0, 'ENDSEC'); pair(0, 'EOF');
  return out.join('\n') + '\n';
}


// =====================================================================================
// TÜM GEZEGEN KORT — ısı haritası (equirect kaplama + dünya haritası raporu) ve teknik çizimler
// =====================================================================================

/** Isı hücrelerinden düşük çözünürlüklü RGBA tamponu doldurur. rows: 'iz-ix' (satır=iz β, sütun=ix α) ya da 'ix-iz' (satır=ix α, sütun=iz β). */
function sphereHeatBuffer(engine, W, H, rowMajor) {
  const heat = engine.heat, nx = heat.nx, nz = heat.nz;
  let maxC = 1; for (let i = 0; i < heat.counts.length; i++) if (heat.counts[i] > maxC) maxC = heat.counts[i];
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); const img = g.createImageData(W, H);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const v = heat.counts[iz * nx + ix]; if (v <= 0) continue;
      const ox = rowMajor === 'ix-iz' ? iz : ix, oy = rowMajor === 'ix-iz' ? ix : iz;
      const o = (oy * W + ox) * 4;
      const t = Math.min(1, Math.pow(v / maxC, 0.55)); const col = heatColor(t);
      img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = Math.round(255 * Math.min(1, 0.28 + 0.72 * t));
    }
  }
  g.putImageData(img, 0, 0);
  return cv;
}

/**
 * TÜM GEZEGEN KORT ısı haritası:
 *  - opts.transparent (3B kaplama): equirect — x = α (kutup P1→P2), y = β (boylam); tüm tuvali kaplar (şeffaf zemin).
 *  - rapor: dünya haritası — yatay β·R (±πR), dikey α·R (±πR/2); üst yarı ORBIT-1, alt yarı ORBIT-2; orta çizgi file.
 */
export function drawHeatCanvasSphere(canvas, engine, opts = {}) {
  const g = canvas.getContext('2d'); if (!g) return;
  const W = canvas.width, H = canvas.height, c = engine.court, heat = engine.heat, R = c.Rc;
  const overlay = !!opts.transparent;
  g.clearRect(0, 0, W, H);
  if (overlay) {
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.globalAlpha = 0.95;
    g.drawImage(sphereHeatBuffer(engine, heat.nx, heat.nz, 'iz-ix'), 0, 0, W, H);
    g.globalAlpha = 1;
    return;
  }
  // ---- rapor: dünya haritası (β yatay, α dikey)
  g.fillStyle = '#071021'; g.fillRect(0, 0, W, H);
  const x0 = heat.z0, x1 = heat.z1, y0 = heat.x0, y1 = heat.x1; // yatay = β·R, dikey = α·R
  const m = { l: 26, r: 26, t: 30, b: 34 };
  const sc = Math.min((W - m.l - m.r) / (x1 - x0), (H - m.t - m.b) / (y1 - y0));
  const cx = W / 2, cy = m.t + (H - m.t - m.b) / 2;
  const px = (u) => cx + u * sc, py = (v) => cy + v * sc;
  g.fillStyle = '#0a1730'; g.fillRect(px(x0), py(y0), (x1 - x0) * sc, (y1 - y0) * sc);
  g.save(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.globalAlpha = 0.95;
  g.drawImage(sphereHeatBuffer(engine, heat.nz, heat.nx, 'ix-iz'), px(x0), py(y0), (x1 - x0) * sc, (y1 - y0) * sc);
  g.restore();
  // harita çerçevesi
  g.strokeStyle = 'rgba(240,246,255,0.85)'; g.lineWidth = 1.4; g.strokeRect(px(x0), py(y0), (x1 - x0) * sc, (y1 - y0) * sc);
  // servis yayları + başlangıç meridyeni
  g.strokeStyle = 'rgba(240,246,255,0.5)'; g.lineWidth = 1;
  for (const v of [-c.serviceLine, c.serviceLine]) { g.beginPath(); g.moveTo(px(x0), py(v)); g.lineTo(px(x1), py(v)); g.stroke(); }
  g.beginPath(); g.moveTo(px(0), py(y0)); g.lineTo(px(0), py(y1)); g.stroke();
  // kesim kenarları (β = ±πR): kesikli
  g.setLineDash([5, 4]); g.globalAlpha = 0.75;
  for (const u of [x0, x1]) { g.beginPath(); g.moveTo(px(u), py(y0)); g.lineTo(px(u), py(y1)); g.stroke(); }
  g.setLineDash([]); g.globalAlpha = 1;
  // file: ekvator halkası (yatay kalın)
  g.strokeStyle = '#ffffff'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(px(x0), py(0)); g.lineTo(px(x1), py(0)); g.stroke();
  // etiketler
  g.fillStyle = 'rgba(200,220,245,0.85)'; g.font = '600 11px sans-serif'; g.textAlign = 'left';
  g.fillText('ORBIT-1 ▲', px(x0), py(y0) - 8);
  g.textAlign = 'right'; g.fillText('ORBIT-2 ▼', px(x1), py(y1) + 16);
  g.font = '10px monospace'; g.fillStyle = 'rgba(140,160,190,0.85)';
  g.fillText(TR('β (boylam) → · α (enlem) ↓ · kesim ±180°', 'β (longitude) → · α (latitude) ↓ · seam ±180°'), px(x1), py(y0) - 8);
  g.textAlign = 'left'; g.fillStyle = 'rgba(140,160,190,0.85)'; g.font = '10px monospace';
  g.fillText(TR(`Toplam sekme: ${heat.total} · tüm gezegen kort (R=${fmt(R, 4)} m)`, `Total bounces: ${heat.total} · whole-planet court (R=${fmt(R, 4)} m)`), m.l, H - 10);
  if (heat.total === 0) { g.textAlign = 'center'; g.fillStyle = 'rgba(160,180,210,0.8)'; g.font = '12px sans-serif'; g.fillText(TR('Henüz sekme verisi yok', 'No bounce data yet'), W / 2, H / 2); }
}

/** TÜM GEZEGEN KORT — teknik çizim (SVG 1400×920): küre yüzeyinin dünya haritası. Katmanlar: grid, court, paths, markers, dims, title. */
export function buildSphereTechnicalSvg(engine) {
  const c = engine.court, st = engine.match.stats, m = engine.match, R = c.Rc;
  const U = Math.PI * R, V = Math.PI * R / 2; // yatay ±U = ±πR (β), dikey ±V = ±πR/2 (α)
  const W = 1400, H = 920, left = 70, right = 980, top = 70, bottom = 840;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="DejaVu Sans, Arial, sans-serif">`);
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>`);
  out.push(`<rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="#222" stroke-width="1.5"/>`);
  out.push(`<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" fill="#fbfbfd" stroke="#333" stroke-width="1"/>`);
  const sc = Math.min((right - left - 24) / (2 * U), (bottom - top - 24) / (2 * V));
  const cx = 0.5 * (left + right), cy = 0.5 * (top + bottom);
  const px = (u) => cx + u * sc, py = (v) => cy + v * sc;
  const L = px(-U), Rr = px(U), T = py(-V), B = py(V);
  // ---- grid (5 m) + eksen etiketleri
  out.push('<g class="ly-grid">');
  const step = 5;
  for (let u = Math.ceil(-U / step) * step; u <= U + 1e-9; u += step) {
    out.push(`<line x1="${px(u).toFixed(2)}" y1="${T.toFixed(2)}" x2="${px(u).toFixed(2)}" y2="${B.toFixed(2)}" stroke="#e8ecf3" stroke-width="0.8"/>`);
    out.push(`<text x="${px(u).toFixed(2)}" y="${(B + 14).toFixed(2)}" text-anchor="middle" font-size="9.5" fill="#8a94a6">${fmt(u, 4)}</text>`);
  }
  for (let v = Math.ceil(-V / step) * step; v <= V + 1e-9; v += step) {
    out.push(`<line x1="${L.toFixed(2)}" y1="${py(v).toFixed(2)}" x2="${Rr.toFixed(2)}" y2="${py(v).toFixed(2)}" stroke="#e8ecf3" stroke-width="0.8"/>`);
    out.push(`<text x="${(L - 5).toFixed(2)}" y="${(py(v) + 3).toFixed(2)}" text-anchor="end" font-size="9.5" fill="#8a94a6">${fmt(v, 4)}</text>`);
  }
  out.push(`<text x="${(right - 8).toFixed(2)}" y="${(top + 15).toFixed(2)}" text-anchor="end" font-size="10.5" fill="#6b7686">x = R·β [m] → (±πR = ±${fmt(U, 5)}) · y = R·α [m] ↓ (±πR/2 = ±${fmt(V, 5)}) — ${TR('küre yüzeyi dünya haritası', 'sphere-surface world map')} · ${TR('ızgara', 'grid')} ${step} m</text>`);
  out.push('</g>');
  // ---- court: TÜM GEZEGEN
  out.push('<g class="ly-court">');
  out.push(`<rect x="${L.toFixed(2)}" y="${T.toFixed(2)}" width="${(Rr - L).toFixed(2)}" height="${(B - T).toFixed(2)}" fill="#e8f0fa" stroke="#2b4c7e" stroke-width="1.6"/>`);
  for (const v of [-c.serviceLine, c.serviceLine]) out.push(`<line x1="${L.toFixed(2)}" y1="${py(v).toFixed(2)}" x2="${Rr.toFixed(2)}" y2="${py(v).toFixed(2)}" stroke="#2b4c7e" stroke-width="1"/>`);
  out.push(`<line x1="${px(0).toFixed(2)}" y1="${T.toFixed(2)}" x2="${px(0).toFixed(2)}" y2="${B.toFixed(2)}" stroke="#2b4c7e" stroke-width="1"/>`);
  for (const u of [-U, U]) out.push(`<line x1="${px(u).toFixed(2)}" y1="${T.toFixed(2)}" x2="${px(u).toFixed(2)}" y2="${B.toFixed(2)}" stroke="#2b4c7e" stroke-width="1" stroke-dasharray="6 4"/>`);
  out.push(`<line x1="${L.toFixed(2)}" y1="${py(0).toFixed(2)}" x2="${Rr.toFixed(2)}" y2="${py(0).toFixed(2)}" stroke="#111827" stroke-width="3.4"/>`);
  for (const u of [-U, U]) out.push(`<circle cx="${px(u).toFixed(2)}" cy="${py(0).toFixed(2)}" r="3.6" fill="#111827"/>`);
  out.push('</g>');
  // ---- paths (tüm sayılar; kesim β=±180° ve harita dışı atlanır; eski sayılar soluk, son sayı kalın)
  out.push('<g class="ly-paths" clip-path="url(#mapClip)">');
  const logs = engine.pointLog || [];
  logs.forEach((p, idx) => {
    const isLast = idx === logs.length - 1; const col = p.winner === 0 ? P0_COL : P1_COL; const traj = p.traj || [];
    if (traj.length < 2) return;
    const every = Math.max(1, Math.floor(traj.length / 420));
    const pts = []; let prevU = null;
    const flush = () => {
      if (pts.length > 1) out.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="${isLast ? 2.1 : 1}" stroke-opacity="${isLast ? 0.95 : (logs.length > 14 ? 0.14 : 0.24)}" stroke-linejoin="round" stroke-linecap="round"/>`);
      pts.length = 0;
    };
    const pushPt = (u, v) => {
      if (Math.abs(u) > U + 1e-6 || Math.abs(v) > V + 1e-6) { flush(); prevU = null; return; } // gezegenden kaçan top harita dışı
      if (prevU !== null && Math.abs(u - prevU) > U) flush(); // kesim atlaması → yeni parça
      pts.push(`${px(u).toFixed(1)},${py(v).toFixed(1)}`); prevU = u;
    };
    for (let i = 0; i < traj.length; i += every) pushPt(traj[i].z, traj[i].x);
    const lp = traj[traj.length - 1]; pushPt(lp.z, lp.x);
    flush();
  });
  out.push('</g>');
  // ---- markers (sekme noktaları; son sayı büyük)
  out.push('<g class="ly-markers" clip-path="url(#mapClip)">');
  logs.forEach((p, idx) => {
    const isLast = idx === logs.length - 1;
    for (const b of (p.bounces || [])) {
      const col = b.inCourt ? '#2e9e5b' : '#d62728';
      out.push(`<circle cx="${px(b.z).toFixed(2)}" cy="${py(b.x).toFixed(2)}" r="${isLast ? 4 : 1.7}" fill="${col}" fill-opacity="${isLast ? 0.92 : 0.3}" stroke="${isLast ? '#ffffff' : 'none'}" stroke-width="0.7"/>`);
    }
  });
  out.push('</g>');
  // ---- dims
  out.push('<g class="ly-dims">');
  const dimY = T - 22;
  out.push(`<line x1="${L.toFixed(2)}" y1="${dimY}" x2="${Rr.toFixed(2)}" y2="${dimY}" stroke="#333" stroke-width="0.9" marker-start="url(#arr)" marker-end="url(#arr)"/>`);
  out.push(`<text x="${cx.toFixed(2)}" y="${dimY - 6}" text-anchor="middle" font-size="11" fill="#222">${TR('çevre', 'circumference')} 2πR = ${fmt(2 * U, 5)} m</text>`);
  const dimX = L - 32;
  out.push(`<line x1="${dimX}" y1="${T.toFixed(2)}" x2="${dimX}" y2="${B.toFixed(2)}" stroke="#333" stroke-width="0.9" marker-start="url(#arr)" marker-end="url(#arr)"/>`);
  out.push(`<text x="${dimX - 8}" y="${cy.toFixed(2)}" text-anchor="middle" font-size="11" fill="#222" transform="rotate(-90 ${dimX - 8} ${cy.toFixed(2)})">${TR('kutuptan kutuba', 'pole to pole')} πR = ${fmt(2 * V, 5)} m</text>`);
  const sx = Rr - 16;
  out.push(`<line x1="${sx}" y1="${py(0).toFixed(2)}" x2="${sx}" y2="${py(c.serviceLine).toFixed(2)}" stroke="#333" stroke-width="0.8" marker-start="url(#arr)" marker-end="url(#arr)"/>`);
  out.push(`<text x="${(sx - 6).toFixed(2)}" y="${((py(0) + py(c.serviceLine)) / 2 + 3).toFixed(2)}" text-anchor="end" font-size="10" fill="#222">${fmt(c.serviceLine, 4)} m</text>`);
  out.push(`<text x="${(L + 6).toFixed(2)}" y="${(py(0) - 6).toFixed(2)}" font-size="10.5" fill="#111">${TR('FİLE · ekvator halkası', 'NET · equatorial ring')} · ${fmt(c.netHeight, 3)} m</text>`);
  out.push(`<text x="${L.toFixed(2)}" y="${(T - 6).toFixed(2)}" font-size="11" font-weight="bold" fill="#111">ORBIT-1 ${TR('yarımküresi', 'hemisphere')}</text>`);
  out.push(`<text x="${L.toFixed(2)}" y="${(B + 28).toFixed(2)}" font-size="11" font-weight="bold" fill="#111">ORBIT-2 ${TR('yarımküresi', 'hemisphere')}</text>`);
  const barM = 5; const barPx = barM * sc; const bx = left + 13, by = bottom - 22;
  out.push(`<line x1="${bx}" y1="${by}" x2="${(bx + barPx).toFixed(2)}" y2="${by}" stroke="#111" stroke-width="2"/><line x1="${bx}" y1="${by - 4}" x2="${bx}" y2="${by + 4}" stroke="#111" stroke-width="1.3"/><line x1="${(bx + barPx).toFixed(2)}" y1="${by - 4}" x2="${(bx + barPx).toFixed(2)}" y2="${by + 4}" stroke="#111" stroke-width="1.3"/>`);
  out.push(`<text x="${(bx + barPx / 2).toFixed(2)}" y="${by - 6}" text-anchor="middle" font-size="10" fill="#111">${TR('Ölçek', 'Scale')}: ${barM} m</text>`);
  out.push('</g>');
  // ---- title block
  const tx = right + 22, ty = top + 6, tw = W - tx - 34;
  out.push('<g class="ly-title">');
  out.push(`<rect x="${tx - 6}" y="${ty - 4}" width="${tw}" height="${bottom - top + 8}" fill="#f4f7fb" stroke="#333" stroke-width="1"/>`);
  out.push(`<text x="${tx + 4}" y="${ty + 24}" font-size="18" font-weight="bold" fill="#111">${TR('TEKNİK ÇİZİM', 'TECHNICAL DRAWING')}</text>`);
  out.push(`<text x="${tx + 4}" y="${ty + 42}" font-size="10" fill="#555">OrbitTennis — ${TR('küre yüzeyi dünya haritası (tüm gezegen kort)', 'sphere-surface world map (whole-planet court)')}</text>`);
  out.push(`<line x1="${tx + 4}" y1="${ty + 50}" x2="${tx + tw - 12}" y2="${ty + 50}" stroke="#333" stroke-width="0.8"/>`);
  const winner = m.winner;
  const durS = (st.matchStartSim !== null && st.matchEndSim !== null) ? st.matchEndSim - st.matchStartSim : engine.time;
  const durTxt = `${Math.floor(durS / 60)} ${TR('dk', 'min')} ${Math.round(durS % 60)} ${TR('sn', 's')}`;
  const speedTxt = `${fmt(st.fastestShot.kmh, 4)} km/${TR('sa', 'h')}${st.fastestShot.by !== null ? ' · ' + (st.fastestShot.by === 0 ? 'ORBIT-1' : 'ORBIT-2') : ''}${st.fastestShot.shotType ? ' · ' + st.fastestShot.shotType : ''}`;
  const surfName = { hard: TR('Sert kort', 'Hard court'), regolith: TR('Ay regoliti', 'Regolith'), clay: TR('Toprak', 'Clay'), grass: TR('Çim', 'Grass'), energy: TR('Enerji zemin', 'Energy floor') }[engine.surface.id] || engine.surface.id;
  const rows = [
    [TR('Kazanan', 'Winner'), winner === null ? '—' : (winner === 0 ? 'ORBIT-1' : 'ORBIT-2')],
    [TR('Skor (oyun)', 'Score (games)'), `${m.games[0]} – ${m.games[1]}`],
    [TR('Süre', 'Duration'), durTxt],
    [TR('Gezegen', 'Planet'), `${engine.planet.name} · ${engine.planet.rotationMode}`],
    [TR('Etkin çekim g', 'Effective g'), `${fmt(engine.g0, 5)} m/s²`],
    [TR('Atmosfer', 'Atmosphere'), engine.phys.atmoOn ? `ρ₀=${fmt(engine.phys.rho0, 4)} kg/m³` : TR('vakum', 'vacuum')],
    [TR('Kort', 'Court'), `${TR('TÜM GEZEGEN', 'WHOLE PLANET')} · R=${fmt(R, 4)} m · ${fmt(4 * Math.PI * R * R, 5)} m² · ${TR('file', 'net')} ${fmt(c.netHeight, 3)} m`],
    [TR('Harita', 'Map'), `x=R·β ±${fmt(U, 4)} m · y=R·α ±${fmt(V, 4)} m`],
    [TR('Zemin', 'Surface'), `${surfName} · e=${fmt(engine.surface.e, 3)} · μ=${fmt(engine.surface.mu, 3)}`],
    [TR('AI', 'AI'), `${engine.settings.ai?.difficulty || 'normal'} · ${TR('İlk', 'First to')} ${m.gamesToWin} ${TR('oyun', 'games')}`],
    [TR('Oynanan sayı', 'Points played'), `${m.history.length}`],
    [TR('Toplam vuruş', 'Total hits'), `${st.totalHits}`],
    [TR('Winner (P1/P2)', 'Winners (P1/P2)'), `${st.winners[0]} / ${st.winners[1]} · ${TR('Ace', 'Aces')} ${st.aces[0]}/${st.aces[1]}`],
    [TR('Hata (P1/P2)', 'Errors (P1/P2)'), `${st.unforcedErrors[0]} / ${st.unforcedErrors[1]}`],
    [TR('En uzun ralli', 'Longest rally'), st.longestRally ? `${st.longestRally.hits} ${TR('vuruş', 'hits')}` : '—'],
    [TR('En hızlı vuruş', 'Fastest shot'), speedTxt],
  ];
  let ry = ty + 72;
  for (const [k, v] of rows) {
    out.push(`<text x="${tx + 4}" y="${ry}" font-size="10" fill="#5a6577">${esc(k)}</text>`);
    out.push(`<text x="${tx + 110}" y="${ry}" font-size="10" fill="#111">${esc(v)}</text>`);
    ry += 17.5;
  }
  ry += 6;
  out.push(`<line x1="${tx + 4}" y1="${ry - 10}" x2="${tx + tw - 12}" y2="${ry - 10}" stroke="#bbb" stroke-width="0.6"/>`);
  const reasons = m.history.reduce((a, p) => { a[p.reason] = (a[p.reason] || 0) + 1; return a; }, {});
  const rTxt = Object.entries(reasons).map(([k, v]) => `${k}:${v}`).join(' · ') || '—';
  out.push(`<text x="${tx + 4}" y="${ry + 2}" font-size="9.5" fill="#444">${TR('Bitiş nedenleri', 'Point endings')}: ${esc(rTxt)}</text>`);
  ry += 22;
  const notes = [
    TR('Notlar:', 'Notes:'),
    TR('• Küre yüzeyi dünya haritası: x=R·β, y=R·α.', '• Sphere-surface world map: x=R·β, y=R·α.'),
    TR('• Üst yarı ORBIT-1, alt yarı ORBIT-2 yarımküresi.', '• Upper half: ORBIT-1 hemisphere, lower half: ORBIT-2.'),
    TR('• Orta yatay çizgi: ekvator file halkası (360°).', '• Middle horizontal line: equatorial net ring (360°).'),
    TR('• Sol/sağ kenar kesimdir (β=±180°), aynı meridyen.', '• Left/right edges are the seam (β=±180°), same meridian.'),
    TR('• Renk: sayıyı kazanan (mavi P1, turuncu P2).', '• Colour: point winner (blue P1, orange P2).'),
    TR('• Kalın iz = son sayı; noktalar = sekme yerleri.', '• Bold path = last point; dots = bounce positions.'),
    TR('• DXF katmanları: COURT, PATHS, MARKERS, LABELS, ANNOT.', '• DXF layers: COURT, PATHS, MARKERS, LABELS, ANNOT.'),
  ];
  for (const ln of notes) { out.push(`<text x="${tx + 4}" y="${ry}" font-size="9.5" fill="#5a6577">${esc(ln)}</text>`); ry += 14.5; }
  out.push('</g>');
  out.push(`<defs><marker id="arr" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#333"/></marker><clipPath id="mapClip"><rect x="${L.toFixed(2)}" y="${T.toFixed(2)}" width="${(Rr - L).toFixed(2)}" height="${(B - T).toFixed(2)}"/></clipPath></defs>`);
  out.push('</svg>');
  return out.join('\n');
}

/** TÜM GEZEGEN KORT — DXF R12 (AC1009), metre: X = R·β (boylam), Y = −R·α (enlem; üstte ORBIT-1). Katmanlar aynı. */
export function buildSphereTechnicalDxf(engine) {
  const c = engine.court, st = engine.match.stats, m = engine.match, R = c.Rc;
  const U = Math.PI * R, V = Math.PI * R / 2;
  const out = [];
  const pair = (code, v) => { out.push(String(code)); out.push(String(v)); };
  pair(0, 'SECTION'); pair(2, 'HEADER'); pair(9, '$ACADVER'); pair(1, 'AC1009'); pair(9, '$INSUNITS'); pair(70, 6); pair(0, 'ENDSEC');
  pair(0, 'SECTION'); pair(2, 'TABLES'); pair(0, 'TABLE'); pair(2, 'LAYER'); pair(70, 6);
  for (const [name, color] of [['0', 7], ['COURT', 5], ['PATHS', 1], ['MARKERS', 3], ['LABELS', 7], ['ANNOT', 2]]) {
    pair(0, 'LAYER'); pair(2, name); pair(70, 0); pair(62, color); pair(6, 'CONTINUOUS');
  }
  pair(0, 'ENDTAB'); pair(0, 'ENDSEC');
  pair(0, 'SECTION'); pair(2, 'ENTITIES');
  const line = (layer, x1, y1, x2, y2) => { pair(0, 'LINE'); pair(8, layer); pair(10, num(x1, 4)); pair(20, num(y1, 4)); pair(30, 0); pair(11, num(x2, 4)); pair(21, num(y2, 4)); pair(31, 0); };
  const text = (layer, txt, x, y, h) => { pair(0, 'TEXT'); pair(8, layer); pair(10, num(x, 4)); pair(20, num(y, 4)); pair(30, 0); pair(40, num(h, 4)); pair(1, String(txt)); };
  const circle = (layer, x, y, r) => { pair(0, 'CIRCLE'); pair(8, layer); pair(10, num(x, 4)); pair(20, num(y, 4)); pair(30, 0); pair(40, num(r, 4)); };
  // --- COURT: tüm gezegen haritası (X = βR ∈ ±U, Y = −αR ∈ ±V)
  const rect = (x1, y1, x2, y2) => { line('COURT', x1, y1, x2, y1); line('COURT', x2, y1, x2, y2); line('COURT', x2, y2, x1, y2); line('COURT', x1, y2, x1, y1); };
  rect(-U, -V, U, V);
  for (const y of [-c.serviceLine, c.serviceLine]) line('COURT', -U, y, U, y); // servis yayları
  line('COURT', 0, -V, 0, V); line('COURT', -U, -V, -U, V); line('COURT', U, -V, U, V); // meridyenler (β=0, kesim ±180°)
  line('COURT', -U, 0, U, 0); line('COURT', -U, 0.06, U, 0.06); // ekvator file halkası (çift çizgi)
  // --- PATHS (kesimde bölünür; harita dışı atlanır)
  const logs = engine.pointLog || [];
  logs.forEach((p) => {
    const traj = p.traj || []; if (traj.length < 2) return;
    const every = Math.max(1, Math.floor(traj.length / 140));
    let prev = null;
    const step = (q) => {
      const X = q.z, Y = -q.x;
      if (Math.abs(X) > U + 1e-6 || Math.abs(Y) > V + 1e-6) { prev = null; return; }
      if (prev && Math.abs(X - prev.X) <= U) line('PATHS', prev.X, prev.Y, X, Y);
      prev = { X, Y };
    };
    for (let i = 0; i < traj.length; i += every) step(traj[i]);
    step(traj[traj.length - 1]);
  });
  // --- MARKERS (son sayının sekmeleri)
  const lastP = logs[logs.length - 1];
  if (lastP) for (const b of (lastP.bounces || [])) circle('MARKERS', b.z, -b.x, 0.35);
  // --- LABELS & ANNOT (haritanın sağında)
  const tx = U + 4; let ty = V;
  text('ANNOT', 'OrbitTennis - WHOLE PLANET SPHERE court (surface world map)', tx, ty, 1.1); ty -= 1.8;
  const rows = [
    `Winner: ${m.winner === null ? '-' : (m.winner === 0 ? 'ORBIT-1' : 'ORBIT-2')}  Games: ${m.games[0]}-${m.games[1]}`,
    `Planet: ${engine.planet.name} (${engine.planet.rotationMode})  g=${fmt(engine.g0, 5)} m/s2`,
    `Atmosphere: ${engine.phys.atmoOn ? 'rho0=' + fmt(engine.phys.rho0, 4) + ' kg/m3' : 'vacuum'}`,
    `Court: WHOLE PLANET SPHERE  R=${fmt(R, 4)} m  area 4*pi*R^2=${fmt(4 * Math.PI * R * R, 5)} m2  equatorial net ${fmt(c.netHeight, 3)} m  service arc ${fmt(c.serviceLine, 4)} m`,
    `Map: X = R*beta (longitude, +-pi*R = +-${fmt(U, 5)} m)  Y = -R*alpha (latitude, + = ORBIT-1, - = ORBIT-2 hemisphere)`,
    `Seam: X = +-${fmt(U, 5)} m (beta = +-180 deg)   Net: Y = 0 (equator ring)`,
    `Surface: ${engine.surface.id}  e=${fmt(engine.surface.e, 3)}  mu=${fmt(engine.surface.mu, 3)}`,
    `Points: ${m.history.length}  Hits: ${st.totalHits}  Winners: ${st.winners[0]}/${st.winners[1]}`,
    `Errors: ${st.unforcedErrors[0]}/${st.unforcedErrors[1]}  Aces: ${st.aces[0]}/${st.aces[1]}`,
    `Longest rally: ${st.longestRally ? st.longestRally.hits : 0} hits  Fastest: ${fmt(st.fastestShot.kmh, 4)} km/h`,
    `AI: ${engine.settings.ai?.difficulty || 'normal'}  Match: first to ${m.gamesToWin} games`,
    `Layers: COURT, PATHS, MARKERS, LABELS, ANNOT`,
  ];
  for (const r of rows) { text('LABELS', r, tx, ty, 0.55); ty -= 0.95; }
  text('LABELS', 'ORBIT-1 hemisphere (alpha<0)', -U, V + 0.8, 0.8);
  text('LABELS', 'ORBIT-2 hemisphere (alpha>0)', -U, -V - 1.6, 0.8);
  pair(0, 'ENDSEC'); pair(0, 'EOF');
  return out.join('\n') + '\n';
}

// ---- indirme yardımcıları
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}
export function downloadText(text, filename, mime = 'text/plain;charset=utf-8') {
  downloadBlob(new Blob([text], { type: mime }), filename);
}
export function svgToPngBlob(svgText, width = 1600, height = 1052) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = width; cv.height = height;
      const g = cv.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, width, height); g.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      cv.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG oluşturulamadı'))), 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('SVG görsele çevrilemedi')); };
    img.src = url;
  });
}
