// Orthographic 3-view renders of raw weapon GLBs (glTF axes: X red, Y green(up), Z blue) for pipeline setup.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const W = 1500, H = 420;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W / 3, H);
const cv = document.createElement('canvas'); cv.width = W; cv.height = H; document.body.appendChild(cv); const ctx = cv.getContext('2d')!;
r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
(window as any).view = async (url: string, hideRe?: string) => {
  const g = await new GLTFLoader().loadAsync(url); (window as any).last = g;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9aa4ae);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2.2)); const d = new THREE.DirectionalLight(0xffffff, 2.5); d.position.set(2, 3, 4); scene.add(d);
  const d2 = new THREE.DirectionalLight(0xffffff, 1.2); d2.position.set(-3, 1, -2); scene.add(d2);
  const root = g.scene; scene.add(root); root.updateMatrixWorld(true);
  const names: string[] = [];
  root.traverse((o: any) => { if (o.isMesh) { names.push(o.name); if (hideRe && new RegExp(hideRe).test(o.name)) o.visible = false; } });
  const box = new THREE.Box3(); root.traverse((o: any) => { if (o.isMesh && o.visible) box.expandByObject(o); });
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()); const R = Math.max(s.x, s.y, s.z) * 0.55;
  const ax = new THREE.AxesHelper(R * 0.6); ax.position.copy(box.min); (ax.material as any).depthTest = false; ax.renderOrder = 9; scene.add(ax);
  const views: [THREE.Vector3, THREE.Vector3][] = [[new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)], [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)], [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1)]];
  views.forEach(([dir, up], i) => {
    const cam = new THREE.OrthographicCamera(-R * 1.2, R * 1.2, R * 1.2 * (H / (W / 3)), -R * 1.2 * (H / (W / 3)), 0.001, R * 20);
    cam.position.copy(c).addScaledVector(dir, R * 5); cam.up.copy(up); cam.lookAt(c);
    r.render(scene, cam); ctx.drawImage(r.domElement, i * W / 3, 0);
  });
  return { img: cv.toDataURL('image/jpeg', 0.85), names, size: s.toArray().map(v => +v.toFixed(3)), min: box.min.toArray().map(v => +v.toFixed(3)), max: box.max.toArray().map(v => +v.toFixed(3)) };
};
(window as any).ready = true;
