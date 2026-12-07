import * as THREE from 'three';

export interface VehicleMaterialPack {
  bodyPaint: THREE.MeshPhysicalMaterial;
  bodyTrim: THREE.MeshStandardMaterial;
  glassRoof: THREE.MeshPhysicalMaterial;
  headlightLed: THREE.MeshStandardMaterial;
  taillightLed: THREE.MeshStandardMaterial;
  cabinLeather: THREE.MeshStandardMaterial;
  cabinWood: THREE.MeshStandardMaterial;
  cabinScreen: THREE.MeshStandardMaterial;
  batteryHousing: THREE.MeshStandardMaterial;
  batteryCells: THREE.MeshStandardMaterial;
  coolingPlate: THREE.MeshStandardMaterial;
  motorHousing: THREE.MeshStandardMaterial;
  motorCopper: THREE.MeshStandardMaterial;
  inverterBody: THREE.MeshStandardMaterial;
  hvCable: THREE.MeshStandardMaterial;
  coolantTube: THREE.MeshStandardMaterial;
  chassisSteel: THREE.MeshStandardMaterial;
  castAluminum: THREE.MeshStandardMaterial;
  suspensionArm: THREE.MeshStandardMaterial;
  airSpring: THREE.MeshStandardMaterial;
  tireRubber: THREE.MeshStandardMaterial;
  alloyRim: THREE.MeshStandardMaterial;
  brakeDisc: THREE.MeshStandardMaterial;
  brakeCaliper: THREE.MeshStandardMaterial;
  lidarHousing: THREE.MeshStandardMaterial;
  lidarLens: THREE.MeshStandardMaterial;
  allMaterials: THREE.Material[];
  bodyMaterials: THREE.Material[];
  disposableTextures: THREE.Texture[];
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAnisotropy: number,
  isColor = true,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createBatteryCellTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#141a22';
      ctx.fillRect(0, 0, w, h);

      // 9 module grid dividers
      const cols = 16;
      const rows = 24;
      const dx = w / cols;
      const dy = h / rows;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = (c + 0.5) * dx + (r % 2 === 0 ? 0 : dx * 0.25);
          const cy = (r + 0.5) * dy;
          const rad = Math.min(dx, dy) * 0.38;

          // Cylindrical 2170 cell steel can rim
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.fillStyle = '#2d9d78';
          ctx.fill();

          // Positive aluminum terminal cap
          ctx.beginPath();
          ctx.arc(cx, cy, rad * 0.62, 0, Math.PI * 2);
          ctx.fillStyle = '#cbd5e1';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(cx, cy, rad * 0.28, 0, Math.PI * 2);
          ctx.fillStyle = '#64748b';
          ctx.fill();
        }
      }

      // Aluminum module rails + orange HV collector strips
      ctx.fillStyle = '#1e293b';
      for (let i = 1; i < 3; i++) {
        ctx.fillRect(0, (h / 3) * i - 6, w, 12);
      }
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(w * 0.48, 0, w * 0.04, h);
    },
    maxAnisotropy,
    true,
  );
}

export function createBrakeRotorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const grad = ctx.createRadialGradient(cx, cy, 24, cx, cy, 126);
      grad.addColorStop(0, '#334155');
      grad.addColorStop(0.35, '#94a3b8');
      grad.addColorStop(0.7, '#cbd5e1');
      grad.addColorStop(1, '#64748b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Concentric machining grooves
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.35)';
      ctx.lineWidth = 1.2;
      for (let r = 42; r < 120; r += 6) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Cross-drilled ventilation holes
      ctx.fillStyle = '#0f172a';
      for (let spoke = 0; spoke < 12; spoke++) {
        const baseA = (spoke / 12) * Math.PI * 2;
        for (let k = 0; k < 3; k++) {
          const r = 56 + k * 21;
          const a = baseA + k * 0.08;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    maxAnisotropy,
    true,
  );
}

