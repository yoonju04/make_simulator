import { Eye, EyeOff, Focus, X } from 'lucide-react';
import { COMPONENT_BY_ID, ComponentId, SimTelemetry } from '../data/evComponents';

interface ComponentInspectorProps {
  selectedId: ComponentId | null;
  isolatedId: ComponentId | null;
  telemetry: SimTelemetry;
  onClose: () => void;
  onSelectPart: (id: ComponentId) => void;
  onToggleIsolate: (id: ComponentId) => void;
  onFocusPart: (id: ComponentId) => void;
}

export function ComponentInspector({
  selectedId,
  isolatedId,
  telemetry,
  onClose,
  onSelectPart,
  onToggleIsolate,
  onFocusPart,
}: ComponentInspectorProps) {
  if (!selectedId) return null;

  const part = COMPONENT_BY_ID[selectedId];
  const isIsolated = isolatedId === selectedId;
  const liveMetrics = part.getLiveMetrics(telemetry);

  return (
    <aside
      aria-label="선택된 부품 엔지니어링 정보"
      className="pointer-events-auto fixed top-16 right-4 z-20 flex max-h-[calc(100vh-225px)] w-[min(352px,calc(100vw-32px))] flex-col rounded-2xl border border-white/10 bg-[#0e131b]/95 text-slate-100"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-mono text-amber-400">{part.code}</span>
            <span aria-hidden="true">·</span>
            <span>{part.category}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{part.nameEn}</span>
          </div>
          <h2 className="mt-1 text-base font-semibold leading-snug text-white">
            {part.nameKo}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="정보 패널 닫기"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="thin-scroll flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
        {/* Action Bar */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleIsolate(part.id)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              isIsolated
                ? 'border-amber-400 bg-amber-400 text-slate-950'
                : 'border-white/12 bg-white/5 text-slate-200 hover:bg-white/10'
            }`}
          >
            {isIsolated ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{isIsolated ? '전체 차량 복원' : '이 부품만 단독 보기'}</span>
          </button>

          <button
            type="button"
            onClick={() => onFocusPart(part.id)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Focus className="w-3.5 h-3.5" />
            <span>포커스</span>
          </button>
        </div>

        {/* Live Telemetry Readout for this Specific Component */}
        <div className="border-t border-white/8 pt-3">
          <div className="text-xs font-medium text-slate-400 mb-2">실시간 동작 계측</div>
          <div className="grid grid-cols-1 gap-1.5">
            {liveMetrics.map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between border-b border-white/6 py-1 text-xs"
              >
                <span className="text-slate-400">{m.label}</span>
                <span className="font-mono font-medium text-amber-300">{m.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Summary & Engineering Learning Notes */}
        <div className="border-t border-white/8 pt-3 space-y-2">
          <p className="text-xs leading-relaxed text-slate-200">{part.summary}</p>
          <ul className="space-y-1.5 text-xs leading-relaxed text-slate-400 list-disc pl-4">
            {part.engineeringDetails.map((detail, idx) => (
              <li key={idx}>{detail}</li>
            ))}
          </ul>
        </div>

        {/* Technical Specifications Table */}
        <div className="border-t border-white/8 pt-3">
          <div className="text-xs font-medium text-slate-400 mb-2">Rivian R1T 제원</div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
            {part.specs.map((sp) => (
              <div key={sp.label} className="min-w-0">
                <dt className="text-[11px] text-slate-500">{sp.label}</dt>
                <dd className="font-mono text-slate-200 truncate" title={sp.value}>
                  {sp.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Connected Subsystems Chain */}
        <div className="border-t border-white/8 pt-3">
          <div className="text-xs font-medium text-slate-400 mb-2">연동 하위 시스템</div>
          <div className="flex flex-wrap gap-1.5">
            {part.relatedIds.map((rid) => {
              const rel = COMPONENT_BY_ID[rid];
              return (
                <button
                  key={rid}
                  type="button"
                  onClick={() => onSelectPart(rid)}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-slate-300 hover:border-amber-400/50 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  {rel.code}. {rel.category}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}
