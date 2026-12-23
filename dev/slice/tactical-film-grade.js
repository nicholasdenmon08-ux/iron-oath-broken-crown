// TACTICAL-FILM-GRADE-102 (DEV ONLY, PROVISIONAL):
// Iron Oath film steel-blue cinematic visual identity for tactical war screens.
// Grades the environment (slate-blue shadows, desaturated terrain, atmospheric mist,
// warm fire accents, metallic armor lift, restrained oxblood/antique gold HUD) WITHOUT
// obscuring tactical readability, realm heraldry, selection outlines, or formation status.

export const TACTICAL_FILM_GRADE_VERSION = 1;

export const GRADE_MODES = Object.freeze(['film', 'neutral', 'reduced']);

export const FILM_GRADE_PALETTE = Object.freeze({
  mode: 'film',
  label: 'Steel-Blue Film',
  sky: '#364758',
  fog: '#435568',
  fogDensity: 0.0085,
  hemiSky: '#7d97b5',
  hemiGround: '#1d2530',
  hemiIntensity: 0.85,
  sunColor: '#d4e1f0',
  sunIntensity: 1.12,
  rimColor: '#698db5',
  rimIntensity: 0.65,
  fireColor: '#e87a30',
  fireIntensity: 18,
  fireDistance: 36,
  groundColor: '#3c463e',
  groundRoughness: 0.94,
  groundMetalness: 0.04,
  exposure: 1.02,
  mistOpacity: 0.16,
  mistCount: {mobile: 3, standard: 6, high: 9},
  armorMetalnessFloor: 0.58,
  armorRoughnessCeiling: 0.42,
  hudBg: 'rgba(13, 19, 27, 0.90)',
  hudBorder: '#6e7e8f',
  hudText: '#e6ecf2',
  oxblood: '#82282a',
  antiqueGold: '#cba964',
  selectionOutline: '#ebd08a',
  allyRing: '#4e8ca8',
  enemyRing: '#a33a3a',
  siegeRing: '#d98a36',
  vignetteOpacity: 0.34,
});

export const NEUTRAL_GRADE_PALETTE = Object.freeze({
  mode: 'neutral',
  label: 'Neutral',
  sky: '#88a4be',
  fog: '#88a4be',
  fogDensity: 0.0,
  hemiSky: '#dfe9f5',
  hemiGround: '#4b4234',
  hemiIntensity: 0.9,
  sunColor: '#fff1d6',
  sunIntensity: 1.35,
  rimColor: '#ffffff',
  rimIntensity: 0.0,
  fireColor: '#ffaa55',
  fireIntensity: 0.0,
  fireDistance: 0,
  groundColor: '#4f6140',
  groundRoughness: 0.95,
  groundMetalness: 0.0,
  exposure: 1.0,
  mistOpacity: 0.0,
  mistCount: {mobile: 0, standard: 0, high: 0},
  armorMetalnessFloor: 0.0,
  armorRoughnessCeiling: 1.0,
  hudBg: 'rgba(20, 16, 12, 0.92)',
  hudBorder: '#8a6c3c',
  hudText: '#efe5ce',
  oxblood: '#8a3529',
  antiqueGold: '#e6c47a',
  selectionOutline: '#f2d98e',
  allyRing: '#5a94b0',
  enemyRing: '#b84238',
  siegeRing: '#d99a42',
  vignetteOpacity: 0.0,
});

export function gradePaletteFor(mode = 'film', reducedIntensity = false) {
  if (mode === 'neutral') return NEUTRAL_GRADE_PALETTE;
  if (mode === 'reduced' || reducedIntensity) {
    return Object.freeze({
      ...FILM_GRADE_PALETTE,
      mode: 'reduced',
      label: 'Steel-Blue (Reduced)',
      fogDensity: 0.0038,
      mistOpacity: 0.05,
      fireIntensity: 7,
      vignetteOpacity: 0.12,
      exposure: 1.06,
    });
  }
  return FILM_GRADE_PALETTE;
}

