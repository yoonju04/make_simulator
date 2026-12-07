import { useCallback, useEffect, useRef, useState } from 'react';
import { BottomDock } from './components/BottomDock';
import { ComponentInspector } from './components/ComponentInspector';
import { TopBar } from './components/TopBar';
import {
  CameraPreset,
  ComponentId,
  DriveMode,
  INITIAL_TELEMETRY,
  SimMode,
  SimTelemetry,
  TimeOfDay,
} from './data/evComponents';
import { SimulatorEngine } from './sim/SimulatorEngine';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SimulatorEngine | null>(null);

  const [simMode, setSimMode] = useState<SimMode>('studio');
  const [driveMode, setDriveMode] = useState<DriveMode>('autopilot');
  const [explodeAmount, setExplodeAmount] = useState<number>(0.42); // Opens slightly exploded for immediate cutaway wow
  const [xrayAmount, setXrayAmount] = useState<number>(0);
  const [cutawaySlice, setCutawaySlice] = useState<number>(0);
  const [selectedId, setSelectedId] = useState<ComponentId | null>(null);
  const [hoveredId, setHoveredId] = useState<ComponentId | null>(null);
  const [isolatedId, setIsolatedId] = useState<ComponentId | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('orbit');
  const [showLidar, setShowLidar] = useState<boolean>(true);
  const [showVectors, setShowVectors] = useState<boolean>(true);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('day');
  const [autoCutawayTour, setAutoCutawayTour] = useState<boolean>(false);
  const [bodyColorHex, setBodyColorHex] = useState<number>(0x264438);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [contextLost, setContextLost] = useState<boolean>(false);
  const [telemetry, setTelemetry] = useState<SimTelemetry>(INITIAL_TELEMETRY);

  // Mount Three.js WebGL Engine once in isolated ref container
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new SimulatorEngine(
      mountEl,
      {
        simMode: 'studio',
        driveMode: 'autopilot',
        explodeAmount: 0.42,
        xrayAmount: 0,
        cutawaySlice: 0,
        isolatedId: null,
        selectedId: null,
        cameraPreset: 'orbit',
        showLidar: true,
        showVectors: true,
        timeOfDay: 'day',
        autoCutawayTour: false,
        bodyColorHex: 0x264438,
        audioEnabled: false,
      },
      {
        onSelectComponent: (id) => setSelectedId(id),
        onHoverComponent: (id) => setHoveredId(id),
        onTelemetry: (t) => setTelemetry(t),
        onExplodeChange: (val) => setExplodeAmount(val),
        onContextLost: () => setContextLost(true),
      },
    );

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync React UI state to Three.js Engine without ever tearing down WebGL
  useEffect(() => {
    engineRef.current?.updateSettings({
      simMode,
      driveMode,
      explodeAmount,
      xrayAmount,
      cutawaySlice,
      isolatedId,
      selectedId,
      cameraPreset,
      showLidar,
      showVectors,
      timeOfDay,
      autoCutawayTour,
      bodyColorHex,
      audioEnabled,
    });
  }, [
    simMode,
    driveMode,
    explodeAmount,
    xrayAmount,
    cutawaySlice,
    isolatedId,
    selectedId,
    cameraPreset,
    showLidar,
    showVectors,
    timeOfDay,
    autoCutawayTour,
    bodyColorHex,
    audioEnabled,
  ]);

  // Global keyboard shortcut: H to toggle bottom dock Zen mode, Escape to clear selection
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
      } else if (e.code === 'Escape') {
        setSelectedId(null);
        setIsolatedId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleChangeSimMode = useCallback((mode: SimMode) => {
    setSimMode(mode);
    setIsolatedId(null);
    if (mode === 'carla') {
      setCameraPreset('chase');
      setAutoCutawayTour(false);
      // Set semi-xray or slight explode so user immediately sees internals operating while driving
      setExplodeAmount(0);
      setXrayAmount(0.45);
    } else {
      setCameraPreset('orbit');
      setXrayAmount(0);
      setExplodeAmount(0.45);
    }
  }, []);

  const handleManualExplode = useCallback((val: number) => {
    setAutoCutawayTour(false);
    setExplodeAmount(val);
  }, []);

  const handleToggleIsolate = useCallback((id: ComponentId) => {
    setIsolatedId((prev) => (prev === id ? null : id));
  }, []);

  const handleFocusPart = useCallback((id: ComponentId) => {
    setSelectedId(id);
    engineRef.current?.focusComponent(id);
  }, []);

  const handleResetCamera = useCallback(() => {
    setCameraPreset(simMode === 'carla' ? 'chase' : 'orbit');
    engineRef.current?.resetCamera();
  }, [simMode]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b0f14] select-none">
      {/* Isolated Full-Viewport Three.js WebGL Mount */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 h-full w-full"
        aria-label="Rivian R1T 3D 인터랙티브 시뮬레이터 뷰포트"
      />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0f14]/95 p-6 text-center">
          <div className="max-w-md rounded-2xl border border-white/10 bg-[#121822] p-6 space-y-3">
            <h2 className="text-base font-semibold text-white">3D 그래픽 컨텍스트가 중단되었습니다</h2>
            <p className="text-xs text-slate-400">
              페이지를 새로고침하면 Rivian R1T 3D 시뮬레이터가 다시 초기화됩니다.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer"
            >
              다시 불러오기
            </button>
          </div>
        </div>
      )}

      {/* Minimal Top HUD Bar */}
      <TopBar
        simMode={simMode}
        onChangeSimMode={handleChangeSimMode}
        autoCutawayTour={autoCutawayTour}
        onToggleTour={() => setAutoCutawayTour((p) => !p)}
        audioEnabled={audioEnabled}
        onToggleAudio={() => setAudioEnabled((p) => !p)}
        onResetCamera={handleResetCamera}
        hoveredId={hoveredId}
        telemetry={telemetry}
      />

      {/* Subtle CARLA Corner Telemetry Strip (bottom-left, only in CARLA mode when dock is visible) */}
      {simMode === 'carla' && !dockCollapsed && (
        <div className="pointer-events-none fixed top-16 left-4 z-10 hidden sm:flex flex-col gap-1.5 rounded-xl border border-white/10 bg-[#0e131b]/95 px-3.5 py-2.5 text-xs">
          <div className="flex items-center justify-between gap-4 text-[11px] text-slate-400">
            <span>CARLA Town-01 트랙</span>
            <span className="font-mono text-sky-400">
              {driveMode === 'autopilot' ? 'AUTOPILOT' : 'MANUAL'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[11px]">
            <span className="text-slate-400">모터 RPM</span>
            <span className="text-right text-slate-100">
              {Math.round(telemetry.motorRpm).toLocaleString()}
            </span>
            <span className="text-slate-400">전륜 토크 L/R</span>
            <span className="text-right text-amber-300">
              {Math.round(telemetry.wheelTorques[0])}/{Math.round(telemetry.wheelTorques[1])} Nm
            </span>
            <span className="text-slate-400">후륜 토크 L/R</span>
            <span className="text-right text-amber-300">
              {Math.round(telemetry.wheelTorques[2])}/{Math.round(telemetry.wheelTorques[3])} Nm
            </span>
            <span className="text-slate-400">LiDAR 탐지</span>
            <span className="text-right text-sky-300">
              {telemetry.detectedObjects} 객체
              {telemetry.nearestObstacleM !== null ? ` (${telemetry.nearestObstacleM.toFixed(0)}m)` : ''}
            </span>
          </div>
        </div>
      )}

      {/* Dismissible Component Learning Inspector (only shown on click/selection) */}
      <ComponentInspector
        selectedId={selectedId}
        isolatedId={isolatedId}
        telemetry={telemetry}
        onClose={() => setSelectedId(null)}
        onSelectPart={(id) => setSelectedId(id)}
        onToggleIsolate={handleToggleIsolate}
        onFocusPart={handleFocusPart}
      />

      {/* Unified Collapsible Bottom Control Dock */}
      <BottomDock
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((p) => !p)}
        simMode={simMode}
        onChangeSimMode={handleChangeSimMode}
        driveMode={driveMode}
        onChangeDriveMode={setDriveMode}
        explodeAmount={explodeAmount}
        onChangeExplode={handleManualExplode}
        xrayAmount={xrayAmount}
        onChangeXray={setXrayAmount}
        cutawaySlice={cutawaySlice}
        onChangeCutawaySlice={setCutawaySlice}
        selectedId={selectedId}
        isolatedId={isolatedId}
        onSelectPart={(id) => setSelectedId(id)}
        onToggleIsolate={handleToggleIsolate}
        cameraPreset={cameraPreset}
        onChangeCameraPreset={setCameraPreset}
        showLidar={showLidar}
        onToggleLidar={() => setShowLidar((p) => !p)}
        showVectors={showVectors}
        onToggleVectors={() => setShowVectors((p) => !p)}
        timeOfDay={timeOfDay}
        onChangeTimeOfDay={setTimeOfDay}
        bodyColorHex={bodyColorHex}
        onChangeBodyColor={setBodyColorHex}
      />
    </main>
  );
}