export function createCockpitScreenTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#0a1118';
      ctx.fillRect(0, 0, w, h);

      // Clean Rivian-style minimalist map + drive telemetry screen
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.lineWidth = 2;
      for (let x = 32; x < w; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 32; y < h; y += 48) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Route path line
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(90, 210);
      ctx.quadraticCurveTo(210, 120, 340, 130);
      ctx.quadraticCurveTo(420, 135, 450, 45);
      ctx.stroke();

      // Left cluster card
      ctx.fillStyle = '#111b26';
      ctx.fillRect(18, 22, 130, 212);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('R1T', 34, 72);
      ctx.fillStyle = '#10b981';
      ctx.fillRect(34, 102, 86, 12);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '18px monospace';
      ctx.fillText('QUAD AWD', 34, 152);
      ctx.fillText('86% SOC', 34, 186);
    },
    maxAnisotropy,
    true,
  );
}

export function createRadialShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createRoadAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#252a33';
      ctx.fillRect(0, 0, w, h);

      // Subtle mineral aggregate noise
      for (let i = 0; i < 6500; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        const v = 28 + Math.floor(Math.random() * 28);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
        ctx.fillRect(x, y, 2, 2);
      }

      // Faint longitudinal tire wear streaks
      ctx.fillStyle = 'rgba(15, 18, 24, 0.25)';
      ctx.fillRect(w * 0.18, 0, w * 0.14, h);
      ctx.fillRect(w * 0.68, 0, w * 0.14, h);
    },
    maxAnisotropy,
    true,
  );
}

export function createStudioFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#11161f';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      const step = w / 8;
      for (let i = 0; i <= 8; i++) {
        ctx.beginPath();
        ctx.moveTo(i * step, 0);
        ctx.lineTo(i * step, h);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, i * step);
        ctx.lineTo(w, i * step);
        ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(234, 179, 8, 0.18)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(1, 1, w - 2, h - 2);
    },
    maxAnisotropy,
    true,
  );
}