export function initialGradeMode(search = '') {
  try {
    const raw = new URLSearchParams(search).get('grade');
    if (GRADE_MODES.includes(raw)) return raw;
  } catch {}
  return 'film';
}

// Relative luminance & WCAG contrast ratio (pure, used in unit tests to verify readability).
export function hexLuminance(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const chan = v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * chan((n >> 16) & 255) + 0.7152 * chan((n >> 8) & 255) + 0.0722 * chan(n & 255);
}

export function contrastRatio(hexA, hexB) {
  const l1 = hexLuminance(hexA), l2 = hexLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// Apply the chosen grade cleanly to a Three.js tactical scene (zero mesh rebuilds!).
export function applyFilmGrade(mode, refs = {}, {reducedIntensity = false, tier = 'standard'} = {}) {
  const p = gradePaletteFor(mode, reducedIntensity);
  const {THREE, scene, renderer, groundMat, hemi, sun, rim, fireLights = [], mistGroup = null, armorMaterials = []} = refs;
  if (renderer) {
    if (THREE?.ACESFilmicToneMapping != null) {
      renderer.toneMapping = mode === 'neutral' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    }
    renderer.toneMappingExposure = p.exposure;
  }
  if (scene) {
    scene.background?.set?.(p.sky);
    if (p.fogDensity > 0 && THREE?.FogExp2) {
      if (scene.fog?.isFogExp2) {
        scene.fog.color.set(p.fog);
        scene.fog.density = p.fogDensity;
      } else {
        scene.fog = new THREE.FogExp2(p.fog, p.fogDensity);
      }
    } else {
      scene.fog = null;
    }
  }
  if (groundMat) {
    groundMat.color?.set?.(p.groundColor);
    groundMat.roughness = p.groundRoughness;
    groundMat.metalness = p.groundMetalness;
  }
  if (hemi) {
    hemi.color?.set?.(p.hemiSky);
    hemi.groundColor?.set?.(p.hemiGround);
    hemi.intensity = p.hemiIntensity;
  }
  if (sun) {
    sun.color?.set?.(p.sunColor);
    sun.intensity = p.sunIntensity;
  }
  if (rim) {
    rim.color?.set?.(p.rimColor);
    rim.intensity = p.rimIntensity;
  }
  for (const fl of fireLights) {
    fl.color?.set?.(p.fireColor);
    fl.intensity = p.fireIntensity;
    if (p.fireDistance > 0) fl.distance = p.fireDistance;
  }
  if (mistGroup) {
    const cap = p.mistCount[tier] ?? p.mistCount.standard;
    mistGroup.children.forEach((m, i) => {
      m.visible = i < cap && p.mistOpacity > 0;
      if (m.material) m.material.opacity = p.mistOpacity * (i % 2 === 0 ? 1 : 0.72);
    });
  }
  for (const mat of armorMaterials) {
    if (!mat) continue;
    if (mat._origMetalness == null) mat._origMetalness = mat.metalness ?? 0.2;
    if (mat._origRoughness == null) mat._origRoughness = mat.roughness ?? 0.7;
    if (mode === 'neutral') {
      mat.metalness = mat._origMetalness;
      mat.roughness = mat._origRoughness;
    } else {
      mat.metalness = Math.max(mat._origMetalness, p.armorMetalnessFloor);
      mat.roughness = Math.min(mat._origRoughness, p.armorRoughnessCeiling);
    }
  }
  return p;
}

// Identify metallic/armor meshes conservatively so cloth heraldry and skin stay matte & readable.
export function isArmorMaterial(meshName = '', matName = '') {
  const s = (meshName + ' ' + matName).toLowerCase();
  return /armou?r|helm|plate|mail|cuirass|steel|iron|sword|blade|lance|spear|shield_rim|metal|gauntlet|greave|pauldron/.test(s)
    && !/banner|cloth|fabric|skin|face|hair|wood|leather|horse|grass|ground|tunic|cloak/.test(s);
}
