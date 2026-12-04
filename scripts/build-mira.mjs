import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import * as THREE from "three";

const cache = new Map();

function geo(key, build) {
  let geometry = cache.get(key);
  if (!geometry) {
    geometry = build();
    geometry.name = key;
    cache.set(key, geometry);
  }
  return geometry;
}

function part(parent, geometry, material, name, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  parent.add(mesh);
  return mesh;
}

function joint(parent, name, x, y, z, rx = 0, ry = 0, rz = 0) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, y, z);
  group.rotation.set(rx, ry, rz);
  parent.add(group);
  return group;
}

function hang(parent, geometry, material, name) {
  const { radius, height } = geometry.parameters;
  const total = height + radius * 2;
  part(parent, geometry, material, name, 0, -total / 2, 0);
  return total;
}

const fillMat = new THREE.MeshLambertMaterial({ color: 0xf4ecdf, name: "fill" });
const lineMat = new THREE.MeshBasicMaterial({ color: 0x1c1712, name: "line" });
const accentMat = new THREE.MeshBasicMaterial({ color: 0xc4492c, name: "accent" });
const catchMat = new THREE.MeshBasicMaterial({ color: 0xfffaf3, name: "catch" });
const shadowMat = new THREE.MeshBasicMaterial({
  color: 0x1c1712,
  name: "shadow",
  transparent: true,
  opacity: 0.18,
  depthWrite: false,
});

const root = new THREE.Group();
root.name = "Mira";
root.userData = {
  character: "Mira Quill",
  description:
    "Hard-drawn figure authored as Three.js JSON. Named groups are the rig. Materials are fill, line, accent, catch, or shadow.",
};

const rig = new THREE.Group();
rig.name = "rig";
root.add(rig);

const pelvis = joint(rig, "pelvis", 0, 0, 0, 0, 0, 0.045);
const torso = joint(pelvis, "torso", 0, 0.18, 0, -0.04, 0, -0.04);

const coat = geo(
  "coat",
  () =>
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.205, -0.5),
        new THREE.Vector2(0.222, -0.46),
        new THREE.Vector2(0.19, -0.32),
        new THREE.Vector2(0.152, -0.14),
        new THREE.Vector2(0.128, -0.02),
        new THREE.Vector2(0.142, 0.1),
        new THREE.Vector2(0.168, 0.2),
        new THREE.Vector2(0.15, 0.3),
        new THREE.Vector2(0.1, 0.36),
        new THREE.Vector2(0.055, 0.4),
      ],
      42,
    ),
);
part(torso, coat, fillMat, "fill.coat", 0, 0, 0);

const scarf = geo("scarf", () => new THREE.TorusGeometry(0.08, 0.024, 12, 28));
part(torso, scarf, accentMat, "accent.scarf", 0, 0.355, 0.01, Math.PI / 2, 0, 0.15);

const tail = geo("scarf-tail", () => new THREE.CapsuleGeometry(0.022, 0.22, 4, 12, 1));
part(torso, tail, accentMat, "accent.tail", -0.2, 0.16, 0.02, 0.15, 0, 0.35);

const belt = geo("belt", () => new THREE.TorusGeometry(0.142, 0.007, 8, 32));
part(torso, belt, lineMat, "line.belt", 0, -0.02, 0, Math.PI / 2, 0, 0);

const button = geo("button", () => new THREE.SphereGeometry(0.012, 10, 8));
part(torso, button, accentMat, "accent.button", 0, 0.16, 0.162);
part(torso, button, accentMat, "accent.button", 0, 0.04, 0.15);
part(torso, button, accentMat, "accent.button", 0, -0.08, 0.142);

const head = joint(torso, "head", 0, 0.5, 0, 0.06, -0.22, -0.06);
const skull = geo("skull", () => new THREE.SphereGeometry(0.158, 36, 24));
part(head, skull, fillMat, "fill.skull", 0, 0, 0, 0, 0, 0, 0.98, 1.07, 0.94);

const neck = geo("neck", () => new THREE.CylinderGeometry(0.046, 0.058, 0.12, 16));
part(head, neck, fillMat, "fill.neck", 0, -0.15, 0);

