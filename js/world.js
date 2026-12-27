// Gezegen kurucu: OrbitCAD presetleri (buildPlanet) + tenis ayarlarındaki özel gezegen tanımları
// (R/M/g/ρ bağlantılı çift, 4 dönme modeli, basıklık, J2, atmosfer).
import { buildPlanet } from './core/scenarios.js';
import { Planet, defaultAtmosphere } from './core/planet.js';

export function buildPlanetDesc(desc) {
  if (!desc) throw new Error('Gezegen tanımı yok');
  if (desc.preset) return buildPlanet(desc); // OrbitCAD preseti (+ atmosfer override)
  const d = desc;
  const linked = {};
  for (const [src, dst] of [['R_m', 'R'], ['M_kg', 'M'], ['g_m_s2', 'g'], ['rho_kg_m3', 'rho']]) {
    if (d[src] !== undefined && d[src] !== null && d[src] !== '') linked[dst] = Number(d[src]);
  }
  const nL = Object.keys(linked).length;
  if (nL !== 2) throw new Error('Özel gezegen için R, M, g, ρ değerlerinden tam olarak ikisi gerekli');
  for (const k of Object.keys(linked)) if (!(linked[k] > 0) || !Number.isFinite(linked[k])) throw new Error(`${k} pozitif olmalı`);
  const mode = d.rotation_mode || 'static';
  const rotating = mode === 'rotating' || mode === 'rotating_oblate';
  const oblate = mode === 'rotating_oblate' || mode === 'oblate_static';
  let omega = 0;
  if (rotating) {
    const perH = Math.abs(Number(d.rotation_period_h) || 23.9345);
    const per = perH * 3600;
    omega = (2 * Math.PI) / per * (d.retrograde ? -1 : 1);
  }
  let flattening = 0, j2 = 0;
  if (oblate) {
    flattening = Number.isFinite(Number(d.flattening)) && Number(d.flattening) > 0 ? Number(d.flattening) : 0.0033528;
    if (flattening >= 1) throw new Error('Basıklık 0 ile 1 arasında olmalı');
    j2 = (d.j2 === null || d.j2 === undefined || d.j2 === '') ? null : Number(d.j2);
    if (j2 !== null && (!Number.isFinite(j2) || j2 < 0)) throw new Error('J2 negatif olamaz');
  }
  const a = d.atmosphere || {};
  const atm = defaultAtmosphere({ enabled: !!a.enabled, rho0: a.rho0 ?? 1.225, scale_height: a.scale_height ?? 8500, top_altitude: a.top_altitude ?? 100000, reference: a.reference || '' });
  if (atm.enabled && (!(atm.rho0 >= 0) || !(atm.scale_height > 0))) throw new Error('Atmosfer: ρ₀ ≥ 0 ve H > 0 olmalı');
  return Planet.fromParameters({
    ...linked, name: d.name || 'Özel Gezegen', omega, shape: oblate ? 'oblate' : 'sphere', flattening, j2,
    atmosphere: atm, soi_radius: d.soi_radius_m ?? null, hill_radius_ref: d.hill_radius_ref_m ?? null, description: d.description || '',
  });
}

/** Sahne/önizleme için ortam: gezegen + kort + zemin + fizik. */
export function buildEnv(settings) {
  const planet = buildPlanetDesc(settings.planet);
  return { planet, atmosphere: planet.atmosphere };
}
