import type { ZoneMetric } from '../../types/classroom';

interface Props {
  zones: ZoneMetric[];
}

export function ZoneMatrixChart({ zones }: Props) {
  if (zones.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-ink-muted">
        Zone metrics appear once a session has occupancy data.
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {zones.map((zone) => {
        const eng = Math.max(0, Math.min(100, Math.round(zone.avgEngagement)));
        const barColor =
          eng >= 75 ? 'bg-accent' : eng >= 60 ? 'bg-cyan-700' : 'bg-amber-600';

        return (
          <div key={zone.zone} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-medium text-ink truncate">{zone.zone}</span>
                <span className="text-ink-muted tabular-nums whitespace-nowrap">
                  {zone.activeTracks}/{zone.capacity} seated
                </span>
              </div>
              <span className="font-mono font-medium text-ink tabular-nums whitespace-nowrap">
                {eng}
              </span>
            </div>
            <div className="h-2 w-full bg-subtle rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-transform duration-300 origin-left ${barColor}`}
                style={{ width: `${eng}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
