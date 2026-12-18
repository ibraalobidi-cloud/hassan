import { useState, type FormEvent } from 'react';
import {
  Atom,
  BookOpen,
  Calendar,
  CheckCircle2,
  FlaskConical,
  GraduationCap,
  Lock,
  Menu,
  UserCheck,
  X,
} from 'lucide-react';
import type { AuthSession, SchoolSettings, ScienceDomain, WeeklyPlanItem } from '../types';
import { apiFetch, STATUS_LABELS } from '../utils/api';

interface OverviewStats {
  totalStudents: number;
  totalClasses: number;
  participatingStudents: number;
  totalQuestions: number;
  avgPreScore: number;
  avgPostScore: number;
}

interface LandingPageProps {
  settings: SchoolSettings;
  domains: (ScienceDomain & { practiceCount: number; testCount: number })[];
  weeklyPlan: WeeklyPlanItem[];
  stats: OverviewStats;
  teacherClaimed: boolean;
  onAuthenticated: (session: AuthSession) => void;
  onStartPublicPractice: (domainId: string) => void;
}

export function LandingPage({
  settings,
  domains,
  weeklyPlan,
  stats,
  teacherClaimed,
  onAuthenticated,
  onStartPublicPractice,
}: LandingPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authTab, setAuthTab] = useState<'student' | 'teacher'>('student');

  // Student auth state
  const [studentCode, setStudentCode] = useState('');
  const [studentStep, setStudentStep] = useState<'lookup' | 'activate' | 'login'>('lookup');
  const [studentInfo, setStudentInfo] = useState<{ studentName: string; className: string } | null>(null);
  const [studentPassword, setStudentPassword] = useState('');
  const [studentError, setStudentError] = useState('');
  const [studentLoading, setStudentLoading] = useState(false);

  // Teacher auth state
  const [teacherName, setTeacherName] = useState(settings.teacherDisplayName);
  const [teacherSchool, setTeacherSchool] = useState(settings.schoolName);
  const [teacherEmail, setTeacherEmail] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [teacherError, setTeacherError] = useState('');
  const [teacherLoading, setTeacherLoading] = useState(false);

  const impactPoints = stats.avgPostScore - stats.avgPreScore;

  async function handleStudentLookup(e: FormEvent) {
    e.preventDefault();
    setStudentError('');
    setStudentLoading(true);
    try {
      const res = await apiFetch<{
        exists: boolean;
        activated: boolean;
        studentName: string;
        className: string;
      }>('/api/auth/student/check', {
        method: 'POST',
        body: JSON.stringify({ studentCode: studentCode.trim() }),
      });
      setStudentInfo({ studentName: res.studentName, className: res.className });
      setStudentStep(res.activated ? 'login' : 'activate');
    } catch (err) {
      setStudentError(err instanceof Error ? err.message : 'تعذر التحقق من رمز الطالبة.');
    } finally {
      setStudentLoading(false);
    }
  }

  async function handleStudentSubmitPassword(e: FormEvent) {
    e.preventDefault();
    setStudentError('');
    setStudentLoading(true);
    try {
      const endpoint =
        studentStep === 'activate' ? '/api/auth/student/activate' : '/api/auth/student/login';
      const res = await apiFetch<{ session: AuthSession }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          studentCode: studentCode.trim(),
          password: studentPassword,
        }),
      });
      onAuthenticated(res.session);
    } catch (err) {
      setStudentError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setStudentLoading(false);
    }
  }

  async function handleTeacherSubmit(e: FormEvent) {
    e.preventDefault();
    setTeacherError('');
    setTeacherLoading(true);
    try {
      if (!teacherClaimed) {
        const res = await apiFetch<{ session: AuthSession }>('/api/auth/teacher/claim', {
          method: 'POST',
          body: JSON.stringify({
            name: teacherName.trim(),
            email: teacherEmail.trim(),
            schoolName: teacherSchool.trim(),
            password: teacherPassword,
          }),
        });
        onAuthenticated(res.session);
      } else {
        const res = await apiFetch<{ session: AuthSession }>('/api/auth/teacher/login', {
          method: 'POST',
          body: JSON.stringify({ password: teacherPassword }),
        });
        onAuthenticated(res.session);
      }
    } catch (err) {
      setTeacherError(err instanceof Error ? err.message : 'تعذر الدخول إلى حساب المعلمة.');
    } finally {
      setTeacherLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navigation Bar (Strict 3-zone contract) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <a
            href="#top"
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 sm:text-lg"
          >
            {settings.programName}
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#domains" className="hover:text-teal-800 transition-colors whitespace-nowrap shrink-0">
              المجالات العلمية
            </a>
            <a href="#plan" className="hover:text-teal-800 transition-colors whitespace-nowrap shrink-0">
              الخطة الأسبوعية
            </a>
            <a href="#impact" className="hover:text-teal-800 transition-colors whitespace-nowrap shrink-0">
              قياس الأثر
            </a>
            <a href="#portal" className="hover:text-teal-800 transition-colors whitespace-nowrap shrink-0">
              بوابة الدخول
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="#portal"
              className="hidden sm:inline-flex rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              دخول المنصة
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 md:hidden"
              aria-label="القائمة"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
            <div className="flex flex-col gap-2 text-sm font-medium text-slate-700">
              <a href="#domains" onClick={() => setMobileMenuOpen(false)} className="py-2">
                المجالات العلمية
              </a>
              <a href="#plan" onClick={() => setMobileMenuOpen(false)} className="py-2">
                الخطة الأسبوعية
              </a>
              <a href="#impact" onClick={() => setMobileMenuOpen(false)} className="py-2">
                قياس الأثر
              </a>
              <a
                href="#portal"
                onClick={() => setMobileMenuOpen(false)}
                className="mt-1 rounded-lg bg-teal-700 px-4 py-2.5 text-center font-semibold text-white"
              >
                دخول المنصة
              </a>
            </div>
          </div>
        )}
      </header>

      {/* Hero Split */}
      <section id="top" className="mx-auto max-w-7xl px-4 pt-8 pb-10 sm:px-6 lg:pt-12">
        <div className="grid items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-teal-800">
                <span>{settings.schoolName}</span>
                <span aria-hidden="true">·</span>
                <span>{settings.gradeLevel}</span>
                <span aria-hidden="true">·</span>
                <span>{settings.academicYear}</span>
              </div>

              <h1 className="mt-3 text-3xl leading-tight font-bold text-slate-900 sm:text-4xl">
                الإتقان العلمي المتدرج لاختبارات نافس الوطنية في العلوم
              </h1>

              <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600">
                برنامج تدريبي وتقويمي منظم لطالبات المرحلة المتوسطة؛ يجمع بين الاختبار القبلي، والاختبارات
                الأسبوعية عبر دورتين متتاليتين، والتدريب التفاعلي على الجداول والرسوم البيانية والتجارب،
                لقياس الأثر الفعلي حتى الاختبار البعدي.
              </p>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a
                href="#portal"
                onClick={() => setAuthTab('student')}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800 transition-colors"
              >
                <GraduationCap className="h-4 w-4" />
                دخول بوابة الطالبة
              </a>
              <a
                href="#portal"
                onClick={() => setAuthTab('teacher')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
              >
                <UserCheck className="h-4 w-4" />
                لوحة تحكم المعلمة
              </a>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 lg:col-span-5">
            <div className="relative h-64 w-full sm:h-80 lg:h-full">
              <img
                src="/src/assets/images/hero_science_lab_1797545137798.jpg"
                alt="أدوات المختبر العلمي لمنصة نافس للعلوم"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* 4-column Program KPI Strip */}
        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs text-slate-500">المجالات العلمية المعتمدة</div>
            <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {domains.length} مجالات
            </div>
            <div className="mt-1 text-xs text-slate-500">الحياة · الفيزياء · الأرض · الكيمياء</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs text-slate-500">بنك الأسئلة التفاعلي</div>
            <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {stats.totalQuestions} سؤالًا
            </div>
            <div className="mt-1 text-xs text-slate-500">جداول · رسوم بيانية · تجارب</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs text-slate-500">الطالبات المسجلات</div>
            <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {stats.totalStudents} طالبة
            </div>
            <div className="mt-1 text-xs text-slate-500">عبر {stats.totalClasses} فصول دراسية</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs text-slate-500">أثر البرنامج (قبلي ← بعدي)</div>
            <div className="mt-1 text-2xl font-bold text-teal-800 tabular-nums">
              {impactPoints >= 0 ? '+' : ''}
              {impactPoints} نقطة
            </div>
            <div className="mt-1 text-xs text-slate-500">
              من {stats.avgPreScore}% إلى {stats.avgPostScore}%
            </div>
          </div>
        </div>
      </section>

      {/* Scientific Domains Section */}
      <section id="domains" className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-teal-800">إطار نافس الوطني للعلوم</p>
            <h2 className="mt-1 text-2xl font-bold text-slate-900">المجالات العلمية والمهارات المستهدفة</h2>
          </div>
          <p className="max-w-xl text-sm text-slate-600">
            يغطي كل مجال مهارات فرعية وأهدافًا تعليمية محددة، مع تدريب تفاعلي مفتوح واختبار إلكتروني أسبوعي.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {domains.map((dom) => (
            <article
              key={dom.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <div className="grid sm:grid-cols-5">
                <div className="h-44 bg-slate-100 sm:col-span-2 sm:h-full">
                  <img
                    src={dom.imagePath}
                    alt={dom.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-col justify-between p-5 sm:col-span-3">
                  <div>
                    <div className="text-xs font-medium text-slate-500">
                      المجال {dom.order} · {dom.skills.length} مهارات · {dom.durationMinutes} دقيقة
                    </div>
                    <h3 className="mt-1 text-lg font-bold text-slate-900">{dom.name}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{dom.description}</p>
                  </div>

                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <div className="text-xs font-semibold text-slate-700">أبرز المهارات الفرعية:</div>
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                      {dom.skills.slice(0, 3).map((sk) => (
                        <li key={sk.id} className="truncate">
                          • {sk.name}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 tabular-nums">
                      {dom.practiceCount} تدريبية · {dom.testCount} اختبار
                    </span>
                    <button
                      type="button"
                      onClick={() => onStartPublicPractice(dom.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50 transition-colors"
                    >
                      <FlaskConical className="h-3.5 w-3.5" />
                      تدريب تفاعلي
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Weekly Plan + Impact Framework */}
      <section id="plan" className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-8">
            <div className="mb-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-teal-800">الجدول الزمني المعتمد</p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  الخطة الأسبوعية ودورة المراجعة الثانية
                </h2>
              </div>
              <Calendar className="h-5 w-5 text-slate-400" />
            </div>

            <div className="divide-y divide-slate-100">
              {weeklyPlan.map((wk) => (
                <div
                  key={wk.id}
                  className="flex flex-col justify-between gap-2 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>{wk.cycle === 1 ? 'الدورة الأولى' : 'دورة المراجعة الثانية'}</span>
                      <span>·</span>
                      <span className="tabular-nums">
                        {wk.startDate} إلى {wk.endDate}
                      </span>
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900">{wk.title}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-xs">
                    <span className="text-slate-500 tabular-nums">{wk.durationMinutes} د</span>
                    <span
                      className={`font-semibold ${
                        wk.status === 'completed'
                          ? 'text-emerald-700'
                          : wk.status === 'active'
                            ? 'text-teal-800'
                            : 'text-slate-500'
                      }`}
                    >
                      {STATUS_LABELS[wk.status]}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div id="impact" className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-4">
            <div>
              <p className="text-xs font-semibold text-teal-800">منهجية قياس الأثر</p>
              <h2 className="mt-1 text-xl font-bold text-slate-900">رحلة قياس التقدم العلمي</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                تعتمد المنصة مسارًا علميًا دقيقًا لقياس أثر التدريب على كل طالبة وفصل:
              </p>

              <ol className="mt-5 space-y-4 text-sm">
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-800">
                    1
                  </span>
                  <div>
                    <div className="font-semibold text-slate-900">اختبار قبلي شامل</div>
                    <div className="text-xs text-slate-500">تحديد نقطة البداية قبل التدريب</div>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-800">
                    2
                  </span>
                  <div>
                    <div className="font-semibold text-slate-900">اختبارات أسبوعية للمجالات</div>
                    <div className="text-xs text-slate-500">تدرج أسبوعي من المجال الأول للرابع</div>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-800">
                    3
                  </span>
                  <div>
                    <div className="font-semibold text-slate-900">دورة مراجعة ثانية</div>
                    <div className="text-xs text-slate-500">إعادة الاختبارات بعد معالجة الفاقد</div>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-teal-700 text-xs font-bold text-white">
                    4
                  </span>
                  <div>
                    <div className="font-semibold text-slate-900">اختبار بعدي وتقرير ختامي</div>
                    <div className="text-xs text-slate-500">حساب مقدار التحسن بالنقاط والنسبة المئوية</div>
                  </div>
                </li>
              </ol>
            </div>

            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <CheckCircle2 className="h-4 w-4 text-teal-700" />
                حفظ دائم وحماية بيانات الطالبات
              </div>
              <p className="mt-1 leading-relaxed">
                يُحفظ سجل كل طالبة بأمان، مع إمكانية منع تكرار المحاولة وإتاحة الإعادة بإذن المعلمة، وتصدير
                تقارير Excel وPDF.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Portal Authentication Section */}
      <section id="portal" className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">بوابة الدخول إلى المنصة</h2>
              <p className="mt-1 text-sm text-slate-600">
                اختاري حساب الطالبة لأداء الاختبارات ومتابعة الإتقان، أو حساب المعلمة لإدارة الفصول والتقارير.
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start">
              <button
                type="button"
                onClick={() => setAuthTab('student')}
                className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  authTab === 'student'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                حساب الطالبة
              </button>
              <button
                type="button"
                onClick={() => setAuthTab('teacher')}
                className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  authTab === 'teacher'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                حساب المعلمة
              </button>
            </div>
          </div>

          {authTab === 'student' ? (
            <div className="mt-6">
              {studentStep === 'lookup' ? (
                <form onSubmit={(e) => void handleStudentLookup(e)} className="space-y-4 max-w-md">
                  <div>
                    <label className="block text-sm font-semibold text-slate-800">
                      رمز الطالبة (أو الرقم التعريفي)
                    </label>
                    <input
                      type="text"
                      required
                      value={studentCode}
                      onChange={(e) => setStudentCode(e.target.value)}
                      placeholder="مثال: 1001"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-700 focus:outline-none tabular-nums"
                    />
                    <p className="mt-1.5 text-xs text-slate-500">
                      أدخلي رمز الطالبة المعتمد من معلمة المادة لتفعيل الحساب أو تسجيل الدخول.
                    </p>
                  </div>

                  {studentError && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                      {studentError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={studentLoading}
                    className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {studentLoading ? 'جاري التحقق...' : 'متابعة الدخول'}
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleStudentSubmitPassword(e)} className="space-y-4 max-w-md">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="text-xs text-slate-500">مرحبًا بالطالبة</div>
                    <div className="mt-0.5 text-base font-bold text-slate-900">
                      {studentInfo?.studentName}
                    </div>
                    <div className="text-xs text-slate-600">
                      {studentInfo?.className} · الرمز: <span className="tabular-nums">{studentCode}</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-slate-800">
                      {studentStep === 'activate'
                        ? 'تعيين كلمة مرور جديدة لحسابك (لأول مرة)'
                        : 'أدخلي كلمة المرور الخاصة بك'}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={studentPassword}
                      onChange={(e) => setStudentPassword(e.target.value)}
                      placeholder="4 أحرف أو أرقام على الأقل"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  {studentError && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                      {studentError}
                    </div>
                  )}

                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      disabled={studentLoading}
                      className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      {studentLoading
                        ? 'جاري الدخول...'
                        : studentStep === 'activate'
                          ? 'تفعيل الحساب والدخول'
                          : 'دخول بوابة الطالبة'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStudentStep('lookup');
                        setStudentPassword('');
                        setStudentError('');
                      }}
                      className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-50"
                    >
                      تغيير الرمز
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <form onSubmit={(e) => void handleTeacherSubmit(e)} className="mt-6 space-y-4 max-w-lg">
              {!teacherClaimed ? (
                <>
                  <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-sm text-teal-950">
                    <div className="flex items-center gap-2 font-bold">
                      <Lock className="h-4 w-4 text-teal-800" />
                      إعداد حساب المعلمة لأول مرة
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-teal-900">
                      عيّني اسمك واسم المدرسة وكلمة مرور إدارة المنصة لحماية لوحة التحكم وبيانات الطالبات.
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-sm font-semibold text-slate-800">اسم المعلمة</label>
                      <input
                        type="text"
                        required
                        value={teacherName}
                        onChange={(e) => setTeacherName(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-slate-800">اسم المدرسة</label>
                      <input
                        type="text"
                        required
                        value={teacherSchool}
                        onChange={(e) => setTeacherSchool(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-700 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-slate-800">
                      البريد الإلكتروني (اختياري)
                    </label>
                    <input
                      type="email"
                      value={teacherEmail}
                      onChange={(e) => setTeacherEmail(e.target.value)}
                      placeholder="teacher@school.edu.sa"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                  <div className="text-xs text-slate-500">حساب المعلمة المشرفة</div>
                  <div className="mt-0.5 font-bold text-slate-900">{settings.teacherDisplayName}</div>
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-slate-800">
                  {teacherClaimed ? 'كلمة مرور المعلمة' : 'إنشاء كلمة مرور المعلمة (6 أحرف على الأقل)'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={teacherPassword}
                  onChange={(e) => setTeacherPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>

              {teacherError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                  {teacherError}
                </div>
              )}

              <button
                type="submit"
                disabled={teacherLoading}
                className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {teacherLoading
                  ? 'جاري التحقق...'
                  : teacherClaimed
                    ? 'دخول لوحة تحكم المعلمة'
                    : 'حفظ الإعداد والدخول إلى لوحة المعلمة'}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <Atom className="h-4 w-4 text-teal-700" />
            <span>
              {settings.programName} · {settings.schoolName} · {settings.gradeLevel}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <a href="#domains" className="hover:text-slate-800">
              <BookOpen className="inline h-3.5 w-3.5 ml-1" />
              المجالات العلمية
            </a>
            <a href="#portal" className="hover:text-slate-800">
              دخول المنصة
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
