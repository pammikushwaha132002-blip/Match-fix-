import type { MatchRecord, StrategyRules } from '../types/trading';
import { DEFAULT_RULES } from './strategyEngines';

const RULES_KEY = 'matchedge_rules_v2';
const MANUAL_MATCHES_KEY = 'matchedge_manual_matches_v1';
const LAST_BACKTEST_META_KEY = 'matchedge_last_backtest_meta_v1';

export interface SavedBacktestMeta {
  fileName: string;
  runAtIst: string;
  validMatches: number;
  overTrades: number;
  overRoiPct: number;
  underTrades: number;
  underRoiPct: number;
}

export function loadRules(): StrategyRules {
  try {
    const raw = localStorage.getItem(RULES_KEY);
    if (!raw) return DEFAULT_RULES;
    const parsed = JSON.parse(raw) as Partial<StrategyRules>;
    return { ...DEFAULT_RULES, ...parsed };
  } catch {
    return DEFAULT_RULES;
  }
}

export function saveRules(rules: StrategyRules): void {
  try {
    localStorage.setItem(RULES_KEY, JSON.stringify(rules));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadManualMatches(): MatchRecord[] {
  try {
    const raw = localStorage.getItem(MANUAL_MATCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveManualMatches(matches: MatchRecord[]): void {
  try {
    localStorage.setItem(MANUAL_MATCHES_KEY, JSON.stringify(matches));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLastBacktestMeta(): SavedBacktestMeta | null {
  try {
    const raw = localStorage.getItem(LAST_BACKTEST_META_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedBacktestMeta;
  } catch {
    return null;
  }
}

export function saveLastBacktestMeta(meta: SavedBacktestMeta): void {
  try {
    localStorage.setItem(LAST_BACKTEST_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}
