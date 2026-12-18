import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BarChart3,
  BookOpen,
  Calendar,
  Download,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Plus,
  Printer,
  RotateCcw,
  Settings,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type {
  AuthSession,
  Classroom,
  DifficultyLevel,
  ExamAttempt,
  ExamScope,
  Question,
  QuestionCategory,
  RetakeGrant,
  SchoolSettings,
  ScienceDomain,
  Student,
  WeeklyPlanItem,
} from '../types';
import { computeWorkspaceAnalytics, type StudentAnalyticsRow } from '../utils/analytics';
import { apiFetch, CATEGORY_LABELS, DIFFICULTY_LABELS, STATUS_LABELS } from '../utils/api';
import {
  downloadStudentsTemplateExcel,
  exportImpactReportExcel,
  parseStudentsFile,
} from '../utils/exportExcel';
import {
  AnswerAccuracyDonut,
  ClassPrePostChart,
  DomainCycleComparisonChart,
} from './Charts';
import { PrintReportSheet } from './PrintReportSheet';

interface WorkspaceData {
  settings: SchoolSettings;
  classes: Classroom[];
  students: Student[];
  domains: ScienceDomain[];
  questions: Question[];
  weeklyPlan: WeeklyPlanItem[];
  attempts: ExamAttempt[];
  retakeGrants: RetakeGrant[];
}

type TeacherTab = 'overview' | 'students' | 'domains' | 'plan' | 'reports' | 'settings';

interface TeacherDashboardProps {
  session: AuthSession;
  onLogout: () => void;
}

