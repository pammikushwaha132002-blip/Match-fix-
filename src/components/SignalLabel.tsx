import { CheckCircle2, Clock, ShieldOff, AlertCircle } from 'lucide-react';
import type { ConfidenceLevel, PressureLevel, SignalStatus } from '../types/trading';

interface SignalLabelProps {
  signal: SignalStatus;
  compact?: boolean;
  confidencePct?: number | null;
}

export function SignalLabel({ signal, compact = false, confidencePct }: SignalLabelProps) {
  const confText =
    confidencePct !== null && confidencePct !== undefined && signal !== 'DATA UNAVAILABLE'
      ? ` ${confidencePct}%`
      : '';

  if (signal === 'ENTER') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tracking-wide text-[#4ADE80] whitespace-nowrap shrink-0 tabular-nums">
        <CheckCircle2 className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} aria-hidden="true" />
        ENTER{!compact && confText ? <span className="text-[#4ADE80]/80 font-normal">·{confText}</span> : null}
      </span>
    );
  }
  if (signal === 'WAIT') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tracking-wide text-[#FBBF24] whitespace-nowrap shrink-0 tabular-nums">
        <Clock className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} aria-hidden="true" />
        WAIT{!compact && confText ? <span className="text-[#FBBF24]/80 font-normal">·{confText}</span> : null}
      </span>
    );
  }
  if (signal === 'AVOID') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tracking-wide text-[#F87171] whitespace-nowrap shrink-0 tabular-nums">
        <ShieldOff className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} aria-hidden="true" />
        AVOID{!compact && confText ? <span className="text-[#F87171]/80 font-normal">·{confText}</span> : null}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium tracking-wide text-[#8A9BB0] whitespace-nowrap shrink-0">
      <AlertCircle className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} aria-hidden="true" />
      DATA UNAVAILABLE
    </span>
  );
}

export function ConfidenceText({ level, pct }: { level: ConfidenceLevel; pct: number | null }) {
  if (level === 'UNAVAILABLE' || pct === null) {
    return <span className="font-mono text-xs text-[#708299]">N/A</span>;
  }
  const color = level === 'HIGH' ? 'text-[#4ADE80]' : level === 'MEDIUM' ? 'text-[#FBBF24]' : 'text-[#A2B1C4]';
  return (
    <span className={`font-mono text-xs font-medium tabular-nums ${color}`}>
      {level.charAt(0) + level.slice(1).toLowerCase()} ({pct}%)
    </span>
  );
}

export function PressureText({ level }: { level?: PressureLevel }) {
  if (!level || level === 'UNAVAILABLE') {
    return <span className="font-mono text-xs text-[#708299]">Unavailable</span>;
  }
  if (level === 'LOW') {
    return <span className="font-mono text-xs font-semibold text-[#4ADE80]">Low Pressure</span>;
  }
  if (level === 'MODERATE') {
    return <span className="font-mono text-xs font-semibold text-[#FBBF24]">Moderate Pressure</span>;
  }
  return <span className="font-mono text-xs font-semibold text-[#F87171]">High Danger</span>;
}

export function signalRowAccent(signal: SignalStatus): string {
  if (signal === 'ENTER') return 'hover:bg-[#16A34A]/[0.07]';
  if (signal === 'WAIT') return 'hover:bg-[#D97706]/[0.06]';
  if (signal === 'AVOID') return 'hover:bg-[#DC2626]/[0.06]';
  return 'hover:bg-[#1D2735]';
}
