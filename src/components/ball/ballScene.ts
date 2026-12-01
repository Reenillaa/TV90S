/**
 * Escena 3D del balón protagonista. Se carga bajo demanda.
 * - Geometría propia: balón NFL por torno (LatheGeometry) con cordones y costuras,
 *   balón de fútbol con paneles de icosaedro truncado calculados en el shader.
 * - Solo renderiza cuando algo cambia (scroll, transición, puntero) y con DPR limitado.
 */
import {
  ACESFilmicToneMapping,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Sport } from '../../lib/types';

const CARBON = new Color('#111111');
const WHITE = new Color('#ffffff');
const AMBER = new Color('#ffb000');

export interface BallScene {
  setSport(s: Sport): void;
  setProgress(p: number): void;
  setPointer(x: number, y: number): void;
  resize(): void;
  setVisible(v: boolean): void;
  dispose(): void;
}

/* ---------------- Texturas procedurales ---------------- */

function leatherTextures() {
  const w = 1024;
  const h = 512;
  const color = document.createElement('canvas');
  color.width = w;
  color.height = h;
  const bump = document.createElement('canvas');
  bump.width = w;
  bump.height = h;
  const c = color.getContext('2d')!;
  const b = bump.getContext('2d')!;
  c.fillStyle = '#1b1b1b';
  c.fillRect(0, 0, w, h);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, w, h);
  // Grano: miles de pequeños relieves.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 42000; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = 0.6 + rnd() * 0.9;
    const v = rnd();
    c.fillStyle = `rgba(255,255,255,${0.015 + v * 0.035})`;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    b.fillStyle = `rgba(255,255,255,${0.25 + v * 0.4})`;
    b.beginPath();
    b.arc(x, y, r, 0, Math.PI * 2);
    b.fill();
  }
  // Costuras: cuatro paneles a lo largo del eje (u = 0, .25, .5, .75).
  for (let k = 0; k <= 4; k++) {
    const x = (k / 4) * w;
    c.fillStyle = 'rgba(0,0,0,0.85)';
    c.fillRect(x - 3, 0, 6, h);
    c.fillStyle = 'rgba(255,255,255,0.08)';
    c.fillRect(x + 3, 0, 1.5, h);
    b.fillStyle = '#000';
    b.fillRect(x - 4, 0, 8, h);
    // puntadas a ambos lados de la costura
    for (let y = 18; y < h - 18; y += 9) {
      b.fillStyle = '#d0d0d0';
      b.fillRect(x - 8, y, 3, 4);
      b.fillRect(x + 5, y + 4, 3, 4);
    }
  }
  const map = new CanvasTexture(color);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = RepeatWrapping;
  map.anisotropy = 4;
  const bumpMap = new CanvasTexture(bump);
  bumpMap.wrapS = RepeatWrapping;
  return { map, bumpMap };
}

/* ---------------- Balón NFL ---------------- */

const NFL_L = 1;
const NFL_R = 0.6;
const radiusAt = (y: number) => {
  const t = Math.min(1, Math.abs(y) / NFL_L);
  return NFL_R * Math.pow(Math.max(0, 1 - t * t), 0.72);
};

function buildNfl(): Group {
  const pts: Vector2[] = [];
  const N = 72;
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * Math.PI;
    const y = -Math.cos(th) * NFL_L;
    pts.push(new Vector2(radiusAt(y) + 0.0001, y));
  }
  const geo = new LatheGeometry(pts, 112);
  const { map, bumpMap } = leatherTextures();
  const mat = new MeshStandardMaterial({ map, bumpMap, bumpScale: 0.55, roughness: 0.58, metalness: 0.05, color: new Color('#ffffff') });
  const body = new Mesh(geo, mat);

  const laceMat = new MeshStandardMaterial({ color: WHITE, roughness: 0.42, emissive: WHITE, emissiveIntensity: 0.06 });
  const group = new Group();
  group.add(body);

  // La costura de los cordones está en u = 0.25 → phi = π/2 → eje +X.
  const spine: Vector3[] = [];
  for (let y = -0.4; y <= 0.4001; y += 0.05) spine.push(new Vector3(radiusAt(y) + 0.012, y, 0));
  group.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(spine), 40, 0.017, 8), laceMat));
  for (let k = 0; k < 8; k++) {
    const y = -0.32 + (k * 0.64) / 7;
    const r = radiusAt(y) + 0.016;
    const arc: Vector3[] = [];
    for (let a = -0.15; a <= 0.1501; a += 0.05) {
      const phi = Math.PI / 2 + a;
      arc.push(new Vector3(r * Math.sin(phi), y + a * 0.06, r * Math.cos(phi)));
    }
    group.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(arc), 12, 0.02, 8), laceMat));
  }
  // Posición de reposo: eje largo inclinado, cordones mirando a cámara.
  const holder = new Group();
  group.rotation.set(0, -Math.PI / 2 + 0.35, 0);
  holder.add(group);
  holder.rotation.set(0.25, 0, -1.08);
  return holder;
}

