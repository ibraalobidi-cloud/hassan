import type { Classroom, ExamAttempt, ScienceDomain, Student } from '../types';

export interface StudentAnalyticsRow {
  student: Student;
  className: string;
  preScore: number | null;
  postScore: number | null;
  deltaPoints: number | null;
  deltaPercent: number | null;
  cycle1Avg: number | null;
  cycle2Avg: number | null;
  overallAvg: number;
  completedOfficialCount: number;
  domainScores: Record<string, number | null>;
}

export interface DomainAnalyticsRow {
  domainId: string;
  domainName: string;
  cycle1Avg: number;
  cycle2Avg: number;
  overallMastery: number;
  correctCount: number;
  incorrectCount: number;
  improvementDelta: number;
  attemptsCount: number;
}

export interface SkillAnalyticsRow {
  skillId: string;
  skillName: string;
  domainId: string;
  domainName: string;
  mastery: number;
  cycle1Mastery: number | null;
  cycle2Mastery: number | null;
  improvementDelta: number | null;
  totalAnswered: number;
  correctAnswered: number;
}

export interface ClassAnalyticsRow {
  classId: string;
  className: string;
  studentCount: number;
  participatingCount: number;
  preAvg: number;
  postAvg: number;
  overallAvg: number;
  improvementPoints: number;
}

export interface WorkspaceAnalytics {
  participatingStudentsCount: number;
  completedPostTestCount: number;
  totalOfficialAttempts: number;
  overallAverageScore: number;
  preTestAvg: number;
  postTestAvg: number;
  overallImpactPoints: number;
  overallImpactPercent: number;
  totalCorrectAnswers: number;
  totalIncorrectAnswers: number;
  studentRows: StudentAnalyticsRow[];
  topStudents: StudentAnalyticsRow[];
  supportStudents: StudentAnalyticsRow[];
  domainRows: DomainAnalyticsRow[];
  skillRows: SkillAnalyticsRow[];
  weakestSkills: SkillAnalyticsRow[];
  mostImprovedSkills: SkillAnalyticsRow[];
  classRows: ClassAnalyticsRow[];
}

