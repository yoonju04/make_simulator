import { useState } from 'react';
import { ChevronDown, ChevronUp, Layers, Compass, SlidersHorizontal } from 'lucide-react';
import {
  CameraPreset,
  ComponentId,
  DriveMode,
  EV_COMPONENTS,
  SimMode,
  TimeOfDay,
} from '../data/evComponents';

type DockTab = 'cutaway' | 'parts' | 'carla';

const PAINT_FINISHES = [
  { name: 'Forest Green', hex: 0x264438, css: '#264438' },
  { name: 'Rivian Blue', hex: 0x1d5f8a, css: '#1d5f8a' },
  { name: 'El Cap Granite', hex: 0x4b5563, css: '#4b5563' },
  { name: 'Compass Yellow', hex: 0xc99616, css: '#c99616' },
  { name: 'Glacier White', hex: 0xd8dee6, css: '#d8dee6' },
];

const CAMERA_PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'orbit', label: '3/4 오빗' },
  { id: 'chase', label: '추적 Chase' },
  { id: 'chassis', label: '하부 섀시' },
  { id: 'lidar', label: 'LiDAR 탑뷰' },
  { id: 'cockpit', label: '운전석' },
];

interface BottomDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  simMode: SimMode;
  onChangeSimMode: (mode: SimMode) => void;
  driveMode: DriveMode;
  onChangeDriveMode: (mode: DriveMode) => void;
  explodeAmount: number;
  onChangeExplode: (val: number) => void;
  xrayAmount: number;
  onChangeXray: (val: number) => void;
  cutawaySlice: number;
  onChangeCutawaySlice: (val: number) => void;
  selectedId: ComponentId | null;
  isolatedId: ComponentId | null;
  onSelectPart: (id: ComponentId | null) => void;
  onToggleIsolate: (id: ComponentId) => void;
  cameraPreset: CameraPreset;
  onChangeCameraPreset: (preset: CameraPreset) => void;
  showLidar: boolean;
  onToggleLidar: () => void;
  showVectors: boolean;
  onToggleVectors: () => void;
  timeOfDay: TimeOfDay;
  onChangeTimeOfDay: (tod: TimeOfDay) => void;
  bodyColorHex: number;
  onChangeBodyColor: (hex: number) => void;
}

