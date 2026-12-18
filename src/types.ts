export type UserRole = 'teacher' | 'student';

export type QuestionCategory =
  | 'mcq'
  | 'data_interpretation'
  | 'reasoning'
  | 'real_life'
  | 'experiment';

export type DifficultyLevel = 'easy' | 'medium' | 'advanced';

export type ExamScope = 'practice' | 'domain_test' | 'pre_test' | 'post_test';

export interface SchoolSettings {
  schoolName: string;
  gradeLevel: string;
  programName: string;
  academicYear: string;
  teacherDisplayName: string;
  showAnswersAfterExam: boolean;
  showFeedbackAfterExam: boolean;
  preventRetakeByDefault: boolean;
}

export interface Classroom {
  id: string;
  name: string;
  gradeLevel: string;
  createdAt: string;
}

export interface Student {
  id: string;
  studentCode: string;
  name: string;
  classId: string;
  activated: boolean;
  createdAt: string;
}

export interface Skill {
  id: string;
  domainId: string;
  name: string;
  objective: string;
}

export interface QuestionTableVisual {
  type: 'table';
  title: string;
  headers: string[];
  rows: string[][];
}

export interface QuestionLineChartVisual {
  type: 'line_chart';
  title: string;
  xLabel: string;
  yLabel: string;
  points: { x: string; y: number }[];
  unit?: string;
}

export interface QuestionBarChartVisual {
  type: 'bar_chart';
  title: string;
  yLabel: string;
  bars: { label: string; value: number; unit?: string }[];
}

export interface QuestionExperimentVisual {
  type: 'experiment_box';
  title: string;
  variables: { label: string; value: string }[];
  observation: string;
}

export type QuestionVisual =
  | QuestionTableVisual
  | QuestionLineChartVisual
  | QuestionBarChartVisual
  | QuestionExperimentVisual;

export interface QuestionOption {
  id: string;
  text: string;
}

export interface Question {
  id: string;
  domainId: string;
  skillId: string;
  examScope: ExamScope;
  category: QuestionCategory;
  difficulty: DifficultyLevel;
  prompt: string;
  visual?: QuestionVisual;
  options: QuestionOption[];
  correctOptionId: string;
  feedback: string;
}

export type PublicQuestion = Omit<Question, 'correctOptionId' | 'feedback'>;

export interface ScienceDomain {
  id: string;
  order: number;
  name: string;
  subtitle: string;
  description: string;
  imagePath: string;
  durationMinutes: number;
  skills: Skill[];
  objectives: string[];
}

export interface WeeklyPlanItem {
  id: string;
  weekNumber: number;
  cycle: 1 | 2;
  title: string;
  examType: 'pre_test' | 'domain_test' | 'post_test';
  domainId?: string;
  startDate: string;
  endDate: string;
  durationMinutes: number;
  status: 'completed' | 'active' | 'upcoming';
  notes: string;
}

export interface AttemptAnswerRecord {
  questionId: string;
  selectedOptionId: string;
  isCorrect: boolean;
  domainId: string;
  skillId: string;
  category: QuestionCategory;
}

export interface ExamAttempt {
  id: string;
  studentId: string;
  classId: string;
  examType: 'pre_test' | 'domain_test' | 'post_test' | 'practice';
  domainId?: string;
  cycle: 1 | 2;
  startedAt: string;
  submittedAt: string;
  durationSeconds: number;
  score: number;
  correctCount: number;
  totalCount: number;
  answers: AttemptAnswerRecord[];
}

export interface RetakeGrant {
  id: string;
  studentId: string;
  examKey: string;
  grantedAt: string;
  used: boolean;
}

export interface AuthSession {
  token: string;
  role: UserRole;
  displayName: string;
  studentId?: string;
  studentCode?: string;
  classId?: string;
}
