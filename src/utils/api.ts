import type { DifficultyLevel, QuestionCategory } from '../types';
import { handleLocalApi } from './localEngine';

let useLocalFallback = false;

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  if (useLocalFallback) {
    return (await handleLocalApi(url, options, token)) as T;
  }

  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch {
    // Network error reaching API on static host -> activate local persistent engine
    useLocalFallback = true;
    return (await handleLocalApi(url, options, token)) as T;
  }

  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();

  // If the host returned HTML or non-JSON (e.g. static hosting SPA rewrite or 404/405 page)
  // rather than a real Express JSON response, switch seamlessly to local persistent mode.
  const looksLikeHtmlOrMissingEndpoint =
    !contentType.includes('application/json') &&
    (res.status === 404 || res.status === 405 || text.trim().startsWith('<'));

  if (looksLikeHtmlOrMissingEndpoint) {
    useLocalFallback = true;
    return (await handleLocalApi(url, options, token)) as T;
  }

  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    if (res.status >= 400) {
      useLocalFallback = true;
      return (await handleLocalApi(url, options, token)) as T;
    }
    data = {};
  }

  if (!res.ok) {
    const msg =
      typeof data.error === 'string' ? data.error : 'تعذر تنفيذ الطلب، يرجى المحاولة مرة أخرى.';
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