export function BottomDock({
  collapsed,
  onToggleCollapse,
  simMode,
  onChangeSimMode,
  driveMode,
  onChangeDriveMode,
  explodeAmount,
  onChangeExplode,
  xrayAmount,
  onChangeXray,
  cutawaySlice,
  onChangeCutawaySlice,
  selectedId,
  isolatedId,
  onSelectPart,
  onToggleIsolate,
  cameraPreset,
  onChangeCameraPreset,
  showLidar,
  onToggleLidar,
  showVectors,
  onToggleVectors,
  timeOfDay,
  onChangeTimeOfDay,
  bodyColorHex,
  onChangeBodyColor,
}: BottomDockProps) {
  const [activeTab, setActiveTab] = useState<DockTab>('cutaway');

  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-20 w-[min(940px,95vw)] -translate-x-1/2 flex flex-col items-center">
      {/* Attached Collapse / Expand Handle (Zen Mode) */}
      <button
        type="button"
        onClick={onToggleCollapse}
        className="pointer-events-auto flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/10 bg-[#0e131b]/95 px-3.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
      >
        {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        <span>{collapsed ? '컨트롤 펼치기 (H)' : '컨트롤 숨기기 (H)'}</span>
      </button>

      {/* Main Dock Container */}
      <div
        className={`pointer-events-auto w-full rounded-2xl border border-white/10 bg-[#0e131b]/95 transition-transform duration-200 ease-out ${
          collapsed ? 'translate-y-[120%] h-0 overflow-hidden border-0' : 'translate-y-0'
        }`}
      >
        {/* Dock Tab Row + Camera Presets */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('cutaway')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'cutaway'
                  ? 'bg-white/12 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>분해 · 컷어웨이</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('parts')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'parts'
                  ? 'bg-white/12 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>부품별 학습 (10)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('carla')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'carla'
                  ? 'bg-white/12 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>CARLA 주행 · 센서</span>
            </button>
          </div>

          {/* Camera Preset Strip */}
          <div className="flex items-center gap-1 overflow-x-auto">
            {CAMERA_PRESETS.map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => onChangeCameraPreset(cam.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  cameraPreset === cam.id
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab Panel Body */}
        <div className="px-4 py-3">
          {activeTab === 'cutaway' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              {/* Sliders Column */}
              <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">부품 분해 (Explode)</span>
                    <span className="font-mono text-amber-400">{Math.round(explodeAmount * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(explodeAmount * 100)}
                    onChange={(e) => onChangeExplode(Number(e.target.value) / 100)}
                    className="sim-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">차체 X-Ray 투시</span>
                    <span className="font-mono text-amber-400">{Math.round(xrayAmount * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(xrayAmount * 100)}
                    onChange={(e) => onChangeXray(Number(e.target.value) / 100)}
                    className="sim-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">단면 절단 (Cutaway)</span>
                    <span className="font-mono text-amber-400">{Math.round(cutawaySlice * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(cutawaySlice * 100)}
                    onChange={(e) => onChangeCutawaySlice(Number(e.target.value) / 100)}
                    className="sim-slider w-full"
                  />
                </label>
              </div>

              {/* Presets + Paint Swatches */}
              <div className="md:col-span-4 flex flex-wrap items-center justify-between md:justify-end gap-2 border-t md:border-t-0 md:border-l border-white/10 pt-2.5 md:pt-0 md:pl-4">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeExplode(0);
                      onChangeXray(0);
                      onChangeCutawaySlice(0);
                    }}
                    className="rounded-md bg-white/8 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/15 whitespace-nowrap cursor-pointer"
                  >
                    조립
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeExplode(0.85);
                      onChangeXray(0);
                      onChangeCutawaySlice(0);
                    }}
                    className="rounded-md bg-white/8 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/15 whitespace-nowrap cursor-pointer"
                  >
                    전체 분해
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeExplode(0);
                      onChangeXray(0.82);
                      onChangeCutawaySlice(0);
                    }}
                    className="rounded-md bg-white/8 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/15 whitespace-nowrap cursor-pointer"
                  >
                    X-Ray
                  </button>
                </div>

                <div className="flex items-center gap-1.5" aria-label="외장 도장 색상">
                  {PAINT_FINISHES.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      title={p.name}
                      aria-label={p.name}
                      onClick={() => onChangeBodyColor(p.hex)}
                      style={{ backgroundColor: p.css }}
                      className={`h-5 w-5 rounded-full border transition-transform cursor-pointer ${
                        bodyColorHex === p.hex
                          ? 'border-amber-400 scale-115'
                          : 'border-white/25 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'parts' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>차량 3D 부품을 직접 클릭하거나 아래에서 선택해 실시간 작동 원리를 학습하세요.</span>
                {isolatedId && (
                  <button
                    type="button"
                    onClick={() => onToggleIsolate(isolatedId)}
                    className="text-amber-400 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    전체 부품 다시 보기
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {EV_COMPONENTS.map((part) => {
                  const isSelected = selectedId === part.id;
                  const isIsolated = isolatedId === part.id;
                  return (
                    <button
                      key={part.id}
                      type="button"
                      onClick={() => onSelectPart(part.id)}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-amber-400/70 bg-amber-400/12 text-white'
                          : 'border-white/8 bg-white/[0.03] text-slate-300 hover:border-white/20 hover:text-white'
                      }`}
                    >
                      <div className="min-w-0 truncate">
                        <span className="font-mono text-[10px] text-slate-400 mr-1.5">
                          {part.code}
                        </span>
                        <span className="text-xs font-medium">{part.category}</span>
                      </div>
                      {isIsolated && (
                        <span className="text-[10px] font-mono text-amber-400 shrink-0">단독</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'carla' && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              {/* Drive Mode & Environment */}
              <div className="flex flex-wrap items-center gap-3">
                {simMode !== 'carla' && (
                  <button
                    type="button"
                    onClick={() => onChangeSimMode('carla')}
                    className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 whitespace-nowrap cursor-pointer"
                  >
                    CARLA 트랙으로 출발
                  </button>
                )}

                <div className="flex items-center gap-1 rounded-lg bg-white/6 p-0.5">
                  <button
                    type="button"
                    onClick={() => onChangeDriveMode('autopilot')}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      driveMode === 'autopilot'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    CARLA 자율주행
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeDriveMode('manual')}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      driveMode === 'manual'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    수동 주행 (WASD)
                  </button>
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-white/6 p-0.5">
                  <button
                    type="button"
                    onClick={() => onChangeTimeOfDay('day')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      timeOfDay === 'day' ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    주간
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTimeOfDay('dusk')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      timeOfDay === 'dusk' ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    황혼
                  </button>
                </div>
              </div>

              {/* Visualization Toggles */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleLidar}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    showLidar
                      ? 'border-sky-400/60 bg-sky-500/15 text-sky-300'
                      : 'border-white/10 bg-white/5 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  LiDAR 포인트클라우드 {showLidar ? 'ON' : 'OFF'}
                </button>

                <button
                  type="button"
                  onClick={onToggleVectors}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    showVectors
                      ? 'border-amber-400/60 bg-amber-400/15 text-amber-300'
                      : 'border-white/10 bg-white/5 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  토크 벡터 · HV 흐름 {showVectors ? 'ON' : 'OFF'}
                </button>
              </div>

              {driveMode === 'manual' && simMode === 'carla' && (
                <div className="w-full text-[11px] text-slate-400 font-mono">
                  조작: W/↑ 가속 · S/↓ 감속 및 후진 · A/D 조향 · Space 브레이크 · 주행 중에도 분해/X-Ray 슬라이더 조작 가능
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