export function TeacherDashboard({ session, onLogout }: TeacherDashboardProps) {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TeacherTab>('overview');
  const [filterClassId, setFilterClassId] = useState('all');
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  // Print state
  const [printMode, setPrintMode] = useState<'group' | 'student' | null>(null);
  const [printStudentRow, setPrintStudentRow] = useState<StudentAnalyticsRow | null>(null);

  // Student & class forms
  const [newClassName, setNewClassName] = useState('');
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentCode, setNewStudentCode] = useState('');
  const [newStudentClassId, setNewStudentClassId] = useState('');
  const [importDefaultClassId, setImportDefaultClassId] = useState('');
  const [retakeStudentId, setRetakeStudentId] = useState<string>('');
  const [retakeExamSelection, setRetakeExamSelection] = useState<string>('pre_test');

  // Domain & Question forms
  const [selectedDomainId, setSelectedDomainId] = useState('dom_life');
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillObjective, setNewSkillObjective] = useState('');
  const [qScope, setQScope] = useState<ExamScope>('domain_test');
  const [qCategory, setQCategory] = useState<QuestionCategory>('mcq');
  const [qDifficulty, setQDifficulty] = useState<DifficultyLevel>('medium');
  const [qSkillId, setQSkillId] = useState('');
  const [qPrompt, setQPrompt] = useState('');
  const [qOptA, setQOptA] = useState('');
  const [qOptB, setQOptB] = useState('');
  const [qOptC, setQOptC] = useState('');
  const [qOptD, setQOptD] = useState('');
  const [qCorrect, setQCorrect] = useState('a');
  const [qFeedback, setQFeedback] = useState('');
  const [includeTable, setIncludeTable] = useState(false);
  const [tableTitle, setTableTitle] = useState('');
  const [tableHeaders, setTableHeaders] = useState('المتغير,القراءة 1,القراءة 2');
  const [tableRowsText, setTableRowsText] = useState('العينة أ,12,24\nالعينة ب,18,36');

  // Settings draft
  const [settingsDraft, setSettingsDraft] = useState<SchoolSettings | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<WorkspaceData>('/api/teacher/workspace', {}, session.token);
      setData(res);
      setSettingsDraft(res.settings);
      if (res.classes.length > 0) {
        setNewStudentClassId((prev) => prev || res.classes[0].id);
        setImportDefaultClassId((prev) => prev || res.classes[0].id);
      }
      if (res.domains.length > 0) {
        const currentDom = res.domains.find((d) => d.id === selectedDomainId) || res.domains[0];
        if (currentDom.skills.length > 0) {
          setQSkillId((prev) => prev || currentDom.skills[0].id);
        }
      }
    } catch (err) {
      setFeedbackBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر تحميل لوحة التحكم.',
      });
    } finally {
      setLoading(false);
    }
  }, [session.token, selectedDomainId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const analytics = useMemo(() => {
    if (!data) return null;
    return computeWorkspaceAnalytics(
      data.students,
      data.classes,
      data.domains,
      data.attempts,
      filterClassId,
    );
  }, [data, filterClassId]);

  function notify(type: 'ok' | 'err', text: string) {
    setFeedbackBanner({ type, text });
    window.setTimeout(() => setFeedbackBanner(null), 5000);
  }

  async function handleAddClass(e: FormEvent) {
    e.preventDefault();
    if (!newClassName.trim()) return;
    try {
      await apiFetch(
        '/api/teacher/classes',
        { method: 'POST', body: JSON.stringify({ name: newClassName.trim() }) },
        session.token,
      );
      setNewClassName('');
      notify('ok', 'تم إنشاء الفصل الدراسي بنجاح.');
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر إنشاء الفصل.');
    }
  }

  async function handleDeleteClass(id: string) {
    try {
      await apiFetch(`/api/teacher/classes/${id}`, { method: 'DELETE' }, session.token);
      notify('ok', 'تم حذف الفصل الدراسي.');
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حذف الفصل.');
    }
  }

  async function handleAddStudent(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(
        '/api/teacher/students',
        {
          method: 'POST',
          body: JSON.stringify({
            name: newStudentName.trim(),
            studentCode: newStudentCode.trim(),
            classId: newStudentClassId,
          }),
        },
        session.token,
      );
      setNewStudentName('');
      setNewStudentCode('');
      notify('ok', 'تمت إضافة الطالبة وحفظ بياناتها.');
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر إضافة الطالبة.');
    }
  }

  async function handleExcelUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseStudentsFile(file);
      if (parsed.length === 0) {
        notify('err', 'الملف لا يحتوي على أسماء طالبات صالحة.');
        return;
      }
      const res = await apiFetch<{ addedCount: number; skippedCount: number }>(
        '/api/teacher/students/import',
        {
          method: 'POST',
          body: JSON.stringify({
            students: parsed,
            defaultClassId: importDefaultClassId,
          }),
        },
        session.token,
      );
      notify(
        'ok',
        `تم استيراد ${res.addedCount} طالبة بنجاح${res.skippedCount ? ` (تم تخطي ${res.skippedCount} مكررة)` : ''}.`,
      );
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر قراءة ملف Excel.');
    }
  }

  async function handleResetStudentPassword(studentId: string) {
    try {
      await apiFetch(
        `/api/teacher/students/${studentId}/reset-password`,
        { method: 'POST' },
        session.token,
      );
      notify('ok', 'تمت إعادة تعيين كلمة مرور الطالبة؛ يمكنها التعيين عند دخولها القادم.');
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر إعادة التعيين.');
    }
  }

  async function handleDeleteStudent(studentId: string) {
    try {
      await apiFetch(`/api/teacher/students/${studentId}`, { method: 'DELETE' }, session.token);
      notify('ok', 'تم حذف سجل الطالبة.');
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حذف الطالبة.');
    }
  }

  async function handleGrantRetake(e: FormEvent) {
    e.preventDefault();
    if (!retakeStudentId) return;
    let examType: 'pre_test' | 'domain_test' | 'post_test' = 'pre_test';
    let domainId: string | undefined;
    let cycle: 1 | 2 = 1;

    if (retakeExamSelection === 'pre_test' || retakeExamSelection === 'post_test') {
      examType = retakeExamSelection;
    } else {
      const [, dId, cyc] = retakeExamSelection.split(':');
      examType = 'domain_test';
      domainId = dId;
      cycle = cyc === '2' ? 2 : 1;
    }

    try {
      await apiFetch(
        '/api/teacher/retake-grant',
        {
          method: 'POST',
          body: JSON.stringify({ studentId: retakeStudentId, examType, domainId, cycle }),
        },
        session.token,
      );
      notify('ok', 'تم منح الطالبة صلاحية إعادة الاختبار المحدد.');
      setRetakeStudentId('');
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر منح إعادة الاختبار.');
    }
  }

  async function handleAddSkill(e: FormEvent) {
    e.preventDefault();
    if (!newSkillName.trim()) return;
    try {
      await apiFetch(
        `/api/teacher/domains/${selectedDomainId}/skills`,
        {
          method: 'POST',
          body: JSON.stringify({ name: newSkillName.trim(), objective: newSkillObjective.trim() }),
        },
        session.token,
      );
      setNewSkillName('');
      setNewSkillObjective('');
      notify('ok', 'تمت إضافة المهارة الفرعية للمجال.');
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر إضافة المهارة.');
    }
  }

  async function handleDeleteSkill(domainId: string, skillId: string) {
    try {
      await apiFetch(
        `/api/teacher/domains/${domainId}/skills/${skillId}`,
        { method: 'DELETE' },
        session.token,
      );
      notify('ok', 'تم حذف المهارة الفرعية.');
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حذف المهارة.');
    }
  }

  async function handleAddQuestion(e: FormEvent) {
    e.preventDefault();
    let visual: Question['visual'] | undefined;
    if (includeTable && tableHeaders.trim() && tableRowsText.trim()) {
      const headers = tableHeaders.split(',').map((h) => h.trim()).filter(Boolean);
      const rows = tableRowsText
        .split('\n')
        .map((line) => line.split(',').map((cell) => cell.trim()))
        .filter((r) => r.length > 0);
      if (headers.length > 0 && rows.length > 0) {
        visual = {
          type: 'table',
          title: tableTitle.trim() || 'بيانات علمية',
          headers,
          rows,
        };
      }
    }

    try {
      await apiFetch(
        '/api/teacher/questions',
        {
          method: 'POST',
          body: JSON.stringify({
            domainId: selectedDomainId,
            skillId: qSkillId,
            examScope: qScope,
            category: qCategory,
            difficulty: qDifficulty,
            prompt: qPrompt.trim(),
            visual,
            options: [
              { id: 'a', text: qOptA.trim() },
              { id: 'b', text: qOptB.trim() },
              { id: 'c', text: qOptC.trim() },
              { id: 'd', text: qOptD.trim() },
            ],
            correctOptionId: qCorrect,
            feedback: qFeedback.trim(),
          }),
        },
        session.token,
      );
      setQPrompt('');
      setQOptA('');
      setQOptB('');
      setQOptC('');
      setQOptD('');
      setQFeedback('');
      setIncludeTable(false);
      notify('ok', 'تمت إضافة السؤال إلى بنك الأسئلة.');
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حفظ السؤال.');
    }
  }

  async function handleDeleteQuestion(id: string) {
    try {
      await apiFetch(`/api/teacher/questions/${id}`, { method: 'DELETE' }, session.token);
      notify('ok', 'تم حذف السؤال.');
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حذف السؤال.');
    }
  }

  async function handleUpdateWeek(item: WeeklyPlanItem) {
    try {
      await apiFetch(
        `/api/teacher/weekly-plan/${item.id}`,
        { method: 'PUT', body: JSON.stringify(item) },
        session.token,
      );
      notify('ok', 'تم تحديث جدول الأسبوع.');
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر تحديث الخطة.');
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!settingsDraft) return;
    try {
      await apiFetch(
        '/api/teacher/settings',
        { method: 'PUT', body: JSON.stringify(settingsDraft) },
        session.token,
      );
      notify('ok', 'تم حفظ إعدادات المنصة والاختبارات.');
      await loadWorkspace();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.');
    }
  }

  function printGroupPdf() {
    setPrintStudentRow(null);
    setPrintMode('group');
    window.setTimeout(() => window.print(), 120);
  }

  function printIndividualPdf(row: StudentAnalyticsRow) {
    setPrintStudentRow(row);
    setPrintMode('student');
    window.setTimeout(() => window.print(), 120);
  }

  if (loading && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        جاري تحميل لوحة تحكم المعلمة...
      </div>
    );
  }

  if (!data || !analytics) return null;

  const currentDomain = data.domains.find((d) => d.id === selectedDomainId) || data.domains[0];
  const domainQuestions = data.questions.filter((q) => q.domainId === currentDomain?.id);

  const navItems: { id: TeacherTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
    { id: 'students', label: 'الطالبات والفصول', icon: Users },
    { id: 'domains', label: 'المجالات وبنك الأسئلة', icon: BookOpen },
    { id: 'plan', label: 'الخطة الأسبوعية', icon: Calendar },
    { id: 'reports', label: 'التقارير وقياس الأثر', icon: BarChart3 },
    { id: 'settings', label: 'إعدادات المنصة', icon: Settings },
  ];

  return (
    <>
      <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex no-print">
        {/* Sidebar */}
        <aside className="border-b border-slate-200 bg-white lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-l">
          <div className="flex h-full flex-col justify-between p-4">
            <div>
              <div className="border-b border-slate-100 pb-4">
                <div className="text-xs font-medium text-teal-800">{data.settings.schoolName}</div>
                <h1 className="mt-0.5 text-base font-bold text-slate-900">
                  {data.settings.programName}
                </h1>
                <div className="mt-1 text-xs text-slate-500">
                  لوحة المعلمة · {session.displayName}
                </div>
              </div>

              <nav className="mt-4 flex flex-wrap gap-1 lg:flex-col">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="mt-6 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={onLogout}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-4 w-4" />
                تسجيل الخروج
              </button>
            </div>
          </div>
        </aside>

        {/* Main Viewport */}
        <div className="flex-1 min-w-0">
          {/* Top Workspace Toolbar */}
          <header className="border-b border-slate-200 bg-white px-4 py-3.5 sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {navItems.find((n) => n.id === activeTab)?.label}
                </h2>
                <p className="text-xs text-slate-500">
                  {data.settings.gradeLevel} · {data.settings.academicYear}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={filterClassId}
                  onChange={(e) => setFilterClassId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-700 focus:outline-none"
                >
                  <option value="all">جميع الفصول ({data.students.length} طالبة)</option>
                  {data.classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => void exportImpactReportExcel(data.settings, analytics)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
                  تصدير Excel
                </button>

                <button
                  type="button"
                  onClick={printGroupPdf}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Printer className="h-4 w-4" />
                  تقرير PDF الختامي
                </button>
              </div>
            </div>
          </header>

          <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
            {feedbackBanner && (
              <div
                className={`rounded-xl border px-4 py-3 text-sm font-medium ${
                  feedbackBanner.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                {feedbackBanner.text}
              </div>
            )}

            {/* ==================== TAB 1: OVERVIEW ==================== */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="text-xs text-slate-500">الطالبات المشاركات</div>
                    <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
                      {analytics.participatingStudentsCount} / {analytics.studentRows.length}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      أكملن البعدي: {analytics.completedPostTestCount} طالبة
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="text-xs text-slate-500">متوسط درجات الفصل</div>
                    <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
                      {analytics.overallAverageScore}%
                    </div>
                    <div className="mt-1 text-xs text-slate-500 tabular-nums">
                      من {analytics.totalOfficialAttempts} اختبارًا معتمدًا
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="text-xs text-slate-500">متوسط القبلي ← البعدي</div>
                    <div className="mt-1.5 text-2xl font-bold text-teal-800 tabular-nums">
                      {analytics.preTestAvg}% ← {analytics.postTestAvg}%
                    </div>
                    <div className="mt-1 text-xs font-medium text-emerald-700 tabular-nums">
                      أثر التدريب: {analytics.overallImpactPoints >= 0 ? '+' : ''}
                      {analytics.overallImpactPoints} نقطة ({analytics.overallImpactPercent}%)
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="text-xs text-slate-500">تصنيف الطالبات</div>
                    <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
                      {analytics.topStudents.length} متفوقة
                    </div>
                    <div className="mt-1 text-xs text-amber-700 tabular-nums">
                      {analytics.supportStudents.length} طالبات يحتجن إلى دعم
                    </div>
                  </div>
                </div>

                {/* Domain Mastery + Cycle Comparison */}
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-white p-6">
                    <h3 className="mb-4 text-base font-bold text-slate-900">
                      نسبة الإتقان ومقارنة الدورتين لكل مجال
                    </h3>
                    <DomainCycleComparisonChart domainRows={analytics.domainRows} />
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-6">
                    <h3 className="mb-4 text-base font-bold text-slate-900">
                      المهارات التي تحتاج إلى تحسين
                    </h3>
                    <div className="space-y-3">
                      {analytics.weakestSkills.length === 0 ? (
                        <p className="text-sm text-slate-500">
                          ستظهر هنا المهارات التي تحتاج إلى دعم بمجرد إكمال الطالبات للاختبارات.
                        </p>
                      ) : (
                        analytics.weakestSkills.map((sk) => (
                          <div key={sk.skillId} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-sm">
                              <span className="truncate font-medium text-slate-800">
                                {sk.skillName}
                              </span>
                              <span className="shrink-0 font-bold text-amber-700 tabular-nums">
                                {sk.mastery}%
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-xs text-slate-500">
                              <span>{sk.domainName}</span>
                              <span className="tabular-nums">
                                {sk.correctAnswered}/{sk.totalAnswered} إجابة صحيحة
                              </span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full bg-amber-500"
                                style={{ width: `${sk.mastery}%` }}
                              />
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Top Students vs Support Needed */}
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-white p-6">
                    <h3 className="mb-3 text-base font-bold text-slate-900">
                      الطالبات المتفوقات (80% فأعلى)
                    </h3>
                    {analytics.topStudents.length === 0 ? (
                      <p className="text-sm text-slate-500">لا توجد بيانات بعد.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-sm">
                        {analytics.topStudents.map((r) => (
                          <div key={r.student.id} className="flex items-center justify-between py-2.5">
                            <div>
                              <div className="font-semibold text-slate-900">{r.student.name}</div>
                              <div className="text-xs text-slate-500">{r.className}</div>
                            </div>
                            <div className="text-left">
                              <div className="font-bold text-emerald-700 tabular-nums">
                                {r.postScore ?? r.overallAvg}%
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                {r.deltaPoints !== null ? `+${r.deltaPoints} نقطة` : 'متوسط عام'}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-6">
                    <h3 className="mb-3 text-base font-bold text-slate-900">
                      الطالبات اللاتي يحتجن إلى دعم إضافي
                    </h3>
                    {analytics.supportStudents.length === 0 ? (
                      <p className="text-sm text-slate-500">جميع الطالبات فوق مستوى الدعم الأساسي.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-sm">
                        {analytics.supportStudents.map((r) => (
                          <div key={r.student.id} className="flex items-center justify-between py-2.5">
                            <div>
                              <div className="font-semibold text-slate-900">{r.student.name}</div>
                              <div className="text-xs text-slate-500">{r.className}</div>
                            </div>
                            <div className="text-left">
                              <div className="font-bold text-rose-700 tabular-nums">
                                {r.postScore ?? r.overallAvg}%
                              </div>
                              <div className="text-[11px] text-slate-500">تحتاج خطة علاجية</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB 2: STUDENTS & CLASSES ==================== */}
            {activeTab === 'students' && (
              <div className="space-y-6">
                {/* Classes Row */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h3 className="mb-4 text-base font-bold text-slate-900">إدارة الفصول الدراسية</h3>
                  <form onSubmit={(e) => void handleAddClass(e)} className="flex flex-wrap gap-3">
                    <input
                      type="text"
                      value={newClassName}
                      onChange={(e) => setNewClassName(e.target.value)}
                      placeholder="اسم الفصل الجديد (مثال: ثالث متوسط / ج)"
                      className="min-w-60 flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-700 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                    >
                      <Plus className="h-4 w-4" />
                      إضافة فصل
                    </button>
                  </form>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {data.classes.map((cls) => {
                      const count = data.students.filter((s) => s.classId === cls.id).length;
                      return (
                        <div
                          key={cls.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3"
                        >
                          <div>
                            <div className="font-semibold text-slate-900">{cls.name}</div>
                            <div className="text-xs text-slate-500 tabular-nums">{count} طالبة</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteClass(cls.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                            title="حذف الفصل"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Add Manually + Excel Import */}
                <div className="grid gap-6 lg:grid-cols-2">
                  <form
                    onSubmit={(e) => void handleAddStudent(e)}
                    className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
                  >
                    <h3 className="text-base font-bold text-slate-900">إضافة طالبة يدويًا</h3>
                    <div className="space-y-3">
                      <input
                        type="text"
                        required
                        value={newStudentName}
                        onChange={(e) => setNewStudentName(e.target.value)}
                        placeholder="الاسم الثلاثي للطالبة"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-700 focus:outline-none"
                      />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <input
                          type="text"
                          required
                          value={newStudentCode}
                          onChange={(e) => setNewStudentCode(e.target.value)}
                          placeholder="رمز الطالبة (مثال: 1015)"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-700 focus:outline-none tabular-nums"
                        />
                        <select
                          value={newStudentClassId}
                          onChange={(e) => setNewStudentClassId(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-700 focus:outline-none"
                        >
                          {data.classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                    >
                      حفظ الطالبة
                    </button>
                  </form>

                  <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                    <h3 className="text-base font-bold text-slate-900">
                      استيراد أسماء الطالبات من ملف Excel
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600">
                      ارفعي ملف <span className="font-mono">.xlsx</span> أو{' '}
                      <span className="font-mono">.csv</span> يحتوي على الأعمدة: اسم الطالبة، رمز الطالبة،
                      الفصل.
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        value={importDefaultClassId}
                        onChange={(e) => setImportDefaultClassId(e.target.value)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
                      >
                        {data.classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            الفصل الافتراضي: {c.name}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => void downloadStudentsTemplateExcel()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        تحميل نموذج Excel
                      </button>
                    </div>

                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-teal-700/50 bg-teal-50/40 px-4 py-4 text-sm font-semibold text-teal-800 hover:bg-teal-50">
                      <Upload className="h-4 w-4" />
                      <span>اختيار ملف Excel للاستيراد</span>
                      <input
                        type="file"
                        accept=".xlsx,.csv"
                        onChange={(e) => void handleExcelUpload(e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {/* Retake Permission Grant Bar */}
                <form
                  onSubmit={(e) => void handleGrantRetake(e)}
                  className="rounded-2xl border border-slate-200 bg-white p-6"
                >
                  <h3 className="text-base font-bold text-slate-900">
                    إتاحة إعادة الاختبار لطالبة محددة
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    عند تفعيل خيار منع تكرار المحاولة، يمكنكِ منح طالبة محددة إذنًا لإعادة اختبار معين.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <select
                      required
                      value={retakeStudentId}
                      onChange={(e) => setRetakeStudentId(e.target.value)}
                      className="min-w-52 flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                    >
                      <option value="">اختاري الطالبة...</option>
                      {data.students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.studentCode})
                        </option>
                      ))}
                    </select>

                    <select
                      value={retakeExamSelection}
                      onChange={(e) => setRetakeExamSelection(e.target.value)}
                      className="min-w-60 flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                    >
                      <option value="pre_test">الاختبار القبلي الشامل</option>
                      <option value="post_test">الاختبار البعدي الشامل</option>
                      {data.domains.map((d) => (
                        <option key={`${d.id}:1`} value={`dom:${d.id}:1`}>
                          الدورة 1: {d.name}
                        </option>
                      ))}
                      {data.domains.map((d) => (
                        <option key={`${d.id}:2`} value={`dom:${d.id}:2`}>
                          الدورة 2: {d.name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                    >
                      <RotateCcw className="h-4 w-4" />
                      منح إذن الإعادة
                    </button>
                  </div>
                </form>

                {/* Students Roster Table */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h3 className="mb-4 text-base font-bold text-slate-900">
                    قائمة الطالبات ({analytics.studentRows.length})
                  </h3>
                  {analytics.studentRows.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500">
                      لا توجد طالبات مسجلات بعد. أضيفي طالبة يدويًا أو استوردي الأسماء من ملف Excel أعلاه.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                    <table className="w-full text-right text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="py-2.5 pl-3 font-semibold">الرمز</th>
                          <th className="py-2.5 pl-3 font-semibold">اسم الطالبة</th>
                          <th className="py-2.5 pl-3 font-semibold">الفصل</th>
                          <th className="py-2.5 pl-3 font-semibold">حالة الحساب</th>
                          <th className="py-2.5 pl-3 font-semibold">القبلي</th>
                          <th className="py-2.5 pl-3 font-semibold">البعدي</th>
                          <th className="py-2.5 font-semibold">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {analytics.studentRows.map((row) => (
                          <tr key={row.student.id} className="hover:bg-slate-50/70">
                            <td className="py-3 pl-3 font-mono text-xs text-slate-600 tabular-nums">
                              {row.student.studentCode}
                            </td>
                            <td className="py-3 pl-3 font-semibold text-slate-900">
                              {row.student.name}
                            </td>
                            <td className="py-3 pl-3 text-slate-600">{row.className}</td>
                            <td className="py-3 pl-3 text-xs">
                              {row.student.activated ? (
                                <span className="text-emerald-700 font-medium">مفعّل</span>
                              ) : (
                                <span className="text-slate-500">تفعيل عند أول دخول</span>
                              )}
                            </td>
                            <td className="py-3 pl-3 tabular-nums">
                              {row.preScore !== null ? `${row.preScore}%` : '—'}
                            </td>
                            <td className="py-3 pl-3 font-semibold text-teal-800 tabular-nums">
                              {row.postScore !== null ? `${row.postScore}%` : '—'}
                            </td>
                            <td className="py-3">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => printIndividualPdf(row)}
                                  className="rounded-md border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100"
                                  title="طباعة تقرير فردي PDF"
                                >
                                  <Printer className="inline h-3.5 w-3.5 ml-1" />
                                  تقرير
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleResetStudentPassword(row.student.id)}
                                  className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                  title="إعادة تعيين كلمة المرور"
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteStudent(row.student.id)}
                                  className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                                  title="حذف الطالبة"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== TAB 3: DOMAINS & QUESTION BANK ==================== */}
            {activeTab === 'domains' && currentDomain && (
              <div className="space-y-6">
                {/* Domain Selector */}
                <div className="flex flex-wrap gap-2">
                  {data.domains.map((dom) => (
                    <button
                      key={dom.id}
                      type="button"
                      onClick={() => {
                        setSelectedDomainId(dom.id);
                        if (dom.skills[0]) setQSkillId(dom.skills[0].id);
                      }}
                      className={`rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
                        selectedDomainId === dom.id
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {dom.order}. {dom.name}
                    </button>
                  ))}
                </div>

                {/* Sub-skills & Objectives */}
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                    <h3 className="text-base font-bold text-slate-900">
                      المهارات الفرعية للمجال ({currentDomain.skills.length})
                    </h3>
                    <div className="space-y-2.5">
                      {currentDomain.skills.map((sk) => (
                        <div
                          key={sk.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                        >
                          <div>
                            <div className="text-sm font-semibold text-slate-900">{sk.name}</div>
                            <div className="mt-0.5 text-xs text-slate-600">{sk.objective}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSkill(currentDomain.id, sk.id)}
                            className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <form onSubmit={(e) => void handleAddSkill(e)} className="space-y-2.5 border-t border-slate-100 pt-4">
                      <div className="text-xs font-semibold text-slate-700">إضافة مهارة فرعية جديدة</div>
                      <input
                        type="text"
                        required
                        value={newSkillName}
                        onChange={(e) => setNewSkillName(e.target.value)}
                        placeholder="اسم المهارة الفرعية"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        type="text"
                        value={newSkillObjective}
                        onChange={(e) => setNewSkillObjective(e.target.value)}
                        placeholder="الهدف التعليمي المرتبط بها"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        إضافة المهارة
                      </button>
                    </form>
                  </div>

                  {/* Add New Question */}
                  <form
                    onSubmit={(e) => void handleAddQuestion(e)}
                    className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
                  >
                    <h3 className="text-base font-bold text-slate-900">إضافة سؤال جديد للمجال</h3>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <select
                        value={qScope}
                        onChange={(e) => setQScope(e.target.value as ExamScope)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      >
                        <option value="domain_test">اختبار المجال</option>
                        <option value="practice">تدريب مفتوح</option>
                        <option value="pre_test">الاختبار القبلي</option>
                        <option value="post_test">الاختبار البعدي</option>
                      </select>
                      <select
                        value={qCategory}
                        onChange={(e) => setQCategory(e.target.value as QuestionCategory)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      >
                        {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <select
                        value={qDifficulty}
                        onChange={(e) => setQDifficulty(e.target.value as DifficultyLevel)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      >
                        {Object.entries(DIFFICULTY_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>

                    <select
                      value={qSkillId}
                      onChange={(e) => setQSkillId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      {currentDomain.skills.map((sk) => (
                        <option key={sk.id} value={sk.id}>
                          المهارة: {sk.name}
                        </option>
                      ))}
                    </select>

                    <textarea
                      required
                      rows={3}
                      value={qPrompt}
                      onChange={(e) => setQPrompt(e.target.value)}
                      placeholder="نص السؤال العلمي..."
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                    />

                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={includeTable}
                        onChange={(e) => setIncludeTable(e.target.checked)}
                      />
                      إرفاق جدول بيانات علمية مع السؤال
                    </label>

                    {includeTable && (
                      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                        <input
                          type="text"
                          value={tableTitle}
                          onChange={(e) => setTableTitle(e.target.value)}
                          placeholder="عنوان الجدول"
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                        />
                        <input
                          type="text"
                          value={tableHeaders}
                          onChange={(e) => setTableHeaders(e.target.value)}
                          placeholder="عناوين الأعمدة مفصولة بفاصلة ,"
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                        />
                        <textarea
                          rows={2}
                          value={tableRowsText}
                          onChange={(e) => setTableRowsText(e.target.value)}
                          placeholder="صفوف الجدول (كل صف في سطر، القيم مفصولة بفاصلة)"
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                        />
                      </div>
                    )}

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <input
                        required
                        value={qOptA}
                        onChange={(e) => setQOptA(e.target.value)}
                        placeholder="الخيار (أ)"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        required
                        value={qOptB}
                        onChange={(e) => setQOptB(e.target.value)}
                        placeholder="الخيار (ب)"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        required
                        value={qOptC}
                        onChange={(e) => setQOptC(e.target.value)}
                        placeholder="الخيار (ج)"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        required
                        value={qOptD}
                        onChange={(e) => setQOptD(e.target.value)}
                        placeholder="الخيار (د)"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <select
                        value={qCorrect}
                        onChange={(e) => setQCorrect(e.target.value)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="a">الإجابة الصحيحة: أ</option>
                        <option value="b">الإجابة الصحيحة: ب</option>
                        <option value="c">الإجابة الصحيحة: ج</option>
                        <option value="d">الإجابة الصحيحة: د</option>
                      </select>
                      <input
                        value={qFeedback}
                        onChange={(e) => setQFeedback(e.target.value)}
                        placeholder="التفسير العلمي (التغذية الراجعة)"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>

                    <button
                      type="submit"
                      className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
                    >
                      إضافة السؤال إلى البنك
                    </button>
                  </form>
                </div>

                {/* Question Bank List */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h3 className="mb-4 text-base font-bold text-slate-900">
                    أسئلة هذا المجال ({domainQuestions.length})
                  </h3>
                  <div className="divide-y divide-slate-100">
                    {domainQuestions.map((q) => (
                      <div key={q.id} className="flex items-start justify-between gap-4 py-3.5">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-semibold text-teal-800">
                              {q.examScope === 'practice'
                                ? 'تدريب'
                                : q.examScope === 'pre_test'
                                  ? 'قبلي'
                                  : q.examScope === 'post_test'
                                    ? 'بعدي'
                                    : 'اختبار المجال'}
                            </span>
                            <span>·</span>
                            <span>{CATEGORY_LABELS[q.category]}</span>
                            <span>·</span>
                            <span>{DIFFICULTY_LABELS[q.difficulty]}</span>
                          </div>
                          <div className="mt-1 text-sm font-semibold text-slate-900">{q.prompt}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteQuestion(q.id)}
                          className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB 4: WEEKLY PLAN ==================== */}
            {activeTab === 'plan' && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <div className="mb-5">
                  <h3 className="text-base font-bold text-slate-900">
                    جدولة الخطة الأسبوعية ودورة المراجعة الثانية
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    عدّلي مواعيد الاختبارات ومدتها وحالتها، ثم اضغطي حفظ لكل أسبوع.
                  </p>
                </div>

                <div className="space-y-4">
                  {data.weeklyPlan.map((wk) => (
                    <WeekEditorRow
                      key={wk.id}
                      item={wk}
                      onSave={(updated) => void handleUpdateWeek(updated)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* ==================== TAB 5: ANALYTICS & IMPACT ==================== */}
            {activeTab === 'reports' && (
              <div className="space-y-6">
                {/* Impact KPI Summary */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="text-xs text-slate-500">متوسط الاختبار القبلي</div>
                    <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
                      {analytics.preTestAvg}%
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="text-xs text-slate-500">متوسط الاختبار البعدي</div>
                    <div className="mt-1.5 text-2xl font-bold text-teal-800 tabular-nums">
                      {analytics.postTestAvg}%
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="text-xs text-slate-500">مقدار التحسن (نقاط)</div>
                    <div className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
                      {analytics.overallImpactPoints >= 0 ? '+' : ''}
                      {analytics.overallImpactPoints} نقطة
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="text-xs text-slate-500">نسبة التحسن النسبي</div>
                    <div className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
                      {analytics.overallImpactPercent >= 0 ? '+' : ''}
                      {analytics.overallImpactPercent}%
                    </div>
                  </div>
                </div>

                {/* Charts Grid */}
                <div className="grid gap-6 lg:grid-cols-3">
                  <div className="rounded-2xl border border-slate-200 bg-white p-6">
                    <h3 className="mb-4 text-sm font-bold text-slate-900">
                      مقارنة القبلي والبعدي حسب الفصل
                    </h3>
                    <ClassPrePostChart classRows={analytics.classRows} />
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-6">
                    <h3 className="mb-4 text-sm font-bold text-slate-900">
                      تطور المجالات (الدورة 1 ← الدورة 2)
                    </h3>
                    <DomainCycleComparisonChart domainRows={analytics.domainRows} />
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-6">
                    <h3 className="mb-4 text-sm font-bold text-slate-900">
                      نسبة الإجابات الصحيحة والخاطئة
                    </h3>
                    <AnswerAccuracyDonut
                      correct={analytics.totalCorrectAnswers}
                      incorrect={analytics.totalIncorrectAnswers}
                    />
                  </div>
                </div>

                {/* Most Improved vs Weakest Skills */}
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-white p-6">
                    <h3 className="mb-3 text-base font-bold text-slate-900">
                      المهارات التي تحسن فيها الأداء
                    </h3>
                    <div className="divide-y divide-slate-100 text-sm">
                      {analytics.mostImprovedSkills.length === 0 ? (
                        <p className="py-3 text-slate-500">
                          تظهر بيانات التحسن بعد مقارنة محاولات الدورة الأولى بالدورة الثانية.
                        </p>
                      ) : (
                        analytics.mostImprovedSkills.map((sk) => (
                          <div key={sk.skillId} className="flex items-center justify-between py-2.5">
                            <div>
                              <div className="font-semibold text-slate-900">{sk.skillName}</div>
                              <div className="text-xs text-slate-500">{sk.domainName}</div>
                            </div>
                            <div className="text-left tabular-nums">
                              <span className="font-bold text-emerald-700">
                                {(sk.improvementDelta ?? 0) >= 0 ? '+' : ''}
                                {sk.improvementDelta ?? 0}%
                              </span>
                              <div className="text-[11px] text-slate-500">
                                ({sk.cycle1Mastery ?? 0}% ← {sk.cycle2Mastery ?? 0}%)
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-6">
                    <h3 className="mb-3 text-base font-bold text-slate-900">
                      المهارات الأكثر ضعفًا (تحتاج خططًا علاجية)
                    </h3>
                    <div className="divide-y divide-slate-100 text-sm">
                      {analytics.weakestSkills.length === 0 ? (
                        <p className="py-3 text-slate-500">لا توجد بيانات إجابات بعد.</p>
                      ) : (
                        analytics.weakestSkills.map((sk) => (
                          <div key={sk.skillId} className="flex items-center justify-between py-2.5">
                            <div>
                              <div className="font-semibold text-slate-900">{sk.skillName}</div>
                              <div className="text-xs text-slate-500">{sk.domainName}</div>
                            </div>
                            <div className="font-bold text-amber-700 tabular-nums">{sk.mastery}%</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Detailed Student Impact Matrix */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-base font-bold text-slate-900">
                      جدول قياس الأثر التفصيلي للطالبات
                    </h3>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void exportImpactReportExcel(data.settings, analytics)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        تصدير Excel
                      </button>
                      <button
                        type="button"
                        onClick={printGroupPdf}
                        className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        طباعة التقرير الختامي PDF
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-right text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="py-2.5 pl-3 font-semibold">الطالبة</th>
                          <th className="py-2.5 pl-3 font-semibold">الفصل</th>
                          <th className="py-2.5 pl-3 font-semibold">القبلي</th>
                          <th className="py-2.5 pl-3 font-semibold">الدورة 1</th>
                          <th className="py-2.5 pl-3 font-semibold">الدورة 2</th>
                          <th className="py-2.5 pl-3 font-semibold">البعدي</th>
                          <th className="py-2.5 pl-3 font-semibold">التحسن (نقاط / %)</th>
                          <th className="py-2.5 font-semibold">فردي</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {analytics.studentRows.map((row) => (
                          <tr key={row.student.id} className="hover:bg-slate-50/70">
                            <td className="py-3 pl-3 font-semibold text-slate-900">
                              {row.student.name}
                            </td>
                            <td className="py-3 pl-3 text-slate-600">{row.className}</td>
                            <td className="py-3 pl-3 tabular-nums">
                              {row.preScore !== null ? `${row.preScore}%` : '—'}
                            </td>
                            <td className="py-3 pl-3 tabular-nums">
                              {row.cycle1Avg !== null ? `${row.cycle1Avg}%` : '—'}
                            </td>
                            <td className="py-3 pl-3 tabular-nums">
                              {row.cycle2Avg !== null ? `${row.cycle2Avg}%` : '—'}
                            </td>
                            <td className="py-3 pl-3 font-bold text-teal-800 tabular-nums">
                              {row.postScore !== null ? `${row.postScore}%` : '—'}
                            </td>
                            <td className="py-3 pl-3 font-semibold text-emerald-700 tabular-nums">
                              {row.deltaPoints !== null
                                ? `${row.deltaPoints >= 0 ? '+' : ''}${row.deltaPoints} (${row.deltaPercent ?? 0}%)`
                                : '—'}
                            </td>
                            <td className="py-3">
                              <button
                                type="button"
                                onClick={() => printIndividualPdf(row)}
                                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100"
                              >
                                PDF
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB 6: PLATFORM SETTINGS ==================== */}
            {activeTab === 'settings' && settingsDraft && (
              <form
                onSubmit={(e) => void handleSaveSettings(e)}
                className="max-w-2xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6"
              >
                <h3 className="text-base font-bold text-slate-900">
                  إعدادات المدرسة والبرنامج وضوابط الاختبارات
                </h3>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">اسم المدرسة</label>
                    <input
                      type="text"
                      value={settingsDraft.schoolName}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, schoolName: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">الصف الدراسي</label>
                    <input
                      type="text"
                      value={settingsDraft.gradeLevel}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, gradeLevel: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">اسم البرنامج</label>
                    <input
                      type="text"
                      value={settingsDraft.programName}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, programName: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">اسم المعلمة</label>
                    <input
                      type="text"
                      value={settingsDraft.teacherDisplayName}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          teacherDisplayName: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-3 border-t border-slate-100 pt-4 text-sm">
                  <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3.5">
                    <div>
                      <div className="font-semibold text-slate-900">
                        إظهار الإجابة الصحيحة بعد انتهاء الاختبار
                      </div>
                      <div className="text-xs text-slate-500">
                        تتمكن الطالبة من مراجعة الإجابات النموذجية فور تسليم الاختبار.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settingsDraft.showAnswersAfterExam}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          showAnswersAfterExam: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-teal-700"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3.5">
                    <div>
                      <div className="font-semibold text-slate-900">
                        إظهار التغذية الراجعة والتفسير العلمي
                      </div>
                      <div className="text-xs text-slate-500">
                        عرض الشرح العلمي لكل سؤال بعد إنهاء الاختبار.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settingsDraft.showFeedbackAfterExam}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          showFeedbackAfterExam: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-teal-700"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3.5">
                    <div>
                      <div className="font-semibold text-slate-900">
                        منع تكرار محاولة الاختبار تلقائيًا
                      </div>
                      <div className="text-xs text-slate-500">
                        تُغلق إعادة الاختبار بعد إتمامه إلا إذا منحتِ الطالبة إذنًا من تبويب الطالبات.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settingsDraft.preventRetakeByDefault}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          preventRetakeByDefault: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-teal-700"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
                >
                  حفظ الإعدادات
                </button>
              </form>
            )}
          </main>
        </div>
      </div>

      <PrintReportSheet
        mode={printMode}
        settings={data.settings}
        analytics={analytics}
        domains={data.domains}
        studentReport={
          printStudentRow
            ? {
                student: printStudentRow.student,
                className: printStudentRow.className,
                row: printStudentRow,
                attempts: data.attempts.filter((a) => a.studentId === printStudentRow.student.id),
              }
            : null
        }
      />
    </>
  );
}

function WeekEditorRow({
  item,
  onSave,
}: {
  item: WeeklyPlanItem;
  onSave: (updated: WeeklyPlanItem) => void;
}) {
  const [draft, setDraft] = useState(item);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span className="font-semibold text-teal-800">
          {draft.cycle === 1 ? 'الدورة الأولى' : 'الدورة الثانية (المراجعة)'} · الأسبوع {draft.weekNumber}
        </span>
        <span>{STATUS_LABELS[draft.status]}</span>
      </div>

      <div className="grid gap-3 md:grid-cols-12">
        <input
          type="text"
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm md:col-span-5"
        />
        <input
          type="date"
          value={draft.startDate}
          onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs tabular-nums md:col-span-2"
        />
        <input
          type="date"
          value={draft.endDate}
          onChange={(e) => setDraft({ ...draft, endDate: e.target.value })}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs tabular-nums md:col-span-2"
        />
        <select
          value={draft.status}
          onChange={(e) =>
            setDraft({
              ...draft,
              status: e.target.value as 'completed' | 'active' | 'upcoming',
            })
          }
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs md:col-span-2"
        >
          <option value="completed">مكتمل</option>
          <option value="active">متاح الآن</option>
          <option value="upcoming">قادم</option>
        </select>
        <button
          type="button"
          onClick={() => onSave(draft)}
          className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 md:col-span-1"
        >
          حفظ
        </button>
      </div>
    </div>
  );
}
