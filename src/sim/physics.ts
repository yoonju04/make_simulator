import * as THREE from 'three';
import { DriveMode, SimTelemetry } from '../data/evComponents';
import { CarlaObstacle } from './carlaWorld';

export interface ManualKeys {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  brake: boolean;
}

export class EvPhysicsController {
  public position = new THREE.Vector3(0, 0.025, 0);
  public heading = 0; // radians, 0 = +Z
  public speedMps = 0; // signed forward m/s
  public steeringRad = 0;
  public wheelSpinRad = 0;
  public pitchRad = 0;
  public rollRad = 0;

  // Electrical & Thermal state
  private batterySoc = 86.4;
  private batteryTempC = 27.4;
  private inverterTempC = 31.2;
  private motorTempC = 34.0;
  private trackT = 0.08;
  private smoothThrottle = 0;
  private smoothBrake = 0;
  private wheelTravelMm: [number, number, number, number] = [0, 0, 0, 0];

  // Reusable math objects (zero GC in loop)
  private _pt = new THREE.Vector3();
  private _tan = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _targetPt = new THREE.Vector3();
  private _up = new THREE.Vector3(0, 1, 0);

  public resetToTrack(trackCurve: THREE.CatmullRomCurve3) {
    this.trackT = 0.08;
    trackCurve.getPointAt(this.trackT, this._pt);
    trackCurve.getTangentAt(this.trackT, this._tan).normalize();
    this._right.crossVectors(this._tan, this._up).normalize();

    this.position.set(
      this._pt.x + this._right.x * 2.8,
      0.025,
      this._pt.z + this._right.z * 2.8,
    );
    this.heading = Math.atan2(this._tan.x, this._tan.z);
    this.speedMps = 0;
    this.steeringRad = 0;
    this.pitchRad = 0;
    this.rollRad = 0;
  }

  public resetToStudio() {
    this.position.set(0, 0, 0);
    this.heading = 0;
    this.speedMps = 0;
    this.steeringRad = 0;
    this.pitchRad = 0;
    this.rollRad = 0;
    this.smoothThrottle = 0;
    this.smoothBrake = 0;
    this.wheelTravelMm = [0, 0, 0, 0];
  }

