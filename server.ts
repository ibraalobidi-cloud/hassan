import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  getDb,
  hashPassword,
  sanitizeStudent,
  saveDb,
  signAuthToken,
  timingSafeEqualString,
  verifyAuthToken,
  verifyPassword,
  type TokenPayload,
} from './server/store.ts';
import type {
  AttemptAnswerRecord,
  DifficultyLevel,
  ExamAttempt,
  ExamScope,
  PublicQuestion,
  Question,
  QuestionCategory,
  WeeklyPlanItem,
} from './src/types.ts';

interface AuthedRequest extends Request {
  auth?: TokenPayload;
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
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

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول.' });
    return;
  }
  req.auth = payload;
  next();
}

function requireTeacher(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.auth || req.auth.role !== 'teacher') {
    res.status(403).json({ error: 'هذه الصلاحية مخصصة لحساب المعلمة فقط.' });
    return;
  }
  next();
}

function requireStudent(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.auth || req.auth.role !== 'student' || !req.auth.studentId) {
    res.status(403).json({ error: 'هذه الصلاحية مخصصة لحساب الطالبة فقط.' });
    return;
  }
  next();
}

function buildExamKey(examType: 'pre_test' | 'domain_test' | 'post_test', domainId?: string, cycle: 1 | 2 = 1): string {
  if (examType === 'pre_test') return 'pre_test';
  if (examType === 'post_test') return 'post_test';
  return `domain:${domainId || ''}:cycle${cycle}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // ==================== PUBLIC OVERVIEW ====================
  app.get('/api/public/overview', (_req, res) => {
    const db = getDb();
    const participatingIds = new Set(db.attempts.filter((a) => a.examType !== 'practice').map((a) => a.studentId));
    const preAttempts = db.attempts.filter((a) => a.examType === 'pre_test');
    const postAttempts = db.attempts.filter((a) => a.examType === 'post_test');
    const avgPre = preAttempts.length
      ? Math.round(preAttempts.reduce((s, a) => s + a.score, 0) / preAttempts.length)
      : 0;
    const avgPost = postAttempts.length
      ? Math.round(postAttempts.reduce((s, a) => s + a.score, 0) / postAttempts.length)
      : 0;

    res.json({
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
    });
  });

  // Public practice questions (no grades saved, helps girls preview and train freely)
  app.get('/api/public/practice/:domainId', (req, res) => {
    const db = getDb();
    const domain = db.domains.find((d) => d.id === req.params.domainId);
    if (!domain) {
      res.status(404).json({ error: 'المجال العلمي غير موجود.' });
      return;
    }
    const qs = db.questions.filter((q) => q.domainId === domain.id && q.examScope === 'practice');
    res.json({ domain, questions: qs });
  });

  // ==================== AUTHENTICATION ====================
  app.get('/api/auth/status', (_req, res) => {
    const db = getDb();
    const hasEnvPasscode = Boolean(process.env.TEACHER_PASSCODE && process.env.TEACHER_PASSCODE.trim().length > 0);
    res.json({
      teacherClaimed: hasEnvPasscode || Boolean(db.teacherAuth),
      teacherName: db.teacherAuth?.name || db.settings.teacherDisplayName,
      schoolName: db.settings.schoolName,
    });
  });

  app.post('/api/auth/teacher/claim', async (req, res) => {
    const db = getDb();
    const envPass = process.env.TEACHER_PASSCODE?.trim();
    if (envPass || db.teacherAuth) {
      res.status(409).json({ error: 'تم إعداد حساب المعلمة مسبقًا. يرجى تسجيل الدخول.' });
      return;
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 120) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const schoolName = typeof req.body?.schoolName === 'string' ? req.body.schoolName.trim().slice(0, 120) : '';

    if (!name || password.length < 6) {
      res.status(400).json({ error: 'يرجى إدخال اسم المعلمة وكلمة مرور لا تقل عن 6 أحرف.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    await saveDb((draft) => {
      draft.teacherAuth = {
        name,
        email: email || 'teacher@school.edu.sa',
        passwordHash: hash,
        salt,
        claimedAt: new Date().toISOString(),
      };
      draft.settings.teacherDisplayName = name;
      if (schoolName) {
        draft.settings.schoolName = schoolName;
      }
    });

    const token = signAuthToken({
      role: 'teacher',
      displayName: name,
    });

    res.json({
      session: {
        token,
        role: 'teacher',
        displayName: name,
      },
    });
  });

  app.post('/api/auth/teacher/login', (req, res) => {
    const db = getDb();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const envPass = process.env.TEACHER_PASSCODE?.trim();

    if (!envPass && !db.teacherAuth) {
      res.status(400).json({ error: 'لم يتم إعداد حساب المعلمة بعد.' });
      return;
    }

    let valid = false;
    if (envPass) {
      valid = timingSafeEqualString(password, envPass);
    } else if (db.teacherAuth) {
      valid = verifyPassword(password, db.teacherAuth.passwordHash, db.teacherAuth.salt);
    }

    if (!valid) {
      res.status(401).json({ error: 'كلمة المرور غير صحيحة.' });
      return;
    }

    const displayName = db.teacherAuth?.name || db.settings.teacherDisplayName;
    const token = signAuthToken({
      role: 'teacher',
      displayName,
    });

    res.json({
      session: {
        token,
        role: 'teacher',
        displayName,
      },
    });
  });

  app.post('/api/auth/student/check', (req, res) => {
    const db = getDb();
    const studentCode = typeof req.body?.studentCode === 'string' ? req.body.studentCode.trim() : '';
    if (!studentCode) {
      res.status(400).json({ error: 'يرجى إدخال رمز الطالبة.' });
      return;
    }
    const student = db.students.find((s) => s.studentCode === studentCode);
    if (!student) {
      res.status(404).json({ error: 'رمز الطالبة غير مسجل. تواصلي مع معلمة المادة.' });
      return;
    }
    const cls = db.classes.find((c) => c.id === student.classId);
    res.json({
      exists: true,
      activated: student.activated,
      studentName: student.name,
      className: cls?.name || '',
    });
  });

  app.post('/api/auth/student/activate', async (req, res) => {
    const db = getDb();
    const studentCode = typeof req.body?.studentCode === 'string' ? req.body.studentCode.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!studentCode || password.length < 4) {
      res.status(400).json({ error: 'يرجى إدخال رمز الطالبة وكلمة مرور من 4 أحرف على الأقل.' });
      return;
    }
    const target = db.students.find((s) => s.studentCode === studentCode);
    if (!target) {
      res.status(404).json({ error: 'رمز الطالبة غير موجود.' });
      return;
    }
    if (target.activated) {
      res.status(409).json({ error: 'تم تفعيل الحساب مسبقًا. يرجى تسجيل الدخول بكلمة المرور.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    await saveDb((draft) => {
      const s = draft.students.find((item) => item.id === target.id);
      if (s) {
        s.passwordHash = hash;
        s.salt = salt;
        s.activated = true;
      }
    });

    const token = signAuthToken({
      role: 'student',
      displayName: target.name,
      studentId: target.id,
      studentCode: target.studentCode,
      classId: target.classId,
    });

    res.json({
      session: {
        token,
        role: 'student',
        displayName: target.name,
        studentId: target.id,
        studentCode: target.studentCode,
        classId: target.classId,
      },
    });
  });

  app.post('/api/auth/student/login', (req, res) => {
    const db = getDb();
    const studentCode = typeof req.body?.studentCode === 'string' ? req.body.studentCode.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const student = db.students.find((s) => s.studentCode === studentCode);
    if (!student) {
      res.status(404).json({ error: 'رمز الطالبة غير مسجل.' });
      return;
    }
    if (!student.activated || !student.passwordHash || !student.salt) {
      res.status(400).json({ error: 'الحساب بحاجة إلى تفعيل أول مرة وتعيين كلمة مرور.' });
      return;
    }
    if (!verifyPassword(password, student.passwordHash, student.salt)) {
      res.status(401).json({ error: 'كلمة المرور غير صحيحة.' });
      return;
    }

    const token = signAuthToken({
      role: 'student',
      displayName: student.name,
      studentId: student.id,
      studentCode: student.studentCode,
      classId: student.classId,
    });

    res.json({
      session: {
        token,
        role: 'student',
        displayName: student.name,
        studentId: student.id,
        studentCode: student.studentCode,
        classId: student.classId,
      },
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ session: req.auth });
  });

  // ==================== STUDENT PORTAL & EXAMS ====================
  app.get('/api/student/dashboard', requireAuth, requireStudent, (req: AuthedRequest, res) => {
    const db = getDb();
    const studentId = req.auth!.studentId!;
    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'بيانات الطالبة غير موجودة.' });
      return;
    }
    const classroom = db.classes.find((c) => c.id === student.classId) || null;
    const myAttempts = db.attempts.filter((a) => a.studentId === studentId);
    const myGrants = db.retakeGrants.filter((g) => g.studentId === studentId && !g.used);

    // Compute domain mastery for this student
    const domainMastery = db.domains.map((dom) => {
      const domAttempts = myAttempts.filter((a) => a.examType === 'domain_test' && a.domainId === dom.id);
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

    res.json({
      student: sanitizeStudent(student),
      classroom,
      settings: db.settings,
      domains: db.domains,
      weeklyPlan: db.weeklyPlan,
      attempts: myAttempts,
      retakeGrants: myGrants,
      domainMastery,
    });
  });

  app.post('/api/exams/start', requireAuth, requireStudent, (req: AuthedRequest, res) => {
    const db = getDb();
    const studentId = req.auth!.studentId!;
    const examType = req.body?.examType as 'pre_test' | 'domain_test' | 'post_test';
    const domainId = typeof req.body?.domainId === 'string' ? req.body.domainId : undefined;
    const cycle: 1 | 2 = req.body?.cycle === 2 ? 2 : 1;

    if (!['pre_test', 'domain_test', 'post_test'].includes(examType)) {
      res.status(400).json({ error: 'نوع الاختبار غير صالح.' });
      return;
    }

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
      res.status(403).json({
        error: 'تم إتمام هذا الاختبار مسبقًا. النظام يمنع تكرار المحاولة إلا بإذن من معلمة المادة.',
      });
      return;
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
      if (!domain) {
        res.status(404).json({ error: 'المجال العلمي غير موجود.' });
        return;
      }
      pool = db.questions.filter((q) => q.domainId === domainId && q.examScope === 'domain_test');
      title = cycle === 2 ? `اختبار المراجعة (الدورة الثانية): ${domain.name}` : `اختبار المجال: ${domain.name}`;
      durationMinutes = domain.durationMinutes;
    }

    if (pool.length === 0) {
      res.status(404).json({ error: 'لا توجد أسئلة متاحة لهذا الاختبار حاليًا.' });
      return;
    }

    const randomized = shuffleArray(pool).map(stripQuestionAnswer);
    res.json({
      examType,
      domainId,
      cycle,
      title,
      durationMinutes,
      startedAt: new Date().toISOString(),
      questions: randomized,
    });
  });

  app.post('/api/exams/submit', requireAuth, requireStudent, async (req: AuthedRequest, res) => {
    const db = getDb();
    const studentId = req.auth!.studentId!;
    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'الطالبة غير موجودة.' });
      return;
    }

    const examType = req.body?.examType as 'pre_test' | 'domain_test' | 'post_test';
    const domainId = typeof req.body?.domainId === 'string' ? req.body.domainId : undefined;
    const cycle: 1 | 2 = req.body?.cycle === 2 ? 2 : 1;
    const startedAt = typeof req.body?.startedAt === 'string' ? req.body.startedAt : new Date().toISOString();
    const durationSeconds = typeof req.body?.durationSeconds === 'number' ? Math.max(1, Math.round(req.body.durationSeconds)) : 60;
    const submittedAnswers = Array.isArray(req.body?.answers) ? req.body.answers : [];

    if (!['pre_test', 'domain_test', 'post_test'].includes(examType)) {
      res.status(400).json({ error: 'نوع الاختبار غير صالح.' });
      return;
    }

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
      res.status(403).json({
        error: 'تم إتمام هذا الاختبار مسبقًا ولا يمكن إعادة إرساله دون صلاحية من المعلمة.',
      });
      return;
    }

    let expectedPool: Question[] = [];
    if (examType === 'pre_test') {
      expectedPool = db.questions.filter((q) => q.examScope === 'pre_test');
    } else if (examType === 'post_test') {
      expectedPool = db.questions.filter((q) => q.examScope === 'post_test');
    } else {
      expectedPool = db.questions.filter((q) => q.domainId === domainId && q.examScope === 'domain_test');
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
      id: makeId('att'),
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

    await saveDb((draft) => {
      draft.attempts.push(newAttempt);
      if (activeGrant) {
        const g = draft.retakeGrants.find((item) => item.id === activeGrant.id);
        if (g) g.used = true;
      }
    });

    // Respect teacher settings for showing answers & feedback after completion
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

    res.json({
      attempt: newAttempt,
      showAnswersAfterExam: db.settings.showAnswersAfterExam,
      showFeedbackAfterExam: db.settings.showFeedbackAfterExam,
      review,
    });
  });

  // ==================== TEACHER ADMIN ROUTES ====================
  app.get('/api/teacher/workspace', requireAuth, requireTeacher, (_req, res) => {
    const db = getDb();
    res.json({
      settings: db.settings,
      classes: db.classes,
      students: db.students.map(sanitizeStudent),
      domains: db.domains,
      questions: db.questions,
      weeklyPlan: db.weeklyPlan,
      attempts: db.attempts,
      retakeGrants: db.retakeGrants,
    });
  });

  app.put('/api/teacher/settings', requireAuth, requireTeacher, async (req, res) => {
    const body = req.body || {};
    await saveDb((draft) => {
      if (typeof body.schoolName === 'string' && body.schoolName.trim()) {
        draft.settings.schoolName = body.schoolName.trim().slice(0, 120);
      }
      if (typeof body.gradeLevel === 'string' && body.gradeLevel.trim()) {
        draft.settings.gradeLevel = body.gradeLevel.trim().slice(0, 80);
      }
      if (typeof body.programName === 'string' && body.programName.trim()) {
        draft.settings.programName = body.programName.trim().slice(0, 120);
      }
      if (typeof body.academicYear === 'string' && body.academicYear.trim()) {
        draft.settings.academicYear = body.academicYear.trim().slice(0, 40);
      }
      if (typeof body.teacherDisplayName === 'string' && body.teacherDisplayName.trim()) {
        draft.settings.teacherDisplayName = body.teacherDisplayName.trim().slice(0, 80);
      }
      if (typeof body.showAnswersAfterExam === 'boolean') {
        draft.settings.showAnswersAfterExam = body.showAnswersAfterExam;
      }
      if (typeof body.showFeedbackAfterExam === 'boolean') {
        draft.settings.showFeedbackAfterExam = body.showFeedbackAfterExam;
      }
      if (typeof body.preventRetakeByDefault === 'boolean') {
        draft.settings.preventRetakeByDefault = body.preventRetakeByDefault;
      }
    });
    res.json({ settings: getDb().settings });
  });

  // Classes CRUD
  app.post('/api/teacher/classes', requireAuth, requireTeacher, async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const gradeLevel = typeof req.body?.gradeLevel === 'string' ? req.body.gradeLevel.trim().slice(0, 80) : getDb().settings.gradeLevel;
    if (!name) {
      res.status(400).json({ error: 'يرجى إدخال اسم الفصل الدراسي.' });
      return;
    }
    const newClass = {
      id: makeId('cls'),
      name,
      gradeLevel,
      createdAt: new Date().toISOString(),
    };
    await saveDb((draft) => {
      draft.classes.push(newClass);
    });
    res.json({ classroom: newClass });
  });

  app.delete('/api/teacher/classes/:id', requireAuth, requireTeacher, async (req, res) => {
    const db = getDb();
    const classId = req.params.id;
    if (db.students.some((s) => s.classId === classId)) {
      res.status(400).json({ error: 'لا يمكن حذف فصل يحتوي على طالبات مسجلات. انقلي الطالبات أولاً.' });
      return;
    }
    await saveDb((draft) => {
      draft.classes = draft.classes.filter((c) => c.id !== classId);
    });
    res.json({ ok: true });
  });

  // Students CRUD & Excel Bulk Import
  app.post('/api/teacher/students', requireAuth, requireTeacher, async (req, res) => {
    const db = getDb();
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 100) : '';
    const studentCode = typeof req.body?.studentCode === 'string' ? req.body.studentCode.trim().slice(0, 40) : '';
    const classId = typeof req.body?.classId === 'string' ? req.body.classId.trim() : '';

    if (!name || !studentCode || !classId) {
      res.status(400).json({ error: 'يرجى إدخال اسم الطالبة والرمز والفصل الدراسي.' });
      return;
    }
    if (!db.classes.some((c) => c.id === classId)) {
      res.status(400).json({ error: 'الفصل الدراسي المحدد غير موجود.' });
      return;
    }
    if (db.students.some((s) => s.studentCode === studentCode)) {
      res.status(409).json({ error: 'رمز الطالبة مستخدم مسبقًا.' });
      return;
    }

    const newStudent = {
      id: makeId('stu'),
      studentCode,
      name,
      classId,
      activated: false,
      createdAt: new Date().toISOString(),
    };
    await saveDb((draft) => {
      draft.students.push(newStudent);
    });
    res.json({ student: sanitizeStudent(newStudent) });
  });

  app.post('/api/teacher/students/import', requireAuth, requireTeacher, async (req, res) => {
    const rows = Array.isArray(req.body?.students) ? req.body.students : [];
    const defaultClassId = typeof req.body?.defaultClassId === 'string' ? req.body.defaultClassId : '';
    if (rows.length === 0 || rows.length > 500) {
      res.status(400).json({ error: 'عدد السجلات غير صالح للاستيراد (1 إلى 500 طالبة).' });
      return;
    }

    const db = getDb();
    const added: ReturnType<typeof sanitizeStudent>[] = [];
    let skipped = 0;

    await saveDb((draft) => {
      const existingCodes = new Set(draft.students.map((s) => s.studentCode));
      let nextAutoCode = 2001 + draft.students.length;

      for (const row of rows) {
        const name = typeof row?.name === 'string' ? row.name.trim().slice(0, 100) : '';
        if (!name) {
          skipped++;
          continue;
        }
        let code = typeof row?.studentCode === 'string' ? row.studentCode.trim().slice(0, 40) : '';
        if (!code) {
          while (existingCodes.has(String(nextAutoCode))) nextAutoCode++;
          code = String(nextAutoCode);
        }
        if (existingCodes.has(code)) {
          skipped++;
          continue;
        }

        let targetClassId = defaultClassId;
        if (typeof row?.className === 'string' && row.className.trim()) {
          const found = draft.classes.find((c) => c.name.trim() === row.className.trim());
          if (found) {
            targetClassId = found.id;
          } else {
            const newCls = {
              id: makeId('cls'),
              name: row.className.trim().slice(0, 80),
              gradeLevel: draft.settings.gradeLevel,
              createdAt: new Date().toISOString(),
            };
            draft.classes.push(newCls);
            targetClassId = newCls.id;
          }
        }
        if (!targetClassId && draft.classes[0]) {
          targetClassId = draft.classes[0].id;
        }

        const record = {
          id: makeId('stu'),
          studentCode: code,
          name,
          classId: targetClassId,
          activated: false,
          createdAt: new Date().toISOString(),
        };
        draft.students.push(record);
        existingCodes.add(code);
        added.push(sanitizeStudent(record));
      }
    });

    res.json({ addedCount: added.length, skippedCount: skipped, students: added, classes: db.classes });
  });

  app.post('/api/teacher/students/:id/reset-password', requireAuth, requireTeacher, async (req, res) => {
    const id = req.params.id;
    const db = getDb();
    if (!db.students.some((s) => s.id === id)) {
      res.status(404).json({ error: 'الطالبة غير موجودة.' });
      return;
    }
    await saveDb((draft) => {
      const s = draft.students.find((item) => item.id === id);
      if (s) {
        s.activated = false;
        delete s.passwordHash;
        delete s.salt;
      }
    });
    res.json({ ok: true });
  });

  app.delete('/api/teacher/students/:id', requireAuth, requireTeacher, async (req, res) => {
    const id = req.params.id;
    await saveDb((draft) => {
      draft.students = draft.students.filter((s) => s.id !== id);
      draft.attempts = draft.attempts.filter((a) => a.studentId !== id);
      draft.retakeGrants = draft.retakeGrants.filter((g) => g.studentId !== id);
    });
    res.json({ ok: true });
  });

  // Domains & Skills Management
  app.put('/api/teacher/domains/:id', requireAuth, requireTeacher, async (req, res) => {
    const id = req.params.id;
    const body = req.body || {};
    const db = getDb();
    if (!db.domains.some((d) => d.id === id)) {
      res.status(404).json({ error: 'المجال العلمي غير موجود.' });
      return;
    }
    await saveDb((draft) => {
      const dom = draft.domains.find((d) => d.id === id);
      if (!dom) return;
      if (typeof body.name === 'string' && body.name.trim()) dom.name = body.name.trim().slice(0, 120);
      if (typeof body.subtitle === 'string') dom.subtitle = body.subtitle.trim().slice(0, 160);
      if (typeof body.description === 'string') dom.description = body.description.trim().slice(0, 500);
      if (typeof body.durationMinutes === 'number' && body.durationMinutes >= 5 && body.durationMinutes <= 90) {
        dom.durationMinutes = Math.round(body.durationMinutes);
      }
      if (Array.isArray(body.objectives)) {
        dom.objectives = body.objectives
          .filter((o: unknown) => typeof o === 'string' && o.trim().length > 0)
          .map((o: string) => o.trim().slice(0, 300));
      }
    });
    res.json({ domain: getDb().domains.find((d) => d.id === id) });
  });

  app.post('/api/teacher/domains/:id/skills', requireAuth, requireTeacher, async (req, res) => {
    const domainId = req.params.id;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 140) : '';
    const objective = typeof req.body?.objective === 'string' ? req.body.objective.trim().slice(0, 300) : '';
    if (!name) {
      res.status(400).json({ error: 'يرجى إدخال اسم المهارة الفرعية.' });
      return;
    }
    const db = getDb();
    if (!db.domains.some((d) => d.id === domainId)) {
      res.status(404).json({ error: 'المجال العلمي غير موجود.' });
      return;
    }
    const newSkill = {
      id: makeId('sk'),
      domainId,
      name,
      objective: objective || name,
    };
    await saveDb((draft) => {
      const dom = draft.domains.find((d) => d.id === domainId);
      dom?.skills.push(newSkill);
    });
    res.json({ skill: newSkill });
  });

  app.delete('/api/teacher/domains/:domainId/skills/:skillId', requireAuth, requireTeacher, async (req, res) => {
    const { domainId, skillId } = req.params;
    await saveDb((draft) => {
      const dom = draft.domains.find((d) => d.id === domainId);
      if (dom) {
        dom.skills = dom.skills.filter((s) => s.id !== skillId);
      }
    });
    res.json({ ok: true });
  });

  // Questions CRUD
  app.post('/api/teacher/questions', requireAuth, requireTeacher, async (req, res) => {
    const body = req.body || {};
    const domainId = typeof body.domainId === 'string' ? body.domainId : '';
    const skillId = typeof body.skillId === 'string' ? body.skillId : '';
    const examScope = (body.examScope as ExamScope) || 'domain_test';
    const category = (body.category as QuestionCategory) || 'mcq';
    const difficulty = (body.difficulty as DifficultyLevel) || 'medium';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 800) : '';
    const feedback = typeof body.feedback === 'string' ? body.feedback.trim().slice(0, 600) : '';
    const correctOptionId = typeof body.correctOptionId === 'string' ? body.correctOptionId : 'a';
    const rawOptions = Array.isArray(body.options) ? body.options : [];

    if (!domainId || !prompt || rawOptions.length < 2) {
      res.status(400).json({ error: 'يرجى استكمال نص السؤال والخيارات والمجال.' });
      return;
    }

    const options = rawOptions.slice(0, 4).map((o: { id?: string; text?: string }, idx: number) => ({
      id: typeof o.id === 'string' ? o.id : ['a', 'b', 'c', 'd'][idx],
      text: typeof o.text === 'string' ? o.text.trim().slice(0, 300) : '',
    }));

    if (options.some((o: { text: string }) => !o.text)) {
      res.status(400).json({ error: 'يجب تعبئة نصوص جميع الاختيارات.' });
      return;
    }

    const q: Question = {
      id: makeId('q'),
      domainId,
      skillId: skillId || getDb().domains.find((d) => d.id === domainId)?.skills[0]?.id || '',
      examScope,
      category,
      difficulty,
      prompt,
      visual: body.visual && typeof body.visual === 'object' ? body.visual : undefined,
      options,
      correctOptionId,
      feedback: feedback || 'تحققي من المفهوم العلمي المرتبط بهذه المهارة.',
    };

    await saveDb((draft) => {
      draft.questions.push(q);
    });
    res.json({ question: q });
  });

  app.delete('/api/teacher/questions/:id', requireAuth, requireTeacher, async (req, res) => {
    const id = req.params.id;
    await saveDb((draft) => {
      draft.questions = draft.questions.filter((q) => q.id !== id);
    });
    res.json({ ok: true });
  });

  // Weekly Plan Management
  app.put('/api/teacher/weekly-plan/:id', requireAuth, requireTeacher, async (req, res) => {
    const id = req.params.id;
    const body = req.body || {};
    await saveDb((draft) => {
      const item = draft.weeklyPlan.find((w) => w.id === id);
      if (!item) return;
      if (typeof body.title === 'string' && body.title.trim()) item.title = body.title.trim().slice(0, 160);
      if (typeof body.startDate === 'string') item.startDate = body.startDate.slice(0, 20);
      if (typeof body.endDate === 'string') item.endDate = body.endDate.slice(0, 20);
      if (typeof body.durationMinutes === 'number' && body.durationMinutes >= 5 && body.durationMinutes <= 90) {
        item.durationMinutes = Math.round(body.durationMinutes);
      }
      if (body.status === 'completed' || body.status === 'active' || body.status === 'upcoming') {
        item.status = body.status;
      }
      if (typeof body.notes === 'string') item.notes = body.notes.trim().slice(0, 300);
    });
    res.json({ weeklyPlan: getDb().weeklyPlan });
  });

  app.post('/api/teacher/weekly-plan', requireAuth, requireTeacher, async (req, res) => {
    const body = req.body || {};
    const newItem: WeeklyPlanItem = {
      id: makeId('wk'),
      weekNumber: typeof body.weekNumber === 'number' ? body.weekNumber : getDb().weeklyPlan.length + 1,
      cycle: body.cycle === 2 ? 2 : 1,
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 160) : 'اختبار أسبوعي جديد',
      examType: ['pre_test', 'domain_test', 'post_test'].includes(body.examType) ? body.examType : 'domain_test',
      domainId: typeof body.domainId === 'string' ? body.domainId : undefined,
      startDate: typeof body.startDate === 'string' ? body.startDate : '2026-11-08',
      endDate: typeof body.endDate === 'string' ? body.endDate : '2026-11-12',
      durationMinutes: typeof body.durationMinutes === 'number' ? body.durationMinutes : 15,
      status: 'upcoming',
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : '',
    };
    await saveDb((draft) => {
      draft.weeklyPlan.push(newItem);
    });
    res.json({ item: newItem, weeklyPlan: getDb().weeklyPlan });
  });

  // Retake Grants (Teacher permission to retake a locked exam)
  app.post('/api/teacher/retake-grant', requireAuth, requireTeacher, async (req, res) => {
    const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId : '';
    const examType = req.body?.examType as 'pre_test' | 'domain_test' | 'post_test';
    const domainId = typeof req.body?.domainId === 'string' ? req.body.domainId : undefined;
    const cycle: 1 | 2 = req.body?.cycle === 2 ? 2 : 1;

    if (!studentId || !['pre_test', 'domain_test', 'post_test'].includes(examType)) {
      res.status(400).json({ error: 'بيانات منح إعادة الاختبار غير مكتملة.' });
      return;
    }

    const examKey = buildExamKey(examType, domainId, cycle);
    const grant = {
      id: makeId('grant'),
      studentId,
      examKey,
      grantedAt: new Date().toISOString(),
      used: false,
    };

    await saveDb((draft) => {
      draft.retakeGrants = draft.retakeGrants.filter(
        (g) => !(g.studentId === studentId && g.examKey === examKey && !g.used),
      );
      draft.retakeGrants.push(grant);
    });

    res.json({ grant });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // ==================== VITE DEV / PROD STATIC MOUNTING ====================
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(distIndex));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndex)) {
        res.sendFile(distIndex);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nafs Science Excellence Platform running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
