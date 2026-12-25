export const IST_TIMEZONE = 'Asia/Kolkata';

export function formatIstDateYmd(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getTodayIstYmd(): string {
  return formatIstDateYmd(new Date());
}

export function getTomorrowIstYmd(): string {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return formatIstDateYmd(tomorrow);
}

export function formatIstTime(isoString: string | null | undefined): string {
  if (!isoString) return 'Time N/A';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'Time N/A';
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: IST_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
      .format(d)
      .toUpperCase() + ' IST'
  );
}

export function formatIstDateTime(isoOrDate?: string | Date | null): string {
  const d = isoOrDate ? (isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate)) : new Date();
  if (Number.isNaN(d.getTime())) return 'DATA UNAVAILABLE';
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: IST_TIMEZONE,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
      .format(d)
      .toUpperCase() + ' IST'
  );
}

export function formatIstShortDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d, 6, 30));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(dt);
}

export function formatInr(amount: number | null | undefined, options?: { showSign?: boolean; decimals?: number }): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '₹—';
  }
  const decimals = options?.decimals ?? 0;
  const absVal = Math.abs(amount);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(absVal);

  if (amount < 0) return `-₹${formatted}`;
  if (options?.showSign && amount > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

export function formatOdds(odds: number | null | undefined): string {
  if (odds === null || odds === undefined || !Number.isFinite(odds) || odds <= 1) {
    return 'N/A';
  }
  return odds.toFixed(2);
}

export function formatPct(val: number | null | undefined, decimals: number = 1): string {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return 'N/A';
  }
  return `${val.toFixed(decimals)}%`;
}

export function parseNullableNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (str === '' || str.toLowerCase() === 'na' || str.toLowerCase() === 'n/a' || str === '-') {
    return null;
  }
  const num = Number(str);
  return Number.isFinite(num) ? num : null;
}

export function playSignalChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // Ignore audio context blocks silently
  }
}

export function sendBrowserSignalNotification(title: string, body: string): void {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  } catch {
    // Ignore unsupported environments
  }
}
