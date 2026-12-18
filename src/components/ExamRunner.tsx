import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Send,
  XCircle,
} from 'lucide-react';
import type { ExamAttempt, PublicQuestion, Question, ScienceDomain } from '../types';
import { apiFetch, CATEGORY_LABELS, DIFFICULTY_LABELS, formatSecondsArabic } from '../utils/api';
import { QuestionVisualBlock } from './QuestionVisualBlock';

export interface ActiveExamPayload {
  examType: 'pre_test' | 'domain_test' | 'post_test';
  domainId?: string;
  cycle: 1 | 2;
  title: string;
  durationMinutes: number;
  startedAt: string;
  questions: PublicQuestion[];
}

interface ReviewItem {
  questionId: string;
  prompt: string;
  options: { id: string; text: string }[];
  selectedOptionId: string;
  isCorrect: boolean;
  correctOptionId?: string;
  feedback?: string;
}

interface ExamRunnerProps {
  mode: 'official' | 'practice';
  token?: string;
  officialExam?: ActiveExamPayload;
  practiceDomain?: ScienceDomain;
  practiceQuestions?: Question[];
  onClose: () => void;
  onSubmitted?: (attempt: ExamAttempt) => void;
}

export function ExamRunner({
  mode,
  token,
  officialExam,
  practiceDomain,
  practiceQuestions = [],
  onClose,
  onSubmitted,
}: ExamRunnerProps) {
  const questions = useMemo(
    () => (mode === 'official' && officialExam ? officialExam.questions : practiceQuestions),
    [mode, officialExam, practiceQuestions],
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [practiceChecked, setPracticeChecked] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(
    mode === 'official' && officialExam ? officialExam.durationMinutes * 60 : 0,
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [resultData, setResultData] = useState<{
    attempt: ExamAttempt;
    showAnswersAfterExam: boolean;
    showFeedbackAfterExam: boolean;
    review: ReviewItem[];
  } | null>(null);

  useEffect(() => {
    if (mode !== 'official' || !officialExam || resultData) return;
    if (secondsLeft <= 0) {
      void handleSubmitOfficial(true);
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => prev - 1);
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, officialExam, secondsLeft, resultData]);

  const currentQuestion = questions[currentIndex];
  const answeredCount = Object.keys(selectedAnswers).length;

  async function handleSubmitOfficial(autoTriggered = false) {
    if (!officialExam || !token || submitting || resultData) return;
    if (!autoTriggered && answeredCount < questions.length) {
      const remaining = questions.length - answeredCount;
      setSubmitError(
        `يوجد ${remaining} سؤال لم تتم الإجابة عليه بعد. أجيبي عن جميع الأسئلة أو اضغطي "تأكيد التسليم" للمتابعة.`,
      );
      if (!confirmForce) {
        setConfirmForce(true);
        return;
      }
    }

    setSubmitting(true);
    setSubmitError('');
    try {
      const totalDuration = officialExam.durationMinutes * 60;
      const elapsed = Math.max(5, totalDuration - Math.max(0, secondsLeft));
      const payload = {
        examType: officialExam.examType,
        domainId: officialExam.domainId,
        cycle: officialExam.cycle,
        startedAt: officialExam.startedAt,
        durationSeconds: elapsed,
        answers: Object.entries(selectedAnswers).map(([questionId, selectedOptionId]) => ({
          questionId,
          selectedOptionId,
        })),
      };
      const res = await apiFetch<{
        attempt: ExamAttempt;
        showAnswersAfterExam: boolean;
        showFeedbackAfterExam: boolean;
        review: ReviewItem[];
      }>(
        '/api/exams/submit',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token,
      );
      setResultData(res);
      onSubmitted?.(res.attempt);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'تعذر إرسال الإجابات.');
    } finally {
      setSubmitting(false);
    }
  }

  const [confirmForce, setConfirmForce] = useState(false);

  function selectOption(questionId: string, optionId: string) {
    if (resultData) return;
    if (mode === 'practice' && practiceChecked[questionId]) return;
    setConfirmForce(false);
    setSubmitError('');
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionId }));
  }

  // Practice Summary View
  if (mode === 'practice' && questions.length === 0) {
    return (
      <div className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-slate-700">لا توجد أسئلة تدريبية مضافة في هذا المجال حاليًا.</p>
        <button
          onClick={onClose}
          className="mt-4 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
        >
          العودة
        </button>
      </div>
    );
  }

  // Official Result Screen
  if (resultData) {
    const { attempt, showAnswersAfterExam, showFeedbackAfterExam, review } = resultData;
    const isMastered = attempt.score >= 75;

    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-medium text-teal-800">
                {officialExam?.title} · تصحيح إلكتروني فوري
              </p>
              <h2 className="mt-1 text-2xl font-bold text-slate-900">
                تم تسليم الاختبار وحفظ النتيجة بنجاح
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {isMastered
                  ? 'أداء متميز! استمري في التدريب للحفاظ على مستوى الإتقان.'
                  : 'أحسنتِ المحاولة! راجعي المهارات والتغذية الراجعة لتعزيز إتقانك في الدورة القادمة.'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-5 rounded-xl border border-slate-200 bg-slate-50 px-6 py-4">
              <div className="text-center">
                <div className="text-3xl font-bold text-teal-800 tabular-nums">{attempt.score}%</div>
                <div className="text-xs text-slate-500">الدرجة النهائية</div>
              </div>
              <div className="h-10 w-px bg-slate-200" />
              <div className="text-center">
                <div className="text-xl font-bold text-slate-900 tabular-nums">
                  {attempt.correctCount} / {attempt.totalCount}
                </div>
                <div className="text-xs text-slate-500">إجابات صحيحة</div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <div className="text-xs text-slate-500 tabular-nums">
              الزمن المستغرق: {formatSecondsArabic(attempt.durationSeconds)} دقيقة
            </div>
            <button
              onClick={onClose}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              العودة إلى بوابة الطالبة
            </button>
          </div>
        </div>

        {(showAnswersAfterExam || showFeedbackAfterExam) ? (
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-slate-900">مراجعة الأسئلة والتغذية الراجعة</h3>
            {review.map((item, idx) => (
              <div key={item.questionId} className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="font-semibold text-slate-900">
                    <span className="ml-2 text-teal-700 tabular-nums">{idx + 1}.</span>
                    {item.prompt}
                  </div>
                  {item.isCorrect ? (
                    <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" />
                      إجابة صحيحة
                    </span>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-rose-700">
                      <XCircle className="h-4 w-4" />
                      تحتاج مراجعة
                    </span>
                  )}
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {item.options.map((opt) => {
                    const isSelected = opt.id === item.selectedOptionId;
                    const isCorrectOpt = showAnswersAfterExam && opt.id === item.correctOptionId;
                    let cls = 'border-slate-200 bg-slate-50/50 text-slate-700';
                    if (isCorrectOpt) {
                      cls = 'border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold';
                    } else if (isSelected && !item.isCorrect) {
                      cls = 'border-rose-300 bg-rose-50 text-rose-900';
                    }
                    return (
                      <div key={opt.id} className={`rounded-lg border px-3.5 py-2 text-sm ${cls}`}>
                        {opt.text}
                        {isSelected && <span className="mr-2 text-xs opacity-75">(إجابتك)</span>}
                      </div>
                    );
                  })}
                </div>

                {showFeedbackAfterExam && item.feedback && (
                  <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700">
                    <span className="font-semibold text-slate-900">التفسير العلمي: </span>
                    {item.feedback}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            تم إخفاء الإجابات النموذجية والتغذية الراجعة وفق إعدادات معلمة المادة الحالية.
          </div>
        )}
      </div>
    );
  }

  if (!currentQuestion) return null;

  const isPractice = mode === 'practice';
  const practiceQ = isPractice ? (currentQuestion as Question) : null;
  const isCurrentChecked = isPractice && Boolean(practiceChecked[currentQuestion.id]);
  const selectedId = selectedAnswers[currentQuestion.id];

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Exam Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>{isPractice ? 'تدريب تفاعلي حر' : 'اختبار إلكتروني معتمد'}</span>
            <span>·</span>
            <span>
              السؤال {currentIndex + 1} من {questions.length}
            </span>
          </div>
          <h2 className="mt-0.5 truncate text-lg font-bold text-slate-900">
            {isPractice ? `تدريب: ${practiceDomain?.name}` : officialExam?.title}
          </h2>
        </div>

        <div className="flex items-center gap-3">
          {!isPractice && (
            <div
              className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold tabular-nums ${
                secondsLeft <= 120
                  ? 'border-rose-300 bg-rose-50 text-rose-800'
                  : 'border-slate-200 bg-slate-50 text-slate-800'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{formatSecondsArabic(Math.max(0, secondsLeft))}</span>
            </div>
          )}
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowRight className="h-4 w-4" />
            خروج
          </button>
        </div>
      </div>

      {/* Main Split: Question Card + Navigator */}
      <div className="grid gap-5 lg:grid-cols-[1fr_240px]">
        {/* Question Area */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-teal-800">
              {CATEGORY_LABELS[currentQuestion.category]}
            </span>
            <span>·</span>
            <span>المستوى: {DIFFICULTY_LABELS[currentQuestion.difficulty]}</span>
          </div>

          <h3 className="text-lg leading-relaxed font-semibold text-slate-900">
            {currentQuestion.prompt}
          </h3>

          {currentQuestion.visual && <QuestionVisualBlock visual={currentQuestion.visual} />}

          <div className="mt-5 space-y-3">
            {currentQuestion.options.map((opt, idx) => {
              const isSelected = selectedId === opt.id;
              const letters = ['أ', 'ب', 'ج', 'د'];
              let optionClass =
                'border-slate-200 bg-white text-slate-800 hover:border-teal-600/50 hover:bg-slate-50';

              if (isCurrentChecked && practiceQ) {
                if (opt.id === practiceQ.correctOptionId) {
                  optionClass = 'border-emerald-400 bg-emerald-50 text-emerald-950';
                } else if (isSelected && opt.id !== practiceQ.correctOptionId) {
                  optionClass = 'border-rose-300 bg-rose-50 text-rose-950';
                }
              } else if (isSelected) {
                optionClass = 'border-teal-700 bg-teal-50/70 text-teal-950';
              }

              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => selectOption(currentQuestion.id, opt.id)}
                  className={`flex w-full items-center gap-3.5 rounded-xl border p-4 text-right transition-colors ${optionClass}`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-bold ${
                      isSelected
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-300 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {letters[idx] || idx + 1}
                  </span>
                  <span className="flex-1 text-sm font-medium leading-relaxed">{opt.text}</span>
                </button>
              );
            })}
          </div>

          {isPractice && practiceQ && (
            <div className="mt-5">
              {!isCurrentChecked ? (
                <button
                  type="button"
                  disabled={!selectedId}
                  onClick={() =>
                    setPracticeChecked((prev) => ({ ...prev, [currentQuestion.id]: true }))
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <HelpCircle className="h-4 w-4" />
                  تحقق من الإجابة
                </button>
              ) : (
                <div
                  className={`rounded-xl border p-4 text-sm ${
                    selectedId === practiceQ.correctOptionId
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                      : 'border-amber-200 bg-amber-50 text-amber-950'
                  }`}
                >
                  <div className="font-bold">
                    {selectedId === practiceQ.correctOptionId
                      ? 'إجابة صحيحة! أحسنتِ.'
                      : 'إجابة غير دقيقة — لاحظي التفسير العلمي:'}
                  </div>
                  <p className="mt-1 leading-relaxed">{practiceQ.feedback}</p>
                </div>
              )}
            </div>
          )}

          {submitError && (
            <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {submitError}
            </div>
          )}

          {/* Footer Navigation */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                السابق
              </button>
              <button
                type="button"
                disabled={currentIndex === questions.length - 1}
                onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                التالي
              </button>
            </div>

            {!isPractice && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitOfficial(false)}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {submitting
                  ? 'جاري التصحيح...'
                  : confirmForce
                    ? 'تأكيد تسليم الاختبار الآن'
                    : 'إنهاء وتسليم الاختبار'}
              </button>
            )}
          </div>
        </div>

        {/* Question Palette Sidebar */}
        <aside className="h-fit rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between text-xs text-slate-600">
            <span className="font-semibold text-slate-800">خريطة الأسئلة</span>
            <span className="tabular-nums">
              {answeredCount} / {questions.length}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isDone = Boolean(selectedAnswers[q.id]);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`h-9 rounded-lg border text-xs font-semibold tabular-nums transition-colors ${
                    isCurrent
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : isDone
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
          <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm bg-teal-700" />
              السؤال الحالي
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm border border-emerald-300 bg-emerald-50" />
              تمت الإجابة
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm border border-slate-200 bg-slate-50" />
              لم يُجب بعد
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
