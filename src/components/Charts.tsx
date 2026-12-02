import React, { useState } from 'react';
import { CostCentreSummary, DashboardAnalytics } from '../types/fico.ts';
import { formatINR, formatINRCompact } from '../utils/format.ts';

type TimeBucket = DashboardAnalytics['timeSeries'][number];

export const RevenueExpenseChart: React.FC<{ data: TimeBucket[] }> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(100000, ...data.flatMap((d) => [d.revenue, d.expenses]));
  const yCeiling = Math.ceil(maxVal / 500000) * 500000;

  const chartHeight = 210;
  const chartWidth = 640;
  const padLeft = 64;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 32;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const groupW = plotW / Math.max(1, data.length);
  const barW = Math.min(20, groupW * 0.28);

  return (
    <div className="relative w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-5 text-xs text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#0A6ED1]" />
            Revenue
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-slate-400" />
            Expenses
          </span>
        </div>
        {hoveredIdx !== null && data[hoveredIdx] && (
          <div className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded">
            {data[hoveredIdx].label}: Rev {formatINRCompact(data[hoveredIdx].revenue)} · Exp{' '}
            {formatINRCompact(data[hoveredIdx].expenses)}
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="w-full h-56 overflow-visible select-none"
        role="img"
        aria-label="Revenue versus Expenses Chart"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padTop + plotH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={chartWidth - padRight}
                y1={y}
                y2={y}
                stroke="#E2E8F0"
                strokeDasharray={t === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono"
              >
                {t === 0 ? '₹0' : formatINRCompact(yCeiling * t)}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const cx = padLeft + groupW * idx + groupW / 2;
          const revH = (d.revenue / yCeiling) * plotH;
          const expH = (d.expenses / yCeiling) * plotH;
          const isHovered = hoveredIdx === idx;

          return (
            <g
              key={d.bucketKey}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              {isHovered && (
                <rect
                  x={cx - groupW / 2 + 2}
                  y={padTop}
                  width={groupW - 4}
                  height={plotH}
                  fill="#EFF6FF"
                  rx={4}
                />
              )}
              <rect
                x={cx - barW - 2}
                y={padTop + plotH - revH}
                width={barW}
                height={Math.max(1, revH)}
                fill="#0A6ED1"
                rx={2}
              />
              <rect
                x={cx + 2}
                y={padTop + plotH - expH}
                width={barW}
                height={Math.max(1, expH)}
                fill="#94A3B8"
                rx={2}
              />
              <text
                x={cx}
                y={chartHeight - 10}
                textAnchor="middle"
                className={`text-[11px] font-medium ${
                  isHovered ? 'fill-[#0A6ED1]' : 'fill-slate-500'
                }`}
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const ProfitLossTrendChart: React.FC<{ data: TimeBucket[] }> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const allVals = data.flatMap((d) => [d.grossProfit, d.netProfit, 0]);
  const maxVal = Math.max(100000, ...allVals);
  const minVal = Math.min(0, ...allVals);
  const span = Math.max(100000, maxVal - minVal);

  const chartHeight = 210;
  const chartWidth = 560;
  const padLeft = 64;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 32;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW / 2;

  const yOf = (val: number) => padTop + plotH * (1 - (val - minVal) / span);
  const zeroY = yOf(0);

  const grossPts = data.map((d, i) => `${padLeft + (data.length > 1 ? i * stepX : plotW / 2)},${yOf(d.grossProfit)}`).join(' ');
  const netPts = data.map((d, i) => `${padLeft + (data.length > 1 ? i * stepX : plotW / 2)},${yOf(d.netProfit)}`).join(' ');

  return (
    <div className="relative w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-5 text-xs text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-0.5 bg-[#0A6ED1]" />
            Gross Profit
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-0.5 bg-[#16A34A]" />
            Net Profit
          </span>
        </div>
        {hoveredIdx !== null && data[hoveredIdx] && (
          <div className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded">
            {data[hoveredIdx].label}: Gross {formatINRCompact(data[hoveredIdx].grossProfit)} · Net{' '}
            {formatINRCompact(data[hoveredIdx].netProfit)}
          </div>
        )}
      </div>

      <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="w-full h-56 overflow-visible select-none">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = minVal + span * t;
          const y = yOf(val);
          return (
            <g key={t}>
              <line x1={padLeft} x2={chartWidth - padRight} y1={y} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
              <text x={padLeft - 8} y={y + 3.5} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                {formatINRCompact(val)}
              </text>
            </g>
          );
        })}

        {/* Zero baseline */}
        <line x1={padLeft} x2={chartWidth - padRight} y1={zeroY} y2={zeroY} stroke="#94A3B8" strokeWidth="1" />

        {data.length > 1 && (
          <>
            <polyline fill="none" stroke="#0A6ED1" strokeWidth="2.25" points={grossPts} />
            <polyline fill="none" stroke="#16A34A" strokeWidth="2.25" points={netPts} />
          </>
        )}

        {data.map((d, i) => {
          const x = padLeft + (data.length > 1 ? i * stepX : plotW / 2);
          const gy = yOf(d.grossProfit);
          const ny = yOf(d.netProfit);
          return (
            <g
              key={d.bucketKey}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <rect x={x - 18} y={padTop} width={36} height={plotH} fill="transparent" />
              <circle cx={x} cy={gy} r={hoveredIdx === i ? 5 : 3.5} fill="#0A6ED1" />
              <circle cx={x} cy={ny} r={hoveredIdx === i ? 5 : 3.5} fill={d.netProfit >= 0 ? '#16A34A' : '#DC2626'} />
              <text
                x={x}
                y={chartHeight - 10}
                textAnchor="middle"
                className={`text-[11px] font-medium ${hoveredIdx === i ? 'fill-[#0A6ED1]' : 'fill-slate-500'}`}
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const APvsARComparisonChart: React.FC<{
  apVsAr: DashboardAnalytics['apVsAr'];
  onNavigateAP: () => void;
  onNavigateAR: () => void;
}> = ({ apVsAr, onNavigateAP, onNavigateAR }) => {
  const maxBalance = Math.max(
    1,
    apVsAr.accountsReceivable,
    apVsAr.accountsPayable,
    apVsAr.arBilledInPeriod,
    apVsAr.apBilledInPeriod
  );
  const netWorking = apVsAr.accountsReceivable - apVsAr.accountsPayable;

  const bars = [
    {
      label: 'Accounts Receivable Balance (120000)',
      value: apVsAr.accountsReceivable,
      sub: `Overdue: ${formatINR(apVsAr.overdueAR, false)}`,
      color: 'bg-[#0A6ED1]',
      onClick: onNavigateAR,
    },
    {
      label: 'Accounts Payable Balance (210000)',
      value: apVsAr.accountsPayable,
      sub: `Overdue: ${formatINR(apVsAr.overdueAP, false)}`,
      color: 'bg-amber-500',
      onClick: onNavigateAP,
    },
    {
      label: 'Period Customer Billing (DR)',
      value: apVsAr.arBilledInPeriod,
      sub: `Collected: ${formatINR(apVsAr.arCollectedInPeriod, false)}`,
      color: 'bg-emerald-600',
      onClick: onNavigateAR,
    },
    {
      label: 'Period Vendor Billing (KR)',
      value: apVsAr.apBilledInPeriod,
      sub: `Paid: ${formatINR(apVsAr.apPaidInPeriod, false)}`,
      color: 'bg-slate-500',
      onClick: onNavigateAP,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="space-y-3.5">
        {bars.map((b) => {
          const widthPct = Math.min(100, Math.max(2, (b.value / maxBalance) * 100));
          return (
            <button
              key={b.label}
              type="button"
              onClick={b.onClick}
              className="w-full text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A6ED1] rounded p-1 -m-1 hover:bg-slate-50"
            >
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium text-slate-800 group-hover:text-[#0A6ED1] truncate">
                  {b.label}
                </span>
                <span className="font-mono font-semibold text-slate-900 shrink-0 ml-2">
                  {formatINR(b.value, false)}
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${b.color}`} style={{ width: `${widthPct}%` }} />
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-1">{b.sub}</div>
            </button>
          );
        })}
      </div>

      <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
        <span className="text-slate-600 font-medium">Net AR / AP Position (AR − AP)</span>
        <span className={`font-mono font-semibold ${netWorking >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
          {netWorking >= 0 ? `+${formatINR(netWorking, false)}` : formatINR(netWorking, false)}
        </span>
      </div>
    </div>
  );
};

const DEPT_COLORS = ['#0A6ED1', '#0284C7', '#16A34A', '#D97706', '#6366F1', '#64748B'];

export const DepartmentExpenseChart: React.FC<{
  data: DashboardAnalytics['departmentExpenses'];
}> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const total = data.reduce((s, d) => s + d.amount, 0);

  if (data.length === 0 || total <= 0) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">
        No departmental expense postings recorded in the selected date range.
      </div>
    );
  }

  // Build SVG Donut segments
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  let offsetAccum = 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
      <div className="sm:col-span-5 flex justify-center">
        <div className="relative w-40 h-40">
          <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
            {data.map((d, idx) => {
              const frac = d.amount / total;
              const dash = frac * circumference;
              const gap = circumference - dash;
              const segOffset = offsetAccum;
              offsetAccum += dash;
              const color = DEPT_COLORS[idx % DEPT_COLORS.length];
              return (
                <circle
                  key={d.costCentreId}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="transparent"
                  stroke={color}
                  strokeWidth={hoveredIdx === idx ? 22 : 18}
                  strokeDasharray={`${dash} ${gap}`}
                  strokeDashoffset={-segOffset}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="cursor-pointer transition-all"
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
            <span className="text-[10px] text-slate-500">
              {hoveredIdx !== null && data[hoveredIdx] ? data[hoveredIdx].costCentreId : 'Period Total'}
            </span>
            <span className="font-mono font-semibold text-xs text-slate-900 mt-0.5">
              {hoveredIdx !== null && data[hoveredIdx]
                ? formatINRCompact(data[hoveredIdx].amount)
                : formatINRCompact(total)}
            </span>
          </div>
        </div>
      </div>

      <div className="sm:col-span-7 space-y-2.5">
        {data.map((d, idx) => {
          const color = DEPT_COLORS[idx % DEPT_COLORS.length];
          return (
            <div
              key={d.costCentreId}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`flex items-center justify-between gap-2 text-xs p-1.5 rounded transition-colors cursor-pointer ${
                hoveredIdx === idx ? 'bg-slate-50' : ''
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span className="font-medium text-slate-800 truncate">{d.department}</span>
              </div>
              <div className="flex items-center gap-2.5 font-mono shrink-0">
                <span className="text-slate-900 font-semibold">{formatINRCompact(d.amount)}</span>
                <span className="text-slate-500 w-11 text-right">{d.sharePct.toFixed(1)}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const CashFlowOverviewChart: React.FC<{
  data: TimeBucket[];
  summary: DashboardAnalytics['cashFlowSummary'];
}> = ({ data, summary }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(100000, ...data.flatMap((d) => [d.cashInflow, d.cashOutflow]));
  const yCeiling = Math.ceil(maxVal / 500000) * 500000;

  const chartHeight = 190;
  const chartWidth = 640;
  const padLeft = 64;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 30;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const groupW = plotW / Math.max(1, data.length);
  const barW = Math.min(16, groupW * 0.28);

  return (
    <div className="space-y-4">
      {/* Cash Bridge Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-[#F7F9FB] border border-[#D9E0E6] rounded p-2.5">
          <div className="text-[#556B82]">Opening Cash</div>
          <div className="font-mono font-semibold text-[#1D2D3E] mt-0.5">
            {formatINR(summary.openingCash, false)}
          </div>
        </div>
        <div className="bg-[#F7F9FB] border border-[#D9E0E6] rounded p-2.5">
          <div className="text-[#556B82]">Cash Inflows</div>
          <div className="font-mono font-semibold text-[#107E3E] mt-0.5">
            +{formatINR(summary.totalInflow, false)}
          </div>
        </div>
        <div className="bg-[#F7F9FB] border border-[#D9E0E6] rounded p-2.5">
          <div className="text-[#556B82]">Cash Outflows</div>
          <div className="font-mono font-semibold text-[#DF6E0C] mt-0.5">
            -{formatINR(summary.totalOutflow, false)}
          </div>
        </div>
        <div className="bg-[#F7F9FB] border border-[#D9E0E6] rounded p-2.5">
          <div className="text-[#556B82]">Closing Cash</div>
          <div className="font-mono font-semibold text-[#0A6ED1] mt-0.5">
            {formatINR(summary.closingCash, false)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-5 text-xs text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#16A34A]" />
            Cash Inflow
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#D97706]" />
            Cash Outflow
          </span>
        </div>
        {hoveredIdx !== null && data[hoveredIdx] && (
          <div className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded">
            {data[hoveredIdx].label}: Net {formatINRCompact(data[hoveredIdx].netCashFlow)}
          </div>
        )}
      </div>

      <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="w-full h-48 overflow-visible select-none">
        {[0, 0.5, 1].map((t) => {
          const y = padTop + plotH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={chartWidth - padRight}
                y1={y}
                y2={y}
                stroke="#E2E8F0"
                strokeDasharray={t === 0 ? undefined : '3 3'}
              />
              <text x={padLeft - 8} y={y + 3.5} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                {t === 0 ? '₹0' : formatINRCompact(yCeiling * t)}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const cx = padLeft + groupW * idx + groupW / 2;
          const inH = (d.cashInflow / yCeiling) * plotH;
          const outH = (d.cashOutflow / yCeiling) * plotH;
          return (
            <g
              key={d.bucketKey}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={cx - barW - 2}
                y={padTop + plotH - inH}
                width={barW}
                height={Math.max(1, inH)}
                fill="#16A34A"
                rx={2}
              />
              <rect
                x={cx + 2}
                y={padTop + plotH - outH}
                width={barW}
                height={Math.max(1, outH)}
                fill="#D97706"
                rx={2}
              />
              <text
                x={cx}
                y={chartHeight - 8}
                textAnchor="middle"
                className={`text-[11px] font-medium ${
                  hoveredIdx === idx ? 'fill-[#0A6ED1]' : 'fill-slate-500'
                }`}
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const CostCentreUtilizationBars: React.FC<{
  summaries: CostCentreSummary[];
  onSelectCostCentre?: (id: string) => void;
}> = ({ summaries, onSelectCostCentre }) => {
  return (
    <div className="space-y-3.5">
      {summaries.map((item) => {
        const pct = Math.min(100, Math.max(0, item.utilizationPct));
        const isOver = item.utilizationPct > 100;
        const isNear = item.utilizationPct >= 85 && !isOver;
        const barColor = isOver ? 'bg-red-600' : isNear ? 'bg-amber-500' : 'bg-[#0A6ED1]';

        return (
          <button
            key={item.costCentre.id}
            type="button"
            onClick={() => onSelectCostCentre?.(item.costCentre.id)}
            className="w-full text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A6ED1] rounded p-1 -m-1 transition-colors hover:bg-slate-50"
          >
            <div className="flex items-center justify-between text-xs mb-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono font-medium text-slate-500 shrink-0">
                  {item.costCentre.id}
                </span>
                <span className="font-medium text-slate-800 truncate group-hover:text-[#0A6ED1]">
                  {item.costCentre.name}
                </span>
              </div>
              <div className="flex items-center gap-3 font-mono shrink-0">
                <span className="text-slate-600">
                  {formatINR(item.actualSpend, false)} / {formatINR(item.costCentre.ytdBudget, false)}
                </span>
                <span
                  className={`w-12 text-right font-semibold ${
                    isOver ? 'text-red-600' : isNear ? 'text-amber-600' : 'text-slate-700'
                  }`}
                >
                  {item.utilizationPct.toFixed(0)}%
                </span>
              </div>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className={`h-full rounded-full transition-all duration-300 ${barColor}`} style={{ width: `${pct}%` }} />
            </div>
          </button>
        );
      })}
    </div>
  );
};
