import * as THREE from 'three';
import { COMPONENT_BY_ID, ComponentId } from '../data/evComponents';
import { VehicleMaterialPack, createRadialShadowTexture } from './materials';

export interface WheelAssembly {
  side: 1 | -1; // +1 = Left (+X), -1 = Right (-X)
  isFront: boolean;
  cornerGroup: THREE.Group; // Steers (front) + translates radially on explode + moves Y on suspension
  spinGroup: THREE.Group; // Rotates around X as wheel rolls
  caliperGroup: THREE.Group; // Stays upright with knuckle
  strutPiston: THREE.Mesh;
  upperArm: THREE.Group;
  lowerArm: THREE.Group;
  baseX: number;
  baseY: number;
  baseZ: number;
  torqueArrow: THREE.Group;
  torqueShaft: THREE.Mesh;
  torqueHead: THREE.Mesh;
  torqueMat: THREE.MeshBasicMaterial;
}

export interface EnergyPulse {
  mesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  phase: number;
}

export interface RivianVehicleRig {
  root: THREE.Group;
  sprungGroup: THREE.Group; // Pitches & rolls with suspension dynamics
  partGroups: Record<ComponentId, THREE.Group>;
  partBasePositions: Record<ComponentId, THREE.Vector3>;
  selectableMeshes: THREE.Object3D[];
  wheels: WheelAssembly[]; // [FL, FR, RL, RR]
  motorRotors: THREE.Object3D[];
  steeringWheel: THREE.Object3D;
  steeringRackBar: THREE.Object3D;
  lidarSpinner: THREE.Object3D;
  energyPulses: EnergyPulse[];
  energyPulseMat: THREE.MeshBasicMaterial;
  energyPulseGroup: THREE.Group;
  torqueArrowsGroup: THREE.Group;
  materials: VehicleMaterialPack;
  contactShadow: THREE.Mesh;
  setBodyColor: (hex: number) => void;
  setBodyXray: (xrayAmount: number) => void; // 0 = solid, 1 = transparent xray
  applyExplode: (amount: number, isolatedId: ComponentId | null, dt: number) => void;
  applyHighlight: (selectedId: ComponentId | null, hoveredId: ComponentId | null) => void;
  dispose: () => void;
}

function tagGroup(group: THREE.Object3D, id: ComponentId, selectableOut: THREE.Object3D[]) {
  group.traverse((obj) => {
    obj.userData.componentId = id;
    if ((obj as THREE.Mesh).isMesh) {
      obj.layers.enable(1); // Dedicated fast raycast layer
      obj.castShadow = true;
      obj.receiveShadow = true;
      selectableOut.push(obj);
    }
  });
}

