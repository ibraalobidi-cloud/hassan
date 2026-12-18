import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInitialDatabase, type NafsDatabase } from './seedData.ts';

function resolveWritableDataDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'data'),
    path.join(os.tmpdir(), 'nafs-science-data'),
  ];
  for (const dir of candidates) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch {
      // try next candidate
    }
  }
  return os.tmpdir();
}

const DATA_DIR = resolveWritableDataDir();
const DB_FILE = path.join(DATA_DIR, 'nafs-store.json');

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

let dbCache: NafsDatabase | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function ensureDbLoaded(): NafsDatabase {
  if (dbCache) return dbCache;
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      dbCache = JSON.parse(raw) as NafsDatabase;
      return dbCache;
    } catch {
      // If corrupted, fall back to initial seed
    }
  }
  dbCache = createInitialDatabase();
  try {
    persistSync(dbCache);
  } catch {
    // Keep operating with in-memory cache if disk write is restricted
  }
  return dbCache;
}

function persistSync(data: NafsDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function getDb(): NafsDatabase {
  return ensureDbLoaded();
}

export function saveDb(mutator?: (db: NafsDatabase) => void): Promise<NafsDatabase> {
  const db = ensureDbLoaded();
  if (mutator) {
    mutator(db);
  }
  writeQueue = writeQueue.then(async () => {
    persistSync(db);
  });
  return writeQueue.then(() => db);
}

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(storedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export interface TokenPayload {
  role: 'teacher' | 'student';
  displayName: string;
  studentId?: string;
  studentCode?: string;
  classId?: string;
  exp: number;
}

export function signAuthToken(payload: Omit<TokenPayload, 'exp'>): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const body = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
    if (!timingSafeEqualString(sig, expectedSig)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    if (parsed.role !== 'teacher' && parsed.role !== 'student') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeStudent(student: NafsDatabase['students'][number]) {
  return {
    id: student.id,
    studentCode: student.studentCode,
    name: student.name,
    classId: student.classId,
    activated: student.activated,
    createdAt: student.createdAt,
  };
}
