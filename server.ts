import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_CLASS_SOCIALS,
  DEFAULT_STUDENTS,
  DOSEN_LIST,
  HERO_IMAGE_PATH,
  MATKUL_LIST
} from './src/data/cohortData.js';

interface StudentRecord {
  id: string;
  nama: string;
  nim: string;
  jabatan: string;
  asalSekolah: string;
  kotaAsal: string;
  minat: string;
  instagram: string;
  fotoUrl: string;
  isSimulasi: boolean;
}

interface StoredAdminCredential {
  username: string;
  salt: string;
  hash: string;
  createdAt: string;
}

interface SessionPayload {
  sub: string;
  role: 'admin';
  jti: string;
  iat: number;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  adminUser?: SessionPayload;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const STUDENTS_FILE = path.join(DATA_DIR, 'students.json');
const DOSEN_FILE = path.join(DATA_DIR, 'dosen.json');
const MATKUL_FILE = path.join(DATA_DIR, 'matkul.json');
const SOCIALS_FILE = path.join(DATA_DIR, 'socials.json');
const SITE_SETTINGS_FILE = path.join(DATA_DIR, 'site-settings.json');
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const revokedTokenIds = new Set<string>();

const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const RATE_WINDOW_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 15;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function readSiteSettings(): { heroImageUrl: string } {
  ensureDataDir();
  if (!fs.existsSync(SITE_SETTINGS_FILE)) {
    const initial = { heroImageUrl: HERO_IMAGE_PATH };
    fs.writeFileSync(SITE_SETTINGS_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(SITE_SETTINGS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as { heroImageUrl?: string };
    if (parsed && typeof parsed.heroImageUrl === 'string' && parsed.heroImageUrl.trim()) {
      return { heroImageUrl: parsed.heroImageUrl.trim() };
    }
  } catch {
    // Fallback to default hero image
  }
  return { heroImageUrl: HERO_IMAGE_PATH };
}

function writeSiteSettings(settings: { heroImageUrl: string }): void {
  ensureDataDir();
  fs.writeFileSync(SITE_SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf8');
}

function saveValidatedImageDataUrl(dataUrl: unknown): { ok: true; url: string } | { ok: false; error: string } {
  if (typeof dataUrl !== 'string') {
    return { ok: false, error: 'Format gambar tidak valid.' };
  }
  const match = dataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return { ok: false, error: 'Gunakan gambar berformat JPG, PNG, atau WebP.' };
  }

  const declaredType = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    return { ok: false, error: 'Ukuran gambar maksimal 4 MB.' };
  }

  let ext = '';
  if (declaredType === 'jpeg' && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    ext = '.jpg';
  } else if (
    declaredType === 'png' &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    ext = '.png';
  } else if (
    declaredType === 'webp' &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    ext = '.webp';
  } else {
    return { ok: false, error: 'Isi file gambar tidak valid atau rusak.' };
  }

  ensureDataDir();
  const filename = `${crypto.randomUUID()}${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    return { ok: false, error: 'Path penyimpanan tidak diizinkan.' };
  }

  fs.writeFileSync(targetPath, buffer);
  return { ok: true, url: `/api/uploads/${filename}` };
}

function deleteUploadedFileIfLocal(url: string | undefined): void {
  if (!url) return;
  const match = url.match(/^\/api\/uploads\/([a-zA-Z0-9_-]+\.(jpg|png|webp))$/);
  if (!match) return;
  const targetPath = path.resolve(UPLOADS_DIR, match[1]);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) return;
  try {
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }
  } catch {
    // Ignore file cleanup errors
  }
}

function cloneDefaultStudents(): StudentRecord[] {
  return DEFAULT_STUDENTS.map((s) => ({ ...s }));
}

function readJsonCollection<T>(filePath: string, defaults: T[]): T[] {
  ensureDataDir();
  if (!fs.existsSync(filePath)) {
    const seeded = defaults.map((item) => ({ ...item }));
    fs.writeFileSync(filePath, JSON.stringify(seeded, null, 2), 'utf8');
    return seeded;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as T[];
    }
  } catch {
    // Fallback to defaults if file is unreadable
  }
  const seeded = defaults.map((item) => ({ ...item }));
  fs.writeFileSync(filePath, JSON.stringify(seeded, null, 2), 'utf8');
  return seeded;
}

function writeJsonCollection<T>(filePath: string, items: T[]): void {
  ensureDataDir();
  fs.writeFileSync(filePath, JSON.stringify(items, null, 2), 'utf8');
}

function readStudentsFromDisk(): StudentRecord[] {
  ensureDataDir();
  if (!fs.existsSync(STUDENTS_FILE)) {
    const seeded = cloneDefaultStudents();
    fs.writeFileSync(STUDENTS_FILE, JSON.stringify(seeded, null, 2), 'utf8');
    return seeded;
  }
  try {
    const raw = fs.readFileSync(STUDENTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fallback to defaults if file is unreadable
  }
  const seeded = cloneDefaultStudents();
  fs.writeFileSync(STUDENTS_FILE, JSON.stringify(seeded, null, 2), 'utf8');
  return seeded;
}

function writeStudentsToDisk(students: StudentRecord[]): void {
  ensureDataDir();
  fs.writeFileSync(STUDENTS_FILE, JSON.stringify(students, null, 2), 'utf8');
}

function getEnvAdminConfig(): { username: string; password: string } | null {
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (!envPass) return null;
  const envUser = process.env.ADMIN_USERNAME?.trim() || 'admin@ti2026.ac.id';
  return { username: envUser, password: envPass };
}

function readClaimedAdmin(): StoredAdminCredential | null {
  ensureDataDir();
  if (!fs.existsSync(AUTH_FILE)) return null;
  try {
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoredAdminCredential;
    if (parsed && parsed.username && parsed.salt && parsed.hash) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function verifyPasswordScrypt(password: string, salt: string, expectedHashHex: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signSessionToken(username: string): string {
  const now = Date.now();
  const payload: SessionPayload = {
    sub: username,
    role: 'admin',
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + TOKEN_TTL_MS
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (
      !payload ||
      payload.role !== 'admin' ||
      typeof payload.sub !== 'string' ||
      typeof payload.exp !== 'number' ||
      typeof payload.jti !== 'string'
    ) {
      return null;
    }
    if (Date.now() > payload.exp) return null;
    if (revokedTokenIds.has(payload.jti)) return null;
    return payload;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Silakan masuk sebagai pengurus resmi untuk melakukan perubahan.' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.' });
    return;
  }
  req.adminUser = payload;
  next();
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 0, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  return entry.count < MAX_ATTEMPTS;
}

function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearAttempts(ip: string): void {
  loginAttempts.delete(ip);
}

function sanitizeHandle(input: unknown): string {
  return String(input ?? '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9._]/g, '')
    .slice(0, 30);
}

const VALID_CITIES = new Set([
  'Banda Aceh',
  'Aceh Besar',
  'Sabang',
  'Bireuen',
  'Lhokseumawe',
  'Aceh Tengah'
]);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0');
  next();
});
app.use(express.json({ limit: '6mb' }));
app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
  if (err && err.type === 'entity.too.large') {
    res.status(413).json({ error: 'Ukuran data atau gambar terlalu besar (maks. 4 MB).' });
    return;
  }
  if (err && err.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Format JSON permintaan tidak valid.' });
    return;
  }
  next(err);
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, status: 'healthy' });
});

// UPLOADED IMAGE SERVE ROUTE
app.get('/api/uploads/:filename', (req: Request, res: Response) => {
  const filename = String(req.params.filename ?? '');
  if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename)) {
    res.status(400).send('Invalid filename');
    return;
  }
  const filePath = path.resolve(UPLOADS_DIR, filename);
  if (!filePath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(filePath)) {
    res.status(404).send('Not found');
    return;
  }
  const ext = path.extname(filename);
  const contentType =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(filePath);
});

// SITE SETTINGS (HERO GROUP PHOTO)
app.get('/api/site-settings', (_req: Request, res: Response) => {
  res.json(readSiteSettings());
});

app.put('/api/site-settings/hero', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const current = readSiteSettings();

  if (req.body?.reset === true) {
    deleteUploadedFileIfLocal(current.heroImageUrl);
    const next = { heroImageUrl: HERO_IMAGE_PATH };
    writeSiteSettings(next);
    res.json(next);
    return;
  }

  const saved = saveValidatedImageDataUrl(req.body?.dataUrl);
  if (!saved.ok) {
    res.status(400).json({ error: saved.error });
    return;
  }

  deleteUploadedFileIfLocal(current.heroImageUrl);
  const next = { heroImageUrl: saved.url };
  writeSiteSettings(next);
  res.json(next);
});

// AUTH ROUTES
app.get('/api/auth/status', (req: Request, res: Response) => {
  const envAdmin = getEnvAdminConfig();
  const claimedAdmin = readClaimedAdmin();
  const configured = Boolean(envAdmin || claimedAdmin);

  const token = extractBearerToken(req);
  const session = token ? verifySessionToken(token) : null;

  res.json({
    configured,
    envManaged: Boolean(envAdmin),
    authenticated: Boolean(session),
    user: session ? { username: session.sub, role: session.role } : null
  });
});

app.post('/api/auth/setup', (req: Request, res: Response) => {
  const envAdmin = getEnvAdminConfig();
  if (envAdmin) {
    res.status(403).json({ error: 'Akun pengurus sudah dikonfigurasi di server.' });
    return;
  }

  if (readClaimedAdmin()) {
    res.status(403).json({ error: 'Akun pengurus resmi sudah diaktivasi dan tidak dapat didaftarkan ulang.' });
    return;
  }

  const username = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');

  if (!/^[a-zA-Z0-9._@-]{3,64}$/.test(username)) {
    res.status(400).json({ error: 'Username atau email harus 3–64 karakter tanpa spasi.' });
    return;
  }

  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password minimal 8 karakter.' });
    return;
  }

  ensureDataDir();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  const record: StoredAdminCredential = {
    username,
    salt,
    hash,
    createdAt: new Date().toISOString()
  };

  try {
    fs.writeFileSync(AUTH_FILE, JSON.stringify(record, null, 2), { encoding: 'utf8', flag: 'wx' });
  } catch {
    res.status(403).json({ error: 'Akun pengurus sudah diaktivasi.' });
    return;
  }

  const token = signSessionToken(username);
  res.status(201).json({
    token,
    user: { username, role: 'admin' }
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const clientIp = req.ip || 'unknown';
  if (!checkRateLimit(clientIp)) {
    res.status(429).json({ error: 'Terlalu banyak percobaan masuk. Coba lagi beberapa menit lagi.' });
    return;
  }

  const username = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');

  if (!username || !password) {
    res.status(400).json({ error: 'Username dan password wajib diisi.' });
    return;
  }

  const envAdmin = getEnvAdminConfig();
  if (envAdmin) {
    const userOk = timingSafeStringEqual(username.toLowerCase(), envAdmin.username.toLowerCase());
    const passOk = timingSafeStringEqual(password, envAdmin.password);
    if (!userOk || !passOk) {
      recordFailedAttempt(clientIp);
      res.status(401).json({ error: 'Akses ditolak. Hanya akun pengurus resmi yang diizinkan masuk.' });
      return;
    }
    clearAttempts(clientIp);
    const token = signSessionToken(envAdmin.username);
    res.json({ token, user: { username: envAdmin.username, role: 'admin' } });
    return;
  }

  const claimedAdmin = readClaimedAdmin();
  if (!claimedAdmin) {
    res.status(409).json({ error: 'Akun pengurus belum diaktivasi. Silakan lakukan aktivasi awal.' });
    return;
  }

  const userOk = timingSafeStringEqual(username.toLowerCase(), claimedAdmin.username.toLowerCase());
  const passOk = verifyPasswordScrypt(password, claimedAdmin.salt, claimedAdmin.hash);

  if (!userOk || !passOk) {
    recordFailedAttempt(clientIp);
    res.status(401).json({ error: 'Akses ditolak. Hanya akun pengurus resmi yang diizinkan masuk.' });
    return;
  }

  clearAttempts(clientIp);
  const token = signSessionToken(claimedAdmin.username);
  res.json({ token, user: { username: claimedAdmin.username, role: 'admin' } });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (token) {
    const payload = verifySessionToken(token);
    if (payload) {
      revokedTokenIds.add(payload.jti);
    }
  }
  res.json({ ok: true });
});

// STUDENT DIRECTORY ROUTES (Public Read, Admin-Only Write)
app.get('/api/students', (_req: Request, res: Response) => {
  const students = readStudentsFromDisk();
  res.json({ students });
});

app.post('/api/students', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const nama = String(req.body?.nama ?? '').trim();
  const nim = String(req.body?.nim ?? '').trim();
  const asalSekolah = String(req.body?.asalSekolah ?? '').trim();
  const kotaAsal = String(req.body?.kotaAsal ?? 'Banda Aceh').trim();
  const minat = String(req.body?.minat ?? 'Informatics Student').trim() || 'Informatics Student';
  const instagram = sanitizeHandle(req.body?.instagram);

  if (nama.length < 2 || nama.length > 80) {
    res.status(400).json({ error: 'Nama mahasiswa harus antara 2–80 karakter.' });
    return;
  }
  if (!/^[a-zA-Z0-9-]{5,20}$/.test(nim)) {
    res.status(400).json({ error: 'NIM harus terdiri dari 5–20 karakter angka atau huruf.' });
    return;
  }
  if (asalSekolah.length < 3 || asalSekolah.length > 80) {
    res.status(400).json({ error: 'Asal sekolah minimal 3 karakter.' });
    return;
  }
  if (!VALID_CITIES.has(kotaAsal)) {
    res.status(400).json({ error: 'Kota asal tidak valid.' });
    return;
  }

  const students = readStudentsFromDisk();
  if (students.some((s) => s.nim.toLowerCase() === nim.toLowerCase())) {
    res.status(409).json({ error: `NIM ${nim} sudah terdaftar di direktori.` });
    return;
  }

  let fotoUrl = '';
  if (req.body?.fotoDataUrl) {
    const saved = saveValidatedImageDataUrl(req.body.fotoDataUrl);
    if (!saved.ok) {
      res.status(400).json({ error: saved.error });
      return;
    }
    fotoUrl = saved.url;
  }

  const newStudent: StudentRecord = {
    id: `mhs-${Date.now()}`,
    nama,
    nim,
    jabatan: 'Anggota',
    asalSekolah,
    kotaAsal,
    minat: minat.slice(0, 80),
    instagram,
    fotoUrl,
    isSimulasi: true
  };

  students.push(newStudent);
  writeStudentsToDisk(students);
  res.status(201).json({ student: newStudent });
});

app.put('/api/students/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id ?? '');
  const students = readStudentsFromDisk();
  const index = students.findIndex((s) => s.id === targetId);

  if (index === -1) {
    res.status(404).json({ error: 'Data mahasiswa tidak ditemukan.' });
    return;
  }

  const nama = String(req.body?.nama ?? '').trim();
  const nim = String(req.body?.nim ?? '').trim();
  const asalSekolah = String(req.body?.asalSekolah ?? '').trim();
  const kotaAsal = String(req.body?.kotaAsal ?? '').trim();
  const minat = String(req.body?.minat ?? '').trim() || 'Informatics Student';
  const instagram = sanitizeHandle(req.body?.instagram);

  if (nama.length < 2 || nama.length > 80) {
    res.status(400).json({ error: 'Nama mahasiswa harus antara 2–80 karakter.' });
    return;
  }
  if (!/^[a-zA-Z0-9-]{5,20}$/.test(nim)) {
    res.status(400).json({ error: 'NIM harus terdiri dari 5–20 karakter angka atau huruf.' });
    return;
  }
  if (asalSekolah.length < 3 || asalSekolah.length > 80) {
    res.status(400).json({ error: 'Asal sekolah minimal 3 karakter.' });
    return;
  }
  if (!VALID_CITIES.has(kotaAsal)) {
    res.status(400).json({ error: 'Kota asal tidak valid.' });
    return;
  }

  if (students.some((s) => s.id !== targetId && s.nim.toLowerCase() === nim.toLowerCase())) {
    res.status(409).json({ error: `NIM ${nim} sudah digunakan mahasiswa lain.` });
    return;
  }

  const current = students[index];
  let nextFotoUrl = current.fotoUrl;

  if (req.body?.removePhoto === true) {
    deleteUploadedFileIfLocal(current.fotoUrl);
    nextFotoUrl = '';
  } else if (req.body?.fotoDataUrl) {
    const saved = saveValidatedImageDataUrl(req.body.fotoDataUrl);
    if (!saved.ok) {
      res.status(400).json({ error: saved.error });
      return;
    }
    deleteUploadedFileIfLocal(current.fotoUrl);
    nextFotoUrl = saved.url;
  }

  const updated: StudentRecord = {
    ...current,
    nama,
    nim,
    asalSekolah,
    kotaAsal,
    minat: minat.slice(0, 80),
    instagram,
    fotoUrl: nextFotoUrl
  };

  students[index] = updated;
  writeStudentsToDisk(students);
  res.json({ student: updated });
});

app.put('/api/students/:id/photo', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id ?? '');
  const students = readStudentsFromDisk();
  const index = students.findIndex((s) => s.id === targetId);

  if (index === -1) {
    res.status(404).json({ error: 'Data mahasiswa tidak ditemukan.' });
    return;
  }

  const saved = saveValidatedImageDataUrl(req.body?.dataUrl);
  if (!saved.ok) {
    res.status(400).json({ error: saved.error });
    return;
  }

  const current = students[index];
  deleteUploadedFileIfLocal(current.fotoUrl);
  const updated: StudentRecord = { ...current, fotoUrl: saved.url };
  students[index] = updated;
  writeStudentsToDisk(students);
  res.json({ student: updated });
});

app.delete('/api/students/:id/photo', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id ?? '');
  const students = readStudentsFromDisk();
  const index = students.findIndex((s) => s.id === targetId);

  if (index === -1) {
    res.status(404).json({ error: 'Data mahasiswa tidak ditemukan.' });
    return;
  }

  const current = students[index];
  deleteUploadedFileIfLocal(current.fotoUrl);
  const updated: StudentRecord = { ...current, fotoUrl: '' };
  students[index] = updated;
  writeStudentsToDisk(students);
  res.json({ student: updated });
});

app.delete('/api/students/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id ?? '');
  const students = readStudentsFromDisk();
  const target = students.find((s) => s.id === targetId);

  if (!target) {
    res.status(404).json({ error: 'Data mahasiswa tidak ditemukan.' });
    return;
  }
  if (!target.isSimulasi) {
    res.status(403).json({ error: 'Profil pengurus inti tidak dapat dihapus.' });
    return;
  }

  deleteUploadedFileIfLocal(target.fotoUrl);
  const nextStudents = students.filter((s) => s.id !== targetId);
  writeStudentsToDisk(nextStudents);
  res.json({ ok: true });
});

app.post('/api/students/reset', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const current = readStudentsFromDisk();
  for (const s of current) {
    deleteUploadedFileIfLocal(s.fotoUrl);
  }
  const reset = cloneDefaultStudents();
  writeStudentsToDisk(reset);
  res.json({ students: reset });
});

// DOSEN PENGAMPU ROUTES (Public Read, Admin-Only Write)
app.get('/api/dosen', (_req: Request, res: Response) => {
  const dosen = readJsonCollection(DOSEN_FILE, DOSEN_LIST);
  res.json({ dosen });
});

app.post('/api/dosen', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const nama = String(req.body?.nama ?? '').trim();
  const bidang = String(req.body?.bidang ?? '').trim();
  const matkul = String(req.body?.matkul ?? '').trim();

  if (nama.length < 3 || nama.length > 100) {
    res.status(400).json({ error: 'Nama dosen harus antara 3–100 karakter.' });
    return;
  }
  if (bidang.length < 3 || bidang.length > 100) {
    res.status(400).json({ error: 'Bidang keahlian minimal 3 karakter.' });
    return;
  }
  if (matkul.length < 2 || matkul.length > 100) {
    res.status(400).json({ error: 'Mata kuliah ampu wajib diisi.' });
    return;
  }

  const list = readJsonCollection(DOSEN_FILE, DOSEN_LIST);
  const newDosen = {
    id: `dsn-${Date.now()}`,
    nama,
    bidang,
    matkul
  };
  list.push(newDosen);
  writeJsonCollection(DOSEN_FILE, list);
  res.status(201).json({ dosen: newDosen });
});

app.delete('/api/dosen/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id ?? '');
  const list = readJsonCollection(DOSEN_FILE, DOSEN_LIST);
  if (!list.some((d) => d.id === targetId)) {
    res.status(404).json({ error: 'Data dosen tidak ditemukan.' });
    return;
  }
  const next = list.filter((d) => d.id !== targetId);
  writeJsonCollection(DOSEN_FILE, next);
  res.json({ ok: true });
});

// MATA KULIAH ROUTES (Public Read, Admin-Only Write)
app.get('/api/matkul', (_req: Request, res: Response) => {
  const matkul = readJsonCollection(MATKUL_FILE, MATKUL_LIST);
  res.json({ matkul });
});

app.post('/api/matkul', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const kode = String(req.body?.kode ?? '').trim().toUpperCase();
  const nama = String(req.body?.nama ?? '').trim();
  const sks = Number(req.body?.sks);
  const jadwal = String(req.body?.jadwal ?? '').trim();

  if (!/^[A-Z0-9-]{2,15}$/.test(kode)) {
    res.status(400).json({ error: 'Kode mata kuliah harus 2–15 karakter (contoh: TI-106).' });
    return;
  }
  if (nama.length < 3 || nama.length > 100) {
    res.status(400).json({ error: 'Nama mata kuliah harus antara 3–100 karakter.' });
    return;
  }
  if (!Number.isInteger(sks) || sks < 1 || sks > 8) {
    res.status(400).json({ error: 'Jumlah SKS harus angka bulat antara 1–8.' });
    return;
  }
  if (jadwal.length < 3 || jadwal.length > 80) {
    res.status(400).json({ error: 'Jadwal kuliah wajib diisi.' });
    return;
  }

  const list = readJsonCollection(MATKUL_FILE, MATKUL_LIST);
  if (list.some((m) => m.kode.toUpperCase() === kode)) {
    res.status(409).json({ error: `Kode mata kuliah ${kode} sudah terdaftar.` });
    return;
  }

  const newMatkul = {
    id: `mk-${Date.now()}`,
    kode,
    nama,
    sks,
    jadwal
  };
  list.push(newMatkul);
  writeJsonCollection(MATKUL_FILE, list);
  res.status(201).json({ matkul: newMatkul });
});

app.delete('/api/matkul/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id ?? '');
  const list = readJsonCollection(MATKUL_FILE, MATKUL_LIST);
  if (!list.some((m) => m.id === targetId)) {
    res.status(404).json({ error: 'Data mata kuliah tidak ditemukan.' });
    return;
  }
  const next = list.filter((m) => m.id !== targetId);
  writeJsonCollection(MATKUL_FILE, next);
  res.json({ ok: true });
});

// CLASS & CAMPUS INSTAGRAM CHANNELS (Public Read, Admin-Only Write — Instagram Only)
const VALID_SOCIAL_CATEGORIES = new Set([
  'Kelas TI 2026',
  'Kampus Politeknik Aceh'
]);

function readInstagramSocials() {
  const rawList = readJsonCollection(SOCIALS_FILE, DEFAULT_CLASS_SOCIALS);
  const kelasDefault = DEFAULT_CLASS_SOCIALS[0];
  const kampusDefault = DEFAULT_CLASS_SOCIALS[1];

  const existingKelas = rawList.find(
    (item) =>
      item &&
      item.platform === 'Instagram' &&
      (item.id === 'soc-kelas' || item.kategori === 'Kelas TI 2026')
  );
  const existingKampus = rawList.find(
    (item) =>
      item &&
      item.platform === 'Instagram' &&
      (item.id === 'soc-kampus' || item.kategori === 'Kampus Politeknik Aceh')
  );

  const normalized = [
    existingKelas
      ? { ...kelasDefault, ...existingKelas, id: existingKelas.id || 'soc-kelas', platform: 'Instagram', kategori: 'Kelas TI 2026' }
      : { ...kelasDefault },
    existingKampus
      ? { ...kampusDefault, ...existingKampus, id: existingKampus.id || 'soc-kampus', platform: 'Instagram', kategori: 'Kampus Politeknik Aceh' }
      : { ...kampusDefault }
  ];

  if (
    rawList.length !== 2 ||
    !existingKelas ||
    !existingKampus ||
    rawList.some((item) => item.platform !== 'Instagram')
  ) {
    writeJsonCollection(SOCIALS_FILE, normalized);
  }
  return normalized;
}

function normalizeInstagramSocialPayload(body: Record<string, unknown>) {
  const rawCategory = String(body?.kategori ?? 'Kelas TI 2026').trim();
  const kategori = VALID_SOCIAL_CATEGORIES.has(rawCategory) ? rawCategory : 'Kelas TI 2026';
  const namaKanal = String(body?.namaKanal ?? '').trim();
  const rawHandle = String(body?.handle ?? '').trim().replace(/^@+/, '');
  const handle = rawHandle ? `@${rawHandle}` : '';
  const rawUrl = String(body?.url ?? '').trim();
  const deskripsi = String(body?.deskripsi ?? '').trim();

  if (namaKanal.length < 3 || namaKanal.length > 80) {
    return { ok: false as const, error: 'Nama akun Instagram harus antara 3–80 karakter.' };
  }
  if (rawHandle.length < 2 || rawHandle.length > 60) {
    return { ok: false as const, error: 'Username Instagram wajib diisi.' };
  }

  let safeUrl = '';
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false as const, error: 'Tautan harus menggunakan awalan https:// atau http://.' };
    }
    safeUrl = parsed.toString();
  } catch {
    return { ok: false as const, error: 'Format tautan URL Instagram tidak valid.' };
  }

  return {
    ok: true as const,
    data: {
      platform: 'Instagram',
      kategori,
      namaKanal,
      handle,
      url: safeUrl,
      deskripsi:
        deskripsi.slice(0, 180) ||
        (kategori === 'Kampus Politeknik Aceh'
          ? 'Akun Instagram resmi kampus Politeknik Aceh.'
          : 'Akun Instagram resmi Kelas TI 2026 Politeknik Aceh.')
    }
  };
}

app.get('/api/socials', (_req: Request, res: Response) => {
  const socials = readInstagramSocials();
  res.json({ socials });
});

app.post('/api/socials', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const parsed = normalizeInstagramSocialPayload((req.body || {}) as Record<string, unknown>);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const list = readInstagramSocials();
  const newSocial = {
    id: `soc-${Date.now()}`,
    ...parsed.data,
    isFeatured: parsed.data.kategori === 'Kelas TI 2026' && list.length === 0
  };
  list.push(newSocial);
  writeJsonCollection(SOCIALS_FILE, list);
  res.status(201).json({ social: newSocial });
});

app.put('/api/socials/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id ?? '');
  const list = readInstagramSocials();
  const index = list.findIndex((s) => s.id === targetId);
  if (index === -1) {
    res.status(404).json({ error: 'Akun Instagram tidak ditemukan.' });
    return;
  }

  const parsed = normalizeInstagramSocialPayload((req.body || {}) as Record<string, unknown>);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const updated = {
    ...list[index],
    ...parsed.data
  };
  list[index] = updated;
  writeJsonCollection(SOCIALS_FILE, list);
  res.json({ social: updated });
});

app.delete('/api/socials/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id ?? '');
  const list = readInstagramSocials();
  if (!list.some((s) => s.id === targetId)) {
    res.status(404).json({ error: 'Akun Instagram tidak ditemukan.' });
    return;
  }
  const next = list.filter((s) => s.id !== targetId);
  writeJsonCollection(SOCIALS_FILE, next);
  res.json({ ok: true });
});

async function startServer(): Promise<void> {
  if (!IS_PROD && fs.existsSync(path.resolve(__dirname, 'index.html'))) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kelas TI 2026 server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
