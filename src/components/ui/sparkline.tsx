interface SparklineProps {
  points: Array<{ x: number; y: number; label?: string }>;
  width?: number;
  height?: number;
  color?: string;
  refLow?: number | null;
  refHigh?: number | null;
  yUnit?: string;
}

/**
 * Simple inline SVG sparkline with optional reference range shading.
 * Sorts points by x asc, scales y to [0, 100], renders a polyline + dots.
 */
export function Sparkline({
  points,
  width = 320,
  height = 80,
  color = 'var(--accent)',
  refLow,
  refHigh,
  yUnit,
}: SparklineProps) {
  if (points.length === 0) {
    return (
      <div className="muted text-sm" style={{ height, display: 'grid', placeItems: 'center' }}>
        No data yet.
      </div>
    );
  }
  const sorted = [...points].sort((a, b) => a.x - b.x);
  const xs = sorted.map((p) => p.x);
  const ys = sorted.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const padded = [...ys];
  if (refLow != null) padded.push(refLow);
  if (refHigh != null) padded.push(refHigh);
  const minY = Math.min(...padded);
  const maxY = Math.max(...padded);
  const yRange = Math.max(0.0001, maxY - minY);
  const xRange = Math.max(0.0001, maxX - minX);
  const pad = 6;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;

  const scaleX = (v: number) => pad + (innerW * (v - minX)) / xRange;
  const scaleY = (v: number) => pad + innerH - (innerH * (v - minY)) / yRange;

  const refLowY = refLow != null ? scaleY(refLow) : null;
  const refHighY = refHigh != null ? scaleY(refHigh) : null;

  const path = sorted.map((p, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(p.x)} ${scaleY(p.y)}`).join(' ');

  const last = sorted[sorted.length - 1];
  const lastInRange = (refLow == null || last.y >= refLow) && (refHigh == null || last.y <= refHigh);

  return (
    <div>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }}>
        {refLowY != null && refHighY != null && (
          <rect
            x={pad}
            y={Math.min(refLowY, refHighY)}
            width={innerW}
            height={Math.abs(refLowY - refHighY)}
            fill="var(--success-soft)"
            opacity="0.45"
          />
        )}
        {refLowY != null && (
          <line x1={pad} x2={pad + innerW} y1={refLowY} y2={refLowY} stroke="var(--success)" strokeDasharray="3 3" strokeWidth={1} opacity={0.6} />
        )}
        {refHighY != null && (
          <line x1={pad} x2={pad + innerW} y1={refHighY} y2={refHighY} stroke="var(--success)" strokeDasharray="3 3" strokeWidth={1} opacity={0.6} />
        )}
        <path d={path} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
        {sorted.map((p, i) => (
          <circle key={i} cx={scaleX(p.x)} cy={scaleY(p.y)} r={2.3} fill={color}>
            <title>{`${p.label ?? new Date(p.x).toLocaleDateString()} : ${p.y}${yUnit ?? ''}`}</title>
          </circle>
        ))}
      </svg>
      <div className="flex-row justify-between text-sm muted mt-4">
        <span>{new Date(minX).toLocaleDateString()}</span>
        <span style={{ color: lastInRange ? 'var(--success)' : 'var(--danger)' }}>
          Latest: <strong>{last.y}{yUnit ?? ''}</strong>
        </span>
        <span>{new Date(maxX).toLocaleDateString()}</span>
      </div>
    </div>
  );
}