part(head, geo("hair-cap", () => new THREE.SphereGeometry(0.168, 32, 20)), lineMat, "line.hair", 0, 0.085, -0.02, 0, 0, 0, 1.06, 0.5, 1.05);
part(head, geo("hair-bob", () => new THREE.SphereGeometry(0.118, 24, 16)), lineMat, "line.hair", 0, 0.01, -0.1, 0, 0, 0, 1.12, 1.05, 0.62);
part(head, geo("bangs", () => new THREE.SphereGeometry(0.07, 16, 12)), lineMat, "line.hair", 0, 0.072, 0.1, 0.35, 0, 0, 1.7, 0.28, 0.55);
part(
  head,
  geo("lock", () => new THREE.CapsuleGeometry(0.026, 0.2, 4, 12, 1)),
  lineMat,
  "line.hair",
  -0.145,
  -0.04,
  0.01,
  0.15,
  0,
  0.22,
);
part(head, geo("cowlick", () => new THREE.ConeGeometry(0.03, 0.1, 10)), lineMat, "line.hair", 0.04, 0.2, -0.03, -0.4, 0, -0.5);

const ear = geo("ear", () => new THREE.SphereGeometry(0.034, 12, 10));
part(head, ear, fillMat, "fill.ear", 0.148, -0.008, 0, 0, 0, 0, 0.42, 0.95, 0.62);
part(head, ear, fillMat, "fill.ear", -0.148, -0.008, 0, 0, 0, 0, 0.42, 0.95, 0.62);

const eyeGeo = geo("eye", () => new THREE.SphereGeometry(0.036, 16, 12));
const catchGeo = geo("catch", () => new THREE.SphereGeometry(0.01, 8, 8));
for (const [side, xSign] of [
  ["L", 1],
  ["R", -1],
]) {
  const eye = joint(head, `eye.${side}`, 0.055 * xSign, 0.012, 0.132);
  part(eye, eyeGeo, lineMat, "line.eye", 0, 0, 0, 0, 0, 0, 1.05, 1.18, 0.4);
  part(eye, catchGeo, catchMat, "catch.light", -0.012, 0.014, 0.014);
}

const browGeo = geo("brow", () => new THREE.BoxGeometry(0.064, 0.011, 0.01));
const browL = joint(head, "brow.L", 0.055, 0.078, 0.138, 0, 0, 0.18);
part(browL, browGeo, lineMat, "line.brow", 0, 0, 0);
const browR = joint(head, "brow.R", -0.052, 0.074, 0.14, 0, 0, -0.28);
part(browR, browGeo, lineMat, "line.brow", 0, 0, 0);

const mouth = joint(head, "mouth", 0, -0.055, 0.138, 0.1, 0, Math.PI);
part(mouth, geo("mouth", () => new THREE.TorusGeometry(0.028, 0.006, 8, 18, Math.PI * 1.02)), lineMat, "line.mouth", 0, 0, 0);
part(head, geo("nose", () => new THREE.SphereGeometry(0.016, 12, 8)), fillMat, "fill.nose", 0, -0.012, 0.152, 0, 0, 0, 0.7, 0.55, 0.75);

const upperGeo = geo("upper-arm", () => new THREE.CapsuleGeometry(0.044, 0.2, 5, 16, 1));
const foreGeo = geo("forearm", () => new THREE.CapsuleGeometry(0.034, 0.17, 4, 14, 1));
const handGeo = geo("hand", () => new THREE.SphereGeometry(0.046, 16, 12));
const thumbGeo = geo("thumb", () => new THREE.SphereGeometry(0.02, 10, 8));
const puffGeo = geo("puff", () => new THREE.SphereGeometry(0.07, 16, 12));
const barrel = geo("barrel", () => new THREE.CylinderGeometry(0.009, 0.011, 0.15, 12));
const nib = geo("nib", () => new THREE.ConeGeometry(0.012, 0.032, 10));

function addArm(side, xSign) {
  part(torso, puffGeo, fillMat, "fill.puff", 0.2 * xSign, 0.19, 0.02, 0, 0, 0, 1.05, 0.82, 0.82);
  const shoulder = joint(torso, `shoulder.${side}`, 0.17 * xSign, 0.18, 0.03, -0.22, 0, 0.08 * xSign);
  const upper = hang(shoulder, upperGeo, fillMat, "fill.arm");
  const elbow = joint(shoulder, `elbow.${side}`, 0, -upper * 0.84, 0, -0.62, 0, 0);
  const fore = hang(elbow, foreGeo, fillMat, "fill.forearm");
  const wrist = joint(elbow, `wrist.${side}`, 0, -fore * 0.88, 0, -0.15, 0, 0);
  part(wrist, handGeo, fillMat, "fill.hand", 0, -0.02, 0, 0, 0, 0, 0.82, 1, 0.58);
  part(wrist, thumbGeo, fillMat, "fill.thumb", 0.01 * xSign, -0.01, 0.03);
  if (side === "R") {
    const pen = joint(wrist, "pen", 0.01 * xSign, -0.04, 0.035, 0.85, 0, -0.15);
    part(pen, barrel, lineMat, "line.pen", 0, -0.08, 0);
    part(pen, nib, accentMat, "accent.nib", 0, -0.165, 0, Math.PI, 0, 0);
  }
}