function createExtrudedSideProfile(
  points: [number, number][],
  depth: number,
  bevelSize = 0.04,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 12,
  });
  // Center extrusion along Z, then rotate so profile lives in Y-Z plane and extrudes along X
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function buildRivianR1T(
  materials: VehicleMaterialPack,
  isSoftwareGl: boolean,
): RivianVehicleRig {
  const root = new THREE.Group();
  root.name = 'RivianR1T_Root';

  const sprungGroup = new THREE.Group();
  sprungGroup.name = 'SprungChassis';
  root.add(sprungGroup);

  const selectableMeshes: THREE.Object3D[] = [];
  const motorRotors: THREE.Object3D[] = [];
  const wheels: WheelAssembly[] = [];
  const energyPulses: EnergyPulse[] = [];

  const partGroups = {} as Record<ComponentId, THREE.Group>;
  const partBasePositions = {} as Record<ComponentId, THREE.Vector3>;

  const makePartGroup = (id: ComponentId, parent: THREE.Object3D = sprungGroup) => {
    const g = new THREE.Group();
    g.name = `Part_${id}`;
    parent.add(g);
    partGroups[id] = g;
    partBasePositions[id] = new THREE.Vector3(0, 0, 0);
    return g;
  };

  // Vehicle dimensional constants (meters)
  const wheelRadius = 0.415;
  const frontAxleZ = 1.66;
  const rearAxleZ = -1.66;
  const trackHalf = 0.87;

  // =========================================================================
  // 1. CHASSIS FRAME (Skateboard ladder rails + cast subframes)
  // =========================================================================
  const chassisGroup = makePartGroup('chassis_frame');
  {
    const railGeo = new THREE.BoxGeometry(0.11, 0.14, 4.68);
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, materials.chassisSteel);
      rail.position.set(s * 0.62, 0.36, 0);
      chassisGroup.add(rail);

      // Side extruded aluminum crash sill protecting the battery pack
      const sill = new THREE.Mesh(
        new THREE.BoxGeometry(0.13, 0.17, 2.55),
        materials.castAluminum,
      );
      sill.position.set(s * 0.78, 0.35, 0.02);
      chassisGroup.add(sill);
    }

    // Front & rear die-cast aluminum subframes
    const subframeGeo = new THREE.BoxGeometry(1.18, 0.16, 0.78);
    const frontSub = new THREE.Mesh(subframeGeo, materials.castAluminum);
    frontSub.position.set(0, 0.42, frontAxleZ);
    chassisGroup.add(frontSub);

    const rearSub = new THREE.Mesh(subframeGeo, materials.castAluminum);
    rearSub.position.set(0, 0.42, rearAxleZ);
    chassisGroup.add(rearSub);

    // Front & rear crash beams + yellow tow hooks
    const beamGeo = new THREE.BoxGeometry(1.66, 0.12, 0.12);
    const frontBeam = new THREE.Mesh(beamGeo, materials.castAluminum);
    frontBeam.position.set(0, 0.48, 2.42);
    chassisGroup.add(frontBeam);

    const rearBeam = new THREE.Mesh(beamGeo, materials.castAluminum);
    rearBeam.position.set(0, 0.48, -2.42);
    chassisGroup.add(rearBeam);

    // Crossmembers
    for (const zPos of [-1.15, -0.35, 0.45, 1.15]) {
      const cross = new THREE.Mesh(
        new THREE.BoxGeometry(1.32, 0.08, 0.1),
        materials.chassisSteel,
      );
      cross.position.set(0, 0.36, zPos);
      chassisGroup.add(cross);
    }

    // Front tow hooks (iconic Rivian detail)
    const hookGeo = new THREE.TorusGeometry(0.055, 0.018, 10, 20);
    for (const s of [-1, 1]) {
      const hook = new THREE.Mesh(hookGeo, materials.chassisSteel);
      hook.position.set(s * 0.42, 0.42, 2.52);
      hook.rotation.x = Math.PI / 2;
      chassisGroup.add(hook);
    }
  }
  tagGroup(chassisGroup, 'chassis_frame', selectableMeshes);

  // =========================================================================
  // 2. 135 kWh SKATEBOARD BATTERY PACK (9 modules + 7,776 2170 cell array)
  // =========================================================================
  const batteryGroup = makePartGroup('battery_pack');
  {
    // Main armored battery tray enclosure
    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.16, 2.38),
      materials.batteryHousing,
    );
    tray.position.set(0, 0.34, 0.02);
    batteryGroup.add(tray);

    // Underbody titanium/aluminum skid shield
    const skid = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 0.03, 2.46),
      materials.coolingPlate,
    );
    skid.position.set(0, 0.25, 0.02);
    batteryGroup.add(skid);

    // 9 individual visible cell modules (3 x 3 layout)
    const modGeo = new THREE.BoxGeometry(0.41, 0.09, 0.7);
    const plateGeo = new THREE.BoxGeometry(0.42, 0.018, 0.71);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const mx = (col - 1) * 0.44;
        const mz = (row - 1) * 0.74 + 0.02;

        const mod = new THREE.Mesh(modGeo, materials.batteryCells);
        mod.position.set(mx, 0.45, mz);
        batteryGroup.add(mod);

        // Inter-tier liquid cooling plate trim
        const plate = new THREE.Mesh(plateGeo, materials.coolingPlate);
        plate.position.set(mx, 0.405, mz);
        batteryGroup.add(plate);
      }
    }

    // Center structural spine busbar
    const spine = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.12, 2.28),
      materials.hvCable,
    );
    spine.position.set(0, 0.48, 0.02);
    batteryGroup.add(spine);
  }
  tagGroup(batteryGroup, 'battery_pack', selectableMeshes);

  // =========================================================================
  // 3. QUAD-MOTOR INDEPENDENT DRIVE UNITS (4x Enduro motors + half-shafts)
  // =========================================================================
  const motorsGroup = makePartGroup('quad_motors');
  {
    const motorHousingGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.34, 24);
    motorHousingGeo.rotateZ(Math.PI / 2);

    const copperRingGeo = new THREE.CylinderGeometry(0.132, 0.132, 0.14, 20);
    copperRingGeo.rotateZ(Math.PI / 2);

    const gearboxGeo = new THREE.CylinderGeometry(0.125, 0.135, 0.14, 18);
    gearboxGeo.rotateZ(Math.PI / 2);

    const shaftGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.54, 12);
    shaftGeo.rotateZ(Math.PI / 2);

    const rotorPinGeo = new THREE.BoxGeometry(0.04, 0.24, 0.04);

    const motorCoords: { x: number; z: number; side: 1 | -1 }[] = [
      { x: 0.24, z: frontAxleZ, side: 1 },
      { x: -0.24, z: frontAxleZ, side: -1 },
      { x: 0.24, z: rearAxleZ, side: 1 },
      { x: -0.24, z: rearAxleZ, side: -1 },
    ];

    for (const mc of motorCoords) {
      const unit = new THREE.Group();
      unit.position.set(mc.x, 0.42, mc.z);

      // Finned aluminum stator case
      const housing = new THREE.Mesh(motorHousingGeo, materials.motorHousing);
      unit.add(housing);

      // Cutaway copper winding band for instant engineering readability
      const copper = new THREE.Mesh(copperRingGeo, materials.motorCopper);
      copper.position.x = -mc.side * 0.03;
      unit.add(copper);

      // Cooling ribs around motor cylinder
      for (let f = -2; f <= 2; f++) {
        const fin = new THREE.Mesh(
          new THREE.TorusGeometry(0.155, 0.008, 8, 24),
          materials.castAluminum,
        );
        fin.rotation.y = Math.PI / 2;
        fin.position.x = f * 0.06;
        unit.add(fin);
      }

      // Planetary reduction gearbox on outboard end
      const gearbox = new THREE.Mesh(gearboxGeo, materials.chassisSteel);
      gearbox.position.x = mc.side * 0.22;
      unit.add(gearbox);

      // Spinning internal rotor indicator visible at cutaway end
      const rotorGroup = new THREE.Group();
      rotorGroup.position.x = mc.side * 0.295;
      const bar1 = new THREE.Mesh(rotorPinGeo, materials.brakeCaliper);
      const bar2 = new THREE.Mesh(rotorPinGeo, materials.brakeCaliper);
      bar2.rotation.x = Math.PI / 2;
      rotorGroup.add(bar1, bar2);
      unit.add(rotorGroup);
      motorRotors.push(rotorGroup);

      // CV half-shaft reaching out to wheel hub
      const shaft = new THREE.Mesh(shaftGeo, materials.chassisSteel);
      shaft.position.x = mc.side * 0.42;
      unit.add(shaft);

      // Rubber CV boots
      for (const bx of [0.28, 0.56]) {
        const boot = new THREE.Mesh(
          new THREE.CylinderGeometry(0.048, 0.038, 0.07, 12).rotateZ(Math.PI / 2),
          materials.tireRubber,
        );
        boot.position.x = mc.side * bx;
        unit.add(boot);
      }

      motorsGroup.add(unit);
    }
  }
  tagGroup(motorsGroup, 'quad_motors', selectableMeshes);

  // =========================================================================
  // 4. DUAL SiC INVERTERS & BMS JUNCTION BOX
  // =========================================================================
  const invertersGroup = makePartGroup('inverters_bms');
  {
    const createInverter = (zPos: number) => {
      const inv = new THREE.Group();
      inv.position.set(0, 0.62, zPos);

      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.12, 0.34),
        materials.inverterBody,
      );
      inv.add(box);

      // Aluminum heatsink fins on top
      for (let i = -5; i <= 5; i++) {
        const fin = new THREE.Mesh(
          new THREE.BoxGeometry(0.02, 0.04, 0.32),
          materials.castAluminum,
        );
        fin.position.set(i * 0.056, 0.075, 0);
        inv.add(fin);
      }

      // Orange HV DC terminal lugs
      for (const sx of [-0.14, 0.14]) {
        const lug = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, 0.05, 12),
          materials.hvCable,
        );
        lug.position.set(sx, 0.07, zPos > 0 ? -0.14 : 0.14);
        inv.add(lug);
      }
      return inv;
    };

    invertersGroup.add(createInverter(frontAxleZ - 0.04));
    invertersGroup.add(createInverter(rearAxleZ + 0.04));

    // Central BMS + Pyro-fuse penthouse atop rear of battery pack
    const bmsBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.13, 0.38),
      materials.chassisSteel,
    );
    bmsBox.position.set(0, 0.56, -0.82);
    invertersGroup.add(bmsBox);

    const bmsCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.03, 0.3),
      materials.hvCable,
    );
    bmsCap.position.set(0, 0.635, -0.82);
    invertersGroup.add(bmsCap);
  }
  tagGroup(invertersGroup, 'inverters_bms', selectableMeshes);

  // =========================================================================
  // 5. HIGH-VOLTAGE 400V HARNESS & HEAT-PUMP THERMAL LOOP
  // =========================================================================
  const hvGroup = makePartGroup('hv_thermal');
  const energyPulseGroup = new THREE.Group();
  energyPulseGroup.name = 'EnergyFlowPulses';
  hvGroup.add(energyPulseGroup);

  const energyPulseMat = new THREE.MeshBasicMaterial({
    color: 0xffa726,
  });

  {
    const makeCableCurve = (pts: [number, number, number][]) =>
      new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));

    const hvCurves = [
      // Battery -> Front Inverter (Left & Right polarity pair)
      makeCableCurve([
        [0.12, 0.52, 0.65],
        [0.16, 0.57, 1.05],
        [0.14, 0.64, 1.46],
      ]),
      makeCableCurve([
        [-0.12, 0.52, 0.65],
        [-0.16, 0.57, 1.05],
        [-0.14, 0.64, 1.46],
      ]),
      // Battery -> BMS -> Rear Inverter
      makeCableCurve([
        [0.12, 0.52, -0.55],
        [0.15, 0.6, -0.88],
        [0.14, 0.64, -1.46],
      ]),
      makeCableCurve([
        [-0.12, 0.52, -0.55],
        [-0.15, 0.6, -0.88],
        [-0.14, 0.64, -1.46],
      ]),
    ];

    const pulseGeo = new THREE.SphereGeometry(0.036, 10, 10);

    for (const curve of hvCurves) {
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 20, 0.022, 8, false),
        materials.hvCable,
      );
      hvGroup.add(tube);

      // 3 animated energy flow beads per HV busbar
      for (let k = 0; k < 3; k++) {
        const pulse = new THREE.Mesh(pulseGeo, energyPulseMat);
        energyPulseGroup.add(pulse);
        energyPulses.push({
          mesh: pulse,
          curve,
          phase: k / 3,
        });
      }
    }

    // Front angled radiator / heat-pump condenser core
    const radFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.14, 0.44, 0.08),
      materials.castAluminum,
    );
    radFrame.position.set(0, 0.64, 2.24);
    radFrame.rotation.x = -0.18;
    hvGroup.add(radFrame);

    // Dual cooling fans on radiator
    for (const sx of [-0.28, 0.28]) {
      const fanRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.15, 0.018, 10, 20),
        materials.chassisSteel,
      );
      fanRing.position.set(sx, 0.64, 2.18);
      fanRing.rotation.x = -0.18;
      hvGroup.add(fanRing);
    }

    // Blue glycol coolant lines from radiator -> front motor -> battery -> rear motor
    const coolantPaths: [number, number, number][][] = [
      [
        [0.44, 0.56, 2.18],
        [0.46, 0.52, 1.55],
        [0.44, 0.48, 0.5],
        [0.44, 0.48, -0.8],
        [0.36, 0.52, -1.55],
      ],
      [
        [-0.44, 0.56, 2.18],
        [-0.46, 0.52, 1.55],
        [-0.44, 0.48, 0.5],
        [-0.44, 0.48, -0.8],
        [-0.36, 0.52, -1.55],
      ],
    ];

    for (const path of coolantPaths) {
      const curve = makeCableCurve(path);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 28, 0.016, 8, false),
        materials.coolantTube,
      );
      hvGroup.add(tube);
    }
  }
  tagGroup(hvGroup, 'hv_thermal', selectableMeshes);

  // =========================================================================
  // 6. SUSPENSION, AIR SPRINGS & STEERING RACK
  // =========================================================================
  const suspGroup = makePartGroup('suspension_steering');
  const steeringRackHousing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 1.12, 14).rotateZ(Math.PI / 2),
    materials.castAluminum,
  );
  steeringRackHousing.position.set(0, 0.38, frontAxleZ - 0.18);
  suspGroup.add(steeringRackHousing);

  const steeringRackBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 1.58, 12).rotateZ(Math.PI / 2),
    materials.suspensionArm,
  );
  steeringRackBar.position.set(0, 0.38, frontAxleZ - 0.18);
  suspGroup.add(steeringRackBar);

  // Hydraulic Roll Control valve manifold
  const rollValve = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.11, 0.22),
    materials.airSpring,
  );
  rollValve.position.set(0, 0.44, 1.25);
  suspGroup.add(rollValve);

  const cornerDefs: { side: 1 | -1; z: number; isFront: boolean }[] = [
    { side: 1, z: frontAxleZ, isFront: true },
    { side: -1, z: frontAxleZ, isFront: true },
    { side: 1, z: rearAxleZ, isFront: false },
    { side: -1, z: rearAxleZ, isFront: false },
  ];

  const suspStrutRefs: {
    strutPiston: THREE.Mesh;
    upperArm: THREE.Group;
    lowerArm: THREE.Group;
  }[] = [];

  for (const cd of cornerDefs) {
    // Upper & lower wishbone A-arms
    const upperArm = new THREE.Group();
    upperArm.position.set(cd.side * 0.46, 0.56, cd.z);
    const uLeg1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.36, 8).rotateZ(Math.PI / 2),
      materials.suspensionArm,
    );
    uLeg1.position.set(cd.side * 0.17, 0, 0.08);
    uLeg1.rotation.y = cd.side * 0.28;
    const uLeg2 = uLeg1.clone();
    uLeg2.position.z = -0.08;
    uLeg2.rotation.y = -cd.side * 0.28;
    upperArm.add(uLeg1, uLeg2);
    suspGroup.add(upperArm);

    const lowerArm = new THREE.Group();
    lowerArm.position.set(cd.side * 0.42, 0.34, cd.z);
    const lLeg1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8).rotateZ(Math.PI / 2),
      materials.suspensionArm,
    );
    lLeg1.position.set(cd.side * 0.2, 0, 0.11);
    lLeg1.rotation.y = cd.side * 0.26;
    const lLeg2 = lLeg1.clone();
    lLeg2.position.z = -0.11;
    lLeg2.rotation.y = -cd.side * 0.26;
    lowerArm.add(lLeg1, lLeg2);
    suspGroup.add(lowerArm);

    // Pneumatic air spring strut tower
    const airCan = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062, 0.056, 0.28, 16),
      materials.airSpring,
    );
    airCan.position.set(cd.side * 0.62, 0.64, cd.z);
    airCan.rotation.z = cd.side * 0.16;
    suspGroup.add(airCan);

    // Inner telescopic damper piston (scales/moves with travel)
    const strutPiston = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.26, 12),
      materials.alloyRim,
    );
    strutPiston.position.set(cd.side * 0.64, 0.44, cd.z);
    strutPiston.rotation.z = cd.side * 0.16;
    suspGroup.add(strutPiston);

    suspStrutRefs.push({ strutPiston, upperArm, lowerArm });
  }
  tagGroup(suspGroup, 'suspension_steering', selectableMeshes);

  // =========================================================================
  // 7. 21" AERO WHEELS & 6-PISTON BREMBO DISC BRAKES + LIVE TORQUE VECTORS
  // =========================================================================
  const wheelsGroup = makePartGroup('wheels_brakes', root); // Attached to root so wheel grounding is exact
  const torqueArrowsGroup = new THREE.Group();
  torqueArrowsGroup.name = 'TorqueVectorArrows';
  root.add(torqueArrowsGroup);

  const tireOuterGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.275, 32);
  tireOuterGeo.rotateZ(Math.PI / 2);

  const rimDrumGeo = new THREE.CylinderGeometry(0.285, 0.285, 0.285, 24);
  rimDrumGeo.rotateZ(Math.PI / 2);

  const brakeDiscGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.035, 24);
  brakeDiscGeo.rotateZ(Math.PI / 2);

  const spokeGeo = new THREE.BoxGeometry(0.024, 0.25, 0.068);
  const caliperGeo = new THREE.BoxGeometry(0.085, 0.17, 0.11);

  cornerDefs.forEach((cd, idx) => {
    const cornerGroup = new THREE.Group();
    const bx = cd.side * trackHalf;
    const by = wheelRadius;
    const bz = cd.z;
    cornerGroup.position.set(bx, by, bz);

    const spinGroup = new THREE.Group();
    cornerGroup.add(spinGroup);

    // Tire
    const tire = new THREE.Mesh(tireOuterGeo, materials.tireRubber);
    spinGroup.add(tire);

    // Sidewall bevel rings
    for (const sx of [-0.135, 0.135]) {
      const lip = new THREE.Mesh(
        new THREE.TorusGeometry(0.35, 0.045, 10, 28).rotateY(Math.PI / 2),
        materials.tireRubber,
      );
      lip.position.x = sx;
      spinGroup.add(lip);
    }

    // 21" Alloy wheel barrel & 5 aero turbine spokes
    const rim = new THREE.Mesh(rimDrumGeo, materials.chassisSteel);
    spinGroup.add(rim);

    for (let k = 0; k < 5; k++) {
      const angle = (k / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, materials.alloyRim);
      spoke.position.set(
        cd.side * 0.138,
        Math.cos(angle) * 0.145,
        Math.sin(angle) * 0.145,
      );
      spoke.rotation.x = -angle + 0.18;
      spinGroup.add(spoke);
    }

    // Center hub cap with Rivian yellow accent ring
    const hubCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.04, 16).rotateZ(Math.PI / 2),
      materials.brakeCaliper,
    );
    hubCap.position.x = cd.side * 0.136;
    spinGroup.add(hubCap);

    // Ventilated brake rotor (spins with wheel)
    const disc = new THREE.Mesh(brakeDiscGeo, materials.brakeDisc);
    disc.position.x = -cd.side * 0.065;
    spinGroup.add(disc);

    // Non-rotating Compass Yellow 6-piston Brembo caliper
    const caliperGroup = new THREE.Group();
    const caliper = new THREE.Mesh(caliperGeo, materials.brakeCaliper);
    caliper.position.set(-cd.side * 0.065, 0.04, cd.isFront ? -0.165 : 0.165);
    caliperGroup.add(caliper);
    cornerGroup.add(caliperGroup);

    wheelsGroup.add(cornerGroup);

    // Dynamic 3D Torque Vector Arrow next to each wheel
    const torqueMat = new THREE.MeshBasicMaterial({
      color: 0xeab308,
      transparent: true,
      opacity: 0.9,
    });
    const torqueArrow = new THREE.Group();
    torqueArrow.position.set(cd.side * (trackHalf + 0.28), 0.42, bz);
    const torqueShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 1, 10).rotateX(Math.PI / 2),
      torqueMat,
    );
    torqueShaft.position.z = 0.5;
    const torqueHead = new THREE.Mesh(
      new THREE.ConeGeometry(0.068, 0.2, 12).rotateX(Math.PI / 2),
      torqueMat,
    );
    torqueHead.position.z = 1.08;
    torqueArrow.add(torqueShaft, torqueHead);
    torqueArrowsGroup.add(torqueArrow);

    wheels.push({
      side: cd.side,
      isFront: cd.isFront,
      cornerGroup,
      spinGroup,
      caliperGroup,
      strutPiston: suspStrutRefs[idx].strutPiston,
      upperArm: suspStrutRefs[idx].upperArm,
      lowerArm: suspStrutRefs[idx].lowerArm,
      baseX: bx,
      baseY: by,
      baseZ: bz,
      torqueArrow,
      torqueShaft,
      torqueHead,
      torqueMat,
    });
  });
  tagGroup(wheelsGroup, 'wheels_brakes', selectableMeshes);

  // =========================================================================
  // 8. CABIN INTERIOR & DUAL-SCREEN COCKPIT
  // =========================================================================
  const cabinGroup = makePartGroup('cabin_interior');
  let steeringWheel: THREE.Object3D;
  {
    // Flat EV cabin floor pan
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.05, 1.98),
      materials.cabinLeather,
    );
    floor.position.set(0, 0.56, 0.22);
    cabinGroup.add(floor);

    // Natural ash wood dashboard fascia
    const dash = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.22, 0.44),
      materials.cabinWood,
    );
    dash.position.set(0, 1.06, 1.02);
    cabinGroup.add(dash);

    // 15.6" Center Infotainment Screen + 12.3" Driver Cluster
    const centerScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.23, 0.025),
      materials.cabinScreen,
    );
    centerScreen.position.set(0, 1.15, 0.8);
    centerScreen.rotation.x = -0.14;
    cabinGroup.add(centerScreen);

    const clusterScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.14, 0.025),
      materials.cabinScreen,
    );
    clusterScreen.position.set(0.42, 1.14, 0.86);
    clusterScreen.rotation.x = -0.12;
    cabinGroup.add(clusterScreen);

    // Steering Column & Wheel (driver side = +X when facing +Z)
    const steeringHub = new THREE.Group();
    steeringHub.position.set(0.42, 1.08, 0.72);
    steeringHub.rotation.x = -0.35;

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.17, 0.022, 12, 24),
      materials.cabinLeather,
    );
    const spokeH = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.03, 0.02),
      materials.castAluminum,
    );
    const spokeV = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.16, 0.02),
      materials.castAluminum,
    );
    spokeV.position.y = -0.07;
    const centerPad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.035, 16).rotateX(Math.PI / 2),
      materials.cabinLeather,
    );
    steeringHub.add(rim, spokeH, spokeV, centerPad);
    cabinGroup.add(steeringHub);
    steeringWheel = steeringHub;

    // Front Bucket Seats + Rear Bench Seat
    const buildSeat = (x: number, z: number, width: number) => {
      const seat = new THREE.Group();
      seat.position.set(x, 0.72, z);
      const cushion = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.14, 0.52),
        materials.cabinLeather,
      );
      const backrest = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.62, 0.13),
        materials.cabinLeather,
      );
      backrest.position.set(0, 0.34, -0.22);
      backrest.rotation.x = -0.18;
      const headrest = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.55, 0.18, 0.1),
        materials.cabinLeather,
      );
      headrest.position.set(0, 0.72, -0.28);
      seat.add(cushion, backrest, headrest);
      return seat;
    };

    cabinGroup.add(buildSeat(0.42, 0.34, 0.52));
    cabinGroup.add(buildSeat(-0.42, 0.34, 0.52));
    cabinGroup.add(buildSeat(0, -0.45, 1.38));

    // Rivian signature Gear Tunnel bulkhead behind cab
    const gearTunnel = new THREE.Mesh(
      new THREE.BoxGeometry(1.64, 0.44, 0.36),
      materials.chassisSteel,
    );
    gearTunnel.position.set(0, 0.78, -0.84);
    cabinGroup.add(gearTunnel);
  }
  tagGroup(cabinGroup, 'cabin_interior', selectableMeshes);

  // =========================================================================
  // 9. RIVIAN R1T SCULPTED BODY SHELL (Signature Lightbar + Stadium Headlights)
  // =========================================================================
  const bodyGroup = makePartGroup('body_shell');
  {
    // Main sculpted pickup lower hull (Extruded profile in Z-Y plane -> width along X)
    // Note: rotateY(PI/2) maps shape +x to world -z, so we map z directly via -z
    const lowerProfile: [number, number][] = [
      [-2.48, 0.52], // Front bumper lower
      [-2.52, 0.94], // Front nose upper
      [-2.38, 1.18], // Front hood leading edge
      [-1.12, 1.24], // Hood base at windshield
      [-1.02, 1.26], // Beltline front
      [2.44, 1.22], // Rear bed top rail
      [2.48, 0.56], // Rear bumper
      [2.16, 0.48], // Rear wheel arch exit
      [1.22, 0.48], // Rear wheel arch entry
      [-1.18, 0.48], // Front wheel arch exit
      [-2.14, 0.48], // Front wheel arch entry
    ];

    // Left & right side body walls (leaving rear pickup bed open!)
    const sideWallGeo = createExtrudedSideProfile(lowerProfile, 0.22, 0.035);
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(sideWallGeo, materials.bodyPaint);
      side.position.x = s * 0.83;
      bodyGroup.add(side);
    }

    // Front hood + Frunk nose cap
    const hood = new THREE.Mesh(
      new THREE.BoxGeometry(1.76, 0.14, 1.36),
      materials.bodyPaint,
    );
    hood.position.set(0, 1.18, 1.78);
    hood.rotation.x = 0.04;
    bodyGroup.add(hood);

    // Front nose panel + black matte cladding bumper
    const frontNose = new THREE.Mesh(
      new THREE.BoxGeometry(1.78, 0.52, 0.24),
      materials.bodyPaint,
    );
    frontNose.position.set(0, 0.92, 2.41);
    bodyGroup.add(frontNose);

    const frontBumper = new THREE.Mesh(
      new THREE.BoxGeometry(1.88, 0.24, 0.3),
      materials.bodyTrim,
    );
    frontBumper.position.set(0, 0.54, 2.43);
    bodyGroup.add(frontBumper);

    // ICONIC RIVIAN FULL-WIDTH FRONT LED LIGHTBAR
    const frontLightbar = new THREE.Mesh(
      new THREE.BoxGeometry(1.84, 0.055, 0.06),
      materials.headlightLed,
    );
    frontLightbar.position.set(0, 1.07, 2.52);
    bodyGroup.add(frontLightbar);

    // ICONIC RIVIAN TWIN VERTICAL STADIUM HEADLIGHTS
    const stadiumHeadGeo = new THREE.CapsuleGeometry(0.068, 0.13, 8, 14);
    const stadiumHousingGeo = new THREE.CapsuleGeometry(0.088, 0.14, 8, 14);
    for (const s of [-1, 1]) {
      const housing = new THREE.Mesh(stadiumHousingGeo, materials.bodyTrim);
      housing.position.set(s * 0.62, 0.96, 2.51);
      housing.scale.set(1, 1, 0.45);
      bodyGroup.add(housing);

      const lamp = new THREE.Mesh(stadiumHeadGeo, materials.headlightLed);
      lamp.position.set(s * 0.62, 0.96, 2.54);
      lamp.scale.set(1, 1, 0.35);
      bodyGroup.add(lamp);
    }

    // Rear bed floor, tailgate & ICONIC FULL-WIDTH RED TAILBAR
    const bedFloor = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 0.07, 1.48),
      materials.bodyTrim,
    );
    bedFloor.position.set(0, 0.76, -1.72);
    bodyGroup.add(bedFloor);

    const tailgate = new THREE.Mesh(
      new THREE.BoxGeometry(1.78, 0.62, 0.12),
      materials.bodyPaint,
    );
    tailgate.position.set(0, 0.92, -2.44);
    bodyGroup.add(tailgate);

    const rearBumper = new THREE.Mesh(
      new THREE.BoxGeometry(1.88, 0.22, 0.24),
      materials.bodyTrim,
    );
    rearBumper.position.set(0, 0.54, -2.46);
    bodyGroup.add(rearBumper);

    const rearTailbar = new THREE.Mesh(
      new THREE.BoxGeometry(1.84, 0.06, 0.055),
      materials.taillightLed,
    );
    rearTailbar.position.set(0, 1.12, -2.51);
    bodyGroup.add(rearTailbar);

    // Crew Cab Roof Pillars (A, B, C pillars) & Roof Frame Rails
    const roofRailGeo = new THREE.BoxGeometry(0.11, 0.09, 1.66);
    for (const s of [-1, 1]) {
      const roofRail = new THREE.Mesh(roofRailGeo, materials.bodyPaint);
      roofRail.position.set(s * 0.74, 1.82, -0.02);
      bodyGroup.add(roofRail);

      // A-pillar (sloped forward to hood)
      const aPillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.72, 0.1),
        materials.bodyPaint,
      );
      aPillar.position.set(s * 0.77, 1.52, 0.92);
      aPillar.rotation.x = 0.54;
      bodyGroup.add(aPillar);

      // B-pillar
      const bPillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.62, 0.12),
        materials.bodyTrim,
      );
      bPillar.position.set(s * 0.77, 1.52, 0.04);
      bodyGroup.add(bPillar);

      // C-pillar (robust vertical Rivian truck cab back)
      const cPillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.64, 0.22),
        materials.bodyPaint,
      );
      cPillar.position.set(s * 0.76, 1.52, -0.78);
      bodyGroup.add(cPillar);

      // Black matte wheel arch cladding flares
      for (const az of [frontAxleZ, rearAxleZ]) {
        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(0.49, 0.045, 8, 22, Math.PI),
          materials.bodyTrim,
        );
        arch.rotation.y = Math.PI / 2;
        arch.position.set(s * 0.95, 0.47, az);
        bodyGroup.add(arch);
      }

      // Side mirrors
      const mirror = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.11, 0.12),
        materials.bodyTrim,
      );
      mirror.position.set(s * 1.03, 1.32, 0.82);
      bodyGroup.add(mirror);
    }

    // Cab rear bulkhead header & windshield header
    const frontHeader = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.08, 0.14),
      materials.bodyPaint,
    );
    frontHeader.position.set(0, 1.82, 0.76);
    bodyGroup.add(frontHeader);

    const rearHeader = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.1, 0.18),
      materials.bodyPaint,
    );
    rearHeader.position.set(0, 1.82, -0.82);
    bodyGroup.add(rearHeader);

    // Panoramic Glass Roof, Angled Windshield & Rear Cab Window
    const panoRoof = new THREE.Mesh(
      new THREE.BoxGeometry(1.38, 0.035, 1.48),
      materials.glassRoof,
    );
    panoRoof.position.set(0, 1.835, -0.02);
    panoRoof.renderOrder = 4;
    bodyGroup.add(panoRoof);

    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 0.72, 0.035),
      materials.glassRoof,
    );
    windshield.position.set(0, 1.52, 0.94);
    windshield.rotation.x = -1.02;
    windshield.renderOrder = 4;
    bodyGroup.add(windshield);

    const rearWindow = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.56, 0.035),
      materials.glassRoof,
    );
    rearWindow.position.set(0, 1.52, -0.84);
    rearWindow.renderOrder = 4;
    bodyGroup.add(rearWindow);
  }
  tagGroup(bodyGroup, 'body_shell', selectableMeshes);

  // =========================================================================
  // 10. CARLA ADAS & ROOF 64-CHANNEL LIDAR SENSOR SUITE
  // =========================================================================
  const adasGroup = makePartGroup('adas_lidar');
  let lidarSpinner: THREE.Object3D;
  {
    // Aluminum roof rack crossbars
    for (const rz of [0.35, -0.45]) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(1.54, 0.045, 0.075),
        materials.castAluminum,
      );
      bar.position.set(0, 1.9, rz);
      adasGroup.add(bar);
    }

    // CARLA Sensor Rig Roof Platform
    const sensorBridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.04, 0.9),
      materials.lidarHousing,
    );
    sensorBridge.position.set(0, 1.94, -0.05);
    adasGroup.add(sensorBridge);

    // Spinning 64-Channel LiDAR Turret
    const lidarBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.08, 20),
      materials.lidarHousing,
    );
    lidarBase.position.set(0, 2.0, 0.05);
    adasGroup.add(lidarBase);

    const spinner = new THREE.Group();
    spinner.position.set(0, 2.1, 0.05);
    const lensRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.105, 0.11, 24),
      materials.lidarLens,
    );
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.035, 24),
      materials.lidarHousing,
    );
    cap.position.y = 0.07;
    // Directional laser aperture window indicator
    const emitter = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.06, 0.04),
      materials.headlightLed,
    );
    emitter.position.set(0, 0, 0.102);
    spinner.add(lensRing, cap, emitter);
    adasGroup.add(spinner);
    lidarSpinner = spinner;

    // Front stereo vision camera pod on roof brow
    const camPod = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.07, 0.14),
      materials.lidarHousing,
    );
    camPod.position.set(0, 1.93, 0.56);
    adasGroup.add(camPod);
    for (const sx of [-0.09, 0.09]) {
      const camLens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.022, 0.03, 12).rotateX(Math.PI / 2),
        materials.lidarLens,
      );
      camLens.position.set(sx, 1.93, 0.64);
      adasGroup.add(camLens);
    }

    // Front & Rear mmWave Radar Modules
    const frontRadar = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.1, 0.06),
      materials.lidarLens,
    );
    frontRadar.position.set(0, 0.58, 2.57);
    adasGroup.add(frontRadar);

    const rearRadar = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.09, 0.06),
      materials.lidarLens,
    );
    rearRadar.position.set(0, 0.58, -2.57);
    adasGroup.add(rearRadar);
  }
  tagGroup(adasGroup, 'adas_lidar', selectableMeshes);

  // =========================================================================
  // CONTACT SHADOW GROUNDING PLANE
  // =========================================================================
  const shadowTex = createRadialShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 6.2), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.018;
  root.add(contactShadow);

  // =========================================================================
  // RUNTIME STATE HELPERS (Damped Explode, X-Ray, Highlight, Color)
  // =========================================================================
  const currentPartExplode: Record<ComponentId, number> = {
    body_shell: 0,
    cabin_interior: 0,
    battery_pack: 0,
    quad_motors: 0,
    inverters_bms: 0,
    hv_thermal: 0,
    chassis_frame: 0,
    suspension_steering: 0,
    wheels_brakes: 0,
    adas_lidar: 0,
  };

  let currentXray = 0;

  const setBodyColor = (hex: number) => {
    materials.bodyPaint.color.setHex(hex);
  };

  const setBodyXray = (xrayAmount: number) => {
    currentXray = THREE.MathUtils.clamp(xrayAmount, 0, 1);
    const isTrans = currentXray > 0.02;
    const opacity = 1 - currentXray * 0.84;

    materials.bodyPaint.transparent = isTrans;
    materials.bodyPaint.opacity = opacity;
    materials.bodyPaint.depthWrite = !isTrans;
    materials.bodyPaint.needsUpdate = true;

    materials.bodyTrim.transparent = isTrans;
    materials.bodyTrim.opacity = Math.max(0.22, opacity);
    materials.bodyTrim.depthWrite = !isTrans;
    materials.bodyTrim.needsUpdate = true;

    if (!isSoftwareGl) {
      materials.glassRoof.opacity = 0.88 * (1 - currentXray * 0.65);
    } else {
      materials.glassRoof.opacity = 0.38 * (1 - currentXray * 0.65);
    }
  };

  const applyExplode = (amount: number, isolatedId: ComponentId | null, dt: number) => {
    const lambda = 7.5;

    (Object.keys(partGroups) as ComponentId[]).forEach((id) => {
      const spec = COMPONENT_BY_ID[id];
      // Slight staggered cascade like cutaway animations
      const stagger = spec.explodeOrder * 0.25;
      const targetLocal = THREE.MathUtils.clamp((amount - stagger * 0.5) / (1 - stagger * 0.5), 0, 1);
      currentPartExplode[id] = THREE.MathUtils.damp(currentPartExplode[id], targetLocal, lambda, dt);
      const t = currentPartExplode[id];

      const group = partGroups[id];
      const base = partBasePositions[id];

      // Visibility when isolating a single subsystem
      const shouldShow = isolatedId === null || isolatedId === id;
      group.visible = shouldShow;

      if (id === 'wheels_brakes') {
        // Wheels explode radially outward (±X) per wheel corner!
        for (const w of wheels) {
          const targetX = w.baseX + w.side * spec.explodeOffset[0] * t;
          w.cornerGroup.position.x = targetX;
        }
      } else {
        group.position.set(
          base.x + spec.explodeOffset[0] * t,
          base.y + spec.explodeOffset[1] * t,
          base.z + spec.explodeOffset[2] * t,
        );
      }
    });

    // Keep contact shadow subtle when heavily exploded
    shadowMat.opacity = 0.65 * (1 - amount * 0.45);
  };

  // Highlighting selected/hovered subsystem with subtle emissive lift
  const originalEmissives = new Map<THREE.MeshStandardMaterial, { hex: number; intensity: number }>();
  for (const mat of materials.allMaterials) {
    if (mat instanceof THREE.MeshStandardMaterial) {
      originalEmissives.set(mat, {
        hex: mat.emissive.getHex(),
        intensity: mat.emissiveIntensity,
      });
    }
  }

  let activeSelected: ComponentId | null = null;
  let activeHovered: ComponentId | null = null;

  const applyHighlight = (selectedId: ComponentId | null, hoveredId: ComponentId | null) => {
    if (activeSelected === selectedId && activeHovered === hoveredId) return;
    activeSelected = selectedId;
    activeHovered = hoveredId;

    // Reset all materials to baseline emissive
    originalEmissives.forEach((orig, mat) => {
      mat.emissive.setHex(orig.hex);
      mat.emissiveIntensity = orig.intensity;
    });

    const targetId = selectedId ?? hoveredId;
    if (!targetId) return;

    const accentHex = new THREE.Color(COMPONENT_BY_ID[targetId].accentHex).getHex();
    const boost = selectedId ? 0.35 : 0.18;

    partGroups[targetId].traverse((obj) => {
      const m = (obj as THREE.Mesh).material;
      if (m instanceof THREE.MeshStandardMaterial && originalEmissives.has(m)) {
        // Don't wash out LED headlights or screens
        if (m === materials.headlightLed || m === materials.taillightLed || m === materials.cabinScreen) {
          return;
        }
        m.emissive.setHex(accentHex);
        m.emissiveIntensity = Math.max(originalEmissives.get(m)!.intensity, boost);
      }
    });
  };

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry.dispose();
      }
    });
    materials.allMaterials.forEach((m) => m.dispose());
    materials.disposableTextures.forEach((t) => t.dispose());
    energyPulseMat.dispose();
    shadowMat.dispose();
    shadowTex.dispose();
    wheels.forEach((w) => w.torqueMat.dispose());
  };

  return {
    root,
    sprungGroup,
    partGroups,
    partBasePositions,
    selectableMeshes,
    wheels,
    motorRotors,
    steeringWheel,
    steeringRackBar,
    lidarSpinner,
    energyPulses,
    energyPulseMat,
    energyPulseGroup,
    torqueArrowsGroup,
    materials,
    contactShadow,
    setBodyColor,
    setBodyXray,
    applyExplode,
    applyHighlight,
    dispose,
  };
}
