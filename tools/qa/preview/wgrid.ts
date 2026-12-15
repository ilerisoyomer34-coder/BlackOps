// Side view (right side, muzzle →) of a normalised weapon with a metric grid in Blender coordinates (Y →, Z ↑).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
const cv = document.createElement('canvas'); document.body.appendChild(cv); const ctx = cv.getContext('2d')!;
(window as any).grid = async (url: string, pxPerM: number, view = 'side', marks: number[][] = []) => {
  const g = await new GLTFLoader().loadAsync(url);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xb8c0c8);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556677, 2.6)); const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(3, 4, 2); scene.add(d);
  const d2 = new THREE.DirectionalLight(0xffffff, 1.4); d2.position.set(-3, -1, -2); scene.add(d2);
  scene.add(g.scene); const Wn = g.scene.getObjectByName('W'); if (Wn) { Wn.position.set(0, 0, 0); Wn.rotation.set(0, 0, 0); Wn.scale.set(1, 1, 1); }
  g.scene.traverse((o: any) => { if (o.name === 'SHELL') o.visible = false; }); g.scene.updateMatrixWorld(true);
  g.scene.traverse((o: any) => { if (o.isMesh && /MAGOBJ/.test(o.name + (o.parent?.name || ''))) { o.material = o.material.clone(); o.material.emissive = new THREE.Color(0x00aa30); o.material.emissiveIntensity = 0.6; } });
  const box = new THREE.Box3().setFromObject(g.scene);
  // blender (x,y,z) = three (x, -z, y)
  const bmin = { y: -box.max.z, z: box.min.y, x: box.min.x }, bmax = { y: -box.min.z, z: box.max.y, x: box.max.x };
  const pad = 0.03; let hx0: number, hx1: number, vy0: number, vy1: number, cam: THREE.OrthographicCamera;
  if (view === 'side') { hx0 = bmin.y - pad; hx1 = bmax.y + pad; vy0 = bmin.z - pad; vy1 = bmax.z + pad; }
  else { hx0 = bmin.y - pad; hx1 = bmax.y + pad; vy0 = bmin.x - pad; vy1 = bmax.x + pad; }  // top: Y →, X ↑
  const Wp = Math.round((hx1 - hx0) * pxPerM), Hp = Math.round((vy1 - vy0) * pxPerM);
  r.setSize(Wp, Hp); cv.width = Wp; cv.height = Hp;
  cam = new THREE.OrthographicCamera(hx0, hx1, vy1, vy0, 0.01, 10);
  if (view === 'side') { cam.position.set(3, 0, 0); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); cam.left = -hx1; cam.right = -hx0; }
  else { cam.position.set(0, 3, 0); cam.up.set(1, 0, 0); cam.lookAt(0, 0, 0); cam.left = -hx1; cam.right = -hx0; cam.top = vy1; cam.bottom = vy0; }
  // camera at +X looking -X: screen right = three -Z = blender +Y, so left/right in camera space = blender Y
  cam.left = hx0; cam.right = hx1; cam.updateProjectionMatrix();
  r.render(scene, cam); ctx.drawImage(r.domElement, 0, 0);
  const X = (y: number) => (y - hx0) * pxPerM, Y = (z: number) => (vy1 - z) * pxPerM;
  ctx.font = '11px sans-serif';
  for (let k = Math.ceil(hx0 * 100); k <= hx1 * 100; k++) { const x = X(k / 100); ctx.strokeStyle = k % 5 ? 'rgba(0,0,0,0.18)' : 'rgba(200,0,0,0.55)'; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, Hp); ctx.stroke(); if (k % 5 === 0) { ctx.fillStyle = '#900'; ctx.fillText(String(k), x + 2, 11); } }
  for (let k = Math.ceil(vy0 * 100); k <= vy1 * 100; k++) { const y = Y(k / 100); ctx.strokeStyle = k % 5 ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,200,0.55)'; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(Wp, y); ctx.stroke(); if (k % 5 === 0) { ctx.fillStyle = '#009'; ctx.fillText(String(k), 2, y - 2); } }
  for (const m of marks) { ctx.fillStyle = ['#ff0', '#f0f', '#0ff', '#f80'][m[2] || 0]; ctx.beginPath(); ctx.arc(X(m[0]), Y(m[1]), m[3] || 4, 0, 7); ctx.fill(); ctx.strokeStyle = '#000'; ctx.stroke(); }
  return cv.toDataURL('image/jpeg', 0.9);
};
(window as any).ready = true;
