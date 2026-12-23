// TACTICAL-FILM-GRADE-102 regression tests: steel-blue cinematic grade tokens, contrast/readability,
// reduced-intensity accessibility, mobile mist caps, armor material classification, and dev-only gating.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRADE_MODES, FILM_GRADE_PALETTE, NEUTRAL_GRADE_PALETTE,
  gradePaletteFor, initialGradeMode, contrastRatio, applyFilmGrade, isArmorMaterial,
} from '../dev/slice/tactical-film-grade.js';
import {sliceRoute} from '../slice-dev.js';

test('TACTICAL-FILM-GRADE-102: steel-blue palette diverges from neutral baseline with WCAG-readable HUD & rings', () => {
  assert.deepEqual([...GRADE_MODES], ['film', 'neutral', 'reduced']);
  assert.notEqual(FILM_GRADE_PALETTE.sky, NEUTRAL_GRADE_PALETTE.sky);
  assert.notEqual(FILM_GRADE_PALETTE.groundColor, NEUTRAL_GRADE_PALETTE.groundColor);
  assert.ok(FILM_GRADE_PALETTE.fogDensity > 0);
  assert.ok(FILM_GRADE_PALETTE.fireIntensity > 0);
  assert.ok(FILM_GRADE_PALETTE.rimIntensity > 0);

  // Readability checks: HUD text, antique gold header, and selection ring against dark steel-blue slate.
  assert.ok(contrastRatio(FILM_GRADE_PALETTE.hudText, '#0d131b') >= 10, 'HUD text has crisp contrast');
  assert.ok(contrastRatio(FILM_GRADE_PALETTE.antiqueGold, '#0d131b') >= 6, 'antique gold headings readable');
  assert.ok(contrastRatio(FILM_GRADE_PALETTE.selectionOutline, FILM_GRADE_PALETTE.groundColor) >= 5, 'selection outline pops against desaturated ground');
  assert.equal(initialGradeMode('?grade=neutral'), 'neutral');
  assert.equal(initialGradeMode('?grade=reduced'), 'reduced');
  assert.equal(initialGradeMode('?grade=invalid'), 'film');
});

test('TACTICAL-FILM-GRADE-102: reduced intensity softens fog/mist/vignette and applyFilmGrade obeys mobile caps', () => {
  const red = gradePaletteFor('film', true);
  assert.equal(red.mode, 'reduced');
  assert.ok(red.fogDensity < FILM_GRADE_PALETTE.fogDensity);
  assert.ok(red.mistOpacity < FILM_GRADE_PALETTE.mistOpacity);
  assert.ok(red.vignetteOpacity < FILM_GRADE_PALETTE.vignetteOpacity);

  const makeColor = () => ({val: null, set(v) { this.val = v; }});
  const mistChildren = Array.from({length: 9}, () => ({visible: false, material: {opacity: 0}}));
  const armorMat = {metalness: 0.1, roughness: 0.85};
  const refs = {
    THREE: {ACESFilmicToneMapping: 4, NoToneMapping: 0, FogExp2: class { constructor(c, d) { this.isFogExp2 = true; this.color = {set(v) { this.val = v; }}; this.color.set(c); this.density = d; } }},
    scene: {background: makeColor(), fog: null},
    renderer: {toneMapping: 0, toneMappingExposure: 1},
    groundMat: {color: makeColor(), roughness: 0, metalness: 0},
    hemi: {color: makeColor(), groundColor: makeColor(), intensity: 0},
    sun: {color: makeColor(), intensity: 0},
    rim: {color: makeColor(), intensity: 0},
    fireLights: [{color: makeColor(), intensity: 0, distance: 0}],
    mistGroup: {children: mistChildren},
    armorMaterials: [armorMat],
  };

  applyFilmGrade('film', refs, {tier: 'mobile'});
  assert.equal(refs.renderer.toneMapping, 4);
  assert.equal(mistChildren.filter(m => m.visible).length, FILM_GRADE_PALETTE.mistCount.mobile);
  assert.ok(armorMat.metalness >= FILM_GRADE_PALETTE.armorMetalnessFloor);
  assert.ok(armorMat.roughness <= FILM_GRADE_PALETTE.armorRoughnessCeiling);
  assert.equal(refs.fireLights[0].intensity, FILM_GRADE_PALETTE.fireIntensity);

  // Switching to neutral restores original armor parameters and clears fog/mist/fire.
  applyFilmGrade('neutral', refs, {tier: 'standard'});
  assert.equal(refs.renderer.toneMapping, 0);
  assert.equal(refs.scene.fog, null);
  assert.equal(mistChildren.filter(m => m.visible).length, 0);
  assert.equal(refs.fireLights[0].intensity, 0);
  assert.equal(armorMat.metalness, 0.1);
  assert.equal(armorMat.roughness, 0.85);
});

test('TACTICAL-FILM-GRADE-102: armor material heuristic skips cloth heraldry, skin, wood, and mounts', () => {
  assert.equal(isArmorMaterial('knight_helm', 'steel_plate'), true);
  assert.equal(isArmorMaterial('sword_blade', 'iron'), true);
  assert.equal(isArmorMaterial('heraldic_banner', 'cloth_red'), false);
  assert.equal(isArmorMaterial('soldier_face', 'skin_tone'), false);
  assert.equal(isArmorMaterial('horse_body', 'horse_coat'), false);
  assert.equal(isArmorMaterial('shield_cloth', 'fabric_wool'), false);
});

test('TACTICAL-FILM-GRADE-102: tactical-film-grade.js remains triple-gated (404 without IMMERSIVE_DEV + local + non-prod)', () => {
  let code = null;
  const json = (_res, c) => { code = c; return true; };
  const handled = sliceRoute(
    {method: 'GET', url: '/dev/slice/tactical-film-grade.js', headers: {host: 'example.com'}},
    {},
    {env: {NODE_ENV: 'production', IMMERSIVE_DEV: '0'}, json},
  );
  assert.equal(handled, true);
  assert.equal(code, 404);
});
