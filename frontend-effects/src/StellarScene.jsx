import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useLoader } from "@react-three/fiber";
import {
  AdditiveBlending,
  BackSide,
  Box3,
  Color,
  DoubleSide,
  MathUtils,
  SRGBColorSpace,
  TextureLoader,
  Vector3
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath("/static/assets/cosmos/draco/");

function configureGLTFLoader(loader) {
  loader.setDRACOLoader(dracoLoader);
}

const VIEW_TONES = {
  dashboard: { primary: "72 216 232", accent: "255 112 160", glow: "104 132 255" },
  cabinet: { primary: "74 224 198", accent: "151 112 255", glow: "72 151 255" },
  kanban: { primary: "255 184 92", accent: "74 218 232", glow: "103 132 255" },
  tools: { primary: "184 112 255", accent: "255 118 152", glow: "82 205 230" }
};

function rgbColor(value) {
  const [r = 72, g = 216, b = 232] = String(value).trim().split(/\s+/).map(Number);
  return new Color(r / 255, g / 255, b / 255);
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function randomLogBetween(min, max) {
  return Math.exp(randomBetween(Math.log(min), Math.log(max)));
}

function poissonDelay(mean = 8) {
  return Math.min(28, Math.max(1.8, -Math.log(1 - Math.random()) * mean));
}

function useCosmosState() {
  const [view, setView] = useState(() => document.body.dataset.activeView || "dashboard");
  const [quality, setQuality] = useState(() => document.body.dataset.cosmicQuality || "high");
  const [active, setActive] = useState(() => !document.hidden);
  useEffect(() => {
    const updateEnvironment = () => {
      setView(document.body.dataset.activeView || "dashboard");
      setQuality(document.body.dataset.cosmicQuality || "high");
    };
    const updateActivity = () => setActive(!document.hidden);
    const observer = new MutationObserver(updateEnvironment);
    observer.observe(document.body, { attributes: true, attributeFilter: ["data-active-view", "data-cosmic-quality"] });
    document.addEventListener("visibilitychange", updateActivity);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", updateActivity);
    };
  }, []);
  return { tone: VIEW_TONES[view] || VIEW_TONES.dashboard, active, quality };
}

function CameraFlow({ reduced }) {
  useFrame((state, rawDelta) => {
    if (reduced) return;
    const delta = Math.min(rawDelta, .05);
    const time = state.clock.elapsedTime;
    const targetX = state.pointer.x * .24 + Math.sin(time * .021) * .12;
    const targetY = state.pointer.y * .14 + Math.cos(time * .017) * .08;
    state.camera.position.x = MathUtils.damp(state.camera.position.x, targetX, 1.1, delta);
    state.camera.position.y = MathUtils.damp(state.camera.position.y, targetY, 1.1, delta);
    state.camera.lookAt(0, 0, -7);
  });
  return null;
}

function FluidNebula({ tone, reduced }) {
  const material = useRef();
  const uniforms = useMemo(() => ({
    uTime: { value: randomBetween(0, 100) },
    uPrimary: { value: rgbColor(tone.primary) },
    uAccent: { value: rgbColor(tone.accent) },
    uGlow: { value: rgbColor(tone.glow) }
  }), []);
  const targets = useMemo(() => ({
    primary: rgbColor(tone.primary),
    accent: rgbColor(tone.accent),
    glow: rgbColor(tone.glow)
  }), [tone.primary, tone.accent, tone.glow]);
  useFrame((_, rawDelta) => {
    if (!material.current || reduced) return;
    const delta = Math.min(rawDelta, .05);
    const values = material.current.uniforms;
    values.uTime.value += delta * .055;
    const blend = 1 - Math.exp(-delta * .38);
    values.uPrimary.value.lerp(targets.primary, blend);
    values.uAccent.value.lerp(targets.accent, blend);
    values.uGlow.value.lerp(targets.glow, blend);
  });
  return (
    <mesh position={[0, 0, -17]} scale={[35, 20, 1]}>
      <planeGeometry args={[1, 1]} />
      <shaderMaterial
        ref={material}
        transparent
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          varying vec2 vUv;
          uniform float uTime;
          uniform vec3 uPrimary;
          uniform vec3 uAccent;
          uniform vec3 uGlow;

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }
          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                       mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          float fbm(vec2 p) {
            float value = 0.0;
            float amplitude = .5;
            mat2 turn = mat2(.82, -.57, .57, .82);
            for (int i = 0; i < 5; i++) {
              value += amplitude * noise(p);
              p = turn * p * 2.03 + 7.13;
              amplitude *= .5;
            }
            return value;
          }
          void main() {
            vec2 p = (vUv - .5) * vec2(2.35, 1.34);
            vec2 drift = vec2(uTime * .07, -uTime * .045);
            vec2 q = vec2(fbm(p * 1.18 + drift), fbm(p * 1.18 + vec2(5.2, 1.7) - drift));
            vec2 r = vec2(fbm(p * 1.72 + q * 2.2 + vec2(1.7, 8.2)),
                          fbm(p * 1.54 + q * 2.0 + vec2(8.3, 2.8)));
            float gas = fbm(p * 1.15 + r * 2.6 + drift * .45);
            float filament = smoothstep(.49, .82, gas + fbm(p * 3.1 - r) * .22);
            float cavity = smoothstep(.88, .24, length(p - vec2(.18, -.08)));
            float colorFlow = fbm(p * .82 + q + vec2(uTime * .025, 0.0));
            vec3 color = mix(uPrimary, uAccent, smoothstep(.24, .82, colorFlow));
            color = mix(color, uGlow, smoothstep(.62, .96, gas) * .55);
            color *= .28 + filament * .92 + cavity * .18;
            float vignette = smoothstep(1.08, .22, length(p * vec2(.72, 1.0)));
            float alpha = (gas * .32 + filament * .42) * vignette;
            gl_FragColor = vec4(color, alpha * .72);
          }
        `}
      />
    </mesh>
  );
}

function StarStream({ tone, reduced, compact }) {
  const material = useRef();
  const count = reduced ? 260 : compact ? 560 : 1180;
  const data = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const temperatures = new Float32Array(count);
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = randomBetween(-10.5, 10.5);
      positions[index * 3 + 1] = randomBetween(-6.2, 6.2);
      positions[index * 3 + 2] = randomBetween(-22, -1.8);
      speeds[index] = randomBetween(.055, .19);
      sizes[index] = randomBetween(5.5, 17.5) * (Math.random() > .94 ? 1.8 : 1);
      phases[index] = randomBetween(0, Math.PI * 2);
      temperatures[index] = Math.random();
    }
    return { positions, speeds, sizes, phases, temperatures };
  }, [count]);
  const uniforms = useMemo(() => ({
    uTime: { value: randomBetween(0, 100) },
    uPrimary: { value: rgbColor(tone.primary) },
    uAccent: { value: rgbColor(tone.accent) }
  }), []);
  const targets = useMemo(() => ({ primary: rgbColor(tone.primary), accent: rgbColor(tone.accent) }), [tone.primary, tone.accent]);
  useFrame((_, rawDelta) => {
    if (!material.current || reduced) return;
    const delta = Math.min(rawDelta, .05);
    const values = material.current.uniforms;
    values.uTime.value += delta;
    const blend = 1 - Math.exp(-delta * .45);
    values.uPrimary.value.lerp(targets.primary, blend);
    values.uAccent.value.lerp(targets.accent, blend);
  });
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.positions, 3]} />
        <bufferAttribute attach="attributes-aSpeed" args={[data.speeds, 1]} />
        <bufferAttribute attach="attributes-aSize" args={[data.sizes, 1]} />
        <bufferAttribute attach="attributes-aPhase" args={[data.phases, 1]} />
        <bufferAttribute attach="attributes-aTemperature" args={[data.temperatures, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
        uniforms={uniforms}
        vertexShader={`
          attribute float aSpeed;
          attribute float aSize;
          attribute float aPhase;
          attribute float aTemperature;
          uniform float uTime;
          uniform vec3 uPrimary;
          uniform vec3 uAccent;
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec3 p = position;
            p.z = mod(position.z + 22.0 + uTime * aSpeed, 20.2) - 22.0;
            p.x += sin(uTime * .035 + aPhase + p.z * .08) * .16;
            p.y += cos(uTime * .029 + aPhase * 1.7) * .11;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            float depth = clamp(9.0 / max(2.0, -mv.z), .36, 2.25);
            gl_PointSize = aSize * depth;
            gl_Position = projectionMatrix * mv;
            vColor = mix(mix(vec3(.72, .84, 1.0), uPrimary, .34), uAccent, aTemperature * .42);
            vAlpha = smoothstep(-22.0, -17.0, p.z) * (1.0 - smoothstep(-4.0, -1.8, p.z));
          }
        `}
        fragmentShader={`
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec2 p = gl_PointCoord - .5;
            float radius = length(p);
            float core = 1.0 - smoothstep(.0, .48, radius);
            float flare = max(0.0, 1.0 - abs(p.x) * 18.0) + max(0.0, 1.0 - abs(p.y) * 18.0);
            float alpha = (core * .72 + flare * .11) * vAlpha;
            if (alpha < .01) discard;
            gl_FragColor = vec4(vColor, alpha);
          }
        `}
      />
    </points>
  );
}

const FREE_BOUNDS = { x: 11.5, y: 6.4, near: -3.2, far: -17.5 };

function randomDirection(target) {
  target.set(randomBetween(-1, 1), randomBetween(-.7, .7), randomBetween(-.45, .45));
  if (target.lengthSq() < .02) target.set(1, .15, -.08);
  return target.normalize();
}

function spawnFreeBody(kind = "satellite", index = 0, state = {}) {
  const speed = { trail: .68, satellite: .12, station: .045, ship: .46, planet: .018, well: .012 }[kind] ?? .1;
  const sideWeighted = Math.random() < .72;
  const position = state.position ?? new Vector3();
  position.set(
    sideWeighted ? randomBetween(5.2, 10.8) * (Math.random() > .5 ? 1 : -1) : randomBetween(-10.2, 10.2),
    randomBetween(-5.3, 5.3),
    randomBetween(FREE_BOUNDS.far + 1, FREE_BOUNDS.near - .6)
  );
  const velocity = state.velocity ?? new Vector3();
  randomDirection(velocity).multiplyScalar(speed * randomBetween(.62, 1.38));
  const angular = state.angular ?? new Vector3();
  randomDirection(angular).multiplyScalar(randomBetween(.025, .13));
  return Object.assign(state, {
    position,
    velocity,
    angular,
    seed: Math.random() * 100 + index * 7.31,
    age: 0,
    lifetime: randomBetween(kind === "ship" ? 18 : 42, kind === "ship" ? 38 : 110),
    speed,
    scale: randomBetween(kind === "station" ? .58 : .34, kind === "station" ? .84 : .68)
  });
}

function respawnAtRandomBoundary(body, kind, index) {
  spawnFreeBody(kind, index, body);
  const face = Math.floor(Math.random() * 6);
  if (face < 2) body.position.x = (face ? 1 : -1) * FREE_BOUNDS.x;
  else if (face < 4) body.position.y = (face === 3 ? 1 : -1) * FREE_BOUNDS.y;
  else body.position.z = face === 5 ? FREE_BOUNDS.near : FREE_BOUNDS.far;
  const inward = new Vector3(-body.position.x / FREE_BOUNDS.x, -body.position.y / FREE_BOUNDS.y, -((body.position.z + 10) / 8));
  randomDirection(body.velocity).multiplyScalar(.42).add(inward.normalize()).normalize().multiplyScalar(body.speed * randomBetween(.72, 1.32));
}

function spawnBoundaryBody(kind, index) {
  const body = {};
  respawnAtRandomBoundary(body, kind, index);
  return body;
}

function stepFreeBody(body, time, delta, kind, index) {
  const p = body.position;
  const s = body.seed;
  const flow = new Vector3(
    Math.sin(p.y * .46 + time * .071 + s) + Math.cos(p.z * .31 - time * .037 + s * .3),
    Math.cos(p.x * .37 - time * .053 + s * 1.7) + Math.sin(p.z * .28 + time * .043),
    Math.sin((p.x + p.y) * .24 + time * .031 + s * .8) * .72
  ).multiplyScalar(body.speed * .19);
  body.velocity.addScaledVector(flow, delta).multiplyScalar(Math.exp(-delta * .045));
  const minSpeed = body.speed * .48;
  const maxSpeed = body.speed * 1.8;
  if (body.velocity.length() < minSpeed) body.velocity.setLength(minSpeed);
  if (body.velocity.length() > maxSpeed) body.velocity.setLength(maxSpeed);
  p.addScaledVector(body.velocity, delta);
  body.age += delta;
  if (body.age > body.lifetime) {
    const outward = new Vector3(p.x / FREE_BOUNDS.x, p.y / FREE_BOUNDS.y, (p.z + 10) / 8).normalize();
    body.velocity.lerp(outward.multiplyScalar(body.speed * 1.35), 1 - Math.exp(-delta * .24));
  }
  if (Math.abs(p.x) > FREE_BOUNDS.x + 1.3 || Math.abs(p.y) > FREE_BOUNDS.y + 1.3 || p.z > FREE_BOUNDS.near + 1.3 || p.z < FREE_BOUNDS.far - 1.3) {
    respawnAtRandomBoundary(body, kind, index);
    return true;
  }
  return false;
}

function edgeFade(position) {
  const distance = Math.min(
    FREE_BOUNDS.x - Math.abs(position.x),
    FREE_BOUNDS.y - Math.abs(position.y),
    position.z - FREE_BOUNDS.far,
    FREE_BOUNDS.near - position.z
  );
  return MathUtils.smoothstep(distance, -.05, 1.65);
}

function FlowTrail({ tone, reduced, index }) {
  const geometry = useRef();
  const material = useRef();
  const body = useRef(spawnBoundaryBody("trail", index));
  const positions = useMemo(() => {
    const array = new Float32Array(54 * 3);
    for (let i = 0; i < 54; i += 1) array.set(body.current.position.toArray(), i * 3);
    return array;
  }, []);
  useFrame((state, rawDelta) => {
    if (reduced || !geometry.current) return;
    const respawned = stepFreeBody(body.current, state.clock.elapsedTime, Math.min(rawDelta, .05), "trail", index);
    if (respawned) {
      for (let i = 0; i < positions.length; i += 3) positions.set(body.current.position.toArray(), i);
    } else {
      positions.copyWithin(0, 3);
      positions.set(body.current.position.toArray(), positions.length - 3);
    }
    geometry.current.attributes.position.needsUpdate = true;
    if (material.current) material.current.opacity = (.085 + (index % 3) * .02) * edgeFade(body.current.position);
  });
  return (
    <line>
      <bufferGeometry ref={geometry}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <lineBasicMaterial ref={material} color={rgbColor(index % 2 ? tone.primary : tone.glow)} transparent opacity={0} depthWrite={false} blending={AdditiveBlending} />
    </line>
  );
}

function FlowTrails({ tone, reduced, compact }) {
  return Array.from({ length: compact ? 4 : 7 }, (_, index) => <FlowTrail key={index} tone={tone} reduced={reduced} index={index} />);
}

const SPACECRAFT_MODELS = [
  { name: "New Horizons", url: "/static/assets/cosmos/models/new-horizons.glb", motion: "orbit", index: 31, scale: 2.35, rotation: [0, Math.PI / 2, 0] },
  { name: "Explorer 1", url: "/static/assets/cosmos/models/explorer-1.glb", motion: "orbit", index: 89, scale: 2.1, rotation: [0, Math.PI / 2, 0] },
  { name: "Voyager", url: "/static/assets/cosmos/models/voyager.glb", motion: "orbit", index: 117, scale: 2.55, rotation: [0, Math.PI / 2, 0] },
  { name: "Cassini-Huygens", url: "/static/assets/cosmos/models/cassini-huygens.glb", motion: "orbit", index: 133, scale: 2.65, rotation: [0, Math.PI / 2, 0] },
  { name: "Juno", url: "/static/assets/cosmos/models/juno.glb", motion: "orbit", index: 149, scale: 2.45, rotation: [0, Math.PI / 2, 0] },
  { name: "Parker Solar Probe", url: "/static/assets/cosmos/models/parker-solar-probe.glb", motion: "orbit", index: 163, scale: 2.15, rotation: [0, Math.PI / 2, 0] },
  { name: "Spitzer", url: "/static/assets/cosmos/models/spitzer.glb", motion: "orbit", index: 181, scale: 2.35, rotation: [0, Math.PI / 2, 0] },
  { name: "Hubble", url: "/static/assets/cosmos/models/hubble.glb", motion: "orbit", index: 197, scale: 2.5, rotation: [0, Math.PI / 2, 0] },
  { name: "International Space Station", url: "/static/assets/cosmos/models/iss.glb", motion: "orbit", index: 211, scale: 3.05, rotation: [0, Math.PI / 2, 0] },
  { name: "James Webb Space Telescope", url: "/static/assets/cosmos/models/jwst.glb", motion: "orbit", index: 227, scale: 2.7, rotation: [0, Math.PI / 2, 0] },
  { name: "OSIRIS-REx", url: "/static/assets/cosmos/models/osiris-rex.glb", motion: "orbit", index: 241, scale: 2.25, rotation: [0, Math.PI / 2, 0] },
  { name: "Galileo", url: "/static/assets/cosmos/models/galileo.glb", motion: "orbit", index: 257, scale: 2.45, rotation: [0, Math.PI / 2, 0] },
  { name: "Apollo Lunar Module", url: "/static/assets/cosmos/models/apollo-lunar-module.glb", motion: "flyby", index: 271, scale: 2.35, rotation: [0, Math.PI / 2, 0] },
  { name: "Space Shuttle", url: "/static/assets/cosmos/models/space-shuttle.glb", motion: "flyby", index: 283, scale: 2.7, rotation: [0, Math.PI / 2, 0] },
  { name: "Pegasus XL", url: "/static/assets/cosmos/models/pegasus-xl.glb", motion: "rocket", index: 67, scale: 2.9, rotation: [Math.PI / 2, 0, 0] },
  { name: "Atlas V 401", url: "/static/assets/cosmos/models/atlas-v-401.glb", motion: "rocket", index: 103, scale: 3.25, rotation: [Math.PI / 2, 0, 0] },
  { name: "Ares I", url: "/static/assets/cosmos/models/ares-1.glb", motion: "rocket", index: 307, scale: 3.1, rotation: [Math.PI / 2, 0, 0] },
  { name: "Saturn V", url: "/static/assets/cosmos/models/saturn-v.glb", motion: "rocket", index: 331, scale: 3.35, rotation: [Math.PI / 2, 0, 0] }
];

const DEEP_SPACE_MODELS = [
  { name: "1999 RQ36", url: "/static/assets/cosmos/models/asteroid-rq36.glb", motion: "asteroid", index: 353, scale: 1.3, rotation: [0, 0, 0], opacity: .68 },
  { name: "Cygnus Loop", url: "/static/assets/cosmos/models/cygnus-loop-supernova.glb", motion: "drift", index: 367, scale: 5.8, rotation: [0, 0, 0], opacity: .2 }
];

function sampleUnique(items, count) {
  const pool = [...items];
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [pool[index], pool[swap]] = [pool[swap], pool[index]];
  }
  return pool.slice(0, count);
}

function solveKepler(meanAnomaly, eccentricity) {
  let eccentricAnomaly = meanAnomaly;
  for (let iteration = 0; iteration < 5; iteration += 1) {
    eccentricAnomaly -= (eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - meanAnomaly) / (1 - eccentricity * Math.cos(eccentricAnomaly));
  }
  return eccentricAnomaly;
}

function createOrbitMotion(index, distant = false) {
  const side = index % 2 ? 1 : -1;
  const eccentricity = randomBetween(.08, distant ? .28 : .4);
  const semiMajor = randomBetween(distant ? 6.5 : 5.2, distant ? 9.2 : 8.4);
  return {
    center: new Vector3(side * randomBetween(distant ? 7.8 : 8.8, distant ? 9.6 : 11.6), randomBetween(-2.5, 2.5), randomBetween(distant ? -11.5 : -11, distant ? -6.8 : -5.4)),
    semiMajor,
    semiMinor: semiMajor * Math.sqrt(1 - eccentricity * eccentricity),
    eccentricity,
    inclination: randomBetween(-.58, .58),
    node: randomBetween(-.35, .35),
    mean: side > 0 ? randomBetween(1.18, 1.46) : randomBetween(4.36, 4.68),
    speed: randomBetween(distant ? .006 : .014, distant ? .014 : .031),
    spin: randomBetween(.025, .09)
  };
}

function createAsteroidMotion(index, speedScale = 1) {
  const orbit = createOrbitMotion(index, true);
  orbit.eccentricity = randomBetween(.48, .78);
  orbit.semiMinor = orbit.semiMajor * Math.sqrt(1 - orbit.eccentricity * orbit.eccentricity);
  orbit.speed = randomLogBetween(.012, .052) * speedScale;
  orbit.spin = randomBetween(.16, .42);
  return orbit;
}

function createPlanetMotion(index, definition) {
  const orbit = createOrbitMotion(index, true);
  const [minimum, maximum] = definition.speed;
  orbit.speed = randomLogBetween(minimum, maximum) * (definition.retrograde ? -1 : 1);
  orbit.spin = randomLogBetween(definition.spin?.[0] ?? .018, definition.spin?.[1] ?? .09);
  return orbit;
}

function orbitPosition(orbit, time, target) {
  const mean = orbit.mean + time * orbit.speed;
  const anomaly = solveKepler(mean, orbit.eccentricity);
  const x = orbit.semiMajor * (Math.cos(anomaly) - orbit.eccentricity);
  const y = orbit.semiMinor * Math.sin(anomaly);
  const cosI = Math.cos(orbit.inclination);
  const sinI = Math.sin(orbit.inclination);
  const cosN = Math.cos(orbit.node);
  const sinN = Math.sin(orbit.node);
  target.set(
    orbit.center.x + x * cosN - y * cosI * sinN,
    orbit.center.y + x * sinN + y * cosI * cosN,
    orbit.center.z + y * sinI * .42
  );
  return target;
}

function createRocketMotion(index) {
  const direction = new Vector3(randomBetween(-.18, .18), 1, randomBetween(-.08, .08)).normalize();
  return {
    position: new Vector3(randomBetween(-8.8, 8.8), -7.6, randomBetween(-10.5, -4.2)),
    velocity: direction.clone().multiplyScalar(randomBetween(.2, .34)),
    acceleration: direction.clone().multiplyScalar(randomBetween(.009, .018)),
    roll: randomBetween(-.08, .08),
    index
  };
}

function resetRocket(motion) {
  const next = createRocketMotion(motion.index);
  motion.position.copy(next.position);
  motion.velocity.copy(next.velocity);
  motion.acceleration.copy(next.acceleration);
  motion.roll = next.roll;
}

function RealSpacecraft({ model, reduced }) {
  const group = useRef();
  const gltf = useLoader(GLTFLoader, model.url, configureGLTFLoader);
  const orbit = useRef(model.motion === "orbit" ? createOrbitMotion(model.index) : model.motion === "asteroid" ? createAsteroidMotion(model.index) : null);
  const rocket = useRef(model.motion === "rocket" ? createRocketMotion(model.index) : null);
  const freeBody = useRef(model.motion === "flyby" ? spawnBoundaryBody("ship", model.index) : model.motion === "drift" ? spawnBoundaryBody("well", model.index) : null);
  const lookTarget = useMemo(() => new Vector3(), []);
  const tangent = useMemo(() => new Vector3(), []);
  const nextPoint = useMemo(() => new Vector3(), []);
  const prepared = useMemo(() => {
    const object = gltf.scene.clone(true);
    const materials = [];
    object.traverse(node => {
      if (!node.isMesh) return;
      const source = Array.isArray(node.material) ? node.material : [node.material];
      const cloned = source.map(material => {
        const copy = material.clone();
        copy.transparent = true;
        copy.userData.baseOpacity = copy.opacity;
        materials.push(copy);
        return copy;
      });
      node.material = Array.isArray(node.material) ? cloned : cloned[0];
      node.castShadow = false;
      node.receiveShadow = false;
    });
    const bounds = new Box3().setFromObject(object);
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    object.position.sub(center);
    object.scale.setScalar(model.scale / Math.max(size.x, size.y, size.z));
    return { object, materials };
  }, [gltf.scene, model]);
  useFrame((state, rawDelta) => {
    if (!group.current || reduced) return;
    const delta = Math.min(rawDelta, .05);
    group.current.up.set(0, 1, 0);
    if (model.motion === "orbit") {
      orbitPosition(orbit.current, state.clock.elapsedTime, group.current.position);
      orbitPosition(orbit.current, state.clock.elapsedTime + .08, nextPoint);
      tangent.copy(nextPoint).sub(group.current.position).normalize();
      group.current.lookAt(lookTarget.copy(group.current.position).add(tangent));
    } else if (model.motion === "rocket") {
      rocket.current.velocity.addScaledVector(rocket.current.acceleration, delta);
      rocket.current.position.addScaledVector(rocket.current.velocity, delta);
      group.current.position.copy(rocket.current.position);
      group.current.lookAt(lookTarget.copy(group.current.position).add(rocket.current.velocity));
      group.current.rotateZ(rocket.current.roll);
      if (rocket.current.position.y > FREE_BOUNDS.y + 1.8) resetRocket(rocket.current);
    } else if (model.motion === "asteroid") {
      orbitPosition(orbit.current, state.clock.elapsedTime, group.current.position);
      group.current.rotation.x += delta * orbit.current.spin * .73;
      group.current.rotation.y += delta * orbit.current.spin;
      group.current.rotation.z += delta * orbit.current.spin * .31;
    } else {
      stepFreeBody(freeBody.current, state.clock.elapsedTime, delta, model.motion === "flyby" ? "ship" : "well", model.index);
      group.current.position.copy(freeBody.current.position);
      if (model.motion === "flyby") {
        tangent.copy(freeBody.current.velocity).normalize();
        group.current.lookAt(lookTarget.copy(group.current.position).add(tangent));
      } else {
        group.current.rotation.y += freeBody.current.angular.y * delta * .12;
        group.current.rotation.z = Math.sin(state.clock.elapsedTime * .011 + model.index) * .035;
      }
    }
    const fade = edgeFade(group.current.position) * (model.opacity ?? .82);
    prepared.materials.forEach(material => { material.opacity = material.userData.baseOpacity * fade; });
  });
  return (
    <group ref={group} scale={model.motion === "rocket" ? .6 : model.motion === "drift" ? 1 : .64}>
      <group rotation={model.rotation}>
        <primitive object={prepared.object} />
      </group>
    </group>
  );
}

function SpaceTraffic({ reduced, compact }) {
  const models = useMemo(() => {
    const orbiters = SPACECRAFT_MODELS.filter(model => model.motion === "orbit");
    const flybys = SPACECRAFT_MODELS.filter(model => model.motion === "flyby");
    const rockets = SPACECRAFT_MODELS.filter(model => model.motion === "rocket");
    const secondary = Math.random() < (compact ? .24 : .48)
      ? sampleUnique([...flybys, ...rockets], 1)
      : [];
    return [...sampleUnique(orbiters, 1), ...secondary];
  }, [compact]);
  if (reduced) return null;
  return models.map(model => <RealSpacecraft key={model.url} model={model} reduced={reduced} />);
}

function LegacyDriftingPlanet({ tone, reduced, index, kind }) {
  const group = useRef();
  const moon = useRef();
  const atmosphere = useRef();
  const ring = useRef();
  const material = useRef();
  const body = useRef(spawnBoundaryBody("planet", 120 + index));
  const config = useMemo(() => ({
    scale: randomBetween(kind === 0 ? .9 : .58, kind === 0 ? 1.28 : 1.02),
    tilt: randomBetween(-.55, .55),
    ringOpacity: kind === 0 ? .18 : kind === 3 ? .09 : 0
  }), [kind]);
  const uniforms = useMemo(() => ({
    uTime: { value: randomBetween(0, 100) },
    uPrimary: { value: rgbColor(tone.primary) },
    uAccent: { value: rgbColor(tone.accent) },
    uKind: { value: kind },
    uFade: { value: 0 }
  }), [kind]);
  const targets = useMemo(() => ({ primary: rgbColor(tone.primary), accent: rgbColor(tone.accent) }), [tone.primary, tone.accent]);
  useFrame((state, rawDelta) => {
    if (!group.current || !material.current || reduced) return;
    const delta = Math.min(rawDelta, .05);
    const time = state.clock.elapsedTime;
    stepFreeBody(body.current, time, delta, "planet", 120 + index);
    group.current.position.copy(body.current.position);
    group.current.rotation.x += body.current.angular.x * delta;
    group.current.rotation.y += body.current.angular.y * delta;
    group.current.rotation.z = config.tilt + Math.sin(time * .018 + body.current.seed) * .045;
    const values = material.current.uniforms;
    values.uTime.value += delta;
    const fade = edgeFade(body.current.position);
    values.uFade.value = fade;
    if (atmosphere.current) atmosphere.current.opacity = fade * (kind === 2 ? .24 : .13);
    if (ring.current) ring.current.opacity = fade * config.ringOpacity;
    if (moon.current) moon.current.rotation.y += delta * (.06 + index * .012);
    const blend = 1 - Math.exp(-delta * .34);
    values.uPrimary.value.lerp(targets.primary, blend);
    values.uAccent.value.lerp(targets.accent, blend);
  });
  return (
    <group ref={group} scale={config.scale}>
      <mesh>
        <sphereGeometry args={[1, 64, 64]} />
        <shaderMaterial
          ref={material}
          transparent
          depthWrite={false}
          uniforms={uniforms}
          vertexShader={`
            varying vec2 vUv;
            varying vec3 vNormal;
            void main() {
              vUv = uv;
              vNormal = normalize(normalMatrix * normal);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            varying vec2 vUv;
            varying vec3 vNormal;
            uniform float uTime;
            uniform float uKind;
            uniform float uFade;
            uniform vec3 uPrimary;
            uniform vec3 uAccent;
            float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.54); }
            float noise(vec2 p) {
              vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
              return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
            }
            void main() {
              vec2 flow = vec2(vUv.x * (7.0 + uKind * 2.0) + uTime * (.012 + uKind * .004), vUv.y * (18.0 + uKind * 5.0));
              float cloud = noise(flow + noise(flow * .37 + uKind) * (1.7 + uKind * .25));
              float bands = sin(vUv.y * (32.0 + uKind * 7.0) + cloud * 5.0 + uTime * .028) * .5 + .5;
              float light = max(.0, dot(vNormal, normalize(vec3(-.45, .26, 1.0))));
              float rim = pow(1.0 - max(.0, dot(vNormal, vec3(0,0,1))), 2.6);
              float continent = smoothstep(.48, .64, noise(flow * .27 + vec2(9.0, 3.0)));
              float ice = smoothstep(.62, .86, abs(vUv.y - .5) * 2.0 + noise(flow * .18) * .24);
              float lava = pow(max(0.0, sin(cloud * 14.0 + flow.x * .4)), 7.0);
              vec3 gas = mix(uPrimary * .18, uAccent * .72, bands * .7 + cloud * .18);
              vec3 earth = mix(vec3(.025,.09,.16), uPrimary * .62, continent); earth = mix(earth, vec3(.76,.86,.94), ice);
              vec3 volcanic = mix(vec3(.018,.012,.015), vec3(1.0,.18,.025), lava);
              vec3 frozen = mix(vec3(.15,.28,.42), vec3(.72,.9,1.0), cloud * .7 + bands * .22);
              vec3 color = uKind < .5 ? gas : (uKind < 1.5 ? earth : (uKind < 2.5 ? volcanic : frozen));
              color *= .22 + light * .78;
              color += rim * mix(uPrimary, vec3(.7,.86,1.0), .55) * .62;
              gl_FragColor = vec4(color, (.5 + rim * .3) * uFade);
            }
          `}
        />
      </mesh>
      <mesh rotation={[1.24, .12, -.28]} visible={config.ringOpacity > 0}>
        <ringGeometry args={[1.32, 1.86, 180]} />
        <meshBasicMaterial ref={ring} color={rgbColor(kind === 0 ? tone.glow : tone.accent)} transparent opacity={0} side={DoubleSide} depthWrite={false} blending={AdditiveBlending} />
      </mesh>
      <mesh scale={1.09}>
        <sphereGeometry args={[1, 48, 48]} />
        <meshBasicMaterial ref={atmosphere} color={rgbColor(kind === 2 ? tone.accent : tone.primary)} transparent opacity={0} side={BackSide} depthWrite={false} blending={AdditiveBlending} />
      </mesh>
      <group ref={moon} visible={kind === 1 || kind === 3} rotation={[.42, 0, .28]}>
        <mesh position={[1.62, 0, 0]} scale={kind === 1 ? .17 : .11}>
          <sphereGeometry args={[1, 24, 24]} />
          <meshStandardMaterial color={kind === 1 ? "#a8adb7" : "#7f9eb1"} roughness={.88} metalness={0} />
        </mesh>
      </group>
    </group>
  );
}

function LegacyPlanetaryField({ tone, reduced, compact }) {
  return Array.from({ length: compact ? 2 : 5 }, (_, index) => (
    <LegacyDriftingPlanet key={index} tone={tone} reduced={reduced} index={index} kind={index % 4} />
  ));
}

const PLANET_TEXTURES = [
  { url: "/static/assets/cosmos/textures/earth.jpg", scale: 1.08, atmosphere: "#7acbff", speed: [.004, .011], spin: [.025, .065] },
  { url: "/static/assets/cosmos/textures/mars.jpg", scale: .88, atmosphere: "#e5a078", speed: [.005, .014], spin: [.03, .08] },
  { url: "/static/assets/cosmos/textures/jupiter.jpg", scale: 1.42, atmosphere: "#e9c6a5", speed: [.002, .006], spin: [.018, .048] },
  { url: "/static/assets/cosmos/textures/venus.jpg", scale: .98, atmosphere: "#ffd39a", speed: [.003, .009], spin: [.018, .052] },
  { url: "/static/assets/cosmos/textures/neptune.jpg", scale: 1.18, atmosphere: "#6f9cff", speed: [.0018, .005], spin: [.014, .04] },
  { url: "/static/assets/cosmos/textures/pluto.jpg", scale: .58, atmosphere: "#c9b89f", speed: [.004, .014], spin: [.03, .1] },
  { url: "/static/assets/cosmos/textures/moon.jpg", scale: .54, atmosphere: "#b9c5d2", speed: [.011, .03], spin: [.045, .12] },
  { url: "/static/assets/cosmos/textures/titan.jpg", scale: .62, atmosphere: "#e9aa5f", speed: [.009, .023], spin: [.04, .11] },
  { url: "/static/assets/cosmos/textures/europa.jpg", scale: .48, atmosphere: "#d8c8a8", speed: [.014, .034], spin: [.05, .15] },
  { url: "/static/assets/cosmos/textures/io.jpg", scale: .5, atmosphere: "#efc463", speed: [.017, .04], spin: [.06, .17] },
  { url: "/static/assets/cosmos/textures/triton.jpg", scale: .46, atmosphere: "#a8cfe3", speed: [.012, .029], spin: [.05, .14], retrograde: true }
];

function TexturedPlanet({ definition, index, reduced }) {
  const group = useRef();
  const surface = useRef();
  const atmosphere = useRef();
  const texture = useLoader(TextureLoader, definition.url);
  texture.colorSpace = SRGBColorSpace;
  const orbit = useRef(createPlanetMotion(index + 210, definition));
  useFrame((state, rawDelta) => {
    if (!group.current || reduced) return;
    const delta = Math.min(rawDelta, .05);
    orbitPosition(orbit.current, state.clock.elapsedTime, group.current.position);
    group.current.rotation.y += delta * orbit.current.spin;
    group.current.rotation.z = orbit.current.inclination * .3;
    const fade = edgeFade(group.current.position);
    if (surface.current) surface.current.opacity = fade * .82;
    if (atmosphere.current) atmosphere.current.opacity = fade * .12;
  });
  return (
    <group ref={group} scale={definition.scale}>
      <mesh>
        <sphereGeometry args={[1, 64, 64]} />
        <meshStandardMaterial ref={surface} map={texture} transparent opacity={0} roughness={.84} metalness={0} />
      </mesh>
      <mesh scale={1.055}>
        <sphereGeometry args={[1, 48, 48]} />
        <meshBasicMaterial ref={atmosphere} color={definition.atmosphere} transparent opacity={0} side={BackSide} depthWrite={false} blending={AdditiveBlending} />
      </mesh>
    </group>
  );
}

function SaturnPlanet({ reduced }) {
  const group = useRef();
  const gltf = useLoader(GLTFLoader, "/static/assets/cosmos/models/saturn.glb", configureGLTFLoader);
  const orbit = useRef(createPlanetMotion(264, { speed: [.0018, .005], spin: [.012, .035] }));
  const prepared = useMemo(() => {
    const object = gltf.scene.clone(true);
    const materials = [];
    object.traverse(node => {
      if (!node.isMesh) return;
      const material = node.material.clone();
      material.transparent = true;
      material.userData.baseOpacity = material.opacity;
      node.material = material;
      materials.push(material);
    });
    const bounds = new Box3().setFromObject(object);
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    object.position.sub(center);
    object.scale.setScalar(3.2 / Math.max(size.x, size.y, size.z));
    return { object, materials };
  }, [gltf.scene]);
  useFrame((state, rawDelta) => {
    if (!group.current || reduced) return;
    orbitPosition(orbit.current, state.clock.elapsedTime, group.current.position);
    group.current.rotation.y += Math.min(rawDelta, .05) * orbit.current.spin;
    const fade = edgeFade(group.current.position) * .72;
    prepared.materials.forEach(material => { material.opacity = material.userData.baseOpacity * fade; });
  });
  return <group ref={group}><primitive object={prepared.object} /></group>;
}

function PlanetaryField({ reduced, compact }) {
  const textures = useMemo(() => sampleUnique(PLANET_TEXTURES, compact ? 3 : 5), [compact]);
  if (reduced) return null;
  return (
    <>
      {textures.map((definition, index) => <TexturedPlanet key={definition.url} definition={definition} index={index} reduced={reduced} />)}
      {!compact && <SaturnPlanet reduced={reduced} />}
    </>
  );
}

const ASTEROID_MATERIALS = ["#7a746d", "#665f58", "#898079", "#57545a"];

function AsteroidRock({ index, reduced }) {
  const group = useRef();
  const gltf = useLoader(GLTFLoader, DEEP_SPACE_MODELS[0].url, configureGLTFLoader);
  const variant = useMemo(() => ({
    color: new Color(ASTEROID_MATERIALS[index % ASTEROID_MATERIALS.length]),
    scale: randomBetween(.1, index % 5 === 0 ? .52 : .3),
    stretch: [randomBetween(.72, 1.32), randomBetween(.72, 1.28), randomBetween(.72, 1.38)],
    speedScale: randomBetween(.72, 1.55)
  }), [index]);
  const orbit = useRef(createAsteroidMotion(390 + index * 13, variant.speedScale));
  const prepared = useMemo(() => {
    const object = gltf.scene.clone(true);
    const materials = [];
    object.traverse(node => {
      if (!node.isMesh) return;
      const material = node.material.clone();
      material.color?.lerp(variant.color, .42);
      material.roughness = .92;
      material.metalness = .03;
      material.transparent = true;
      material.userData.baseOpacity = material.opacity;
      node.material = material;
      materials.push(material);
    });
    const bounds = new Box3().setFromObject(object);
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    object.position.sub(center);
    object.scale.setScalar(1 / Math.max(size.x, size.y, size.z));
    return { object, materials };
  }, [gltf.scene, variant]);
  useFrame((state, rawDelta) => {
    if (!group.current || reduced) return;
    const delta = Math.min(rawDelta, .05);
    orbitPosition(orbit.current, state.clock.elapsedTime, group.current.position);
    group.current.rotation.x += delta * orbit.current.spin * .71;
    group.current.rotation.y += delta * orbit.current.spin;
    group.current.rotation.z += delta * orbit.current.spin * .43;
    const fade = edgeFade(group.current.position) * .58;
    prepared.materials.forEach(material => { material.opacity = material.userData.baseOpacity * fade; });
  });
  return (
    <group ref={group} scale={variant.stretch.map(value => value * variant.scale)}>
      <primitive object={prepared.object} />
    </group>
  );
}

function AsteroidField({ reduced, compact }) {
  if (reduced) return null;
  return Array.from({ length: compact ? 4 : 10 }, (_, index) => <AsteroidRock key={index} index={index} reduced={reduced} />);
}

function CelestialHalo({ tone, reduced, index }) {
  const group = useRef();
  const outer = useRef();
  const inner = useRef();
  const definition = useMemo(() => ({ speed: [.002, .012], spin: [.008, .028], retrograde: index % 4 === 3 }), [index]);
  const orbit = useRef(createPlanetMotion(560 + index * 19, definition));
  const scale = useMemo(() => randomBetween(.72, 1.8), []);
  const tilt = useMemo(() => [randomBetween(-.55, .55), randomBetween(-.4, .4), randomBetween(-.6, .6)], []);
  useFrame((state, rawDelta) => {
    if (!group.current || reduced) return;
    const delta = Math.min(rawDelta, .05);
    orbitPosition(orbit.current, state.clock.elapsedTime, group.current.position);
    group.current.rotation.z += delta * orbit.current.spin;
    const fade = edgeFade(group.current.position);
    if (outer.current) outer.current.opacity = fade * .13;
    if (inner.current) inner.current.opacity = fade * .08;
  });
  return (
    <group ref={group} scale={scale} rotation={tilt}>
      <mesh>
        <ringGeometry args={[1.28, 1.34, 160]} />
        <meshBasicMaterial ref={outer} color={rgbColor(index % 2 ? tone.primary : tone.accent)} transparent opacity={0} side={DoubleSide} depthWrite={false} blending={AdditiveBlending} />
      </mesh>
      <mesh scale={.82}>
        <ringGeometry args={[1.2, 1.25, 160]} />
        <meshBasicMaterial ref={inner} color={rgbColor(tone.glow)} transparent opacity={0} side={DoubleSide} depthWrite={false} blending={AdditiveBlending} />
      </mesh>
    </group>
  );
}

function CelestialHaloField({ tone, reduced, compact }) {
  if (reduced) return null;
  return Array.from({ length: compact ? 2 : 5 }, (_, index) => <CelestialHalo key={index} tone={tone} reduced={reduced} index={index} />);
}

function DeepSpacePhenomenon({ reduced, compact }) {
  if (reduced || compact) return null;
  return <RealSpacecraft model={DEEP_SPACE_MODELS[1]} reduced={reduced} />;
}

function GravityWell({ tone, reduced, index = 0 }) {
  const mesh = useRef();
  const material = useRef();
  const orbit = useRef(createOrbitMotion(140 + index * 37, true));
  const scale = useMemo(() => randomBetween(index ? .72 : 1.15, index ? 1.12 : 1.85), [index]);
  const uniforms = useMemo(() => ({
    uTime: { value: randomBetween(0, 100) },
    uPrimary: { value: rgbColor(tone.primary) },
    uAccent: { value: rgbColor(tone.accent) },
    uFade: { value: 0 }
  }), []);
  const targets = useMemo(() => ({ primary: rgbColor(tone.primary), accent: rgbColor(tone.accent) }), [tone.primary, tone.accent]);
  useFrame((state, rawDelta) => {
    if (!mesh.current || !material.current || reduced) return;
    const delta = Math.min(rawDelta, .05);
    orbitPosition(orbit.current, state.clock.elapsedTime, mesh.current.position);
    const values = material.current.uniforms;
    values.uTime.value += delta;
    values.uFade.value = edgeFade(mesh.current.position);
    const blend = 1 - Math.exp(-delta * .3);
    values.uPrimary.value.lerp(targets.primary, blend);
    values.uAccent.value.lerp(targets.accent, blend);
  });
  return (
    <mesh ref={mesh} scale={scale}>
      <planeGeometry args={[3.4, 3.4]} />
      <shaderMaterial
        ref={material}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
        uniforms={uniforms}
        vertexShader={`varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`}
        fragmentShader={`
          varying vec2 vUv;
          uniform float uTime;
          uniform float uFade;
          uniform vec3 uPrimary;
          uniform vec3 uAccent;
          void main() {
            vec2 p = (vUv - .5) * 2.0;
            float r = length(p);
            float angle = atan(p.y, p.x);
            float spiral = sin(angle * 3.0 - log(r + .08) * 9.0 - uTime * .18) * .5 + .5;
            float ring = exp(-pow((r - .46) * 13.0, 2.0));
            float disc = exp(-abs(p.y + sin(angle + uTime * .04) * .035) * 26.0) * smoothstep(.92, .2, r);
            float lens = exp(-pow((r - .29) * 23.0, 2.0));
            float core = 1.0 - smoothstep(.16, .27, r);
            vec3 color = mix(uPrimary, uAccent, spiral);
            float alpha = ring * (.22 + spiral * .34) + disc * .42 + lens * .28;
            color = mix(color, vec3(1.0,.83,.68), disc * .55);
            alpha *= 1.0 - core;
            gl_FragColor = vec4(color, alpha * smoothstep(1.0, .68, r) * uFade);
          }
        `}
      />
    </mesh>
  );
}

function GravityWellField({ tone, reduced, compact }) {
  if (reduced) return null;
  return Array.from({ length: compact ? 1 : 2 }, (_, index) => (
    <GravityWell key={index} tone={tone} reduced={reduced} index={index} />
  ));
}

function quadraticPoint(start, control, end, progress, target) {
  const inverse = 1 - progress;
  target.set(
    inverse * inverse * start.x + 2 * inverse * progress * control.x + progress * progress * end.x,
    inverse * inverse * start.y + 2 * inverse * progress * control.y + progress * progress * end.y,
    inverse * inverse * start.z + 2 * inverse * progress * control.z + progress * progress * end.z
  );
}

function randomCometEdge(target, face) {
  target.set(randomBetween(-11.8, 11.8), randomBetween(-6.7, 6.7), randomBetween(-12, -3.6));
  if (face === 0) target.x = -12.2;
  if (face === 1) target.x = 12.2;
  if (face === 2) target.y = -6.9;
  if (face === 3) target.y = 6.9;
  return target;
}

function makeCometFlight(now, initial = false) {
  const entrance = Math.floor(Math.random() * 4);
  const start = randomCometEdge(new Vector3(), entrance);
  const focus = new Vector3(randomBetween(-4.5, 4.5), randomBetween(-2.8, 2.8), start.z + randomBetween(-1.4, 1.4));
  const inward = focus.clone().sub(start).normalize();
  const tangent = new Vector3(-inward.y, inward.x, randomBetween(-.08, .08)).normalize();
  const velocity = inward.multiplyScalar(randomBetween(.48, .82)).add(tangent.multiplyScalar(randomBetween(.18, .48)));
  return {
    position: start,
    velocity,
    focus,
    gravity: randomBetween(.55, 1.45),
    entered: false,
    begins: now + (initial ? randomBetween(.2, 7) : poissonDelay(randomBetween(3.8, 7.2))),
    brightness: randomBetween(.3, .82)
  };
}

function Comet({ tone, reduced, index }) {
  const points = useRef();
  const material = useRef();
  const count = 44;
  const positions = useMemo(() => new Float32Array(count * 3), []);
  const tails = useMemo(() => Float32Array.from({ length: count }, (_, tailIndex) => 1 - tailIndex / count), []);
  const flight = useRef(makeCometFlight(0, true));
  const point = useMemo(() => new Vector3(), []);
  const palette = [tone.primary, tone.glow, tone.accent];
  const target = useMemo(() => rgbColor(palette[index % 3]), [tone.primary, tone.accent, tone.glow, index]);
  const uniforms = useMemo(() => ({ uColor: { value: target.clone() }, uOpacity: { value: 0 } }), []);
  useFrame((state, rawDelta) => {
    if (!points.current || !material.current || reduced) return;
    const delta = Math.min(rawDelta, .05);
    const now = state.clock.elapsedTime;
    const current = flight.current;
    material.current.uniforms.uColor.value.lerp(target, 1 - Math.exp(-delta * .44));
    if (now < current.begins) {
      material.current.uniforms.uOpacity.value = 0;
      return;
    }
    const attraction = point.copy(current.focus).sub(current.position);
    const radiusSq = Math.max(1.5, attraction.lengthSq());
    current.velocity.addScaledVector(attraction.normalize(), current.gravity / radiusSq * delta);
    current.position.addScaledVector(current.velocity, delta);
    const fade = edgeFade(current.position);
    if (fade > .08) current.entered = true;
    const outside = Math.abs(current.position.x) > FREE_BOUNDS.x + 1.5 || Math.abs(current.position.y) > FREE_BOUNDS.y + 1.5;
    if (current.entered && outside) {
      flight.current = makeCometFlight(now, false);
      for (let offset = 0; offset < positions.length; offset += 3) positions.set(flight.current.position.toArray(), offset);
      material.current.uniforms.uOpacity.value = 0;
      return;
    }
    positions.copyWithin(3, 0, positions.length - 3);
    positions[0] = current.position.x;
    positions[1] = current.position.y;
    positions[2] = current.position.z;
    points.current.geometry.attributes.position.needsUpdate = true;
    material.current.uniforms.uOpacity.value = fade * current.brightness;
  });
  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aTail" args={[tails, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
        uniforms={uniforms}
        vertexShader={`
          attribute float aTail;
          varying float vTail;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = mix(2.0, 14.0, aTail) * clamp(8.0 / max(2.0, -mv.z), .5, 1.8);
            vTail = aTail;
          }
        `}
        fragmentShader={`
          uniform vec3 uColor;
          uniform float uOpacity;
          varying float vTail;
          void main() {
            float r = length(gl_PointCoord - .5);
            float core = 1.0 - smoothstep(.05, .5, r);
            vec3 color = mix(uColor, vec3(1.0), pow(vTail, 5.0) * .76);
            gl_FragColor = vec4(color, core * uOpacity * pow(vTail, 1.6));
          }
        `}
      />
    </points>
  );
}

function CometField({ tone, reduced, compact }) {
  if (reduced) return null;
  return Array.from({ length: compact ? 5 : 10 }, (_, index) => (
    <Comet key={index} tone={tone} reduced={reduced} index={index} />
  ));
}

function CosmosContents({ tone, reduced, compact }) {
  return (
    <>
      <ambientLight intensity={.62} />
      <hemisphereLight args={["#d8ecff", "#11172b", 1.15]} />
      <directionalLight position={[-7, 6, 9]} intensity={2.1} color="#e8f2ff" />
      <pointLight position={[7, -2, -4]} intensity={24} distance={20} color={rgbColor(tone.primary)} />
      <CameraFlow reduced={reduced} />
      <FluidNebula tone={tone} reduced={reduced} />
      <StarStream tone={tone} reduced={reduced} compact={compact} />
      <FlowTrails tone={tone} reduced={reduced} compact={compact} />
      <CelestialHaloField tone={tone} reduced={reduced} compact={compact} />
      <GravityWellField tone={tone} reduced={reduced} compact={compact} />
      <CometField tone={tone} reduced={reduced} compact={compact} />
      <Suspense fallback={null}>
        <PlanetaryField tone={tone} reduced={reduced} compact={compact} />
      </Suspense>
      <Suspense fallback={null}>
        <AsteroidField reduced={reduced} compact={compact} />
      </Suspense>
      <Suspense fallback={null}>
        <DeepSpacePhenomenon reduced={reduced} compact={compact} />
        <SpaceTraffic reduced={reduced} compact={compact} />
      </Suspense>
    </>
  );
}

export function GlobalCosmos() {
  const { tone, active, quality } = useCosmosState();
  const reduced = (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false) || quality === "static";
  const compact = (window.matchMedia?.("(max-width: 760px)").matches ?? false) || quality !== "high";
  return (
    <Canvas
      dpr={quality === "high" && !compact ? [1, 1.2] : 1}
      camera={{ position: [0, 0, 7.8], fov: 48, near: .1, far: 42 }}
      frameloop={active && !reduced ? "always" : "demand"}
      gl={{ alpha: true, antialias: false, powerPreference: "high-performance" }}
      onCreated={() => document.body.classList.add("cosmic-ready")}
    >
      <CosmosContents tone={tone} reduced={reduced} compact={compact} />
    </Canvas>
  );
}
