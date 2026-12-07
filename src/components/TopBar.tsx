import { Play, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { COMPONENT_BY_ID, ComponentId, SimMode, SimTelemetry } from '../data/evComponents';

interface TopBarProps {
  simMode: SimMode;
  onChangeSimMode: (mode: SimMode) => void;
  autoCutawayTour: boolean;
  onToggleTour: () => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  onResetCamera: () => void;
  hoveredId: ComponentId | null;
  telemetry: SimTelemetry;
}

export function TopBar({
  simMode,
  onChangeSimMode,
  autoCutawayTour,
  onToggleTour,
  audioEnabled,
  onToggleAudio,
  onResetCamera,
  hoveredId,
  telemetry,
}: TopBarProps) {
  const hoveredPart = hoveredId ? COMPONENT_BY_ID[hoveredId] : null;

  return (
    <header className="pointer-events-none fixed top-0 left-0 right-0 z-20 flex items-center justify-between gap-6 px-5 py-3.5">
      {/* Zone 1: Single-line brand title */}
      <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-white/10 bg-[#0e131b]/95 px-4 py-2">
        <span className="text-sm font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          Rivian R1T Cutaway
        </span>
        <span className="hidden sm:inline text-xs text-slate-400 whitespace-nowrap shrink-0">
          · Quad-Motor EV Lab
        </span>
      </div>

      {/* Zone 2: Clean Mode Switcher + Live Context Readout */}
      <div className="pointer-events-auto flex items-center gap-4">
        <div
          className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0e131b]/95 p-1"
          role="tablist"
          aria-label="시뮬레이션 모드"
        >
          <button
            type="button"
            role="tab"
            aria-selected={simMode === 'studio'}
            onClick={() => onChangeSimMode('studio')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              simMode === 'studio'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            스튜디오 분해 뷰
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={simMode === 'carla'}
            onClick={() => onChangeSimMode('carla')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              simMode === 'carla'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            CARLA 주행 시뮬레이션
          </button>
        </div>

        {/* Dynamic contextual readout: Hover hint or CARLA live speed/power */}
        {hoveredPart ? (
          <div className="hidden lg:flex items-center gap-2 rounded-xl border border-white/10 bg-[#0e131b]/95 px-3.5 py-2 text-xs text-slate-200 whitespace-nowrap shrink-0">
            <span className="font-mono text-amber-400">{hoveredPart.code}</span>
            <span>{hoveredPart.nameKo}</span>
            <span className="text-slate-400">· 클릭하여 학습</span>
          </div>
        ) : simMode === 'carla' ? (
          <div className="hidden md:flex items-center gap-4 rounded-xl border border-white/10 bg-[#0e131b]/95 px-4 py-2 text-xs font-mono whitespace-nowrap shrink-0">
            <span className="text-slate-100 font-semibold">
              {telemetry.speedKmh.toFixed(0)} <span className="text-slate-400 font-normal">km/h</span>
            </span>
            <span className="text-slate-600">/</span>
            <span className={telemetry.regenActive ? 'text-emerald-400' : 'text-amber-400'}>
              {telemetry.powerKw >= 0 ? '+' : ''}
              {telemetry.powerKw.toFixed(0)} kW
            </span>
            <span className="text-slate-600">/</span>
            <span className="text-slate-300">SoC {telemetry.batterySoc.toFixed(1)}%</span>
          </div>
        ) : null}
      </div>

      {/* Zone 3: Primary action + utility icon buttons */}
      <div className="pointer-events-auto flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleTour}
          className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            autoCutawayTour
              ? 'border-amber-400/60 bg-amber-400 text-slate-950'
              : 'border-white/10 bg-[#0e131b]/95 text-slate-100 hover:border-white/25'
          }`}
        >
          {autoCutawayTour ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{autoCutawayTour ? '분해 정지' : '자동 분해 시퀀스'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleAudio}
          title={audioEnabled ? '구동음 끄기' : '구동음 켜기'}
          aria-label={audioEnabled ? '구동음 끄기' : '구동음 켜기'}
          className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
            audioEnabled
              ? 'border-amber-400/50 bg-[#17202b] text-amber-400'
              : 'border-white/10 bg-[#0e131b]/95 text-slate-400 hover:text-slate-100'
          }`}
        >
          {audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onResetCamera}
          title="카메라 초기화"
          aria-label="카메라 초기화"
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#0e131b]/95 text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
