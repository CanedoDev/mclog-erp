import React from 'react';

export default function PieChart({ data = [], size = 160 }) {
  if (!data || data.length === 0 || !data.some(item => Number(item.value) > 0)) {
    return (
      <div className="h-40 flex items-center justify-center text-xs text-slate-500">
        Sem dados para distribuição.
      </div>
    );
  }

  const total = data.reduce((acc, curr) => acc + Math.max(0, Number(curr.value) || 0), 0);
  let cumulativeAngle = 0;

  const slices = data.map((item) => {
    const fraction = (item.value || 0) / total;
    const angle = fraction * 360;
    const startAngle = cumulativeAngle;
    const endAngle = cumulativeAngle + angle;
    cumulativeAngle += angle;

    const x1 = 50 + 40 * Math.cos((Math.PI * (startAngle - 90)) / 180);
    const y1 = 50 + 40 * Math.sin((Math.PI * (startAngle - 90)) / 180);
    const x2 = 50 + 40 * Math.cos((Math.PI * (endAngle - 90)) / 180);
    const y2 = 50 + 40 * Math.sin((Math.PI * (endAngle - 90)) / 180);
    const largeArc = angle > 180 ? 1 : 0;

    const pathData = fraction === 1
      ? `M 50 10 A 40 40 0 1 1 49.99 10 Z`
      : `M 50 50 L ${x1} ${y1} A 40 40 0 ${largeArc} 1 ${x2} ${y2} Z`;

    return {
      ...item,
      pathData,
      percentage: Math.round(fraction * 100)
    };
  });

  return (
    <div className="flex items-center gap-6">
      <svg width={size} height={size} viewBox="0 0 100 100" className="shrink-0">
        {slices.map((slice, i) => (
          <path
            key={i}
            d={slice.pathData}
            fill={slice.color || '#2563eb'}
            stroke="#ffffff"
            strokeWidth="2"
            className="hover:opacity-85 transition-opacity cursor-pointer"
          />
        ))}
        {/* Inner cutout for donut chart in Light Mode */}
        <circle cx="50" cy="50" r="24" fill="#ffffff" />
      </svg>

      <div className="space-y-2 flex-1">
        {slices.map((slice, i) => (
          <div key={i} className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: slice.color || '#2563eb' }} />
              <span className="text-slate-700 font-medium truncate max-w-[120px]">{slice.label}</span>
            </div>
            <span className="font-mono text-slate-900 font-bold">{slice.percentage}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}
