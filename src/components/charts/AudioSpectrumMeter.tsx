interface Props {
  bars: number[];
  rms: number;
  speechBandRatio: number;
  speechActive: boolean;
}

export function AudioSpectrumMeter({ bars, rms, speechBandRatio, speechActive }: Props) {
  const safeBars = bars.length === 16 ? bars : new Array<number>(16).fill(0.05);

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-xs font-medium text-ink">
          Acoustic energy spectrum
        </div>
        <div className="text-xs font-mono tabular-nums text-ink-secondary">
          {speechActive ? 'Speech band active' : 'Low / ambient'}
        </div>
      </div>

      <div className="flex items-end gap-1.5 h-20 px-3 py-2.5 bg-subtle rounded-lg border border-hairline">
        {safeBars.map((val, i) => {
          const pct = Math.max(8, Math.min(100, Math.round(val * 100)));
          const inSpeechBand = i >= 2 && i <= 11;
          return (
            <div
              key={i}
              className="flex-1 rounded-xs transition-opacity duration-100"
              style={{
                height: `${pct}%`,
                backgroundColor: speechActive && inSpeechBand ? '#0E7490' : inSpeechBand ? '#64748B' : '#CBD5E1',
              }}
            />
          );
        })}
      </div>

      <div className="flex items-center justify-between text-xs text-ink-muted font-mono tabular-nums">
        <span>RMS {(rms * 100).toFixed(0)}%</span>
        <span>300–3400 Hz share {Math.round(speechBandRatio * 100)}%</span>
      </div>
    </div>
  );
}