export function computeWorkspaceAnalytics(
  students: Student[],
  classes: Classroom[],
  domains: ScienceDomain[],
  attempts: ExamAttempt[],
  filterClassId = 'all',
): WorkspaceAnalytics {
  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const filteredStudents =
    filterClassId === 'all' ? students : students.filter((s) => s.classId === filterClassId);
  const filteredStudentIds = new Set(filteredStudents.map((s) => s.id));
  const officialAttempts = attempts.filter(
    (a) => a.examType !== 'practice' && filteredStudentIds.has(a.studentId),
  );

  const participatingIds = new Set(officialAttempts.map((a) => a.studentId));
  const postTestIds = new Set(
    officialAttempts.filter((a) => a.examType === 'post_test').map((a) => a.studentId),
  );

  const studentRows: StudentAnalyticsRow[] = filteredStudents.map((student) => {
    const stuAttempts = officialAttempts.filter((a) => a.studentId === student.id);
    const pre = stuAttempts.find((a) => a.examType === 'pre_test') || null;
    const post = stuAttempts.find((a) => a.examType === 'post_test') || null;
    const c1 = stuAttempts.filter((a) => a.examType === 'domain_test' && a.cycle === 1);
    const c2 = stuAttempts.filter((a) => a.examType === 'domain_test' && a.cycle === 2);

    const cycle1Avg = c1.length ? Math.round(c1.reduce((s, a) => s + a.score, 0) / c1.length) : null;
    const cycle2Avg = c2.length ? Math.round(c2.reduce((s, a) => s + a.score, 0) / c2.length) : null;
    const overallAvg = stuAttempts.length
      ? Math.round(stuAttempts.reduce((s, a) => s + a.score, 0) / stuAttempts.length)
      : 0;

    const deltaPoints = pre && post ? post.score - pre.score : null;
    const deltaPercent =
      pre && post && pre.score > 0
        ? Math.round(((post.score - pre.score) / pre.score) * 100)
        : pre && post && pre.score === 0 && post.score > 0
          ? 100
          : null;

    const domainScores: Record<string, number | null> = {};
    for (const d of domains) {
      const da = stuAttempts
        .filter((a) => a.examType === 'domain_test' && a.domainId === d.id)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
      domainScores[d.id] = da.length ? da[0].score : null;
    }

    return {
      student,
      className: classMap.get(student.classId) || 'غير محدد',
      preScore: pre ? pre.score : null,
      postScore: post ? post.score : null,
      deltaPoints,
      deltaPercent,
      cycle1Avg,
      cycle2Avg,
      overallAvg,
      completedOfficialCount: stuAttempts.length,
      domainScores,
    };
  });

  const topStudents = [...studentRows]
    .filter((r) => r.completedOfficialCount > 0 && (r.postScore ?? r.overallAvg) >= 80)
    .sort((a, b) => (b.postScore ?? b.overallAvg) - (a.postScore ?? a.overallAvg));

  const supportStudents = [...studentRows]
    .filter((r) => r.completedOfficialCount > 0 && (r.postScore ?? r.overallAvg) < 65)
    .sort((a, b) => (a.postScore ?? a.overallAvg) - (b.postScore ?? b.overallAvg));

  const domainRows: DomainAnalyticsRow[] = domains.map((dom) => {
    const domAttempts = officialAttempts.filter(
      (a) => a.examType === 'domain_test' && a.domainId === dom.id,
    );
    const c1 = domAttempts.filter((a) => a.cycle === 1);
    const c2 = domAttempts.filter((a) => a.cycle === 2);
    const cycle1Avg = c1.length ? Math.round(c1.reduce((s, a) => s + a.score, 0) / c1.length) : 0;
    const cycle2Avg = c2.length ? Math.round(c2.reduce((s, a) => s + a.score, 0) / c2.length) : 0;

    // Also include answers tagged with this domainId from pre/post tests
    const allDomAnswers = officialAttempts.flatMap((a) =>
      a.answers.filter((ans) => ans.domainId === dom.id),
    );
    const correctCount = allDomAnswers.filter((x) => x.isCorrect).length;
    const incorrectCount = allDomAnswers.length - correctCount;
    const overallMastery = allDomAnswers.length
      ? Math.round((correctCount / allDomAnswers.length) * 100)
      : 0;

    return {
      domainId: dom.id,
      domainName: dom.name,
      cycle1Avg,
      cycle2Avg,
      overallMastery,
      correctCount,
      incorrectCount,
      improvementDelta: c1.length && c2.length ? cycle2Avg - cycle1Avg : 0,
      attemptsCount: domAttempts.length,
    };
  });

  const skillRows: SkillAnalyticsRow[] = [];
  for (const dom of domains) {
    for (const sk of dom.skills) {
      const skAnswers = officialAttempts.flatMap((a) =>
        a.answers
          .filter((ans) => ans.skillId === sk.id)
          .map((ans) => ({ ...ans, cycle: a.cycle })),
      );
      const correctAnswered = skAnswers.filter((x) => x.isCorrect).length;
      const mastery = skAnswers.length ? Math.round((correctAnswered / skAnswers.length) * 100) : 0;

      const c1Ans = skAnswers.filter((x) => x.cycle === 1);
      const c2Ans = skAnswers.filter((x) => x.cycle === 2);
      const cycle1Mastery = c1Ans.length
        ? Math.round((c1Ans.filter((x) => x.isCorrect).length / c1Ans.length) * 100)
        : null;
      const cycle2Mastery = c2Ans.length
        ? Math.round((c2Ans.filter((x) => x.isCorrect).length / c2Ans.length) * 100)
        : null;
      const improvementDelta =
        cycle1Mastery !== null && cycle2Mastery !== null ? cycle2Mastery - cycle1Mastery : null;

      skillRows.push({
        skillId: sk.id,
        skillName: sk.name,
        domainId: dom.id,
        domainName: dom.name,
        mastery,
        cycle1Mastery,
        cycle2Mastery,
        improvementDelta,
        totalAnswered: skAnswers.length,
        correctAnswered,
      });
    }
  }

  const weakestSkills = [...skillRows]
    .filter((s) => s.totalAnswered > 0)
    .sort((a, b) => a.mastery - b.mastery)
    .slice(0, 5);

  const mostImprovedSkills = [...skillRows]
    .filter((s) => s.improvementDelta !== null)
    .sort((a, b) => (b.improvementDelta || 0) - (a.improvementDelta || 0))
    .slice(0, 5);

  const classRows: ClassAnalyticsRow[] = classes.map((cls) => {
    const clsStudents = students.filter((s) => s.classId === cls.id);
    const clsIds = new Set(clsStudents.map((s) => s.id));
    const clsAttempts = attempts.filter((a) => a.examType !== 'practice' && clsIds.has(a.studentId));
    const clsPre = clsAttempts.filter((a) => a.examType === 'pre_test');
    const clsPost = clsAttempts.filter((a) => a.examType === 'post_test');
    const preAvg = clsPre.length ? Math.round(clsPre.reduce((s, a) => s + a.score, 0) / clsPre.length) : 0;
    const postAvg = clsPost.length ? Math.round(clsPost.reduce((s, a) => s + a.score, 0) / clsPost.length) : 0;
    const overallAvg = clsAttempts.length
      ? Math.round(clsAttempts.reduce((s, a) => s + a.score, 0) / clsAttempts.length)
      : 0;

    return {
      classId: cls.id,
      className: cls.name,
      studentCount: clsStudents.length,
      participatingCount: new Set(clsAttempts.map((a) => a.studentId)).size,
      preAvg,
      postAvg,
      overallAvg,
      improvementPoints: clsPre.length && clsPost.length ? postAvg - preAvg : 0,
    };
  });

  const preList = officialAttempts.filter((a) => a.examType === 'pre_test');
  const postList = officialAttempts.filter((a) => a.examType === 'post_test');
  const preTestAvg = preList.length
    ? Math.round(preList.reduce((s, a) => s + a.score, 0) / preList.length)
    : 0;
  const postTestAvg = postList.length
    ? Math.round(postList.reduce((s, a) => s + a.score, 0) / postList.length)
    : 0;
  const overallImpactPoints = preList.length && postList.length ? postTestAvg - preTestAvg : 0;
  const overallImpactPercent =
    preTestAvg > 0 && postList.length ? Math.round(((postTestAvg - preTestAvg) / preTestAvg) * 100) : 0;

  const overallAverageScore = officialAttempts.length
    ? Math.round(officialAttempts.reduce((s, a) => s + a.score, 0) / officialAttempts.length)
    : 0;

  const allAnswers = officialAttempts.flatMap((a) => a.answers);
  const totalCorrectAnswers = allAnswers.filter((x) => x.isCorrect).length;
  const totalIncorrectAnswers = allAnswers.length - totalCorrectAnswers;

  return {
    participatingStudentsCount: participatingIds.size,
    completedPostTestCount: postTestIds.size,
    totalOfficialAttempts: officialAttempts.length,
    overallAverageScore,
    preTestAvg,
    postTestAvg,
    overallImpactPoints,
    overallImpactPercent,
    totalCorrectAnswers,
    totalIncorrectAnswers,
    studentRows,
    topStudents,
    supportStudents,
    domainRows,
    skillRows,
    weakestSkills,
    mostImprovedSkills,
    classRows,
  };
}
