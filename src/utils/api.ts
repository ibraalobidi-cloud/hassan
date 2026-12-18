import type { DifficultyLevel, QuestionCategory } from '../types';

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }

  if (!res.ok) {
    const msg = typeof data.error === 'string' ? data.error : 'تعذر تنفيذ الطلب، يرجى المحاولة مرة أخرى.';
    throw new Error(msg);
  }
  return data as T;
}

export const CATEGORY_LABELS: Record<QuestionCategory, string> = {
  mcq: 'اختيار من متعدد',
  data_interpretation: 'تفسير الرسوم والجداول والبيانات',
  reasoning: 'الاستنتاج والاستدلال العلمي',
  real_life: 'تطبيق المفاهيم في مواقف حياتية',
  experiment: 'التجارب والمهارات العلمية',
};

export const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  easy: 'أساسي',
  medium: 'متوسط',
  advanced: 'متقدم',
};

export const STATUS_LABELS: Record<'completed' | 'active' | 'upcoming', string> = {
  completed: 'مكتمل',
  active: 'متاح الآن',
  upcoming: 'قادم',
};

export function formatSecondsArabic(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