/* ---------------- Balón de fútbol ---------------- */

function truncatedIcosahedronCenters() {
  const p = (1 + Math.sqrt(5)) / 2;
  const v = [
    [-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0], [0, -1, p], [0, 1, p],
    [0, -1, -p], [0, 1, -p], [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1],
  ].map((a) => new Vector3(a[0], a[1], a[2]));
  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  // Distancias de los planos de cara (pentágono y hexágono) del poliedro con cortes a 1/3.
  const a = v[faces[0][0]];
  const b = v[faces[0][1]];
  const c = v[faces[0][2]];
  const hexPoint = a.clone().lerp(b, 1 / 3);
  const hexN = a.clone().add(b).add(c).normalize();
  const dHex = hexPoint.dot(hexN);
  const pentN = a.clone().normalize();
  const dPent = hexPoint.dot(pentN);
  const pent = v.map((x) => x.clone().normalize());
  const hex = faces.map(([i, j, k]) => v[i].clone().add(v[j]).add(v[k]).normalize());
  return { pent, hex, kPent: 1 / dPent, kHex: 1 / dHex };
}

function buildSoccer(): Group {
  const { pent, hex, kPent, kHex } = truncatedIcosahedronCenters();
  const geo = new SphereGeometry(0.66, 128, 96);
  const mat = new MeshStandardMaterial({ color: WHITE, roughness: 0.38, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPent = { value: pent };
    shader.uniforms.uHex = { value: hex };
    shader.uniforms.uK = { value: new Vector2(kPent, kHex) };
    shader.uniforms.uCarbon = { value: CARBON };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjN = normalize(position);');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vObjN;
uniform vec3 uPent[12];
uniform vec3 uHex[20];
uniform vec2 uK;
uniform vec3 uCarbon;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 n = normalize(vObjN);
  float best = -10.0; float second = -10.0; float isPent = 0.0;
  for (int i = 0; i < 12; i++) { float s = dot(n, uPent[i]) * uK.x; if (s > best) { second = best; best = s; isPent = 1.0; } else if (s > second) { second = s; } }
  for (int i = 0; i < 20; i++) { float s = dot(n, uHex[i]) * uK.y; if (s > best) { second = best; best = s; isPent = 0.0; } else if (s > second) { second = s; } }
  float edge = best - second;
  float seam = 1.0 - smoothstep(0.004, 0.012, edge);
  vec3 panel = mix(diffuseColor.rgb, uCarbon, isPent);
  float groove = 1.0 - smoothstep(0.0, 0.03, edge) * 0.12;
  diffuseColor.rgb = mix(panel * (0.88 + 0.12 * (1.0 - groove)), uCarbon * 1.6, seam * 0.85);
}`,
      );
  };
  const mesh = new Mesh(geo, mat);
  const holder = new Group();
  holder.add(mesh);
  holder.rotation.set(0.35, 0.4, 0);
  return holder;
}

/* ---------------- Escena ---------------- */

export function createBallScene(canvas: HTMLCanvasElement, initial: Sport, onFirstFrame: () => void): BallScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = SRGBColorSpace;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.35;
  pmrem.dispose();

  const camera = new PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0, 4.4);

  scene.add(new HemisphereLight(WHITE, CARBON, 0.55));
  const key = new DirectionalLight(WHITE, 2.4);
  key.position.set(-2.5, 3, 3);
  scene.add(key);
  const rim = new DirectionalLight(AMBER, 4.2);
  rim.position.set(3, -1.2, -1.5);
  scene.add(rim);
  const rim2 = new DirectionalLight(AMBER, 1.2);
  rim2.position.set(2.5, 0.5, 2);
  scene.add(rim2);

  const balls: Record<Sport, Group> = { nfl: buildNfl(), futbol: buildSoccer() };
  const spinners: Record<Sport, Group> = { nfl: new Group(), futbol: new Group() };
  for (const s of ['nfl', 'futbol'] as Sport[]) {
    spinners[s].add(balls[s]);
    scene.add(spinners[s]);
  }

  let sport = initial;
  let from: Sport | null = null;
  let swapStart = 0;
  let progress = 0;
  let pointer = new Vector2();
  let pointerTarget = new Vector2();
  let visible = true;
  let frame = 0;
  let introStart = performance.now();
  let first = true;
  const SWAP_MS = 1100;
  const INTRO_MS = 1700;

  const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
  /** Bote: cae, rebota dos veces cada vez más bajo y se queda quieto. */
  const bounce = (t: number) => {
    const n = 7.5625;
    const d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  };
  const easeOutBack = (t: number) => {
    const c1 = 1.5;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.min(900, Math.round(rect.width)));
    const h = Math.max(1, Math.min(800, Math.round(rect.height)));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    request();
  }

  function render(now: number) {
    frame = 0;
    let animating = false;
    // La caída empieza en el primer fotograma que se ve (compilar los shaders puede tardar)
    if (first) introStart = now;
    const intro = Math.min(1, (now - introStart) / INTRO_MS);
    if (intro < 1) animating = true;
    const swap = from ? Math.min(1, (now - swapStart) / SWAP_MS) : 1;
    if (from && swap >= 1) from = null;
    if (from) animating = true;

    pointer.lerp(pointerTarget, 0.12);
    if (pointer.distanceTo(pointerTarget) > 0.002) animating = true;

    // Entrada: cae desde arriba girando, bota y se asienta (con un pequeño aplastamiento al tocar suelo)
    const drop = 1 - bounce(intro);
    const introY = drop * 1.9;
    const introSpin = (1 - easeOutCubic(intro)) * -7;
    const introScale = 0.55 + 0.45 * easeOutBack(Math.min(1, intro * 1.4));
    const impact = intro < 1 ? Math.max(0, 1 - Math.abs(bounce(intro) - 1) * 18) : 0;

    for (const s of ['nfl', 'futbol'] as Sport[]) {
      const sp = spinners[s];
      let scale = 0;
      let extra = 0;
      let dx = 0;
      let dy = 0;
      if (s === sport) {
        // El nuevo entra rodando desde la derecha y bota
        const t = from ? Math.max(0, (swap - 0.18) / 0.82) : 1;
        scale = from ? easeOutBack(Math.min(1, t * 1.25)) : 1;
        extra = from ? (1 - easeOutCubic(t)) * 6 : 0;
        dx = from ? (1 - easeOutCubic(t)) * 1.7 : 0;
        dy = from ? (1 - bounce(t)) * 0.9 : 0;
      } else if (s === from) {
        // El que se va sale disparado hacia la izquierda girando
        const t = easeInOut(Math.min(1, swap / 0.6));
        scale = 1 - t;
        extra = t * -5;
        dx = t * -1.9;
        dy = t * -0.35;
      }
      sp.visible = scale > 0.001;
      const sq = s === sport && !from ? impact * 0.12 : 0;
      const k = Math.max(0.0001, scale) * introScale;
      sp.scale.set(k * (1 + sq), k * (1 - sq), k * (1 + sq));
      sp.rotation.y = progress * 2.2 + introSpin + extra + pointer.x * 0.25;
      sp.rotation.x = progress * 0.5 + pointer.y * 0.18;
      sp.rotation.z = progress * -0.25 + (s === sport ? introSpin * 0.15 : 0);
      sp.position.set(dx, progress * 0.2 + introY + dy, 0);
    }
    renderer.render(scene, camera);
    if (first) {
      first = false;
      onFirstFrame();
    }
    if (animating) request();
  }

  function request() {
    if (!visible || frame) return;
    frame = requestAnimationFrame(render);
  }

  resize();
  request();

  return {
    setSport(s) {
      if (s === sport) return;
      from = sport;
      sport = s;
      swapStart = performance.now();
      request();
    },
    setProgress(p) {
      if (Math.abs(p - progress) < 0.0005) return;
      progress = p;
      request();
    },
    setPointer(x, y) {
      pointerTarget.set(x, y);
      request();
    },
    resize,
    setVisible(v) {
      visible = v;
      if (v) request();
      else if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    },
    dispose() {
      if (frame) cancelAnimationFrame(frame);
      scene.traverse((o) => {
        const m = o as Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as MeshStandardMaterial | undefined;
        if (mat) {
          mat.map?.dispose();
          mat.bumpMap?.dispose();
          mat.dispose();
        }
      });
      envTex.dispose();
      renderer.dispose();
      introStart = 0;
    },
  };
}
