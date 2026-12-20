import React from 'react';
import AnimatedNumber from './AnimatedNumber';

export default function ExecutiveHeroCard({
  title,
  value,
  prefix = '',
  suffix = '',
  decimals = 0,
  icon: Icon,
  trend,
  trendPositive = true,
  subtitle,
  variant = 'blue'
}) {
  const variantStyles = {
    blue: 'border-blue-200 bg-[#eef4ff] text-[#1e40af]',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    amber: 'border-amber-200 bg-amber-50 text-amber-700',
    cyan: 'border-cyan-200 bg-cyan-50 text-cyan-700',
    rose: 'border-rose-200 bg-rose-50 text-rose-700'
  };

  return (
    <div className="bg-white rounded-[28px] border border-slate-200/90 p-6 relative overflow-hidden group hover:border-blue-300 transition-all shadow-[0_12px_32px_-8px_rgba(15,23,42,0.06)]">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="space-y-1">
          <span className="text-[12px] font-bold uppercase tracking-wider text-slate-500 block">
            {title}
          </span>
          <div className="flex items-baseline gap-2.5 pt-1">
            <div className="text-[32px] sm:text-[36px] font-extrabold tracking-tight text-slate-900 font-mono tabular-nums leading-none">
              <AnimatedNumber
                value={value}
                prefix={prefix}
                suffix={suffix}
                decimals={decimals}
              />
            </div>
            {trend && (
              <span
                className={`text-xs font-bold font-mono px-2.5 py-0.5 rounded-full ${
                  trendPositive
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {trend}
              </span>
            )}
          </div>
        </div>

        {Icon && (
          <div
            className={`w-13 h-13 rounded-[18px] border flex items-center justify-center shrink-0 ${
              variantStyles[variant] || variantStyles.blue
            }`}
          >
            <Icon size={22} strokeWidth={2} />
          </div>
        )}
      </div>

      {subtitle && (
        <p className="text-[13.5px] font-medium text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
          {subtitle}
        </p>
      )}
    </div>
  );
}
