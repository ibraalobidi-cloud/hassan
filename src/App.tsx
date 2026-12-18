import { useCallback, useEffect, useState } from 'react';
import { ExamRunner } from './components/ExamRunner';
import { LandingPage } from './components/LandingPage';
import { StudentPortal } from './components/StudentPortal';
import { TeacherDashboard } from './components/TeacherDashboard';
import type {
  AuthSession,
  Question,
  SchoolSettings,
  ScienceDomain,
  WeeklyPlanItem,
} from './types';
import { apiFetch } from './utils/api';

interface PublicOverviewResponse {
  settings: SchoolSettings;
  domains: (ScienceDomain & { practiceCount: number; testCount: number })[];
  weeklyPlan: WeeklyPlanItem[];
  stats: {
    totalStudents: number;
    totalClasses: number;
    participatingStudents: number;
    totalQuestions: number;
    avgPreScore: number;
    avgPostScore: number;
  };
}

interface AuthStatusResponse {
  teacherClaimed: boolean;
  teacherName: string;
  schoolName: string;
}

export default function App() {
  const [overview, setOverview] = useState<PublicOverviewResponse | null>(null);
  const [teacherClaimed, setTeacherClaimed] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [publicPractice, setPublicPractice] = useState<{
    domain: ScienceDomain;
    questions: Question[];
  } | null>(null);

  const fetchInitialData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [ov, status] = await Promise.all([
        apiFetch<PublicOverviewResponse>('/api/public/overview'),
        apiFetch<AuthStatusResponse>('/api/auth/status'),
      ]);
      setOverview(ov);
      setTeacherClaimed(status.teacherClaimed);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'تعذر الاتصال بالخادم.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchInitialData();
  }, [fetchInitialData]);

  async function handleStartPublicPractice(domainId: string) {
    try {
      const res = await apiFetch<{ domain: ScienceDomain; questions: Question[] }>(
        `/api/public/practice/${domainId}`,
      );
      setPublicPractice(res);
    } catch {
      // ignore
    }
  }

  function handleLogout() {
    setSession(null);
    void fetchInitialData();
  }

  if (loading && !overview) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        جاري تحميل منصة نافس للتميز – العلوم...
      </div>
    );
  }

  if (loadError || !overview) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 p-6 text-center">
        <p className="text-sm text-rose-700">{loadError || 'تعذر تحميل بيانات المنصة.'}</p>
        <button
          type="button"
          onClick={() => void fetchInitialData()}
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  if (publicPractice) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6">
        <ExamRunner
          mode="practice"
          practiceDomain={publicPractice.domain}
          practiceQuestions={publicPractice.questions}
          onClose={() => setPublicPractice(null)}
        />
      </div>
    );
  }

  if (session?.role === 'teacher') {
    return <TeacherDashboard session={session} onLogout={handleLogout} />;
  }

  if (session?.role === 'student') {
    return <StudentPortal session={session} onLogout={handleLogout} />;
  }

  return (
    <LandingPage
      settings={overview.settings}
      domains={overview.domains}
      weeklyPlan={overview.weeklyPlan}
      stats={overview.stats}
      teacherClaimed={teacherClaimed}
      onAuthenticated={(newSession) => setSession(newSession)}
      onStartPublicPractice={(domId) => void handleStartPublicPractice(domId)}
    />
  );
}
