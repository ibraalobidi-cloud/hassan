import {
  createInitialDatabase,
  type NafsDatabase,
  type ServerStudentRecord,
} from '../data/curriculum';
import type {
  AttemptAnswerRecord,
  AuthSession,
  DifficultyLevel,
  ExamAttempt,
  ExamScope,
  PublicQuestion,
  Question,
  QuestionCategory,
  WeeklyPlanItem,
} from '../types';

const STORAGE_KEY = 'nafs_science_excellence_db_v1';

// In-memory session tokens (never persisted in localStorage)
const activeSessions = new Map<string, AuthSession>();

function loadLocalDb(): NafsDatabase {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as NafsDatabase;
    }
  } catch {
    // ignore corrupted storage
  }
  const initial = createInitialDatabase();
  saveLocalDb(initial);
  return initial;
}

function saveLocalDb(db: NafsDatabase): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // ignore storage quota errors
  }
}

function randomHex(bytes = 8): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(input: string): Promise<string> {
  const buf = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPass(password: string): Promise<{ hash: string; salt: string }> {
  const salt = randomHex(16);
  const hash = await sha256Hex(`${salt}:${password}`);
  return { hash, salt };
}

async function verifyPass(password: string, storedHash: string, salt: string): Promise<boolean> {
  const candidate = await sha256Hex(`${salt}:${password}`);
  return candidate === storedHash;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function stripQuestionAnswer(q: Question): PublicQuestion {
  return {
    id: q.id,
    domainId: q.domainId,
    skillId: q.skillId,
    examScope: q.examScope,
    category: q.category,
    difficulty: q.difficulty,
    prompt: q.prompt,
    visual: q.visual,
    options: shuffleArray(q.options),
  };
}

function sanitizeStudent(s: ServerStudentRecord) {
  return {
    id: s.id,
    studentCode: s.studentCode,
    name: s.name,
    classId: s.classId,
    activated: s.activated,
    createdAt: s.createdAt,
  };
}

function buildExamKey(
  examType: 'pre_test' | 'domain_test' | 'post_test',
  domainId?: string,
  cycle: 1 | 2 = 1,
): string {
  if (examType === 'pre_test') return 'pre_test';
  if (examType === 'post_test') return 'post_test';
  return `domain:${domainId || ''}:cycle${cycle}`;
}

function requireSession(token?: string | null, role?: 'teacher' | 'student'): AuthSession {
  if (!token) throw new Error('يرجى تسجيل الدخول أولاً.');
  const sess = activeSessions.get(token);
  if (!sess) throw new Error('انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول.');
  if (role && sess.role !== role) {
    throw new Error(
      role === 'teacher' ? 'هذه الصلاحية مخصصة لحساب المعلمة فقط.' : 'هذه الصلاحية مخصصة لحساب الطالبة فقط.',
    );
  }
  return sess;
}

export async function handleLocalApi(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<unknown> {
  const method = (options.method || 'GET').toUpperCase();
  const body =
    typeof options.body === 'string' && options.body
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : {};
  const db = loadLocalDb();

  // PUBLIC OVERVIEW
  if (url === '/api/public/overview' && method === 'GET') {
    const participatingIds = new Set(
      db.attempts.filter((a) => a.examType !== 'practice').map((a) => a.studentId),
    );
    const preAttempts = db.attempts.filter((a) => a.examType === 'pre_test');
    const postAttempts = db.attempts.filter((a) => a.examType === 'post_test');
    const avgPre = preAttempts.length
      ? Math.round(preAttempts.reduce((s, a) => s + a.score, 0) / preAttempts.length)
      : 0;
    const avgPost = postAttempts.length
      ? Math.round(postAttempts.reduce((s, a) => s + a.score, 0) / postAttempts.length)
      : 0;

    return {
      settings: db.settings,
      domains: db.domains.map((d) => ({
        ...d,
        practiceCount: db.questions.filter((q) => q.domainId === d.id && q.examScope === 'practice').length,
        testCount: db.questions.filter((q) => q.domainId === d.id && q.examScope === 'domain_test').length,
      })),
      weeklyPlan: db.weeklyPlan,
      classes: db.classes,
      stats: {
        totalStudents: db.students.length,
        totalClasses: db.classes.length,
        participatingStudents: participatingIds.size,
        totalQuestions: db.questions.length,
        avgPreScore: avgPre,
        avgPostScore: avgPost,
      },
    };
  }

  if (url.startsWith('/api/public/practice/') && method === 'GET') {
    const domainId = url.slice('/api/public/practice/'.length);
    const domain = db.domains.find((d) => d.id === domainId);
    if (!domain) throw new Error('المجال العلمي غير موجود.');
    const questions = db.questions.filter(
      (q) => q.domainId === domain.id && q.examScope === 'practice',
    );
    return { domain, questions };
  }

  // AUTH
  if (url === '/api/auth/status' && method === 'GET') {
    return {
      teacherClaimed: Boolean(db.teacherAuth),
      teacherName: db.teacherAuth?.name || db.settings.teacherDisplayName,
      schoolName: db.settings.schoolName,
    };
  }

  if (url === '/api/auth/teacher/claim' && method === 'POST') {
    if (db.teacherAuth) {
      throw new Error('تم إعداد حساب المعلمة مسبقًا. يرجى تسجيل الدخول.');
    }
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const email = typeof body.email === 'string' ? body.email.trim().slice(0, 120) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const schoolName = typeof body.schoolName === 'string' ? body.schoolName.trim().slice(0, 120) : '';
    if (!name || password.length < 6) {
      throw new Error('يرجى إدخال اسم المعلمة وكلمة مرور لا تقل عن 6 أحرف.');
    }
    const { hash, salt } = await hashPass(password);
    db.teacherAuth = {
      name,
      email: email || 'teacher@school.edu.sa',
      passwordHash: hash,
      salt,
      claimedAt: new Date().toISOString(),
    };
    db.settings.teacherDisplayName = name;
    if (schoolName) db.settings.schoolName = schoolName;
    saveLocalDb(db);

    const newToken = `loc_${randomHex(16)}`;
    const session: AuthSession = { token: newToken, role: 'teacher', displayName: name };
    activeSessions.set(newToken, session);
    return { session };
  }

  if (url === '/api/auth/teacher/login' && method === 'POST') {
    if (!db.teacherAuth) throw new Error('لم يتم إعداد حساب المعلمة بعد.');
    const password = typeof body.password === 'string' ? body.password : '';
    const valid = await verifyPass(password, db.teacherAuth.passwordHash, db.teacherAuth.salt);
    if (!valid) throw new Error('كلمة المرور غير صحيحة.');
    const newToken = `loc_${randomHex(16)}`;
    const session: AuthSession = {
      token: newToken,
      role: 'teacher',
      displayName: db.teacherAuth.name || db.settings.teacherDisplayName,
    };
    activeSessions.set(newToken, session);
    return { session };
  }

  if (url === '/api/auth/student/check' && method === 'POST') {
    const studentCode = typeof body.studentCode === 'string' ? body.studentCode.trim() : '';
    if (!studentCode) throw new Error('يرجى إدخال رمز الطالبة.');
    const student = db.students.find((s) => s.studentCode === studentCode);
    if (!student) throw new Error('رمز الطالبة غير مسجل. تواصلي مع معلمة المادة.');
    const cls = db.classes.find((c) => c.id === student.classId);
    return {
      exists: true,
      activated: student.activated,
      studentName: student.name,
      className: cls?.name || '',
    };
  }

  if (url === '/api/auth/student/activate' && method === 'POST') {
    const studentCode = typeof body.studentCode === 'string' ? body.studentCode.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!studentCode || password.length < 4) {
      throw new Error('يرجى إدخال رمز الطالبة وكلمة مرور من 4 أحرف على الأقل.');
    }
    const target = db.students.find((s) => s.studentCode === studentCode);
    if (!target) throw new Error('رمز الطالبة غير موجود.');
    if (target.activated) {
      throw new Error('تم تفعيل الحساب مسبقًا. يرجى تسجيل الدخول بكلمة المرور.');
    }
    const { hash, salt } = await hashPass(password);
    target.passwordHash = hash;
    target.salt = salt;
    target.activated = true;
    saveLocalDb(db);

    const newToken = `loc_${randomHex(16)}`;
    const session: AuthSession = {
      token: newToken,
      role: 'student',
      displayName: target.name,
      studentId: target.id,
      studentCode: target.studentCode,
      classId: target.classId,
    };
    activeSessions.set(newToken, session);
    return { session };
  }

  if (url === '/api/auth/student/login' && method === 'POST') {
    const studentCode = typeof body.studentCode === 'string' ? body.studentCode.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const student = db.students.find((s) => s.studentCode === studentCode);
    if (!student) throw new Error('رمز الطالبة غير مسجل.');
    if (!student.activated || !student.passwordHash || !student.salt) {
      throw new Error('الحساب بحاجة إلى تفعيل أول مرة وتعيين كلمة مرور.');
    }
    const valid = await verifyPass(password, student.passwordHash, student.salt);
    if (!valid) throw new Error('كلمة المرور غير صحيحة.');

    const newToken = `loc_${randomHex(16)}`;
    const session: AuthSession = {
      token: newToken,
      role: 'student',
      displayName: student.name,
      studentId: student.id,
      studentCode: student.studentCode,
      classId: student.classId,
    };
    activeSessions.set(newToken, session);
    return { session };
  }

  // STUDENT DASHBOARD & EXAMS
  if (url === '/api/student/dashboard' && method === 'GET') {
    const sess = requireSession(token, 'student');
    const student = db.students.find((s) => s.id === sess.studentId);
    if (!student) throw new Error('بيانات الطالبة غير موجودة.');
    const classroom = db.classes.find((c) => c.id === student.classId) || null;
    const myAttempts = db.attempts.filter((a) => a.studentId === student.id);
    const myGrants = db.retakeGrants.filter((g) => g.studentId === student.id && !g.used);

    const domainMastery = db.domains.map((dom) => {
      const domAttempts = myAttempts.filter(
        (a) => a.examType === 'domain_test' && a.domainId === dom.id,
      );
      const latest = domAttempts.length
        ? [...domAttempts].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0]
        : null;
      const cycle1 = domAttempts.find((a) => a.cycle === 1) || null;
      const cycle2 = domAttempts.find((a) => a.cycle === 2) || null;
      return {
        domainId: dom.id,
        domainName: dom.name,
        latestScore: latest ? latest.score : null,
        cycle1Score: cycle1 ? cycle1.score : null,
        cycle2Score: cycle2 ? cycle2.score : null,
        attemptsCount: domAttempts.length,
      };
    });

    return {
      student: sanitizeStudent(student),
      classroom,
      settings: db.settings,
      domains: db.domains,
      weeklyPlan: db.weeklyPlan,
      attempts: myAttempts,
      retakeGrants: myGrants,
      domainMastery,
    };
  }

  if (url === '/api/exams/start' && method === 'POST') {
    const sess = requireSession(token, 'student');
    const studentId = sess.studentId!;
    const examType = body.examType as 'pre_test' | 'domain_test' | 'post_test';
    const domainId = typeof body.domainId === 'string' ? body.domainId : undefined;
    const cycle: 1 | 2 = body.cycle === 2 ? 2 : 1;

    const examKey = buildExamKey(examType, domainId, cycle);
    const existingAttempts = db.attempts.filter(
      (a) =>
        a.studentId === studentId &&
        a.examType === examType &&
        (examType !== 'domain_test' || (a.domainId === domainId && a.cycle === cycle)),
    );
    const activeGrant = db.retakeGrants.find(
      (g) => g.studentId === studentId && g.examKey === examKey && !g.used,
    );
    if (db.settings.preventRetakeByDefault && existingAttempts.length > 0 && !activeGrant) {
      throw new Error('تم إتمام هذا الاختبار مسبقًا. النظام يمنع تكرار المحاولة إلا بإذن من معلمة المادة.');
    }

    let pool: Question[] = [];
    let title = '';
    let durationMinutes = 15;

    if (examType === 'pre_test') {
      pool = db.questions.filter((q) => q.examScope === 'pre_test');
      title = 'الاختبار القبلي الشامل – علوم نافس';
      durationMinutes = 20;
    } else if (examType === 'post_test') {
      pool = db.questions.filter((q) => q.examScope === 'post_test');
      title = 'الاختبار البعدي الشامل – علوم نافس';
      durationMinutes = 20;
    } else {
      const domain = db.domains.find((d) => d.id === domainId);
      if (!domain) throw new Error('المجال العلمي غير موجود.');
      pool = db.questions.filter((q) => q.domainId === domainId && q.examScope === 'domain_test');
      title = cycle === 2 ? `اختبار المراجعة (الدورة الثانية): ${domain.name}` : `اختبار المجال: ${domain.name}`;
      durationMinutes = domain.durationMinutes;
    }

    if (pool.length === 0) throw new Error('لا توجد أسئلة متاحة لهذا الاختبار حاليًا.');
    return {
      examType,
      domainId,
      cycle,
      title,
      durationMinutes,
      startedAt: new Date().toISOString(),
      questions: shuffleArray(pool).map(stripQuestionAnswer),
    };
  }

  if (url === '/api/exams/submit' && method === 'POST') {
    const sess = requireSession(token, 'student');
    const student = db.students.find((s) => s.id === sess.studentId);
    if (!student) throw new Error('الطالبة غير موجودة.');

    const examType = body.examType as 'pre_test' | 'domain_test' | 'post_test';
    const domainId = typeof body.domainId === 'string' ? body.domainId : undefined;
    const cycle: 1 | 2 = body.cycle === 2 ? 2 : 1;
    const startedAt = typeof body.startedAt === 'string' ? body.startedAt : new Date().toISOString();
    const durationSeconds =
      typeof body.durationSeconds === 'number' ? Math.max(1, Math.round(body.durationSeconds)) : 60;
    const submittedAnswers = Array.isArray(body.answers) ? body.answers : [];

    const examKey = buildExamKey(examType, domainId, cycle);
    const activeGrant = db.retakeGrants.find(
      (g) => g.studentId === student.id && g.examKey === examKey && !g.used,
    );

    let expectedPool: Question[] = [];
    if (examType === 'pre_test') {
      expectedPool = db.questions.filter((q) => q.examScope === 'pre_test');
    } else if (examType === 'post_test') {
      expectedPool = db.questions.filter((q) => q.examScope === 'post_test');
    } else {
      expectedPool = db.questions.filter(
        (q) => q.domainId === domainId && q.examScope === 'domain_test',
      );
    }

    const answerMap = new Map<string, string>();
    for (const item of submittedAnswers) {
      if (item && typeof item.questionId === 'string' && typeof item.selectedOptionId === 'string') {
        answerMap.set(item.questionId, item.selectedOptionId);
      }
    }

    const gradedRecords: AttemptAnswerRecord[] = expectedPool.map((q) => {
      const selected = answerMap.get(q.id) || '';
      return {
        questionId: q.id,
        selectedOptionId: selected,
        isCorrect: selected === q.correctOptionId,
        domainId: q.domainId,
        skillId: q.skillId,
        category: q.category,
      };
    });

    const correctCount = gradedRecords.filter((r) => r.isCorrect).length;
    const totalCount = expectedPool.length;
    const score = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;

    const newAttempt: ExamAttempt = {
      id: `att_${randomHex(6)}`,
      studentId: student.id,
      classId: student.classId,
      examType,
      domainId,
      cycle,
      startedAt,
      submittedAt: new Date().toISOString(),
      durationSeconds,
      score,
      correctCount,
      totalCount,
      answers: gradedRecords,
    };

    db.attempts.push(newAttempt);
    if (activeGrant) activeGrant.used = true;
    saveLocalDb(db);

    const review = expectedPool.map((q) => {
      const rec = gradedRecords.find((r) => r.questionId === q.id)!;
      return {
        questionId: q.id,
        prompt: q.prompt,
        options: q.options,
        selectedOptionId: rec.selectedOptionId,
        isCorrect: rec.isCorrect,
        correctOptionId: db.settings.showAnswersAfterExam ? q.correctOptionId : undefined,
        feedback: db.settings.showFeedbackAfterExam ? q.feedback : undefined,
      };
    });

    return {
      attempt: newAttempt,
      showAnswersAfterExam: db.settings.showAnswersAfterExam,
      showFeedbackAfterExam: db.settings.showFeedbackAfterExam,
      review,
    };
  }

  // TEACHER WORKSPACE & MUTATIONS
  requireSession(token, 'teacher');

  if (url === '/api/teacher/workspace' && method === 'GET') {
    return {
      settings: db.settings,
      classes: db.classes,
      students: db.students.map(sanitizeStudent),
      domains: db.domains,
      questions: db.questions,
      weeklyPlan: db.weeklyPlan,
      attempts: db.attempts,
      retakeGrants: db.retakeGrants,
    };
  }

  if (url === '/api/teacher/settings' && method === 'PUT') {
    if (typeof body.schoolName === 'string' && body.schoolName.trim()) {
      db.settings.schoolName = body.schoolName.trim().slice(0, 120);
    }
    if (typeof body.gradeLevel === 'string' && body.gradeLevel.trim()) {
      db.settings.gradeLevel = body.gradeLevel.trim().slice(0, 80);
    }
    if (typeof body.programName === 'string' && body.programName.trim()) {
      db.settings.programName = body.programName.trim().slice(0, 120);
    }
    if (typeof body.academicYear === 'string' && body.academicYear.trim()) {
      db.settings.academicYear = body.academicYear.trim().slice(0, 40);
    }
    if (typeof body.teacherDisplayName === 'string' && body.teacherDisplayName.trim()) {
      db.settings.teacherDisplayName = body.teacherDisplayName.trim().slice(0, 80);
    }
    if (typeof body.showAnswersAfterExam === 'boolean') {
      db.settings.showAnswersAfterExam = body.showAnswersAfterExam;
    }
    if (typeof body.showFeedbackAfterExam === 'boolean') {
      db.settings.showFeedbackAfterExam = body.showFeedbackAfterExam;
    }
    if (typeof body.preventRetakeByDefault === 'boolean') {
      db.settings.preventRetakeByDefault = body.preventRetakeByDefault;
    }
    saveLocalDb(db);
    return { settings: db.settings };
  }

  if (url === '/api/teacher/classes' && method === 'POST') {
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    if (!name) throw new Error('يرجى إدخال اسم الفصل الدراسي.');
    const newClass = {
      id: `cls_${randomHex(5)}`,
      name,
      gradeLevel: db.settings.gradeLevel,
      createdAt: new Date().toISOString(),
    };
    db.classes.push(newClass);
    saveLocalDb(db);
    return { classroom: newClass };
  }

  if (url.startsWith('/api/teacher/classes/') && method === 'DELETE') {
    const classId = url.slice('/api/teacher/classes/'.length);
    if (db.students.some((s) => s.classId === classId)) {
      throw new Error('لا يمكن حذف فصل يحتوي على طالبات مسجلات. انقلي الطالبات أولاً.');
    }
    db.classes = db.classes.filter((c) => c.id !== classId);
    saveLocalDb(db);
    return { ok: true };
  }

  if (url === '/api/teacher/students' && method === 'POST') {
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const studentCode = typeof body.studentCode === 'string' ? body.studentCode.trim().slice(0, 40) : '';
    const classId = typeof body.classId === 'string' ? body.classId.trim() : '';
    if (!name || !studentCode || !classId) {
      throw new Error('يرجى إدخال اسم الطالبة والرمز والفصل الدراسي.');
    }
    if (db.students.some((s) => s.studentCode === studentCode)) {
      throw new Error('رمز الطالبة مستخدم مسبقًا.');
    }
    const newStudent: ServerStudentRecord = {
      id: `stu_${randomHex(5)}`,
      studentCode,
      name,
      classId,
      activated: false,
      createdAt: new Date().toISOString(),
    };
    db.students.push(newStudent);
    saveLocalDb(db);
    return { student: sanitizeStudent(newStudent) };
  }

  if (url === '/api/teacher/students/import' && method === 'POST') {
    const rows = Array.isArray(body.students) ? body.students : [];
    const defaultClassId = typeof body.defaultClassId === 'string' ? body.defaultClassId : '';
    const existingCodes = new Set(db.students.map((s) => s.studentCode));
    let nextAutoCode = 2001 + db.students.length;
    const added = [];
    let skipped = 0;

    for (const row of rows) {
      const r = row as { name?: string; studentCode?: string; className?: string };
      const name = typeof r?.name === 'string' ? r.name.trim().slice(0, 100) : '';
      if (!name) {
        skipped++;
        continue;
      }
      let code = typeof r?.studentCode === 'string' ? r.studentCode.trim().slice(0, 40) : '';
      if (!code) {
        while (existingCodes.has(String(nextAutoCode))) nextAutoCode++;
        code = String(nextAutoCode);
      }
      if (existingCodes.has(code)) {
        skipped++;
        continue;
      }

      let targetClassId = defaultClassId;
      if (typeof r?.className === 'string' && r.className.trim()) {
        const found = db.classes.find((c) => c.name.trim() === r.className!.trim());
        if (found) {
          targetClassId = found.id;
        } else {
          const newCls = {
            id: `cls_${randomHex(5)}`,
            name: r.className.trim().slice(0, 80),
            gradeLevel: db.settings.gradeLevel,
            createdAt: new Date().toISOString(),
          };
          db.classes.push(newCls);
          targetClassId = newCls.id;
        }
      }
      if (!targetClassId && db.classes[0]) targetClassId = db.classes[0].id;

      const record: ServerStudentRecord = {
        id: `stu_${randomHex(5)}`,
        studentCode: code,
        name,
        classId: targetClassId,
        activated: false,
        createdAt: new Date().toISOString(),
      };
      db.students.push(record);
      existingCodes.add(code);
      added.push(sanitizeStudent(record));
    }
    saveLocalDb(db);
    return { addedCount: added.length, skippedCount: skipped, students: added, classes: db.classes };
  }

  if (url.endsWith('/reset-password') && method === 'POST') {
    const id = url.slice('/api/teacher/students/'.length, -'/reset-password'.length);
    const s = db.students.find((item) => item.id === id);
    if (!s) throw new Error('الطالبة غير موجودة.');
    s.activated = false;
    delete s.passwordHash;
    delete s.salt;
    saveLocalDb(db);
    return { ok: true };
  }

  if (url.startsWith('/api/teacher/students/') && method === 'DELETE') {
    const id = url.slice('/api/teacher/students/'.length);
    db.students = db.students.filter((s) => s.id !== id);
    db.attempts = db.attempts.filter((a) => a.studentId !== id);
    db.retakeGrants = db.retakeGrants.filter((g) => g.studentId !== id);
    saveLocalDb(db);
    return { ok: true };
  }

  if (url.endsWith('/skills') && method === 'POST') {
    const domainId = url.slice('/api/teacher/domains/'.length, -'/skills'.length);
    const dom = db.domains.find((d) => d.id === domainId);
    if (!dom) throw new Error('المجال العلمي غير موجود.');
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 140) : '';
    const objective = typeof body.objective === 'string' ? body.objective.trim().slice(0, 300) : '';
    const skill = { id: `sk_${randomHex(5)}`, domainId, name, objective: objective || name };
    dom.skills.push(skill);
    saveLocalDb(db);
    return { skill };
  }

  if (url.includes('/skills/') && method === 'DELETE') {
    const parts = url.split('/');
    const domainId = parts[4];
    const skillId = parts[6];
    const dom = db.domains.find((d) => d.id === domainId);
    if (dom) dom.skills = dom.skills.filter((s) => s.id !== skillId);
    saveLocalDb(db);
    return { ok: true };
  }

  if (url === '/api/teacher/questions' && method === 'POST') {
    const domainId = typeof body.domainId === 'string' ? body.domainId : '';
    const skillId = typeof body.skillId === 'string' ? body.skillId : '';
    const examScope = (body.examScope as ExamScope) || 'domain_test';
    const category = (body.category as QuestionCategory) || 'mcq';
    const difficulty = (body.difficulty as DifficultyLevel) || 'medium';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 800) : '';
    const feedback = typeof body.feedback === 'string' ? body.feedback.trim().slice(0, 600) : '';
    const correctOptionId = typeof body.correctOptionId === 'string' ? body.correctOptionId : 'a';
    const rawOptions = Array.isArray(body.options) ? body.options : [];
    const options = rawOptions.slice(0, 4).map((o: { id?: string; text?: string }, idx: number) => ({
      id: typeof o.id === 'string' ? o.id : ['a', 'b', 'c', 'd'][idx],
      text: typeof o.text === 'string' ? o.text.trim().slice(0, 300) : '',
    }));
    const q: Question = {
      id: `q_${randomHex(5)}`,
      domainId,
      skillId: skillId || db.domains.find((d) => d.id === domainId)?.skills[0]?.id || '',
      examScope,
      category,
      difficulty,
      prompt,
      visual: body.visual && typeof body.visual === 'object' ? (body.visual as Question['visual']) : undefined,
      options,
      correctOptionId,
      feedback: feedback || 'تحققي من المفهوم العلمي المرتبط بهذه المهارة.',
    };
    db.questions.push(q);
    saveLocalDb(db);
    return { question: q };
  }

  if (url.startsWith('/api/teacher/questions/') && method === 'DELETE') {
    const id = url.slice('/api/teacher/questions/'.length);
    db.questions = db.questions.filter((q) => q.id !== id);
    saveLocalDb(db);
    return { ok: true };
  }

  if (url.startsWith('/api/teacher/weekly-plan/') && method === 'PUT') {
    const id = url.slice('/api/teacher/weekly-plan/'.length);
    const item = db.weeklyPlan.find((w) => w.id === id);
    if (item) {
      if (typeof body.title === 'string' && body.title.trim()) item.title = body.title.trim();
      if (typeof body.startDate === 'string') item.startDate = body.startDate;
      if (typeof body.endDate === 'string') item.endDate = body.endDate;
      if (typeof body.status === 'string') item.status = body.status as WeeklyPlanItem['status'];
      saveLocalDb(db);
    }
    return { weeklyPlan: db.weeklyPlan };
  }

  if (url === '/api/teacher/retake-grant' && method === 'POST') {
    const studentId = typeof body.studentId === 'string' ? body.studentId : '';
    const examType = body.examType as 'pre_test' | 'domain_test' | 'post_test';
    const domainId = typeof body.domainId === 'string' ? body.domainId : undefined;
    const cycle: 1 | 2 = body.cycle === 2 ? 2 : 1;
    const examKey = buildExamKey(examType, domainId, cycle);
    const grant = {
      id: `grant_${randomHex(5)}`,
      studentId,
      examKey,
      grantedAt: new Date().toISOString(),
      used: false,
    };
    db.retakeGrants = db.retakeGrants.filter(
      (g) => !(g.studentId === studentId && g.examKey === examKey && !g.used),
    );
    db.retakeGrants.push(grant);
    saveLocalDb(db);
    return { grant };
  }

  throw new Error('تعذر العثور على الخدمة المطلوبة.');
}
