import {
  Box3,
  Color,
  Euler,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  ObjectLoader,
  PerspectiveCamera,
  Quaternion,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Timer,
  Vector3,
  WebGLRenderer,
  type Material,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { ExpressionId, InkId, PoseId, StageSettings } from "@/character/types";

const FILL_VERT = /* glsl */ `
uniform float uTime;
uniform float uWobble;
varying vec3 vNormalV;
varying vec3 vPosV;
varying vec3 vPosW;
void main() {
  float wob = sin(position.y * 22.0 + uTime * 1.15) * sin(position.x * 13.0 + position.z * 8.0);
  vec3 displaced = position + normal * wob * uWobble;
  vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
  vPosV = mv.xyz;
  vNormalV = normalize(normalMatrix * normal);
  vPosW = (modelMatrix * vec4(displaced, 1.0)).xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FILL_FRAG = /* glsl */ `
uniform vec3 uInk;
uniform vec3 uPaper;
uniform vec3 uLight;
varying vec3 vNormalV;
varying vec3 vPosV;
varying vec3 vPosW;
void main() {
  vec3 n = normalize(vNormalV);
  vec3 viewDir = normalize(-vPosV);
  if (dot(n, viewDir) < 0.0) n = -n;
  vec3 lightV = normalize(mat3(viewMatrix) * uLight);
  float ndl = dot(n, lightV);
  float shade = ndl > 0.62 ? 1.0 : ndl > 0.34 ? 0.78 : 0.22;
  vec3 col = mix(uInk, uPaper, shade);

  if (shade < 0.4) {
    float hatch = step(0.78, fract(vPosW.x * 18.0 + vPosW.y * 11.0));
    col = mix(col, uInk, hatch * 0.45);
  }

  float edge = smoothstep(0.42, 0.08, abs(dot(n, viewDir)));
  col = mix(col, uInk, edge * 0.8);

  float grain = fract(sin(dot(vPosW.xy, vec2(12.9898, 78.233))) * 43758.5453);
  col += (grain - 0.5) * 0.03;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const LINE_VERT = /* glsl */ `
uniform float uTime;
uniform float uWidth;
void main() {
  float wob = 1.0 + 0.14 * sin(position.y * 42.0 + position.x * 18.0 + uTime * 1.4);
  vec3 p = position + normal * uWidth * wob;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const LINE_FRAG = /* glsl */ `
uniform vec3 uInk;
void main() {
  gl_FragColor = vec4(uInk, 1.0);
  #include <colorspace_fragment>
}
`;

const RIG = [
  "pelvis",
  "torso",
  "head",
  "shoulder.L",
  "shoulder.R",
  "elbow.L",
  "elbow.R",
  "wrist.L",
  "wrist.R",
  "hip.L",
  "hip.R",
  "knee.L",
  "knee.R",
] as const;

type JointName = (typeof RIG)[number];

type Rest = { x: number; y: number; z: number; px: number; py: number; pz: number };

function cssColor(name: string, fallback: string) {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return raw || fallback;
}

export function mountStage(
  canvas: HTMLCanvasElement,
  getSettings: () => StageSettings,
  onReady: () => void,
  onError: (message: string) => void,
) {
  let disposed = false;
  const cleanups: Array<() => void> = [];

  const dispose = () => {
    disposed = true;
    for (const fn of cleanups) fn();
    cleanups.length = 0;
  };

  void (async () => {
    try {
      const loader = new ObjectLoader();
      const model = await loader.loadAsync("/models/mira.json");
      if (disposed) return;

      const paper = new Color(cssColor("--color-paper", "#efe6d4"));
      const seal = cssColor("--color-seal", "#c4492c");
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const light = new Vector3(-0.62, 0.78, 0.42).normalize();

      const fillMat = new ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uWobble: { value: reduce ? 0 : 0.0032 },
          uInk: { value: new Color("#1c1712") },
          uPaper: { value: paper },
          uLight: { value: light },
        },
        vertexShader: FILL_VERT,
        fragmentShader: FILL_FRAG,
      });
      fillMat.name = "outline-skip";

      const outlineMat = new ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uWidth: { value: 0.012 },
          uInk: { value: new Color("#1c1712") },
        },
        vertexShader: LINE_VERT,
        fragmentShader: LINE_FRAG,
        side: 1,
      });
      outlineMat.name = "outline-skip";

      const lineMat = new MeshBasicMaterial({ color: "#1c1712", polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const accentMat = new MeshBasicMaterial({ color: seal, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
      const catchMat = new MeshBasicMaterial({ color: "#fffaf3", polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      const shadowMat = new MeshBasicMaterial({
        color: "#1c1712",
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });

      const retired: Material[] = [];
      model.traverse((obj) => {
        if (!(obj instanceof Mesh)) return;
        if (obj.name === "outline") return;
        const current = obj.material;
        if (Array.isArray(current)) return;
        const kind = current.name || "fill";
        if (!retired.includes(current)) retired.push(current);
        if (kind === "fill" || kind === "accent") {
          obj.material = kind === "accent" ? accentMat : fillMat;
          const shell = new Mesh(obj.geometry, outlineMat);
          shell.name = "outline";
          shell.renderOrder = 1;
          obj.add(shell);
        } else if (kind === "shadow") {
          obj.material = shadowMat;
        } else if (kind === "catch") {
          obj.material = catchMat;
        } else {
          obj.material = lineMat;
        }
      });
      for (const material of retired) material.dispose();

      const scene = new Scene();
      scene.add(model);

      const camera = new PerspectiveCamera(28, 1, 0.05, 30);
      const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.outputColorSpace = SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

      model.updateMatrixWorld(true);
      const box = new Box3().setFromObject(model);
      const height = Math.max(0.01, box.max.y - box.min.y);
      const focusY = box.min.y + height * 0.56;

      const controls = new OrbitControls(camera, canvas);
      controls.target.set(0, focusY, 0);
      camera.position.set(-height * 0.55, focusY + height * 0.04, height * 1.42);
      controls.minDistance = height * 0.85;
      controls.maxDistance = height * 3.4;
      controls.minPolarAngle = 0.45;
      controls.maxPolarAngle = Math.PI / 2.05;
      controls.enablePan = false;
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.update();

      const rests = new Map<string, Rest>();
      for (const name of RIG) {
        const joint = model.getObjectByName(name);
        if (!joint) continue;
        joint.rotation.setFromQuaternion(joint.quaternion);
        rests.set(name, {
          x: joint.rotation.x,
          y: joint.rotation.y,
          z: joint.rotation.z,
          px: joint.position.x,
          py: joint.position.y,
          pz: joint.position.z,
        });
      }

      const joints = new Map<JointName, Object3D>();
      for (const name of RIG) {
        const joint = model.getObjectByName(name);
        if (joint) joints.set(name, joint);
      }
      const eyes = [model.getObjectByName("eye.L"), model.getObjectByName("eye.R")].filter(
        (eye): eye is Object3D => !!eye,
      );
      const brows = {
        L: model.getObjectByName("brow.L"),
        R: model.getObjectByName("brow.R"),
      };
      for (const brow of [brows.L, brows.R]) brow?.rotation.setFromQuaternion(brow.quaternion);
      const browRest = {
        L: brows.L?.rotation.z ?? 0,
        R: brows.R?.rotation.z ?? 0,
      };
      const mouth = model.getObjectByName("mouth");

      const look = { x: 0, y: 0 };
      const pointer = { x: 0, y: 0, on: false };
      const onMove = (event: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
        pointer.on = true;
      };
      const onLeave = () => {
        pointer.on = false;
      };
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerleave", onLeave);

      const timer = new Timer();
      timer.connect(document);
      const euler = new Euler();
      const quat = new Quaternion();
      let nextBlink = 1.6;
      let blink = 0;
      let ink: InkId | null = null;

      const resize = () => {
        const parent = canvas.parentElement;
        const width = parent?.clientWidth ?? canvas.clientWidth;
        const heightPx = parent?.clientHeight ?? canvas.clientHeight;
        if (width < 2 || heightPx < 2) return;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, heightPx, false);
        camera.aspect = width / heightPx;
        camera.updateProjectionMatrix();
      };
      resize();
      const observer = new ResizeObserver(resize);
      if (canvas.parentElement) observer.observe(canvas.parentElement);

      const applyInk = (next: InkId) => {
        if (next === ink) return;
        ink = next;
        const color = new Color(cssColor(`--color-ink-${next}`, "#1c1712"));
        fillMat.uniforms.uInk!.value.copy(color);
        outlineMat.uniforms.uInk!.value.copy(color);
        lineMat.color.copy(color);
        shadowMat.color.copy(color);
      };

      const poseOf = (name: JointName, pose: PoseId, expression: ExpressionId, time: number, motion: number) => {
        const rest = rests.get(name);
        if (!rest) return null;
        let x = rest.x;
        let y = rest.y;
        let z = rest.z;
        const step = Math.sin(time * 5.1);

        if (pose === "wave") {
          if (name === "shoulder.R") {
            x = -0.2;
            y = 0.05;
            z = -2.25;
          }
          if (name === "elbow.R") {
            x = -0.1;
            z = -0.35 + Math.sin(time * 7.2) * 0.55 * motion;
          }
          if (name === "wrist.R") z = Math.sin(time * 7.2 + 0.4) * 0.45 * motion;
        }

        if (pose === "grab") {
          if (name === "shoulder.R") { x = -0.95; y = -0.1; z = -1.25; }
          if (name === "elbow.R") { x = -0.8; z = -0.45 + Math.sin(time * 3.4) * 0.12 * motion; }
          if (name === "wrist.R") { x = -0.25; z = -0.2; }
          if (name === "head") { x = 0.12 + Math.sin(time * 2) * 0.025; }
        }
        if (pose === "point") {
          if (name === "shoulder.R") { x = -0.45; z = -1.5; }
          if (name === "elbow.R") { x = -0.1; z = -0.1; }
          if (name === "wrist.R") { x = 0.05; z = -0.05; }
          if (name === "head") { x = 0.08; y = -0.04; }
        }
        if (pose === "sit") {
          if (name === "hip.L" || name === "hip.R") x = rest.x + 0.75;
          if (name === "knee.L" || name === "knee.R") x = rest.x - 1.0;
          if (name === "torso") x = rest.x - 0.12;
          if (name === "head") x = rest.x - 0.04;
        }
        if (pose === "dance") {
          const beat = Math.sin(time * 7.5);
          if (name === "shoulder.L") z = rest.z + beat * 0.7;
          if (name === "shoulder.R") z = rest.z - beat * 0.7;
          if (name === "elbow.L") x = rest.x - 0.55 - Math.max(0, beat) * 0.3;
          if (name === "elbow.R") x = rest.x - 0.55 - Math.max(0, -beat) * 0.3;
          if (name === "torso") z = rest.z + beat * 0.12;
          if (name === "pelvis") y = rest.y + Math.abs(beat) * 0.08;
        }
        if (pose === "stretch") {
          if (name === "shoulder.L") z = rest.z + 2.0;
          if (name === "shoulder.R") z = rest.z - 2.0;
          if (name === "elbow.L" || name === "elbow.R") x = rest.x - 0.35;
          if (name === "head") x = rest.x - 0.08;
        }

        if (pose === "think") {
          if (name === "shoulder.L") {
            x = -1.35;
            y = 0.15;
            z = -0.55;
          }
          if (name === "elbow.L") x = -1.55;
          if (name === "wrist.L") x = -0.35;
          if (name === "head") {
            x = 0.32;
            y = 0.05;
            z = 0.16;
          }
        }

        if (pose === "stride") {
          if (name === "hip.L") x = rest.x - step * 0.55;
          if (name === "hip.R") x = rest.x + step * 0.55;
          if (name === "knee.L") x = rest.x + Math.max(0, -step) * 1.15;
          if (name === "knee.R") x = rest.x + Math.max(0, step) * 1.15;
          if (name === "shoulder.L") x = rest.x + step * 0.4;
          if (name === "shoulder.R") x = rest.x - step * 0.4;
          if (name === "elbow.L") x = rest.x - 0.35 - Math.max(0, step) * 0.45;
          if (name === "elbow.R") x = rest.x - 0.35 - Math.max(0, -step) * 0.45;
          if (name === "torso") y = rest.y - step * 0.1;
          if (name === "pelvis") z = rest.z + step * 0.04;
        }

        if (pose === "idle") {
          const breathe = Math.sin(time * 1.6) * motion;
          if (name === "torso") x = rest.x + breathe * 0.035;
          if (name === "head") {
            x = rest.x + Math.sin(time * 1.2) * 0.025 * motion;
            z = rest.z + Math.sin(time * 0.7) * 0.02 * motion;
          }
          if (name === "shoulder.L") z = rest.z + breathe * 0.04;
          if (name === "shoulder.R") z = rest.z - breathe * 0.04;
        }

        if (name === "head") {
          y += look.x;
          x += look.y * 0.65;
        }

        if (["grin", "laugh", "smug"].includes(expression) && name === "head") z += 0.04;
        if (["stern", "angry", "focused"].includes(expression) && name === "head") x += 0.06;
        if (["curious", "confused", "surprised"].includes(expression) && name === "head") z += Math.sin(time * 1.8) * 0.025;
        if (["sleepy", "sad"].includes(expression) && name === "head") x += 0.08;
        if (expression === "shy" && name === "head") y -= 0.08;

        return { x, y, z };
      };

      const tick = () => {
        timer.update();
        const delta = Math.min(timer.getDelta(), 0.05);
        const time = timer.getElapsed();
        const settings = getSettings();
        const motion = reduce ? 0 : 1;
        applyInk(settings.ink);

        fillMat.uniforms.uTime!.value = time;
        outlineMat.uniforms.uTime!.value = time;

        const goalX = pointer.on ? -pointer.x * 0.32 : 0;
        const goalY = pointer.on ? pointer.y * 0.18 : 0;
        const lookK = 1 - Math.exp(-5 * delta);
        look.x += (goalX - look.x) * lookK;
        look.y += (goalY - look.y) * lookK;

        const blend = 1 - Math.exp(-7 * delta);
        for (const name of RIG) {
          const joint = joints.get(name);
          const next = poseOf(name, settings.pose, settings.expression, time, motion);
          const rest = rests.get(name);
          if (!joint || !next || !rest) continue;
          euler.set(next.x, next.y, next.z);
          quat.setFromEuler(euler);
          joint.quaternion.slerp(quat, blend);
          if (name === "pelvis") {
            const bob =
              settings.pose === "stride"
                ? Math.abs(Math.sin(time * 5.1)) * 0.04 * motion
                : Math.sin(time * 1.6) * 0.012 * motion;
            joint.position.y = rest.py + bob;
          }
        }

        const browOff = (() => {
          const e = settings.expression;
          if (["grin", "laugh", "smug"].includes(e)) return { L: -0.38, R: 0.42 };
          if (["stern", "angry", "focused"].includes(e)) return { L: 0.55, R: -0.6 };
          if (["curious", "confused", "surprised"].includes(e)) return { L: -0.55, R: 0.55 };
          if (["sad", "sleepy"].includes(e)) return { L: 0.35, R: 0.35 };
          if (e === "shy") return { L: -0.2, R: 0.25 };
          return { L: 0, R: 0 };
        })();
        if (brows.L) {
          const target = browRest.L + browOff.L;
          brows.L.rotation.z += (target - brows.L.rotation.z) * blend;
        }
        if (brows.R) {
          const target = browRest.R + browOff.R;
          brows.R.rotation.z += (target - brows.R.rotation.z) * blend;
        }

        if (mouth) {
          const e = settings.expression;
          const scale = ["grin", "laugh", "smug"].includes(e)
            ? { x: e === "laugh" ? 1.55 : 1.3, y: e === "laugh" ? 1.5 : 1.2 }
            : ["stern", "angry", "focused"].includes(e)
              ? { x: 1.05, y: -0.72 }
              : ["surprised", "curious"].includes(e)
                ? { x: 0.85, y: 1.65 }
                : ["sad", "sleepy"].includes(e)
                  ? { x: 0.9, y: -0.35 }
                  : { x: 1, y: 1 };
          mouth.scale.x += (scale.x - mouth.scale.x) * blend;
          mouth.scale.y += (scale.y - mouth.scale.y) * blend;
        }

        if (!reduce && time > nextBlink) {
          const phase = time - nextBlink;
          if (phase < 0.14) blink = Math.sin((phase / 0.14) * Math.PI);
          else {
            blink = 0;
            nextBlink = time + 2.2 + Math.random() * 3.2;
          }
        } else if (reduce) blink = 0;

        for (const eye of eyes) {
          eye.rotation.y = look.x * 1.4;
          eye.rotation.x = look.y * 1.1;
          eye.scale.y = 1 - blink * 0.9;
        }

        controls.update();
        renderer.render(scene, camera);
      };

      renderer.setAnimationLoop(tick);
      onReady();

      cleanups.push(() => {
        renderer.setAnimationLoop(null);
        timer.disconnect();
        observer.disconnect();
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerleave", onLeave);
        controls.dispose();
        fillMat.dispose();
        outlineMat.dispose();
        lineMat.dispose();
        accentMat.dispose();
        catchMat.dispose();
        shadowMat.dispose();
        const geometries = new Set<Mesh["geometry"]>();
        model.traverse((obj) => {
          if (obj instanceof Mesh) geometries.add(obj.geometry);
        });
        for (const geometry of geometries) geometry.dispose();
        renderer.dispose();
      });
    } catch (error) {
      if (!disposed) onError(error instanceof Error ? error.message : "Could not ink the character.");
    }
  })();

  return dispose;
}

export type { PoseId, ExpressionId, InkId };