export function createVehicleMaterials(
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  clippingPlane: THREE.Plane,
): VehicleMaterialPack {
  const batteryCellsTex = createBatteryCellTexture(maxAnisotropy);
  const brakeRotorTex = createBrakeRotorTexture(maxAnisotropy);
  const cockpitScreenTex = createCockpitScreenTexture(maxAnisotropy);

  // Rivian Forest Green metallic clearcoat exterior paint
  const bodyPaint = new THREE.MeshPhysicalMaterial({
    color: 0x264438,
    metalness: 0.55,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transparent: false,
    opacity: 1.0,
    clippingPlanes: [clippingPlane],
    clipShadows: true,
    side: THREE.DoubleSide,
  });

  const bodyTrim = new THREE.MeshStandardMaterial({
    color: 0x161b22,
    metalness: 0.15,
    roughness: 0.72,
    transparent: false,
    opacity: 1.0,
    clippingPlanes: [clippingPlane],
    clipShadows: true,
  });

  const glassRoof = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    metalness: 0.1,
    roughness: 0.08,
    transmission: isSoftwareGl ? 0 : 0.72,
    ior: 1.52,
    thickness: 0.18,
    transparent: true,
    opacity: isSoftwareGl ? 0.38 : 0.88,
    depthWrite: false,
    clippingPlanes: [clippingPlane],
  });

  const headlightLed = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 2.2,
    roughness: 0.15,
    metalness: 0.1,
    clippingPlanes: [clippingPlane],
  });

  const taillightLed = new THREE.MeshStandardMaterial({
    color: 0xff2a2a,
    emissive: 0xef4444,
    emissiveIntensity: 2.0,
    roughness: 0.2,
    metalness: 0.1,
    clippingPlanes: [clippingPlane],
  });

  const cabinLeather = new THREE.MeshStandardMaterial({
    color: 0x2a2f36,
    metalness: 0.05,
    roughness: 0.78,
  });

  const cabinWood = new THREE.MeshStandardMaterial({
    color: 0x6e4f37,
    metalness: 0.05,
    roughness: 0.58,
  });

  const cabinScreen = new THREE.MeshStandardMaterial({
    map: cockpitScreenTex,
    emissive: 0x1e3a5f,
    emissiveMap: cockpitScreenTex,
    emissiveIntensity: 0.9,
    roughness: 0.2,
    metalness: 0.1,
  });

  const batteryHousing = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.75,
    roughness: 0.34,
  });

  const batteryCells = new THREE.MeshStandardMaterial({
    map: batteryCellsTex,
    metalness: 0.45,
    roughness: 0.35,
  });

  const coolingPlate = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.88,
    roughness: 0.24,
  });

  const motorHousing = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    metalness: 0.86,
    roughness: 0.28,
  });

  const motorCopper = new THREE.MeshStandardMaterial({
    color: 0xd97736,
    metalness: 0.92,
    roughness: 0.22,
  });

  const inverterBody = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.82,
    roughness: 0.3,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });

  const hvCable = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf97316,
    emissiveIntensity: 0.25,
    metalness: 0.15,
    roughness: 0.42,
  });

  const coolantTube = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    metalness: 0.2,
    roughness: 0.38,
  });

  const chassisSteel = new THREE.MeshStandardMaterial({
    color: 0x1f2733,
    metalness: 0.65,
    roughness: 0.48,
  });

  const castAluminum = new THREE.MeshStandardMaterial({
    color: 0xb0bac6,
    metalness: 0.85,
    roughness: 0.32,
  });

  const suspensionArm = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.82,
    roughness: 0.28,
  });

  const airSpring = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    metalness: 0.35,
    roughness: 0.42,
  });

  const tireRubber = new THREE.MeshStandardMaterial({
    color: 0x17191d,
    metalness: 0.04,
    roughness: 0.88,
  });

  const alloyRim = new THREE.MeshStandardMaterial({
    color: 0xd1d8e0,
    metalness: 0.92,
    roughness: 0.2,
  });

  const brakeDisc = new THREE.MeshStandardMaterial({
    map: brakeRotorTex,
    metalness: 0.88,
    roughness: 0.3,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });

  // Iconic Rivian Compass Yellow 6-piston Brembo caliper
  const brakeCaliper = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    metalness: 0.45,
    roughness: 0.28,
  });

  const lidarHousing = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.72,
    roughness: 0.25,
  });

  const lidarLens = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.4,
    metalness: 0.3,
    roughness: 0.12,
  });

  const bodyMaterials = [bodyPaint, bodyTrim, glassRoof, headlightLed, taillightLed];
  const allMaterials: THREE.Material[] = [
    bodyPaint,
    bodyTrim,
    glassRoof,
    headlightLed,
    taillightLed,
    cabinLeather,
    cabinWood,
    cabinScreen,
    batteryHousing,
    batteryCells,
    coolingPlate,
    motorHousing,
    motorCopper,
    inverterBody,
    hvCable,
    coolantTube,
    chassisSteel,
    castAluminum,
    suspensionArm,
    airSpring,
    tireRubber,
    alloyRim,
    brakeDisc,
    brakeCaliper,
    lidarHousing,
    lidarLens,
  ];

  return {
    bodyPaint,
    bodyTrim,
    glassRoof,
    headlightLed,
    taillightLed,
    cabinLeather,
    cabinWood,
    cabinScreen,
    batteryHousing,
    batteryCells,
    coolingPlate,
    motorHousing,
    motorCopper,
    inverterBody,
    hvCable,
    coolantTube,
    chassisSteel,
    castAluminum,
    suspensionArm,
    airSpring,
    tireRubber,
    alloyRim,
    brakeDisc,
    brakeCaliper,
    lidarHousing,
    lidarLens,
    allMaterials,
    bodyMaterials,
    disposableTextures: [batteryCellsTex, brakeRotorTex, cockpitScreenTex],
  };
}
