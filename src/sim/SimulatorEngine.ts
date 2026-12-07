import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  CameraPreset,
  ComponentId,
  DriveMode,
  SimMode,
  SimTelemetry,
  TimeOfDay,
} from '../data/evComponents';
import { EvSoundEngine } from './audio';
import { buildCarlaAndStudioWorld, CarlaWorldRig } from './carlaWorld';
import { createVehicleMaterials } from './materials';
import { EvPhysicsController, ManualKeys } from './physics';
import { buildRivianR1T, RivianVehicleRig } from './rivianModel';

export interface EngineCallbacks {
  onSelectComponent: (id: ComponentId | null) => void;
  onHoverComponent: (id: ComponentId | null) => void;
  onTelemetry: (telemetry: SimTelemetry) => void;
  onExplodeChange?: (value: number) => void;
  onContextLost?: () => void;
}

export interface EngineSettings {
  simMode: SimMode;
  driveMode: DriveMode;
  explodeAmount: number; // 0..1
  xrayAmount: number; // 0..1
  cutawaySlice: number; // 0..1 (0 = full car, 1 = sliced back to rear)
  isolatedId: ComponentId | null;
  selectedId: ComponentId | null;
  cameraPreset: CameraPreset;
  showLidar: boolean;
  showVectors: boolean;
  timeOfDay: TimeOfDay;
  autoCutawayTour: boolean;
  bodyColorHex: number;
  audioEnabled: boolean;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class SimulatorEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private envRT: THREE.WebGLRenderTarget;

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private studioSoftboxes: THREE.RectAreaLight[] = [];

  private clippingPlane: THREE.Plane;
  private vehicle: RivianVehicleRig;
  private world: CarlaWorldRig;
  private physics = new EvPhysicsController();
  private audio = new EvSoundEngine();

