import * as THREE from 'three';
import { createRoadAsphaltTexture, createStudioFloorTexture } from './materials';

export interface CarlaObstacle {
  id: string;
  kind: 'vehicle' | 'cone' | 'building';
  position: THREE.Vector3;
  radius: number;
  size: THREE.Vector3;
  heading: number;
  mesh?: THREE.Object3D;
  bboxMesh?: THREE.LineSegments;
}

export interface NpcVehicle {
  group: THREE.Group;
  obstacle: CarlaObstacle;
  trackT: number; // 0..1 normalized position along track curve
  speedT: number; // normalized t/sec
  laneOffset: number; // lateral offset from center
  wheelMeshes: THREE.Object3D[];
}

export interface CarlaWorldRig {
  studioGroup: THREE.Group;
  carlaGroup: THREE.Group;
  trackCurve: THREE.CatmullRomCurve3;
  trackLength: number;
  npcs: NpcVehicle[];
  obstacles: CarlaObstacle[];
  lidarPoints: THREE.Points;
  lidarRays: THREE.LineSegments;
  lidarGroup: THREE.Group;
  bumpLocations: THREE.Vector3[];
  getRoadBumpHeight: (x: number, z: number) => number;
  updateNpcs: (dt: number) => void;
  updateLidarAndDetections: (
    egoPos: THREE.Vector3,
    egoHeading: number,
    lidarOriginY: number,
    showLidar: boolean,
    isCarlaMode: boolean,
    elapsed: number,
  ) => { detectedCount: number; nearestObstacleM: number | null };
  dispose: () => void;
}

function buildRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  halfWidth: number,
  yOffset: number,
  uvRepeatLen = 8,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const totalLen = curve.getLength();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t % 1, pt);
    curve.getTangentAt(t % 1, tangent).normalize();
    right.crossVectors(tangent, up).normalize();

    const lx = pt.x - right.x * halfWidth;
    const lz = pt.z - right.z * halfWidth;
    const rx = pt.x + right.x * halfWidth;
    const rz = pt.z + right.z * halfWidth;

    positions.push(lx, yOffset, lz, rx, yOffset, rz);
    normals.push(0, 1, 0, 0, 1, 0);

    const v = (t * totalLen) / uvRepeatLen;
    uvs.push(0, v, 1, v);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1);
      indices.push(base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function buildNpcCar(colorHex: number): { group: THREE.Group; wheels: THREE.Object3D[] } {
  const group = new THREE.Group();
  const paintMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    metalness: 0.45,
    roughness: 0.3,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x161b22,
    metalness: 0.2,
    roughness: 0.7,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.5,
    roughness: 0.15,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff7ed,
    emissiveIntensity: 1.5,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xef4444,
    emissiveIntensity: 1.4,
  });

  // Lower body
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.58, 4.3), paintMat);
  hull.position.y = 0.58;
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // Cabin greenhouse
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.52, 2.05), glassMat);
  cabin.position.set(0, 1.08, -0.1);
  cabin.castShadow = true;
  group.add(cabin);

  // Roof cap
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 1.85), paintMat);
  roof.position.set(0, 1.35, -0.1);
  group.add(roof);

  // Headlights & Taillights
  const frontLights = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.1, 0.08), headMat);
  frontLights.position.set(0, 0.66, 2.15);
  group.add(frontLights);

  const rearLights = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.1, 0.08), tailMat);
  rearLights.position.set(0, 0.68, -2.15);
  group.add(rearLights);

  // 4 Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheels: THREE.Object3D[] = [];
  const coords: [number, number][] = [
    [0.86, 1.32],
    [-0.86, 1.32],
    [0.86, -1.32],
    [-0.86, -1.32],
  ];
  for (const [wx, wz] of coords) {
    const w = new THREE.Mesh(wheelGeo, darkMat);
    w.position.set(wx, 0.34, wz);
    w.castShadow = true;
    group.add(w);
    wheels.push(w);
  }

  return { group, wheels };
}

