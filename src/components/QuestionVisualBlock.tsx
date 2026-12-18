import type { QuestionVisual } from '../types';

interface QuestionVisualBlockProps {
  visual: QuestionVisual;
}

export function QuestionVisualBlock({ visual }: QuestionVisualBlockProps) {
  if (visual.type === 'table') {
    return (
      <div className="my-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <p className="mb-3 text-sm font-semibold text-slate-800">{visual.title}</p>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100/80 text-slate-700">
                {visual.headers.map((h, i) => (
                  <th key={i} className="px-4 py-2.5 font-semibold whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visual.rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50/60">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-4 py-2.5 text-slate-700 tabular-nums">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (visual.type === 'experiment_box') {
    return (
      <div className="my-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <p className="mb-3 text-sm font-semibold text-slate-800">{visual.title}</p>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {visual.variables.map((v, idx) => (
            <div key={idx} className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-xs font-semibold text-teal-800">{v.label}</div>
              <div className="mt-1 text-sm text-slate-700">{v.value}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 rounded-lg border border-teal-200/70 bg-teal-50/60 px-3.5 py-2.5 text-sm text-slate-800">
          <span className="font-semibold text-teal-900">الملاحظة العلمية: </span>
          {visual.observation}
        </div>
      </div>
    );
  }

  if (visual.type === 'bar_chart') {
    const maxVal = Math.max(...visual.bars.map((b) => b.value), 1);
    const minVal = Math.min(...visual.bars.map((b) => b.value));
    // Give clean baseline when values are close (e.g. atmospheric pressure ~1000)
    const floor = minVal > maxVal * 0.7 ? Math.floor(minVal * 0.96) : 0;
    const span = Math.max(maxVal - floor, 1);

    return (
      <div className="my-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="mb-3 flex items-center justify-between gap-4">
          <p className="text-sm font-semibold text-slate-800">{visual.title}</p>
          <span className="text-xs text-slate-500">{visual.yLabel}</span>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="grid h-44 grid-cols-4 items-end gap-3 border-b border-slate-200 pb-2">
            {visual.bars.map((bar, idx) => {
              const pct = Math.max(12, Math.round(((bar.value - floor) / span) * 100));
              return (
                <div key={idx} className="flex h-full flex-col items-center justify-end gap-1.5">
                  <span className="text-xs font-semibold text-slate-800 tabular-nums">
                    {bar.value} {bar.unit || ''}
                  </span>
                  <div
                    className="w-full max-w-14 rounded-t-md bg-teal-700 transition-all"
                    style={{ height: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-2 grid grid-cols-4 gap-3 text-center text-xs font-medium text-slate-600">
            {visual.bars.map((bar, idx) => (
              <div key={idx} className="truncate">
                {bar.label}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // line_chart
  const pts = visual.points;
  const maxY = Math.max(...pts.map((p) => p.y), 1);
  const width = 460;
  const height = 180;
  const padX = 42;
  const padY = 24;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const coords = pts.map((p, idx) => {
    const x = padX + (pts.length > 1 ? (idx / (pts.length - 1)) * plotW : plotW / 2);
    const y = padY + plotH - (p.y / (maxY * 1.15)) * plotH;
    return { ...p, cx: x, cy: y };
  });

  const polyline = coords.map((c) => `${c.cx},${c.cy}`).join(' ');

  return (
    <div className="my-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-800">{visual.title}</p>
        <span className="text-xs text-slate-500">
          {visual.yLabel} / {visual.xLabel}
        </span>
      </div>
      <div className="rounded-lg border border-slate-200 bg-white p-3" dir="ltr">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-48 w-full">
          {[0.25, 0.5, 0.75, 1].map((t, i) => {
            const y = padY + plotH - t * plotH;
            return (
              <line
                key={i}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray="3 3"
              />
            );
          })}
          <line x1={padX} y1={padY} x2={padX} y2={padY + plotH} stroke="#94a3b8" strokeWidth="1.2" />
          <line x1={padX} y1={padY + plotH} x2={width - padX} y2={padY + plotH} stroke="#94a3b8" strokeWidth="1.2" />
          <polyline fill="none" stroke="#0f766e" strokeWidth="2.8" points={polyline} />
          {coords.map((c, i) => (
            <g key={i}>
              <circle cx={c.cx} cy={c.cy} r="4.5" fill="#0f766e" stroke="#ffffff" strokeWidth="1.8" />
              <text
                x={c.cx}
                y={c.cy - 10}
                textAnchor="middle"
                className="fill-slate-800 text-[11px] font-semibold"
              >
                {c.y}
              </text>
              <text
                x={c.cx}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-600 text-[11px]"
              >
                {c.x}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
