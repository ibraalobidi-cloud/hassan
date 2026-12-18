import type { ExamAttempt, SchoolSettings, ScienceDomain, Student } from '../types';
import type { StudentAnalyticsRow, WorkspaceAnalytics } from '../utils/analytics';

interface PrintReportSheetProps {
  mode: 'group' | 'student' | null;
  settings: SchoolSettings;
  analytics?: WorkspaceAnalytics;
  domains?: ScienceDomain[];
  studentReport?: {
    student: Student;
    className: string;
    row?: StudentAnalyticsRow;
    attempts: ExamAttempt[];
  } | null;
}

export function PrintReportSheet({
  mode,
  settings,
  analytics,
  domains = [],
  studentReport,
}: PrintReportSheetProps) {
  if (!mode) return null;

  if (mode === 'student' && studentReport) {
    const { student, className, row, attempts } = studentReport;
    const official = attempts.filter((a) => a.examType !== 'practice');

    return (
      <div className="hidden print:block space-y-6 bg-white p-4 text-slate-900" dir="rtl">
        <header className="border-b-2 border-slate-800 pb-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold text-teal-800">{settings.schoolName}</p>
              <h1 className="mt-1 text-2xl font-bold">{settings.programName}</h1>
              <p className="text-sm text-slate-600">
                تقرير أداء فردي في الاختبارات الوطنية (نافس) – مادة العلوم
              </p>
            </div>
            <div className="text-left text-xs text-slate-600">
              <div>الصف الدراسي: {settings.gradeLevel}</div>
              <div>العام الدراسي: {settings.academicYear}</div>
              <div>تاريخ الطباعة: {new Date().toLocaleDateString('ar-SA')}</div>
            </div>
          </div>
        </header>

        <section className="grid grid-cols-4 gap-3 rounded-lg border border-slate-300 p-4 text-sm">
          <div>
            <div className="text-xs text-slate-500">اسم الطالبة</div>
            <div className="font-bold">{student.name}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">رمز الطالبة</div>
            <div className="font-bold tabular-nums">{student.studentCode}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">الفصل الدراسي</div>
            <div className="font-bold">{className}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">المتوسط العام</div>
            <div className="font-bold text-teal-800 tabular-nums">{row?.overallAvg ?? 0}%</div>
          </div>
        </section>

        {row && (
          <section className="grid grid-cols-4 gap-3 text-center">
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="text-xs text-slate-500">الاختبار القبلي</div>
              <div className="mt-1 text-xl font-bold tabular-nums">
                {row.preScore !== null ? `${row.preScore}%` : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="text-xs text-slate-500">الاختبار البعدي</div>
              <div className="mt-1 text-xl font-bold tabular-nums">
                {row.postScore !== null ? `${row.postScore}%` : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="text-xs text-slate-500">مقدار التحسن (نقاط)</div>
              <div className="mt-1 text-xl font-bold text-teal-800 tabular-nums">
                {row.deltaPoints !== null ? `${row.deltaPoints >= 0 ? '+' : ''}${row.deltaPoints}` : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="text-xs text-slate-500">نسبة التحسن النسبي</div>
              <div className="mt-1 text-xl font-bold text-teal-800 tabular-nums">
                {row.deltaPercent !== null ? `${row.deltaPercent >= 0 ? '+' : ''}${row.deltaPercent}%` : '—'}
              </div>
            </div>
          </section>
        )}

        <section>
          <h2 className="mb-2 text-base font-bold">سجل الاختبارات المعتمدة</h2>
          <table className="w-full border-collapse border border-slate-300 text-sm">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 px-3 py-2 text-right">الاختبار</th>
                <th className="border border-slate-300 px-3 py-2 text-right">الدورة</th>
                <th className="border border-slate-300 px-3 py-2 text-right">الإجابات الصحيحة</th>
                <th className="border border-slate-300 px-3 py-2 text-right">النسبة المئوية</th>
                <th className="border border-slate-300 px-3 py-2 text-right">التاريخ</th>
              </tr>
            </thead>
            <tbody>
              {official.map((att) => {
                const domName = domains.find((d) => d.id === att.domainId)?.name;
                const label =
                  att.examType === 'pre_test'
                    ? 'الاختبار القبلي الشامل'
                    : att.examType === 'post_test'
                      ? 'الاختبار البعدي الشامل'
                      : domName || 'اختبار مجال';
                return (
                  <tr key={att.id}>
                    <td className="border border-slate-300 px-3 py-2">{label}</td>
                    <td className="border border-slate-300 px-3 py-2">
                      {att.cycle === 2 ? 'الدورة الثانية' : 'الدورة الأولى'}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 tabular-nums">
                      {att.correctCount} / {att.totalCount}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 font-bold tabular-nums">
                      {att.score}%
                    </td>
                    <td className="border border-slate-300 px-3 py-2 tabular-nums">
                      {new Date(att.submittedAt).toLocaleDateString('ar-SA')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <footer className="flex justify-between pt-8 text-sm">
          <div>معلمة المادة: {settings.teacherDisplayName}</div>
          <div>اعتماد إدارة المدرسة: ............................</div>
        </footer>
      </div>
    );
  }

  if (mode === 'group' && analytics) {
    return (
      <div className="hidden print:block space-y-6 bg-white p-4 text-slate-900" dir="rtl">
        <header className="border-b-2 border-slate-800 pb-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold text-teal-800">{settings.schoolName}</p>
              <h1 className="mt-1 text-2xl font-bold">{settings.programName}</h1>
              <p className="text-sm text-slate-600">
                التقرير الختامي لقياس أثر البرنامج التدريبي – اختبارات نافس للعلوم
              </p>
            </div>
            <div className="text-left text-xs text-slate-600">
              <div>الصف الدراسي: {settings.gradeLevel}</div>
              <div>المعلمة: {settings.teacherDisplayName}</div>
              <div>تاريخ التقرير: {new Date().toLocaleDateString('ar-SA')}</div>
            </div>
          </div>
        </header>

        <section className="grid grid-cols-4 gap-3 text-center">
          <div className="rounded-lg border border-slate-300 p-3">
            <div className="text-xs text-slate-500">الطالبات المشاركات</div>
            <div className="mt-1 text-xl font-bold tabular-nums">
              {analytics.participatingStudentsCount}
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 p-3">
            <div className="text-xs text-slate-500">متوسط القبلي</div>
            <div className="mt-1 text-xl font-bold tabular-nums">{analytics.preTestAvg}%</div>
          </div>
          <div className="rounded-lg border border-slate-300 p-3">
            <div className="text-xs text-slate-500">متوسط البعدي</div>
            <div className="mt-1 text-xl font-bold text-teal-800 tabular-nums">
              {analytics.postTestAvg}%
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 p-3">
            <div className="text-xs text-slate-500">مقدار التحسن</div>
            <div className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
              {analytics.overallImpactPoints >= 0 ? '+' : ''}
              {analytics.overallImpactPoints} نقطة ({analytics.overallImpactPercent}%)
            </div>
          </div>
        </section>

        <section className="print-break-inside-avoid">
          <h2 className="mb-2 text-base font-bold">نسبة الإتقان والتحسن حسب المجالات العلمية</h2>
          <table className="w-full border-collapse border border-slate-300 text-sm">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 px-3 py-2 text-right">المجال العلمي</th>
                <th className="border border-slate-300 px-3 py-2 text-right">الدورة الأولى</th>
                <th className="border border-slate-300 px-3 py-2 text-right">الدورة الثانية</th>
                <th className="border border-slate-300 px-3 py-2 text-right">نسبة الإتقان الكلية</th>
              </tr>
            </thead>
            <tbody>
              {analytics.domainRows.map((d) => (
                <tr key={d.domainId}>
                  <td className="border border-slate-300 px-3 py-2 font-medium">{d.domainName}</td>
                  <td className="border border-slate-300 px-3 py-2 tabular-nums">{d.cycle1Avg}%</td>
                  <td className="border border-slate-300 px-3 py-2 tabular-nums">{d.cycle2Avg}%</td>
                  <td className="border border-slate-300 px-3 py-2 font-bold tabular-nums">
                    {d.overallMastery}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h2 className="mb-2 text-base font-bold">مقارنة نتائج الطالبات (القبلي مقابل البعدي)</h2>
          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 px-2.5 py-2 text-right">الرمز</th>
                <th className="border border-slate-300 px-2.5 py-2 text-right">اسم الطالبة</th>
                <th className="border border-slate-300 px-2.5 py-2 text-right">الفصل</th>
                <th className="border border-slate-300 px-2.5 py-2 text-right">القبلي</th>
                <th className="border border-slate-300 px-2.5 py-2 text-right">البعدي</th>
                <th className="border border-slate-300 px-2.5 py-2 text-right">الأثر (نقاط)</th>
                <th className="border border-slate-300 px-2.5 py-2 text-right">المتوسط</th>
              </tr>
            </thead>
            <tbody>
              {analytics.studentRows.map((r) => (
                <tr key={r.student.id}>
                  <td className="border border-slate-300 px-2.5 py-1.5 tabular-nums">
                    {r.student.studentCode}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5">{r.student.name}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5">{r.className}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 tabular-nums">
                    {r.preScore !== null ? `${r.preScore}%` : '—'}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 tabular-nums">
                    {r.postScore !== null ? `${r.postScore}%` : '—'}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 font-semibold tabular-nums">
                    {r.deltaPoints !== null ? `${r.deltaPoints >= 0 ? '+' : ''}${r.deltaPoints}` : '—'}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 tabular-nums">
                    {r.overallAvg}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <footer className="flex justify-between pt-8 text-sm">
          <div>إعداد معلمة العلوم: {settings.teacherDisplayName}</div>
          <div>اعتماد مديرة المدرسة: ............................</div>
        </footer>
      </div>
    );
  }

  return null;
}
