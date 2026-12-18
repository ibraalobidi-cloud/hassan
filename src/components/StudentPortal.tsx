import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  FlaskConical,
  Lock,
  LogOut,
  Play,
  Printer,
  TrendingUp,
} from 'lucide-react';
import type {
  AuthSession,
  Classroom,
  ExamAttempt,
  Question,
  RetakeGrant,
  SchoolSettings,
  ScienceDomain,
  Student,
  WeeklyPlanItem,
} from '../types';
import { apiFetch, formatSecondsArabic, STATUS_LABELS } from '../utils/api';
import { ExamRunner, type ActiveExamPayload } from './ExamRunner';
import { PrintReportSheet } from './PrintReportSheet';

interface StudentDashboardData {
  student: Student;
  classroom: Classroom | null;
  settings: SchoolSettings;
  domains: ScienceDomain[];
  weeklyPlan: WeeklyPlanItem[];
  attempts: ExamAttempt[];
  retakeGrants: RetakeGrant[];
  domainMastery: {
    domainId: string;
    domainName: string;
    latestScore: number | null;
    cycle1Score: number | null;
    cycle2Score: number | null;
    attemptsCount: number;
  }[];
}

interface StudentPortalProps {
  session: AuthSession;
  onLogout: () => void;
}

export function StudentPortal({ session, onLogout }: StudentPortalProps) {
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeExam, setActiveExam] = useState<ActiveExamPayload | null>(null);
  const [practiceState, setPracticeState] = useState<{
    domain: ScienceDomain;
    questions: Question[];
  } | null>(null);
  const [startingExam, setStartingExam] = useState(false);
  const [examError, setExamError] = useState('');
  const [printMode, setPrintMode] = useState<'student' | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<StudentDashboardData>(
        '/api/student/dashboard',
        {},
        session.token,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل بيانات الطالبة.');
    } finally {
      setLoading(false);
    }
  }, [session.token]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function handleStartExam(
    examType: 'pre_test' | 'domain_test' | 'post_test',
    domainId?: string,
    cycle: 1 | 2 = 1,
  ) {
    setStartingExam(true);
    setExamError('');
    try {
      const payload = await apiFetch<ActiveExamPayload>(
        '/api/exams/start',
        {
          method: 'POST',
          body: JSON.stringify({ examType, domainId, cycle }),
        },
        session.token,
      );
      setActiveExam(payload);
    } catch (err) {
      setExamError(err instanceof Error ? err.message : 'تعذر بدء الاختبار.');
    } finally {
      setStartingExam(false);
    }
  }

  async function handleStartPractice(domainId: string) {
    setExamError('');
    try {
      const res = await apiFetch<{ domain: ScienceDomain; questions: Question[] }>(
        `/api/public/practice/${domainId}`,
      );
      setPracticeState(res);
    } catch (err) {
      setExamError(err instanceof Error ? err.message : 'تعذر تحميل أسئلة التدريب.');
    }
  }

  function triggerPrintReport() {
    setPrintMode('student');
    window.setTimeout(() => {
      window.print();
    }, 120);
  }

  if (loading && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-sm text-slate-600">
        جاري تحميل ملف الطالبة العلمي...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-6">
        <p className="text-sm text-rose-700">{error || 'حدث خطأ في تحميل البيانات.'}</p>
        <button
          onClick={onLogout}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white"
        >
          العودة لتسجيل الدخول
        </button>
      </div>
    );
  }

  if (activeExam) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6">
        <ExamRunner
          mode="official"
          token={session.token}
          officialExam={activeExam}
          onClose={() => {
            setActiveExam(null);
            void loadDashboard();
          }}
        />
      </div>
    );
  }

  if (practiceState) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6">
        <ExamRunner
          mode="practice"
          practiceDomain={practiceState.domain}
          practiceQuestions={practiceState.questions}
          onClose={() => setPracticeState(null)}
        />
      </div>
    );
  }

  const { student, classroom, settings, domains, weeklyPlan, attempts, retakeGrants, domainMastery } = data;
  const officialAttempts = attempts.filter((a) => a.examType !== 'practice');
  const preAttempt = officialAttempts.find((a) => a.examType === 'pre_test');
  const postAttempt = officialAttempts.find((a) => a.examType === 'post_test');
  const overallAvg = officialAttempts.length
    ? Math.round(officialAttempts.reduce((s, a) => s + a.score, 0) / officialAttempts.length)
    : 0;
  const impactDelta = preAttempt && postAttempt ? postAttempt.score - preAttempt.score : null;
  const impactPct =
    preAttempt && postAttempt && preAttempt.score > 0
      ? Math.round(((postAttempt.score - preAttempt.score) / preAttempt.score) * 100)
      : null;

  function canTakePlanItem(wk: WeeklyPlanItem): {
    allowed: boolean;
    completedAttempt?: ExamAttempt;
    hasGrant: boolean;
  } {
    const matching = officialAttempts
      .filter(
        (a) =>
          a.examType === wk.examType &&
          (wk.examType !== 'domain_test' || (a.domainId === wk.domainId && a.cycle === wk.cycle)),
      )
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

    const examKey =
      wk.examType === 'pre_test'
        ? 'pre_test'
        : wk.examType === 'post_test'
          ? 'post_test'
          : `domain:${wk.domainId || ''}:cycle${wk.cycle}`;

    const hasGrant = retakeGrants.some((g) => g.examKey === examKey && !g.used);
    const completedAttempt = matching[0];
    const allowed = !completedAttempt || !settings.preventRetakeByDefault || hasGrant;
    return { allowed, completedAttempt, hasGrant };
  }

  return (
    <>
      <div className="min-h-screen bg-slate-50 text-slate-900 no-print">
        {/* Top Bar */}
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
            <div>
              <div className="text-xs text-slate-500">
                {settings.schoolName} · {classroom?.name || settings.gradeLevel}
              </div>
              <h1 className="text-lg font-bold text-slate-900">
                بوابة الطالبة: {student.name}
              </h1>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={triggerPrintReport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-4 w-4" />
                طباعة تقريري (PDF)
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <LogOut className="h-4 w-4" />
                تسجيل الخروج
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
          {examError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {examError}
            </div>
          )}

          {/* KPI Strip */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>المتوسط العام في الاختبارات</span>
                <Award className="h-4 w-4 text-teal-700" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{overallAvg}%</div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                {officialAttempts.length} اختبارات مكتملة
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs text-slate-500">الاختبار القبلي الشامل</div>
              <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                {preAttempt ? `${preAttempt.score}%` : 'لم يُجرَ بعد'}
              </div>
              <div className="mt-1 text-xs text-slate-500">خط الأساس قبل التدريب</div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs text-slate-500">الاختبار البعدي الشامل</div>
              <div className="mt-2 text-2xl font-bold text-teal-800 tabular-nums">
                {postAttempt ? `${postAttempt.score}%` : 'قيد الانتظار'}
              </div>
              <div className="mt-1 text-xs text-slate-500">القياس الختامي بعد المراجعة</div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>مقدار التحسن (الأثر)</span>
                <TrendingUp className="h-4 w-4 text-emerald-700" />
              </div>
              <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
                {impactDelta !== null ? `${impactDelta >= 0 ? '+' : ''}${impactDelta} نقطة` : '—'}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                {impactPct !== null ? `تحسن نسبي ${impactPct >= 0 ? '+' : ''}${impactPct}%` : 'يتاح بعد البعدي'}
              </div>
            </div>
          </section>

          {/* Weekly Exams & Scheduled Assessments */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  الاختبارات الإلكترونية المجدولة (الدورة الأولى والثانية)
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  أدّي الاختبار القبلي، ثم اختبارات المجالات الأسبوعية، فدورة المراجعة، ثم الاختبار البعدي.
                </p>
              </div>
              <Calendar className="h-5 w-5 text-slate-400" />
            </div>

            <div className="divide-y divide-slate-100">
              {weeklyPlan.map((wk) => {
                const { allowed, completedAttempt, hasGrant } = canTakePlanItem(wk);
                return (
                  <div
                    key={wk.id}
                    className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-teal-800">
                          {wk.cycle === 1 ? 'الدورة الأولى' : 'الدورة الثانية (المراجعة)'}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {wk.startDate} – {wk.endDate}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">{wk.durationMinutes} دقيقة</span>
                        <span>·</span>
                        <span>{STATUS_LABELS[wk.status]}</span>
                      </div>
                      <div className="mt-1 font-semibold text-slate-900">{wk.title}</div>
                      {wk.notes && <div className="mt-0.5 text-xs text-slate-500">{wk.notes}</div>}
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      {completedAttempt && (
                        <div className="text-left">
                          <div className="text-sm font-bold text-emerald-700 tabular-nums">
                            {completedAttempt.score}%
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {completedAttempt.correctCount}/{completedAttempt.totalCount} صحيحة
                          </div>
                        </div>
                      )}

                      {allowed ? (
                        <button
                          type="button"
                          disabled={startingExam}
                          onClick={() => void handleStartExam(wk.examType, wk.domainId, wk.cycle)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                        >
                          <Play className="h-3.5 w-3.5" />
                          {hasGrant
                            ? 'إعادة الاختبار (بإذن المعلمة)'
                            : completedAttempt
                              ? 'إعادة المحاولة'
                              : 'بدء الاختبار'}
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-600">
                          <Lock className="h-3.5 w-3.5 text-slate-400" />
                          مكتمل (مقفل)
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Domains Mastery + Interactive Practice */}
          <section className="space-y-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">المجالات العلمية ونسبة إتقاني</h2>
              <p className="mt-0.5 text-sm text-slate-600">
                راجعي الأهداف والمهارات الفرعية وتدربي بحرية قبل خوض الاختبار المعتمد.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              {domains.map((dom) => {
                const mastery = domainMastery.find((m) => m.domainId === dom.id);
                const pct = mastery?.latestScore ?? 0;

                return (
                  <div
                    key={dom.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-xs text-slate-500">المجال {dom.order}</div>
                          <h3 className="mt-0.5 text-base font-bold text-slate-900">{dom.name}</h3>
                        </div>
                        <div className="text-left">
                          <div className="text-lg font-bold text-teal-800 tabular-nums">
                            {mastery?.latestScore !== null && mastery?.latestScore !== undefined
                              ? `${pct}%`
                              : '—'}
                          </div>
                          <div className="text-[11px] text-slate-500">نسبة الإتقان</div>
                        </div>
                      </div>

                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full bg-teal-700 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="mt-3 flex items-center gap-4 text-xs text-slate-500 tabular-nums">
                        <span>
                          الدورة 1: {mastery?.cycle1Score !== null && mastery?.cycle1Score !== undefined ? `${mastery.cycle1Score}%` : '—'}
                        </span>
                        <span>·</span>
                        <span>
                          الدورة 2: {mastery?.cycle2Score !== null && mastery?.cycle2Score !== undefined ? `${mastery.cycle2Score}%` : '—'}
                        </span>
                      </div>

                      <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <BookOpen className="h-3.5 w-3.5 text-teal-700" />
                          المهارات الفرعية والأهداف التعليمية:
                        </div>
                        <ul className="space-y-1 text-xs text-slate-600">
                          {dom.skills.map((sk) => (
                            <li key={sk.id}>• {sk.name}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-end border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => void handleStartPractice(dom.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 px-4 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50"
                      >
                        <FlaskConical className="h-3.5 w-3.5" />
                        أسئلة تدريبية مفتوحة
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Attempt History */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="mb-4 text-lg font-bold text-slate-900">سجل محاولاتي ونتائجي المحفوظة</h2>
            {officialAttempts.length === 0 ? (
              <p className="text-sm text-slate-500">لم تؤدِّي أي اختبار بعد. ابدئي بالاختبار القبلي أعلاه.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 pl-4 font-semibold">الاختبار</th>
                      <th className="py-2.5 pl-4 font-semibold">الدورة</th>
                      <th className="py-2.5 pl-4 font-semibold">النتيجة</th>
                      <th className="py-2.5 pl-4 font-semibold">الزمن</th>
                      <th className="py-2.5 font-semibold">التاريخ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[...officialAttempts]
                      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
                      .map((att) => {
                        const domName = domains.find((d) => d.id === att.domainId)?.name;
                        const label =
                          att.examType === 'pre_test'
                            ? 'الاختبار القبلي الشامل'
                            : att.examType === 'post_test'
                              ? 'الاختبار البعدي الشامل'
                              : domName || 'اختبار مجال';
                        return (
                          <tr key={att.id}>
                            <td className="py-3 pl-4 font-medium text-slate-900">{label}</td>
                            <td className="py-3 pl-4 text-slate-600">
                              {att.cycle === 2 ? 'الدورة الثانية' : 'الدورة الأولى'}
                            </td>
                            <td className="py-3 pl-4 font-bold text-teal-800 tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                {att.score}% ({att.correctCount}/{att.totalCount})
                              </span>
                            </td>
                            <td className="py-3 pl-4 text-slate-600 tabular-nums">
                              {formatSecondsArabic(att.durationSeconds)}
                            </td>
                            <td className="py-3 text-slate-500 tabular-nums">
                              {new Date(att.submittedAt).toLocaleDateString('ar-SA')}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </main>
      </div>

      <PrintReportSheet
        mode={printMode}
        settings={settings}
        domains={domains}
        studentReport={{
          student,
          className: classroom?.name || settings.gradeLevel,
          attempts: officialAttempts,
          row: {
            student,
            className: classroom?.name || settings.gradeLevel,
            preScore: preAttempt ? preAttempt.score : null,
            postScore: postAttempt ? postAttempt.score : null,
            deltaPoints: impactDelta,
            deltaPercent: impactPct,
            cycle1Avg: null,
            cycle2Avg: null,
            overallAvg,
            completedOfficialCount: officialAttempts.length,
            domainScores: {},
          },
        }}
      />
    </>
  );
}
