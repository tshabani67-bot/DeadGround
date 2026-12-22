// Dead Ground – Laden von Modellen (glTF, meshopt), Texturen und HDRI
import { THREE, G, TEX, loadTex, TEXNAMES } from './core.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MODELS = {};
export const MODEL_LIST = ['Barrel_01', 'WoodenTable_01', 'ammo_box', 'barrel_03', 'binoculars', 'bolt_action_rifle_7_62', 'caged_hanging_light', 'cement_bag', 'chemistry_set', 'concrete_road_barrier', 'covered_car', 'dead_tree_trunk', 'dead_tree_trunk_02', 'flood_lights', 'gothic_statue', 'hanging_industrial_lamp', 'industrial_caged_sconce', 'large_castle_door', 'large_iron_gate', 'medical_box', 'metal_jerrycan_green', 'metal_office_desk', 'metal_stool_01', 'metal_toolbox', 'metal_trash_can', 'modular_electricity_poles', 'mounted_fluorescent_lights', 'oil_tin', 'old_drill_press', 'old_gas_mask', 'old_military_compressor', 'old_military_crate', 'old_tyre', 'portable_generator', 'portable_searchlight', 'propane_tank', 'rock_07', 'rock_moss_set_01', 'rusted_wheel_rim_01', 'security_light', 'service_pistol', 'steel_frame_shelves_01', 'stick_grenade', 'street_lamp_02', 'tool_cart', 'trashbag', 'tree_stump_01', 'utility_box_01', 'vintage_microscope', 'vintage_radio_transceiver', 'wooden_barrels_01', 'wooden_crate_01', 'wooden_ladder', 'wooden_military_crate', 'yaku', 'zgirl', 'parasite', 'mutant', 'p08', 'raygun_retro', 'raygun_steam', 'mp40'];

// Version erhöhen, wenn ein Modell neu gebaut wurde (sonst liefert der Offline-Cache das alte)
const MODEL_VER = { yaku: 3, zgirl: 1, mutant: 1, parasite: 1, p08: 1, raygun_retro: 1, raygun_steam: 1, mp40: 1 };
export function cloneModel(name, part) {
  const src = MODELS[name]; if (!src) return new THREE.Group();
  const c = src.clone(true); // Geometrie & Material werden geteilt
  if (part) {
    for (const ch of [...c.children]) if (!part.test(ch.name)) c.remove(ch);
    c.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(c); const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    for (const ch of c.children) { ch.position.x -= cx; ch.position.z -= cz; }
  }
  return c;
}
// Geometrie in Weltkoordinaten als Float-Dreiecke (für statisches Zusammenführen)
const _v = new THREE.Vector3(), _n3 = new THREE.Matrix3();
export function bakeGeo(geo, matrix) {
  const idx = geo.index, pa = geo.attributes.position, na = geo.attributes.normal, ua = geo.attributes.uv;
  const n = idx ? idx.count : pa.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
  _n3.getNormalMatrix(matrix);
  for (let i = 0; i < n; i++) {
    const k = idx ? idx.getX(i) : i;
    _v.fromBufferAttribute(pa, k).applyMatrix4(matrix); P[i * 3] = _v.x; P[i * 3 + 1] = _v.y; P[i * 3 + 2] = _v.z;
    if (na) { _v.fromBufferAttribute(na, k).applyMatrix3(_n3).normalize(); N[i * 3] = _v.x; N[i * 3 + 1] = _v.y; N[i * 3 + 2] = _v.z; }
    if (ua) { U[i * 2] = ua.getX(k); U[i * 2 + 1] = ua.getY(k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  if (!na) g.computeVertexNormals();
  return g;
}

let ENV = null;
export const getEnv = () => ENV;

// Modelle/HDRI liegen als base64-JSON vor (nur ausgelieferte Dateitypen, kein WASM nötig)
function b64(str) { const bin = atob(str); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
async function fetchPacked(url) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); const j = await r.json(); return b64(j.data); }
export function loadAll(onProgress) {
  const loader = new GLTFLoader();
  // Texturen über <img> laden (blob:-Bilder sind in der Sandbox erlaubt)
  loader.register(parser => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'dg_img_loader' }; });
  const jobs = [];
  let done = 0; const total = TEXNAMES.length * 3 + MODEL_LIST.length + 1;
  const tick = () => { done++; onProgress && onProgress(done / total); };
  for (const n of TEXNAMES) {
    jobs.push(new Promise(r => { TEX[n + '_d'] = loadTex('assets/tex/' + n + '_d.webp', true, () => { tick(); r(); }); }));
    jobs.push(new Promise(r => { TEX[n + '_n'] = loadTex('assets/tex/' + n + '_n.webp', false, () => { tick(); r(); }); }));
    jobs.push(new Promise(r => { TEX[n + '_a'] = loadTex('assets/tex/' + n + '_a.webp', false, () => { tick(); r(); }); }));
  }
  for (const n of MODEL_LIST) {
    jobs.push(new Promise(r => {
      const fail = e => { console.warn('Modell fehlt', n, e); tick(); r(); };
      fetchPacked('assets/models/' + n + '.json' + (MODEL_VER[n] ? '?v=' + MODEL_VER[n] : '')).then(buf => loader.parse(buf, '', g => {
        const s = g.scene;
        s.traverse(o => {
          if (o.isMesh) {
            const m = o.material; if (m) { m.envMapIntensity = 0.7; if (m.map) m.map.anisotropy = 4; if (m.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = 0.35; m.depthWrite = false; } if (m.transparent && m.side === THREE.DoubleSide) m.side = THREE.FrontSide; }
          }
        });
        s.userData.anims = g.animations; MODELS[n] = s; tick(); r();
      }, fail)).catch(fail);
    }));
  }
  jobs.push((async () => {
    try {
      const d = new RGBELoader().parse(await fetchPacked('assets/hdri/moonless_golf.json'));
      const t = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type);
      t.colorSpace = THREE.LinearSRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.flipY = true; t.needsUpdate = true;
      t.mapping = THREE.EquirectangularReflectionMapping;
      const pm = new THREE.PMREMGenerator(G.renderer); ENV = pm.fromEquirectangular(t).texture; t.dispose(); pm.dispose();
    } catch (e) { console.warn('HDRI fehlt', e); }
    tick();
  })());
  return Promise.all(jobs);
}

// Statische Gruppe zu wenigen Meshes (eins je Material) zusammenfassen -> weniger Draw-Calls
export function flattenGroup(grp, skip = []) {
  const sk = new Set(skip.filter(Boolean));
  grp.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(grp.matrixWorld).invert();
  const by = new Map(), rm = [];
  grp.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material) || o.children.length || !o.visible) return;
    for (let p = o; p && p !== grp; p = p.parent) if (sk.has(p)) return;
    if (o.geometry.morphAttributes && Object.keys(o.geometry.morphAttributes).length) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    if (!by.has(o.material)) by.set(o.material, []);
    by.get(o.material).push({ g: bakeGeo(o.geometry, m), cs: o.castShadow, rs: o.receiveShadow }); rm.push(o);
  });
  for (const o of rm) o.parent.remove(o);
  for (const [mat, list] of by) {
    const g = list.length > 1 ? mergeGeometries(list.map(i => i.g), false) : list[0].g;
    const m = new THREE.Mesh(g, mat); m.castShadow = list.some(i => i.cs); m.receiveShadow = list.some(i => i.rs); grp.add(m);
  }
  return grp;
}
