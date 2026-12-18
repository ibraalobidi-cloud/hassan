import type { ClassAnalyticsRow, DomainAnalyticsRow } from '../utils/analytics';

interface PrePostChartProps {
  classRows: ClassAnalyticsRow[];
}

export function ClassPrePostChart({ classRows }: PrePostChartProps) {
  if (classRows.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-slate-500">
        لا توجد فصول دراسية لعرض المقارنة.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-5 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-400" />
          الاختبار القبلي
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-teal-700" />
          الاختبار البعدي
        </span>
      </div>
      <div className="space-y-4">
        {classRows.map((row) => (
          <div key={row.classId} className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-800">{row.className}</span>
              <span className="text-xs font-medium text-teal-800 tabular-nums">
                الأثر: {row.improvementPoints >= 0 ? '+' : ''}
                {row.improvementPoints} نقطة
              </span>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-3">
                <span className="w-12 text-xs text-slate-500">قبلي</span>
                <div className="h-3 flex-1 overflow-hidden rounded-sm bg-slate-100">
                  <div
                    className="h-full rounded-sm bg-slate-400"
                    style={{ width: `${Math.max(2, row.preAvg)}%` }}
                  />
                </div>
                <span className="w-10 text-left text-xs font-semibold text-slate-700 tabular-nums">
                  {row.preAvg}%
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-12 text-xs text-slate-500">بعدي</span>
                <div className="h-3 flex-1 overflow-hidden rounded-sm bg-slate-100">
                  <div
                    className="h-full rounded-sm bg-teal-700"
                    style={{ width: `${Math.max(2, row.postAvg)}%` }}
                  />
                </div>
                <span className="w-10 text-left text-xs font-semibold text-teal-800 tabular-nums">
                  {row.postAvg}%
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface DomainComparisonChartProps {
  domainRows: DomainAnalyticsRow[];
}

export function DomainCycleComparisonChart({ domainRows }: DomainComparisonChartProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-5 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-500" />
          الدورة الأولى
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-600" />
          الدورة الثانية (المراجعة)
        </span>
      </div>
      <div className="space-y-3.5">
        {domainRows.map((d) => (
          <div key={d.domainId} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate font-semibold text-slate-800">{d.domainName}</span>
              <span className="shrink-0 text-xs font-medium text-emerald-700 tabular-nums">
                {d.improvementDelta >= 0 ? '+' : ''}
                {d.improvementDelta}% تحسن
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center gap-2">
                <div className="h-2.5 flex-1 overflow-hidden rounded-sm bg-slate-100">
                  <div
                    className="h-full bg-amber-500"
                    style={{ width: `${Math.max(2, d.cycle1Avg)}%` }}
                  />
                </div>
                <span className="w-9 text-left text-xs text-slate-600 tabular-nums">{d.cycle1Avg}%</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-2.5 flex-1 overflow-hidden rounded-sm bg-slate-100">
                  <div
                    className="h-full bg-emerald-600"
                    style={{ width: `${Math.max(2, d.cycle2Avg)}%` }}
                  />
                </div>
                <span className="w-9 text-left text-xs font-semibold text-emerald-700 tabular-nums">
                  {d.cycle2Avg}%
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface AnswerAccuracyDonutProps {
  correct: number;
  incorrect: number;
}

export function AnswerAccuracyDonut({ correct, incorrect }: AnswerAccuracyDonutProps) {
  const total = correct + incorrect;
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const r = 46;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-around">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="#e2e8f0" strokeWidth="12" />
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            stroke="#0f766e"
            strokeWidth="12"
            strokeDasharray={`${dash} ${circ - dash}`}
            strokeLinecap="butt"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold text-slate-900 tabular-nums">{pct}%</span>
          <span className="text-[11px] text-slate-500">صحيحة</span>
        </div>
      </div>

      <div className="space-y-2.5 text-sm">
        <div className="flex items-center justify-between gap-6 border-b border-slate-100 pb-2">
          <span className="flex items-center gap-2 text-slate-700">
            <span className="h-2.5 w-2.5 rounded-sm bg-teal-700" />
            إجابات صحيحة
          </span>
          <span className="font-semibold text-slate-900 tabular-nums">{correct}</span>
        </div>
        <div className="flex items-center justify-between gap-6 border-b border-slate-100 pb-2">
          <span className="flex items-center gap-2 text-slate-700">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-300" />
            إجابات غير صحيحة
          </span>
          <span className="font-semibold text-slate-900 tabular-nums">{incorrect}</span>
        </div>
        <div className="flex items-center justify-between gap-6">
          <span className="text-slate-500">إجمالي الأسئلة المجابة</span>
          <span className="font-semibold text-slate-900 tabular-nums">{total}</span>
        </div>
      </div>
    </div>
  );
}