function createDetectionBbox(w: number, h: number, l: number): THREE.LineSegments {
  const boxGeo = new THREE.BoxGeometry(w, h, l);
  const edges = new THREE.EdgesGeometry(boxGeo);
  boxGeo.dispose();
  const mat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
  });
  const line = new THREE.LineSegments(edges, mat);
  line.position.y = h / 2 + 0.05;
  line.visible = false;
  return line;
}

export function buildCarlaAndStudioWorld(maxAnisotropy: number): CarlaWorldRig {
  const disposableTextures: THREE.Texture[] = [];

  // =========================================================================
  // A. STUDIO INSPECTION BAY
  // =========================================================================
  const studioGroup = new THREE.Group();
  studioGroup.name = 'StudioInspectionBay';

  const studioFloorTex = createStudioFloorTexture(maxAnisotropy);
  studioFloorTex.repeat.set(16, 16);
  disposableTextures.push(studioFloorTex);

  const studioFloorMat = new THREE.MeshStandardMaterial({
    map: studioFloorTex,
    roughness: 0.72,
    metalness: 0.18,
  });
  const studioFloor = new THREE.Mesh(new THREE.CircleGeometry(46, 64), studioFloorMat);
  studioFloor.rotation.x = -Math.PI / 2;
  studioFloor.position.y = 0;
  studioFloor.receiveShadow = true;
  studioGroup.add(studioFloor);

  // Subtle calibrated turntable perimeter ring (no z-fighting, offset +0.01)
  const turntableRing = new THREE.Mesh(
    new THREE.RingGeometry(3.85, 3.92, 64),
    new THREE.MeshBasicMaterial({
      color: 0xeab308,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    }),
  );
  turntableRing.rotation.x = -Math.PI / 2;
  turntableRing.position.y = 0.008;
  studioGroup.add(turntableRing);

  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(2.9, 2.93, 64),
    new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
    }),
  );
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.006;
  studioGroup.add(innerRing);

  // =========================================================================
  // B. CARLA URBAN PROVING GROUND ("Town-01 Circuit")
  // =========================================================================
  const carlaGroup = new THREE.Group();
  carlaGroup.name = 'CarlaUrbanTrack';
  carlaGroup.visible = false;

  // Wide ground terrain extending into horizon fog (no boxed-in void)
  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0x2a332e,
    roughness: 0.94,
    metalness: 0.02,
  });
  const terrain = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), terrainMat);
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.y = -0.02;
  terrain.receiveShadow = true;
  carlaGroup.add(terrain);

  // Closed-loop CARLA Urban Circuit Waypoints (smooth rounded track with chicane)
  const trackWaypoints = [
    new THREE.Vector3(0, 0, -45),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 48),
    new THREE.Vector3(18, 0, 74),
    new THREE.Vector3(54, 0, 76),
    new THREE.Vector3(80, 0, 52),
    new THREE.Vector3(82, 0, 8),
    new THREE.Vector3(68, 0, -24),
    new THREE.Vector3(82, 0, -56),
    new THREE.Vector3(56, 0, -82),
    new THREE.Vector3(18, 0, -76),
  ];
  const trackCurve = new THREE.CatmullRomCurve3(trackWaypoints, true, 'catmullrom', 0.5);
  const trackLength = trackCurve.getLength();

  // Concrete sidewalk / curb shoulder ribbon
  const curbGeo = buildRibbonGeometry(trackCurve, 220, 7.6, 0.005, 6);
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x525a66,
    roughness: 0.86,
    metalness: 0.05,
  });
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.receiveShadow = true;
  carlaGroup.add(curbMesh);

  // Main multi-lane asphalt surface (+0.02 above terrain)
  const asphaltTex = createRoadAsphaltTexture(maxAnisotropy);
  disposableTextures.push(asphaltTex);
  const roadGeo = buildRibbonGeometry(trackCurve, 220, 6.2, 0.025, 10);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.82,
    metalness: 0.08,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  carlaGroup.add(roadMesh);

  // Yellow center divider line (+0.035)
  const centerLineGeo = buildRibbonGeometry(trackCurve, 220, 0.14, 0.038, 12);
  const centerLineMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.65,
  });
  carlaGroup.add(new THREE.Mesh(centerLineGeo, centerLineMat));

  // White edge lane lines via InstancedMesh dashes along outer borders
  const dashCount = 140;
  const dashGeo = new THREE.BoxGeometry(0.16, 0.015, 2.2);
  const dashMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 });
  const dashInst = new THREE.InstancedMesh(dashGeo, dashMat, dashCount * 2);
  const dummy = new THREE.Object3D();
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < dashCount; i++) {
    const t = i / dashCount;
    trackCurve.getPointAt(t, pt);
    trackCurve.getTangentAt(t, tan).normalize();
    right.crossVectors(tan, up).normalize();
    const yaw = Math.atan2(tan.x, tan.z);

    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
      const s = sideIdx === 0 ? -1 : 1;
      dummy.position.set(pt.x + right.x * s * 5.65, 0.036, pt.z + right.z * s * 5.65);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      dashInst.setMatrixAt(i * 2 + sideIdx, dummy.matrix);
    }
  }
  dashInst.instanceMatrix.needsUpdate = true;
  dashInst.computeBoundingSphere();
  carlaGroup.add(dashInst);

  // 2 Physical Speed Bump Test Strips (to visually test Rivian air suspension travel!)
  const bumpLocations: THREE.Vector3[] = [];
  const bumpTs = [0.11, 0.62];
  const bumpMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.55,
  });
  for (const bt of bumpTs) {
    const bPt = trackCurve.getPointAt(bt);
    const bTan = trackCurve.getTangentAt(bt).normalize();
    const bYaw = Math.atan2(bTan.x, bTan.z);
    bumpLocations.push(bPt.clone());

    const bumpMesh = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.09, 1.35), bumpMat);
    bumpMesh.position.set(bPt.x, 0.045, bPt.z);
    bumpMesh.rotation.y = bYaw;
    bumpMesh.receiveShadow = true;
    carlaGroup.add(bumpMesh);
  }

  // Obstacles registry for CARLA LiDAR + Radar detection
  const obstacles: CarlaObstacle[] = [];

  // Urban CARLA Proving Ground Buildings (composite architectural blocks)
  const buildingSpecs: { x: number; z: number; w: number; h: number; d: number; color: number }[] = [
    { x: -24, z: -18, w: 16, h: 14, d: 20, color: 0x3b4452 },
    { x: -26, z: 22, w: 18, h: 22, d: 18, color: 0x475569 },
    { x: -20, z: 62, w: 14, h: 12, d: 16, color: 0x334155 },
    { x: 38, z: 102, w: 22, h: 18, d: 14, color: 0x424d5c },
    { x: 106, z: 32, w: 16, h: 24, d: 22, color: 0x3b4452 },
    { x: 108, z: -32, w: 18, h: 16, d: 24, color: 0x475569 },
    { x: 38, z: -108, w: 24, h: 15, d: 16, color: 0x364152 },
    // Inner courtyard proving ground control tower & testing lab
    { x: 38, z: 18, w: 20, h: 13, d: 18, color: 0x414d5e },
    { x: 36, z: -26, w: 16, h: 20, d: 16, color: 0x334155 },
  ];

  const roofAccentMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.6,
    metalness: 0.4,
  });
  const windowBandMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    emissive: 0x1e293b,
    emissiveIntensity: 0.45,
    roughness: 0.18,
    metalness: 0.72,
  });

  for (let i = 0; i < buildingSpecs.length; i++) {
    const b = buildingSpecs[i];
    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, 0, b.z);

    const wallMat = new THREE.MeshStandardMaterial({
      color: b.color,
      roughness: 0.8,
      metalness: 0.12,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), wallMat);
    base.position.y = b.h / 2;
    base.castShadow = true;
    base.receiveShadow = true;
    bGroup.add(base);

    // Rooftop mechanical parapet
    const parapet = new THREE.Mesh(
      new THREE.BoxGeometry(b.w * 0.72, 1.4, b.d * 0.72),
      roofAccentMat,
    );
    parapet.position.y = b.h + 0.7;
    bGroup.add(parapet);

    // Architectural glass facade horizontal bands
    const floors = Math.max(2, Math.floor(b.h / 4));
    for (let f = 1; f < floors; f++) {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(b.w + 0.14, 1.15, b.d + 0.14),
        windowBandMat,
      );
      band.position.y = f * 3.8;
      bGroup.add(band);
    }

    carlaGroup.add(bGroup);
    obstacles.push({
      id: `bldg_${i}`,
      kind: 'building',
      position: new THREE.Vector3(b.x, 0, b.z),
      radius: Math.max(b.w, b.d) * 0.55,
      size: new THREE.Vector3(b.w, b.h, b.d),
      heading: 0,
    });
  }

  // Streetlamps along outer road edge
  const lampCount = 28;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 });
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfde68a,
    emissiveIntensity: 1.6,
  });
  for (let i = 0; i < lampCount; i++) {
    const t = i / lampCount;
    trackCurve.getPointAt(t, pt);
    trackCurve.getTangentAt(t, tan).normalize();
    right.crossVectors(tan, up).normalize();
    const s = i % 2 === 0 ? 1 : -1;

    const lamp = new THREE.Group();
    lamp.position.set(pt.x + right.x * s * 8.4, 0, pt.z + right.z * s * 8.4);
    lamp.rotation.y = Math.atan2(-right.x * s, -right.z * s);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 6.2, 8), poleMat);
    pole.position.y = 3.1;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.8), poleMat);
    arm.position.set(0, 6.1, 0.85);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.46), lampBulbMat);
    bulb.position.set(0, 6.02, 1.65);

    lamp.add(pole, arm, bulb);
    carlaGroup.add(lamp);
  }

  // Composite Instanced Street Trees (trunks + multi-tier foliage with scale & tint variance)
  const treeCoords: [number, number][] = [];
  for (let i = 0; i < 42; i++) {
    const t = (i + 0.35) / 42;
    trackCurve.getPointAt(t % 1, pt);
    trackCurve.getTangentAt(t % 1, tan).normalize();
    right.crossVectors(tan, up).normalize();
    const s = i % 2 === 0 ? 1 : -1;
    const dist = 12.2 + (i % 3) * 3.2;
    const tx = pt.x + right.x * s * dist;
    const tz = pt.z + right.z * s * dist;
    // Skip if too close to any building
    const nearBldg = buildingSpecs.some(
      (b) => Math.abs(tx - b.x) < b.w * 0.65 && Math.abs(tz - b.z) < b.d * 0.65,
    );
    if (!nearBldg) {
      treeCoords.push([tx, tz]);
    }
  }

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.4, 8);
  trunkGeo.translate(0, 1.2, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3b2f, roughness: 0.92 });
  const crownGeo = new THREE.DodecahedronGeometry(1.75, 1);
  crownGeo.translate(0, 3.6, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCoords.length);
  const tmpColor = new THREE.Color();

  treeCoords.forEach(([tx, tz], i) => {
    const sc = 0.85 + ((i * 37) % 30) / 100; // ±15% natural scale variation
    dummy.position.set(tx, 0, tz);
    dummy.rotation.set(0, i * 1.1, 0);
    dummy.scale.set(sc, sc * (0.95 + (i % 4) * 0.08), sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    crownInst.setMatrixAt(i, dummy.matrix);

    tmpColor.setHSL(0.32 + ((i % 5) - 2) * 0.015, 0.34, 0.24 + (i % 3) * 0.04);
    crownInst.setColorAt(i, tmpColor);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  carlaGroup.add(trunkInst, crownInst);

  // Orange Traffic Cones along a proving-ground slalom shoulder (detectable by LiDAR!)
  const coneGeo = new THREE.ConeGeometry(0.22, 0.68, 10);
  coneGeo.translate(0, 0.34, 0);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55 });
  for (let i = 0; i < 8; i++) {
    const t = 0.16 + i * 0.014;
    trackCurve.getPointAt(t, pt);
    trackCurve.getTangentAt(t, tan).normalize();
    right.crossVectors(tan, up).normalize();
    const cx = pt.x - right.x * 5.2;
    const cz = pt.z - right.z * 5.2;

    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(cx, 0.025, cz);
    carlaGroup.add(cone);

    const bbox = createDetectionBbox(0.65, 0.78, 0.65);
    cone.add(bbox);

    obstacles.push({
      id: `cone_${i}`,
      kind: 'cone',
      position: new THREE.Vector3(cx, 0.025, cz),
      radius: 0.45,
      size: new THREE.Vector3(0.65, 0.78, 0.65),
      heading: 0,
      mesh: cone,
      bboxMesh: bbox,
    });
  }

  // 4 Autonomous NPC Traffic Vehicles cruising the CARLA circuit
  const npcConfigs = [
    { color: 0xd1d5db, startT: 0.24, speedMps: 10.5, laneOffset: 2.8 }, // same lane ahead
    { color: 0x3b82f6, startT: 0.54, speedMps: 11.2, laneOffset: 2.8 }, // same lane further
    { color: 0xb91c1c, startT: 0.72, speedMps: -11.5, laneOffset: -2.8 }, // oncoming lane
    { color: 0x64748b, startT: 0.38, speedMps: -10.8, laneOffset: -2.8 }, // oncoming lane
  ];

  const npcs: NpcVehicle[] = npcConfigs.map((cfg, idx) => {
    const { group, wheels } = buildNpcCar(cfg.color);
    const bbox = createDetectionBbox(2.15, 1.65, 4.65);
    group.add(bbox);
    carlaGroup.add(group);

    const obs: CarlaObstacle = {
      id: `npc_${idx}`,
      kind: 'vehicle',
      position: new THREE.Vector3(),
      radius: 2.35,
      size: new THREE.Vector3(2.15, 1.65, 4.65),
      heading: 0,
      mesh: group,
      bboxMesh: bbox,
    };
    obstacles.push(obs);

    return {
      group,
      obstacle: obs,
      trackT: cfg.startT,
      speedT: cfg.speedMps / trackLength,
      laneOffset: cfg.laneOffset,
      wheelMeshes: wheels,
    };
  });

  // =========================================================================
  // C. CARLA 64-CHANNEL LIDAR POINT CLOUD & LASER SCAN RAYS
  // =========================================================================
  const lidarGroup = new THREE.Group();
  lidarGroup.name = 'CarlaLidarPerception';

  const AZIMUTH_RAYS = 72;
  const RINGS = 4; // 4 elevation channels rendered simultaneously
  const TOTAL_POINTS = AZIMUTH_RAYS * RINGS;

  const pointPositions = new Float32Array(TOTAL_POINTS * 3);
  const pointColors = new Float32Array(TOTAL_POINTS * 3);
  const pointGeo = new THREE.BufferGeometry();
  pointGeo.setAttribute('position', new THREE.BufferAttribute(pointPositions, 3));
  pointGeo.setAttribute('color', new THREE.BufferAttribute(pointColors, 3));

  const pointMat = new THREE.PointsMaterial({
    size: 0.24,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    sizeAttenuation: true,
  });
  const lidarPoints = new THREE.Points(pointGeo, pointMat);
  lidarPoints.frustumCulled = false;
  lidarGroup.add(lidarPoints);

  // Sweep laser beam lines (subset of azimuth beams from LiDAR turret to hit point)
  const BEAM_COUNT = 24;
  const beamPositions = new Float32Array(BEAM_COUNT * 2 * 3);
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.BufferAttribute(beamPositions, 3));
  const beamMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.28,
  });
  const lidarRays = new THREE.LineSegments(beamGeo, beamMat);
  lidarRays.frustumCulled = false;
  lidarGroup.add(lidarRays);

  // =========================================================================
  // RUNTIME UPDATERS (Zero GC allocation inside animation loop!)
  // =========================================================================
  const _npcPt = new THREE.Vector3();
  const _npcTan = new THREE.Vector3();
  const _npcRight = new THREE.Vector3();

  const updateNpcs = (dt: number) => {
    for (const npc of npcs) {
      npc.trackT = (npc.trackT + npc.speedT * dt + 1) % 1;
      trackCurve.getPointAt(npc.trackT, _npcPt);
      trackCurve.getTangentAt(npc.trackT, _npcTan).normalize();
      _npcRight.crossVectors(_npcTan, up).normalize();

      const x = _npcPt.x + _npcRight.x * npc.laneOffset;
      const z = _npcPt.z + _npcRight.z * npc.laneOffset;
      const dirSign = npc.speedT >= 0 ? 1 : -1;
      const heading = Math.atan2(_npcTan.x * dirSign, _npcTan.z * dirSign);

      npc.group.position.set(x, 0.025, z);
      npc.group.rotation.y = heading;

      npc.obstacle.position.set(x, 0.025, z);
      npc.obstacle.heading = heading;

      const wheelSpin = (Math.abs(npc.speedT) * trackLength * dt) / 0.34;
      for (const wm of npc.wheelMeshes) {
        wm.rotation.x += wheelSpin;
      }
    }
  };

  // Initialize NPC positions immediately
  updateNpcs(0);

  const getRoadBumpHeight = (x: number, z: number): number => {
    let h = 0;
    for (const bp of bumpLocations) {
      const dx = x - bp.x;
      const dz = z - bp.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < 18) {
        const dist = Math.sqrt(dSq);
        if (dist < 1.2) {
          h = Math.max(h, Math.cos((dist / 1.2) * (Math.PI / 2)) * 0.085);
        }
      }
    }
    return h;
  };

  const ringDistances = [7.5, 14.0, 22.0, 32.0];

  const updateLidarAndDetections = (
    egoPos: THREE.Vector3,
    egoHeading: number,
    lidarOriginY: number,
    showLidar: boolean,
    isCarlaMode: boolean,
    elapsed: number,
  ) => {
    lidarGroup.visible = showLidar;

    let detectedCount = 0;
    let nearestObstacleM: number | null = null;

    // 1. Update CARLA 3D Detection Bounding Boxes around NPCs & Cones
    if (isCarlaMode) {
      for (const obs of obstacles) {
        if (!obs.bboxMesh) continue;
        const dx = obs.position.x - egoPos.x;
        const dz = obs.position.z - egoPos.z;
        const dist = Math.hypot(dx, dz);
        const inRange = dist < 44;

        obs.bboxMesh.visible = showLidar && inRange;
        if (inRange) {
          detectedCount++;
          if (nearestObstacleM === null || dist < nearestObstacleM) {
            nearestObstacleM = dist;
          }
          const mat = obs.bboxMesh.material as THREE.LineBasicMaterial;
          // Amber highlight for close obstacle, cyan for tracked obstacle
          mat.color.setHex(dist < 16 ? 0xf59e0b : 0x38bdf8);
        }
      }
    }

    if (!showLidar) {
      return { detectedCount, nearestObstacleM };
    }

    // 2. Compute Analytical 360° LiDAR Point Cloud Hits (Road + Obstacles)
    const pAttr = pointGeo.attributes.position as THREE.BufferAttribute;
    const cAttr = pointGeo.attributes.color as THREE.BufferAttribute;
    const bAttr = beamGeo.attributes.position as THREE.BufferAttribute;

    const sweepAngle = elapsed * 4.5;
    const originX = egoPos.x;
    const originY = egoPos.y + lidarOriginY;
    const originZ = egoPos.z;

    let ptIdx = 0;
    let beamIdx = 0;

    for (let r = 0; r < RINGS; r++) {
      const baseRange = isCarlaMode ? ringDistances[r] : 3.2 + r * 1.45;
      for (let a = 0; a < AZIMUTH_RAYS; a++) {
        const angle = (a / AZIMUTH_RAYS) * Math.PI * 2 + sweepAngle * 0.25 + egoHeading;
        const dirX = Math.sin(angle);
        const dirZ = Math.cos(angle);

        let hitDist = baseRange;
        let hitY = 0.08 + r * 0.02;
        let isObjectHit = false;

        // Check analytical ray-circle hit against nearby CARLA obstacles
        if (isCarlaMode) {
          for (let oi = 0; oi < obstacles.length; oi++) {
            const obs = obstacles[oi];
            const ocX = obs.position.x - originX;
            const ocZ = obs.position.z - originZ;
            const proj = ocX * dirX + ocZ * dirZ;
            if (proj > 2.5 && proj < hitDist) {
              const perpSq = ocX * ocX + ocZ * ocZ - proj * proj;
              const rad = obs.radius;
              if (perpSq < rad * rad) {
                const tHit = proj - Math.sqrt(rad * rad - perpSq);
                if (tHit > 2.0 && tHit < hitDist) {
                  hitDist = tHit;
                  hitY = Math.min(obs.size.y, 0.45 + r * 0.42);
                  isObjectHit = true;
                }
              }
            }
          }
        }

        const hx = originX + dirX * hitDist;
        const hz = originZ + dirZ * hitDist;

        pAttr.setXYZ(ptIdx, hx, hitY, hz);
        if (isObjectHit) {
          // Bright amber/orange for detected vehicle/obstacle returns
          cAttr.setXYZ(ptIdx, 0.98, 0.68, 0.14);
        } else {
          // Crisp CARLA cyan-teal gradient by distance
          const fade = 1 - r * 0.16;
          cAttr.setXYZ(ptIdx, 0.18 * fade, 0.78 * fade, 0.96 * fade);
        }
        ptIdx++;

        // Draw sweeping laser beams on ring 1
        if (r === 1 && a % 3 === 0 && beamIdx < BEAM_COUNT) {
          bAttr.setXYZ(beamIdx * 2, originX, originY, originZ);
          bAttr.setXYZ(beamIdx * 2 + 1, hx, hitY, hz);
          beamIdx++;
        }
      }
    }

    pAttr.needsUpdate = true;
    cAttr.needsUpdate = true;
    bAttr.needsUpdate = true;

    return { detectedCount, nearestObstacleM };
  };

  const dispose = () => {
    [studioGroup, carlaGroup, lidarGroup].forEach((grp) => {
      grp.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.LineSegments).isLineSegments || (obj as THREE.Points).isPoints) {
          const renderable = obj as THREE.Mesh;
          renderable.geometry?.dispose();
          if (Array.isArray(renderable.material)) {
            renderable.material.forEach((m) => m.dispose());
          } else {
            renderable.material?.dispose();
          }
        }
      });
    });
    disposableTextures.forEach((t) => t.dispose());
  };

  return {
    studioGroup,
    carlaGroup,
    trackCurve,
    trackLength,
    npcs,
    obstacles,
    lidarPoints,
    lidarRays,
    lidarGroup,
    bumpLocations,
    getRoadBumpHeight,
    updateNpcs,
    updateLidarAndDetections,
    dispose,
  };
}