  public step(
    dt: number,
    isCarlaMode: boolean,
    driveMode: DriveMode,
    keys: ManualKeys,
    trackCurve: THREE.CatmullRomCurve3,
    trackLength: number,
    obstacles: CarlaObstacle[],
    getRoadBumpHeight: (x: number, z: number) => number,
    detectedObjects: number,
    nearestObstacleM: number | null,
  ): SimTelemetry {
    const safeDt = Math.min(dt, 0.05);

    let targetThrottle = 0;
    let targetBrake = 0;
    let targetSteer = 0;

    if (!isCarlaMode) {
      // Studio mode: gentle dyno bench idle (no translation)
      this.speedMps = THREE.MathUtils.damp(this.speedMps, 0, 5, safeDt);
      this.steeringRad = THREE.MathUtils.damp(this.steeringRad, 0, 6, safeDt);
      this.pitchRad = THREE.MathUtils.damp(this.pitchRad, 0, 6, safeDt);
      this.rollRad = THREE.MathUtils.damp(this.rollRad, 0, 6, safeDt);
    } else if (driveMode === 'autopilot') {
      // CARLA Pure-Pursuit Waypoint Agent along right-hand lane (+2.8m)
      this.trackT = (this.trackT + (Math.max(0, this.speedMps) * safeDt) / trackLength) % 1;

      const lookaheadT = (this.trackT + 14.5 / trackLength) % 1;
      trackCurve.getPointAt(lookaheadT, this._pt);
      trackCurve.getTangentAt(lookaheadT, this._tan).normalize();
      this._right.crossVectors(this._tan, this._up).normalize();

      this._targetPt.set(
        this._pt.x + this._right.x * 2.8,
        0.025,
        this._pt.z + this._right.z * 2.8,
      );

      const dx = this._targetPt.x - this.position.x;
      const dz = this._targetPt.z - this.position.z;
      const desiredHeading = Math.atan2(dx, dz);
      let headingErr = desiredHeading - this.heading;
      while (headingErr > Math.PI) headingErr -= Math.PI * 2;
      while (headingErr < -Math.PI) headingErr += Math.PI * 2;

      targetSteer = THREE.MathUtils.clamp(headingErr * 1.15, -0.52, 0.52);

      // Compute curvature speed target (slow down for curves & NPC vehicles directly ahead)
      let targetSpeedMps = Math.max(9.5, 19.5 - Math.abs(headingErr) * 18);

      // Forward radar ACC check against NPC vehicles
      const fwdX = Math.sin(this.heading);
      const fwdZ = Math.cos(this.heading);
      for (const obs of obstacles) {
        if (obs.kind !== 'vehicle') continue;
        const ox = obs.position.x - this.position.x;
        const oz = obs.position.z - this.position.z;
        const forwardDist = ox * fwdX + oz * fwdZ;
        const lateralDist = Math.abs(ox * fwdZ - oz * fwdX);
        if (forwardDist > 3.5 && forwardDist < 26 && lateralDist < 3.4) {
          const safeSpeed = Math.max(0, (forwardDist - 9.5) * 0.95);
          targetSpeedMps = Math.min(targetSpeedMps, safeSpeed);
        }
      }

      const speedErr = targetSpeedMps - this.speedMps;
      if (speedErr > 0.4) {
        targetThrottle = THREE.MathUtils.clamp(speedErr * 0.14, 0, 0.88);
      } else if (speedErr < -0.6) {
        targetBrake = THREE.MathUtils.clamp(-speedErr * 0.16, 0, 0.85);
      }
    } else {
      // Manual WASD / Arrow Keys Driving
      if (keys.forward) targetThrottle = 1.0;
      if (keys.backward) {
        if (this.speedMps > 0.5) targetBrake = 0.85;
        else targetThrottle = -0.45; // Reverse
      }
      if (keys.brake) targetBrake = 1.0;

      const steerInput = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
      const maxSteer = THREE.MathUtils.lerp(0.52, 0.24, Math.min(1, Math.abs(this.speedMps) / 28));
      targetSteer = steerInput * maxSteer;
    }

    // Smooth pedal & steering actuation
    this.smoothThrottle = THREE.MathUtils.damp(this.smoothThrottle, Math.max(0, targetThrottle), 9, safeDt);
    this.smoothBrake = THREE.MathUtils.damp(this.smoothBrake, targetBrake, 12, safeDt);
    this.steeringRad = THREE.MathUtils.damp(this.steeringRad, targetSteer, 8.5, safeDt);

    // Longitudinal Rivian R1T Quad-Motor EV Physics
    let longitudinalAccel = 0;
    let regenActive = false;

    if (isCarlaMode) {
      const dragForce = 0.0042 * this.speedMps * Math.abs(this.speedMps) + 0.28 * Math.sign(this.speedMps);

      if (targetThrottle > 0.01) {
        // Instant EV torque curve tapering slightly at high speed
        const motorAccel = targetThrottle * (9.4 - Math.min(4.2, Math.abs(this.speedMps) * 0.14));
        longitudinalAccel = motorAccel - dragForce;
      } else if (targetThrottle < -0.01) {
        longitudinalAccel = targetThrottle * 5.2 - dragForce;
      } else if (this.smoothBrake > 0.05) {
        // Blended regen + 6-piston hydraulic brake
        regenActive = this.speedMps > 1.5;
        longitudinalAccel = -Math.sign(this.speedMps) * (this.smoothBrake * 12.5 + 1.8);
      } else if (Math.abs(this.speedMps) > 0.35) {
        // One-pedal EV regenerative coasting!
        regenActive = this.speedMps > 0.8;
        longitudinalAccel = -Math.sign(this.speedMps) * 2.35 - dragForce;
      } else {
        this.speedMps = 0;
      }

      this.speedMps = THREE.MathUtils.clamp(this.speedMps + longitudinalAccel * safeDt, -9, 34);
      if (Math.abs(this.speedMps) < 0.08 && Math.abs(targetThrottle) < 0.01) {
        this.speedMps = 0;
      }

      // Bicycle kinematic model (wheelbase = 3.32m)
      const wheelbase = 3.32;
      const yawRate = (this.speedMps / wheelbase) * Math.tan(this.steeringRad);
      this.heading += yawRate * safeDt;

      this.position.x += Math.sin(this.heading) * this.speedMps * safeDt;
      this.position.z += Math.cos(this.heading) * this.speedMps * safeDt;

      // Soft boundary clamp to keep manual drivers inside the proving ground
      this.position.x = THREE.MathUtils.clamp(this.position.x, -55, 130);
      this.position.z = THREE.MathUtils.clamp(this.position.z, -125, 125);

      // Wheel angular spin (radius = 0.415m)
      this.wheelSpinRad += (this.speedMps * safeDt) / 0.415;

      // Sprung body pitch (squat on accel, dive on brake) & lateral roll
      const lateralAccel = this.speedMps * yawRate;
      const targetPitch = THREE.MathUtils.clamp(-longitudinalAccel * 0.0052, -0.055, 0.055);
      const targetRoll = THREE.MathUtils.clamp(-lateralAccel * 0.0075, -0.065, 0.065);
      this.pitchRad = THREE.MathUtils.damp(this.pitchRad, targetPitch, 7, safeDt);
      this.rollRad = THREE.MathUtils.damp(this.rollRad, targetRoll, 7, safeDt);

      // Compute 4-corner suspension bump travel (FL, FR, RL, RR)
      const cosH = Math.cos(this.heading);
      const sinH = Math.sin(this.heading);
      const corners: [number, number][] = [
        [0.87, 1.66],
        [-0.87, 1.66],
        [0.87, -1.66],
        [-0.87, -1.66],
      ];

      for (let i = 0; i < 4; i++) {
        const [lx, lz] = corners[i];
        const wx = this.position.x + lx * cosH + lz * sinH;
        const wz = this.position.z - lx * sinH + lz * cosH;
        const bumpM = getRoadBumpHeight(wx, wz);
        const weightTransferMm =
          (lz > 0 ? -longitudinalAccel * 2.2 : longitudinalAccel * 2.2) +
          (lx > 0 ? -lateralAccel * 2.8 : lateralAccel * 2.8);
        const targetMm = THREE.MathUtils.clamp(bumpM * 1000 + weightTransferMm, -45, 85);
        this.wheelTravelMm[i] = THREE.MathUtils.damp(this.wheelTravelMm[i], targetMm, 14, safeDt);
      }
    }

    // Quad-Motor Independent Torque Vectoring Calculation (FL, FR, RL, RR)
    const baseTorquePerWheel =
      targetThrottle > 0.01
        ? targetThrottle * 305
        : regenActive
          ? -(this.smoothBrake > 0.05 ? 190 : 85)
          : 0;

    // Torque vectoring sends extra torque to outside wheels during cornering
    const tvBias = this.steeringRad * Math.min(1, Math.abs(this.speedMps) / 14) * 145;
    // Left turn (steeringRad > 0) -> Right wheels (FR, RR) are outside and receive +bias
    const wheelTorques: [number, number, number, number] = [
      baseTorquePerWheel - tvBias * 0.65, // FL
      baseTorquePerWheel + tvBias * 0.65, // FR
      baseTorquePerWheel - tvBias * 1.0, // RL
      baseTorquePerWheel + tvBias * 1.0, // RR
    ];

    // Electrical power, voltage sag, current & thermal dynamics
    const speedKmh = Math.abs(this.speedMps) * 3.6;
    const totalTorque = wheelTorques[0] + wheelTorques[1] + wheelTorques[2] + wheelTorques[3];
    const wheelOmega = Math.abs(this.speedMps) / 0.415;
    let powerKw = (totalTorque * Math.max(wheelOmega, 1.5)) / 1000;
    if (Math.abs(this.speedMps) < 0.2 && targetThrottle <= 0.01) {
      powerKw = 1.4; // Auxiliary electronics & ADAS ECU baseline load
    } else {
      powerKw = THREE.MathUtils.clamp(powerKw, -210, 623);
    }

    const batteryVoltage = 408.0 - powerKw * 0.052;
    const batteryCurrent = (powerKw * 1000) / Math.max(320, batteryVoltage);
    this.batterySoc = THREE.MathUtils.clamp(
      this.batterySoc - (powerKw * safeDt) / (135 * 3600) * 100 * 6, // 6x visible educational rate
      12,
      100,
    );

    const loadAbs = Math.abs(powerKw);
    this.inverterTempC = THREE.MathUtils.damp(this.inverterTempC, 30 + loadAbs * 0.095, 0.35, safeDt);
    this.motorTempC = THREE.MathUtils.damp(this.motorTempC, 33 + loadAbs * 0.085, 0.28, safeDt);
    this.batteryTempC = THREE.MathUtils.damp(this.batteryTempC, 26 + loadAbs * 0.032, 0.2, safeDt);

    const motorRpm = (wheelOmega * 12.6 * 60) / (Math.PI * 2);

    return {
      speedKmh,
      powerKw,
      batterySoc: this.batterySoc,
      batteryVoltage,
      batteryCurrent,
      batteryTempC: this.batteryTempC,
      inverterTempC: this.inverterTempC,
      motorTempC: this.motorTempC,
      motorRpm,
      steeringDeg: THREE.MathUtils.radToDeg(this.steeringRad),
      throttle: this.smoothThrottle,
      brake: this.smoothBrake,
      regenActive,
      wheelTorques,
      suspensionTravelMm: [...this.wheelTravelMm] as [number, number, number, number],
      detectedObjects,
      nearestObstacleM,
      lidarPointsPerSec: isCarlaMode ? 1280000 : 640000,
      lapProgressPct: this.trackT * 100,
      pitchDeg: THREE.MathUtils.radToDeg(this.pitchRad),
      rollDeg: THREE.MathUtils.radToDeg(this.rollRad),
    };
  }
}
