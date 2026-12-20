import React from 'react';

export default function VerticalBarChart({ data = [], height = 180 }) {
  if (!data || data.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-slate-500">
        Sem dados para exibição do gráfico.
      </div>
    );
  }

  const maxValue = Math.max(...data.map(d => d.value), 1);

  return (
    <div className="w-full flex items-end gap-3 pt-4" style={{ height: `${height}px` }}>
      {data.map((item, idx) => {
        const heightPct = Math.round((item.value / maxValue) * 100);
        return (
          <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group">
            <div className="text-[10px] font-mono text-slate-600 opacity-0 group-hover:opacity-100 transition-opacity font-semibold">
              {item.formattedValue || item.value}
            </div>
            <div className="w-full max-w-[36px] bg-slate-100 border border-slate-200 rounded-t-md overflow-hidden flex items-end relative h-full">
              <div
                className="w-full rounded-t-md transition-all duration-500"
                style={{
                  height: `${heightPct}%`,
                  backgroundColor: item.color || '#2563eb'
                }}
              />
            </div>
            <span className="text-[11px] text-slate-600 font-semibold truncate max-w-[70px] text-center">
              {item.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