  private settings: EngineSettings;
  private keys: ManualKeys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    brake: false,
  };

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = new THREE.Vector2();
  private lastRaycastMs = 0;
  private hoveredId: ComponentId | null = null;

  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private lastTelemetryMs = 0;
  private tourPhase = 0;

  // Camera transition state
  private camTransitionActive = false;
  private desiredCamPos = new THREE.Vector3(6.2, 3.1, 6.4);
  private desiredCamTarget = new THREE.Vector3(0, 0.85, 0);

  // Reusable vectors (zero GC in render loop)
  private _worldPlaneNormal = new THREE.Vector3();
  private _worldPlanePoint = new THREE.Vector3();
  private _egoPos = new THREE.Vector3();
  private _chaseOffset = new THREE.Vector3();
  private _chaseTarget = new THREE.Vector3();
  private _tmpVec = new THREE.Vector3();
  private _carQuat = new THREE.Quaternion();
  private _yAxis = new THREE.Vector3(0, 1, 0);

  constructor(container: HTMLElement, initialSettings: EngineSettings, callbacks: EngineCallbacks) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    // 1. Renderer with Software-WebGL Guard & ACES Filmic Color Pipeline
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.localClippingEnabled = true;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // 2. Scene & Mandatory Studio RoomEnvironment Reflection Map
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0f14);
    this.scene.fog = new THREE.FogExp2(0x0b0f14, 0.016);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmremGenerator.dispose();

    // 3. Camera & OrbitControls
    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 450);
    this.camera.position.set(5.8, 2.7, 6.2);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 42;
    this.controls.target.set(0, 0.85, 0);
    this.controls.addEventListener('start', () => {
      // Never fight manual user orbit drags
      this.camTransitionActive = false;
    });

    // 4. Warm/Cool 3-Point Studio + Sunlight Rig + Studio Softboxes
    this.hemiLight = new THREE.HemisphereLight(0xbcd4f0, 0x1e242c, 0.95);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff4e0, 2.15);
    this.keyLight.position.set(14, 22, 16);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 90;
    const d = 16;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.95);
    this.rimLight.position.set(-14, 9, -15);
    this.scene.add(this.rimLight);

    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const topSoftbox = new THREE.RectAreaLight(0xffffff, 2.2, 8, 3.2);
      topSoftbox.position.set(0, 5.4, 0.2);
      topSoftbox.lookAt(0, 0.8, 0);
      this.scene.add(topSoftbox);
      this.studioSoftboxes.push(topSoftbox);
    }

    // 5. Cutaway Clipping Plane + Procedural Rivian R1T + CARLA World
    this.clippingPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 10);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const materials = createVehicleMaterials(this.isSoftwareGl, maxAniso, this.clippingPlane);
    this.vehicle = buildRivianR1T(materials, this.isSoftwareGl);
    this.scene.add(this.vehicle.root);

    this.world = buildCarlaAndStudioWorld(maxAniso);
    this.scene.add(this.world.studioGroup);
    this.scene.add(this.world.carlaGroup);
    this.scene.add(this.world.lidarGroup);

    // Configure raycaster to hit dedicated layer 1
    this.raycaster.layers.set(1);

    // Apply initial mode & atmosphere
    this.applyModeAndAtmosphere(true);
    this.vehicle.setBodyColor(this.settings.bodyColorHex);
    this.vehicle.setBodyXray(this.settings.xrayAmount);

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.clock.start();
    this.tick();
  }

  public updateSettings(next: Partial<EngineSettings>) {
    const prevMode = this.settings.simMode;
    const prevTod = this.settings.timeOfDay;
    const prevPreset = this.settings.cameraPreset;
    const prevExplode = this.settings.explodeAmount;
    const prevColor = this.settings.bodyColorHex;
    const prevXray = this.settings.xrayAmount;
    const prevAudio = this.settings.audioEnabled;

    this.settings = { ...this.settings, ...next };

    if (prevMode !== this.settings.simMode) {
      this.applyModeAndAtmosphere(true);
    } else if (prevTod !== this.settings.timeOfDay) {
      this.applyModeAndAtmosphere(false);
    }

    if (prevPreset !== this.settings.cameraPreset) {
      this.triggerCameraPreset(this.settings.cameraPreset);
    }

    if (prevColor !== this.settings.bodyColorHex) {
      this.vehicle.setBodyColor(this.settings.bodyColorHex);
    }

    if (prevXray !== this.settings.xrayAmount) {
      this.vehicle.setBodyXray(this.settings.xrayAmount);
    }

    if (prevAudio !== this.settings.audioEnabled) {
      this.audio.setEnabled(this.settings.audioEnabled);
    }

    if (Math.abs(prevExplode - this.settings.explodeAmount) > 0.25) {
      this.audio.playMechanicalClick(this.settings.explodeAmount > prevExplode ? 520 : 340);
    }
  }

  public focusComponent(id: ComponentId) {
    if (this.settings.simMode === 'carla' && this.settings.cameraPreset === 'chase') {
      return;
    }
    const group = this.vehicle.partGroups[id];
    if (!group) return;
    group.getWorldPosition(this.desiredCamTarget);
    if (id === 'wheels_brakes') {
      this.desiredCamTarget.copy(this.vehicle.root.position).add(new THREE.Vector3(0.9, 0.5, 1.5));
    } else {
      this.desiredCamTarget.y = Math.max(0.45, this.desiredCamTarget.y + 0.65);
    }
    this.desiredCamPos.copy(this.desiredCamTarget).add(new THREE.Vector3(4.2, 1.9, 4.4));
    this.camTransitionActive = true;
    this.audio.playMechanicalClick(480);
  }

  public resetCamera() {
    this.triggerCameraPreset(this.settings.simMode === 'carla' ? 'chase' : 'orbit');
  }

  private applyModeAndAtmosphere(resetPosition: boolean) {
    const isCarla = this.settings.simMode === 'carla';
    this.world.studioGroup.visible = !isCarla;
    this.world.carlaGroup.visible = isCarla;
    this.studioSoftboxes.forEach((l) => (l.visible = !isCarla));

    if (resetPosition) {
      if (isCarla) {
        this.physics.resetToTrack(this.world.trackCurve);
        this.vehicle.root.position.copy(this.physics.position);
        this.vehicle.root.rotation.set(0, this.physics.heading, 0);
        this.triggerCameraPreset(this.settings.cameraPreset === 'orbit' ? 'chase' : this.settings.cameraPreset);
      } else {
        this.physics.resetToStudio();
        this.vehicle.root.position.set(0, 0, 0);
        this.vehicle.root.rotation.set(0, 0, 0);
        this.triggerCameraPreset('orbit');
      }
    }

    if (!isCarla) {
      // Crisp dark automotive studio lighting
      this.scene.background = new THREE.Color(0x0b0f14);
      this.scene.fog = new THREE.FogExp2(0x0b0f14, 0.018);
      this.keyLight.color.setHex(0xfff4e0);
      this.keyLight.intensity = 2.15;
      this.hemiLight.color.setHex(0xbcd4f0);
      this.hemiLight.groundColor.setHex(0x1b222c);
      this.hemiLight.intensity = 0.95;
      this.rimLight.intensity = 1.05;
    } else if (this.settings.timeOfDay === 'day') {
      // Clear daylight CARLA proving ground
      this.scene.background = new THREE.Color(0x88b4d8);
      this.scene.fog = new THREE.FogExp2(0x88b4d8, 0.0052);
      this.keyLight.color.setHex(0xfff7e6);
      this.keyLight.intensity = 2.35;
      this.hemiLight.color.setHex(0xdbeafe);
      this.hemiLight.groundColor.setHex(0x3a423c);
      this.hemiLight.intensity = 1.05;
      this.rimLight.intensity = 0.55;
    } else {
      // Golden dusk CARLA urban twilight
      this.scene.background = new THREE.Color(0x1a2232);
      this.scene.fog = new THREE.FogExp2(0x1a2232, 0.0068);
      this.keyLight.color.setHex(0xffa96b);
      this.keyLight.intensity = 1.85;
      this.hemiLight.color.setHex(0x64748b);
      this.hemiLight.groundColor.setHex(0x141923);
      this.hemiLight.intensity = 0.78;
      this.rimLight.intensity = 1.15;
    }
  }

  private triggerCameraPreset(preset: CameraPreset) {
    const ego = this.vehicle.root.position;
    const h = this.vehicle.root.rotation.y;
    const sinH = Math.sin(h);
    const cosH = Math.cos(h);

    const localToWorld = (lx: number, ly: number, lz: number, out: THREE.Vector3) => {
      out.set(ego.x + lx * cosH + lz * sinH, ego.y + ly, ego.z - lx * sinH + lz * cosH);
    };

    if (preset === 'orbit') {
      localToWorld(5.6, 2.65, 5.8, this.desiredCamPos);
      localToWorld(0, 0.85, 0, this.desiredCamTarget);
      this.camTransitionActive = true;
    } else if (preset === 'chassis') {
      localToWorld(5.2, 0.75, 1.4, this.desiredCamPos);
      localToWorld(0, 0.42, 0, this.desiredCamTarget);
      this.camTransitionActive = true;
    } else if (preset === 'lidar') {
      localToWorld(-0.5, 16.5, -10.5, this.desiredCamPos);
      localToWorld(0, 0.8, 3.5, this.desiredCamTarget);
      this.camTransitionActive = true;
    } else if (preset === 'cockpit') {
      localToWorld(0.42, 1.56, 0.25, this.desiredCamPos);
      localToWorld(0.42, 1.38, 6.0, this.desiredCamTarget);
      this.camTransitionActive = true;
    } else if (preset === 'chase') {
      localToWorld(-2.2, 3.2, -7.8, this.desiredCamPos);
      localToWorld(0, 1.0, 2.2, this.desiredCamTarget);
      this.camTransitionActive = true;
    }
  }

  private updateSectionCutawayPlane() {
    const slice = this.settings.cutawaySlice;
    if (slice <= 0.005) {
      // Move plane far outside vehicle so nothing is clipped
      this.clippingPlane.normal.set(0, 0, -1);
      this.clippingPlane.constant = 500;
      return;
    }

    // Plane slices cleanly from front bumper (+2.75) toward rear (-2.65) in vehicle local space
    const localZ = THREE.MathUtils.lerp(2.75, -2.65, slice);
    this._carQuat.setFromAxisAngle(this._yAxis, this.vehicle.root.rotation.y);
    this._worldPlaneNormal.set(0, 0, -1).applyQuaternion(this._carQuat).normalize();
    this._worldPlanePoint
      .set(0, 0, localZ)
      .applyQuaternion(this._carQuat)
      .add(this.vehicle.root.position);
    this.clippingPlane.setFromNormalAndCoplanarPoint(this._worldPlaneNormal, this._worldPlanePoint);
  }

  private updateVehicleAnimations(telemetry: SimTelemetry, dt: number, elapsed: number) {
    // 1. Auto Cutaway Sequence (Nyxera0x/cutaway smooth breathing disassembly loop)
    let activeExplode = this.settings.explodeAmount;
    if (this.settings.autoCutawayTour) {
      this.tourPhase += dt * 0.42;
      activeExplode = 0.5 - 0.5 * Math.cos(this.tourPhase);
      if (this.callbacks.onExplodeChange && Math.floor(elapsed * 15) !== Math.floor((elapsed - dt) * 15)) {
        this.callbacks.onExplodeChange(activeExplode);
      }
    }

    this.vehicle.applyExplode(activeExplode, this.settings.isolatedId, dt);
    this.vehicle.applyHighlight(this.settings.selectedId, this.hoveredId);

    // 2. Vehicle World Transform & Sprung Body Pitch/Roll
    this.vehicle.root.position.copy(this.physics.position);
    this.vehicle.root.rotation.y = this.physics.heading;
    this.vehicle.sprungGroup.rotation.x = this.physics.pitchRad;
    this.vehicle.sprungGroup.rotation.z = this.physics.rollRad;

    // Follow shadow light with vehicle in CARLA mode
    if (this.settings.simMode === 'carla') {
      this.keyLight.position.set(
        this.physics.position.x + 18,
        28,
        this.physics.position.z + 18,
      );
      this.keyLight.target.position.copy(this.physics.position);
    } else {
      this.keyLight.position.set(14, 22, 16);
      this.keyLight.target.position.set(0, 0, 0);
    }

    // 3. Wheels Spin, Front Steering Articulation, Suspension Strut Travel & Torque Vectors
    this.vehicle.torqueArrowsGroup.visible = this.settings.showVectors && this.settings.isolatedId === null;
    this.vehicle.energyPulseGroup.visible = this.settings.showVectors;

    const wheelSpinVisual =
      this.settings.simMode === 'carla'
        ? this.physics.wheelSpinRad
        : elapsed * 0.55; // Subtle showcase bench spin in studio

    this.vehicle.wheels.forEach((w, idx) => {
      w.spinGroup.rotation.x = wheelSpinVisual;
      if (w.isFront) {
        w.cornerGroup.rotation.y = this.physics.steeringRad;
      }

      // Vertical hub bump articulation
      const travelM = telemetry.suspensionTravelMm[idx] / 1000;
      w.cornerGroup.position.y = w.baseY + travelM * 0.65;
      w.strutPiston.scale.y = THREE.MathUtils.clamp(1 - travelM * 2.2, 0.65, 1.35);
      w.upperArm.rotation.z = w.side * travelM * 1.4;
      w.lowerArm.rotation.z = w.side * travelM * 1.4;

      // Torque Vector Arrow scaling & color (amber = drive, emerald = regen)
      const tq = telemetry.wheelTorques[idx];
      const absTq = Math.abs(tq);
      const showArrow = this.settings.showVectors && (absTq > 8 || this.settings.simMode === 'studio');
      w.torqueArrow.visible = showArrow;
      if (showArrow) {
        const displayTq = this.settings.simMode === 'studio' ? 140 + Math.sin(elapsed * 2 + idx) * 40 : tq;
        const len = THREE.MathUtils.clamp(Math.abs(displayTq) / 180, 0.22, 1.75);
        const isForward = displayTq >= 0;
        w.torqueMat.color.setHex(isForward ? 0xeab308 : 0x10b981);
        w.torqueArrow.position.x = w.cornerGroup.position.x + w.side * 0.28;
        w.torqueArrow.rotation.y = isForward ? 0 : Math.PI;
        w.torqueShaft.scale.set(1, 1, len);
        w.torqueShaft.position.z = len * 0.5;
        w.torqueHead.position.z = len + 0.08;
      }
    });

    // 4. Quad-Motor Rotors, Steering Wheel & Rack, Roof LiDAR Spinner
    const rotorDelta =
      this.settings.simMode === 'carla'
        ? (telemetry.motorRpm / 60) * 0.08 * dt * Math.PI * 2
        : dt * 3.8;
    for (const r of this.vehicle.motorRotors) {
      r.rotation.x += rotorDelta;
    }

    this.vehicle.steeringWheel.rotation.z = -this.physics.steeringRad * 3.8;
    this.vehicle.steeringRackBar.position.x = this.physics.steeringRad * 0.16;
    this.vehicle.lidarSpinner.rotation.y += dt * 7.5;

    // 5. High-Voltage 400V Energy Flow Pulses (Battery -> Motors on Accel, Motors -> Battery on Regen)
    const isRegen = telemetry.regenActive;
    const flowSpeed =
      this.settings.simMode === 'carla'
        ? (isRegen ? -1 : 1) * (0.28 + Math.min(1.6, Math.abs(telemetry.powerKw) / 160))
        : 0.45;
    this.vehicle.energyPulseMat.color.setHex(isRegen ? 0x10b981 : 0xffa726);
    this.vehicle.materials.hvCable.emissive.setHex(isRegen ? 0x10b981 : 0xf97316);
    this.vehicle.materials.hvCable.emissiveIntensity =
      0.2 + Math.min(0.95, Math.abs(telemetry.powerKw) / 280);

    for (const p of this.vehicle.energyPulses) {
      p.phase = (p.phase + flowSpeed * dt + 1) % 1;
      p.curve.getPointAt(p.phase, this._tmpVec);
      p.mesh.position.copy(this._tmpVec);
    }

    // 6. Live Inverter Thermal Glow & Friction Brake Rotor Heat
    const invHeat = THREE.MathUtils.clamp((telemetry.inverterTempC - 35) / 55, 0, 1);
    if (this.settings.selectedId !== 'inverters_bms' && this.hoveredId !== 'inverters_bms') {
      this.vehicle.materials.inverterBody.emissive.setRGB(invHeat * 0.65, invHeat * 0.18, 0);
      this.vehicle.materials.inverterBody.emissiveIntensity = invHeat * 0.9;
    }

    const brakeGlow = telemetry.brake * Math.min(1, telemetry.speedKmh / 35);
    this.vehicle.materials.brakeDisc.emissive.setRGB(brakeGlow * 0.85, brakeGlow * 0.22, 0);
    this.vehicle.materials.brakeDisc.emissiveIntensity = brakeGlow;
    this.vehicle.materials.taillightLed.emissiveIntensity = telemetry.brake > 0.08 ? 4.2 : 1.9;
  }

  private updateCamera(dt: number, speedKmh: number) {
    const isCarla = this.settings.simMode === 'carla';
    const preset = this.settings.cameraPreset;

    // Subtle speed FOV cue when driving in CARLA
    const targetFov = isCarla && (preset === 'chase' || preset === 'cockpit')
      ? 45 + Math.min(12, speedKmh * 0.14)
      : 45;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }

    if (isCarla && (preset === 'chase' || preset === 'cockpit' || preset === 'lidar')) {
      const ego = this.vehicle.root.position;
      const h = this.vehicle.root.rotation.y;
      const sinH = Math.sin(h);
      const cosH = Math.cos(h);

      if (preset === 'chase') {
        const lx = -1.6;
        const ly = 3.1;
        const lz = -7.6;
        this._chaseOffset.set(ego.x + lx * cosH + lz * sinH, ego.y + ly, ego.z - lx * sinH + lz * cosH);
        this._chaseTarget.set(ego.x + sinH * 2.4, ego.y + 1.1, ego.z + cosH * 2.4);
      } else if (preset === 'cockpit') {
        const lx = 0.42;
        const ly = 1.56;
        const lz = 0.18;
        this._chaseOffset.set(ego.x + lx * cosH + lz * sinH, ego.y + ly, ego.z - lx * sinH + lz * cosH);
        this._chaseTarget.set(ego.x + sinH * 9.0, ego.y + 1.35, ego.z + cosH * 9.0);
      } else {
        // LiDAR top-down bird's eye tracking camera
        this._chaseOffset.set(ego.x - sinH * 8, ego.y + 19.5, ego.z - cosH * 8);
        this._chaseTarget.set(ego.x + sinH * 4, ego.y + 0.6, ego.z + cosH * 4);
      }

      const followLambda = preset === 'cockpit' ? 18 : 6.5;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this._chaseOffset.x, followLambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this._chaseOffset.y, followLambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this._chaseOffset.z, followLambda, dt);

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this._chaseTarget.x, 10, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this._chaseTarget.y, 10, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this._chaseTarget.z, 10, dt);
      this.controls.update();
      return;
    }

    // Free Orbit mode with smooth preset transition (also tracks ego delta if driving in orbit!)
    if (isCarla) {
      const dx = this.vehicle.root.position.x - this._egoPos.x;
      const dz = this.vehicle.root.position.z - this._egoPos.z;
      this.camera.position.x += dx;
      this.camera.position.z += dz;
      this.controls.target.x += dx;
      this.controls.target.z += dz;
    }

    if (this.camTransitionActive) {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.desiredCamPos.x, 6.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.desiredCamPos.y, 6.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.desiredCamPos.z, 6.5, dt);

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.desiredCamTarget.x, 7.5, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.desiredCamTarget.y, 7.5, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.desiredCamTarget.z, 7.5, dt);

      if (
        this.camera.position.distanceToSquared(this.desiredCamPos) < 0.004 &&
        this.controls.target.distanceToSquared(this.desiredCamTarget) < 0.004
      ) {
        this.camTransitionActive = false;
      }
    }

    this.controls.update();
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.06);
    const elapsed = this.clock.getElapsedTime();
    const isCarla = this.settings.simMode === 'carla';

    this._egoPos.copy(this.vehicle.root.position);

    // 1. Step CARLA NPC Traffic
    if (isCarla) {
      this.world.updateNpcs(dt);
    }

    // 2. Step LiDAR Sensor & Object Detections
    const lidarOffsetY = 2.1 + this.vehicle.partGroups.adas_lidar.position.y;
    const perception = this.world.updateLidarAndDetections(
      this.physics.position,
      this.physics.heading,
      lidarOffsetY,
      this.settings.showLidar,
      isCarla,
      elapsed,
    );

    // 3. Step Rivian Quad-Motor Physics & CARLA Autopilot
    const telemetry = this.physics.step(
      dt,
      isCarla,
      this.settings.driveMode,
      this.keys,
      this.world.trackCurve,
      this.world.trackLength,
      this.world.obstacles,
      this.world.getRoadBumpHeight,
      perception.detectedCount,
      perception.nearestObstacleM,
    );

    // 4. Update Cutaway, Exploded View, Wheels, Energy Flow, Thermal Glow
    this.updateVehicleAnimations(telemetry, dt, elapsed);
    this.updateSectionCutawayPlane();
    this.updateCamera(dt, telemetry.speedKmh);
    this.audio.updateDrivetrain(telemetry.speedKmh, telemetry.powerKw);

    // 5. Render Scene
    this.renderer.render(this.scene, this.camera);

    // 6. Throttled Telemetry Dispatch to React (~12 Hz)
    const now = performance.now();
    if (now - this.lastTelemetryMs > 80) {
      this.lastTelemetryMs = now;
      this.callbacks.onTelemetry(telemetry);
    }

    // 7. Software WebGL Fence Pacing vs Native GPU rAF
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private pickComponentAt(clientX: number, clientY: number): ComponentId | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.vehicle.selectableMeshes, false);

    for (const hit of hits) {
      // Skip invisible groups or clipped geometry
      let visible = true;
      let curr: THREE.Object3D | null = hit.object;
      while (curr) {
        if (!curr.visible) {
          visible = false;
          break;
        }
        curr = curr.parent;
      }
      if (!visible) continue;

      const id = hit.object.userData.componentId as ComponentId | undefined;
      if (id) {
        // When body is strongly X-Ray transparent, allow clicking right through body_shell to inspect internals!
        if (id === 'body_shell' && this.settings.xrayAmount > 0.55 && hits.length > 1) {
          continue;
        }
        return id;
      }
    }
    return null;
  }

  private onPointerMove = (e: PointerEvent) => {
    const now = performance.now();
    if (now - this.lastRaycastMs < 55) return; // Throttled hover raycast
    this.lastRaycastMs = now;

    const hitId = this.pickComponentAt(e.clientX, e.clientY);
    if (hitId !== this.hoveredId) {
      this.hoveredId = hitId;
      this.renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      this.callbacks.onHoverComponent(hitId);
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private onPointerUp = (e: PointerEvent) => {
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moved > 6) return; // Ignore orbit drags

    const hitId = this.pickComponentAt(e.clientX, e.clientY);
    this.callbacks.onSelectComponent(hitId);
    if (hitId) {
      this.audio.playMechanicalClick(500);
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = true;
        break;
      case 'Space':
        this.keys.brake = true;
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = false;
        break;
      case 'Space':
        this.keys.brake = false;
        break;
    }
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private bindEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);

    this.controls.dispose();
    this.vehicle.dispose();
    this.world.dispose();
    this.audio.dispose();
    this.envRT.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