addArm("L", 1);
addArm("R", -1);

const thighGeo = geo("thigh", () => new THREE.CapsuleGeometry(0.064, 0.22, 5, 16, 1));
const shinGeo = geo("shin", () => new THREE.CapsuleGeometry(0.046, 0.2, 4, 14, 1));
const shaftGeo = geo("boot-shaft", () => new THREE.CylinderGeometry(0.052, 0.058, 0.15, 16));
const footGeo = geo("boot-foot", () => new THREE.BoxGeometry(0.095, 0.058, 0.17));
const toeGeo = geo("boot-toe", () => new THREE.SphereGeometry(0.046, 14, 10));

function addLeg(side, xSign) {
  const hip = joint(
    pelvis,
    `hip.${side}`,
    0.09 * xSign,
    -0.02,
    0,
    side === "R" ? 0.12 : -0.08,
    0.14 * xSign,
    0.07 * xSign,
  );
  const thighLen = hang(hip, thighGeo, fillMat, "fill.thigh");
  const knee = joint(hip, `knee.${side}`, 0, -thighLen * 0.9, 0, side === "R" ? 0.28 : 0.06, 0, 0);
  const shinLen = hang(knee, shinGeo, fillMat, "fill.shin");
  const ankle = joint(knee, `ankle.${side}`, 0, -shinLen * 0.9, 0.01);
  part(ankle, shaftGeo, lineMat, "line.boot", 0, -0.01, 0);
  part(ankle, footGeo, lineMat, "line.boot", 0, -0.1, 0.035);
  part(ankle, toeGeo, lineMat, "line.boot", 0, -0.095, 0.11, 0, 0, 0, 0.85, 0.65, 0.9);
}

addLeg("L", 1);
addLeg("R", -1);

rig.updateMatrixWorld(true);
const bounds = new THREE.Box3().setFromObject(rig);
rig.position.y -= bounds.min.y;

const shadow = part(root, geo("shadow", () => new THREE.CircleGeometry(0.46, 40)), shadowMat, "shadow", 0, 0.004, 0.02, -Math.PI / 2);
shadow.renderOrder = -1;

const markGeo = geo("mark", () => new THREE.BoxGeometry(1, 0.006, 0.014));
const marks = [
  [-0.28, 0.08, 0.34, 0.4],
  [0.22, 0.16, 0.22, -0.25],
  [-0.05, -0.16, 0.5, 0.05],
  [0.34, -0.02, 0.16, 0.8],
];
for (const [x, z, len, rot] of marks) {
  part(root, markGeo, lineMat, "line.mark", x, 0.008, z, 0, rot, 0, len, 1, 1);
}

root.updateMatrixWorld(true);

const json = root.toJSON();
const text = JSON.stringify(json, null, 2);
const out = "/workspace/public/models/mira.json";
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, text);

const loaded = new THREE.ObjectLoader().parse(JSON.parse(text));
const required = [
  "pelvis",
  "torso",
  "head",
  "shoulder.L",
  "shoulder.R",
  "elbow.L",
  "elbow.R",
  "wrist.R",
  "hip.L",
  "hip.R",
  "knee.L",
  "knee.R",
  "ankle.L",
  "ankle.R",
  "eye.L",
  "eye.R",
  "brow.L",
  "brow.R",
  "mouth",
  "pen",
];
const missing = required.filter((name) => !loaded.getObjectByName(name));
if (missing.length) {
  console.error("Missing joints:", missing.join(", "));
  process.exit(1);
}

loaded.updateMatrixWorld(true);
const box = new THREE.Box3().setFromObject(loaded);
let meshes = 0;
loaded.traverse((obj) => {
  if (obj.isMesh) meshes += 1;
});
console.log(
  JSON.stringify(
    {
      bytes: text.length,
      geometries: json.geometries.length,
      materials: json.materials.length,
      meshes,
      height: Number((box.max.y - box.min.y).toFixed(3)),
      minY: Number(box.min.y.toFixed(3)),
      width: Number((box.max.x - box.min.x).toFixed(3)),
    },
    null,
    2,
  ),
);
