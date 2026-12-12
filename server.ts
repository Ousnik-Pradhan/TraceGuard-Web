import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
import {
  analyzeUploadedDocument,
  buildValidDocxFromText,
  buildValidPdfFromText,
  detectDocumentFormat,
  embedFingerprintIntoDocument,
  fnv1aHex,
} from './src/lib/fingerprint.ts';
import type {
  DocumentFormat,
  GeneratedDocument,
  LeakInvestigation,
  Organisation,
  Project,
  Recipient,
} from './src/types.ts';

interface StoredUser {
  id: string;
  orgId: string;
  fullName: string;
  role: 'Owner' | 'Administrator';
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
}

interface StoredSession {
  id: string;
  userId: string;
  orgId: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  userAgent: string;
  rememberMe: boolean;
}

interface DatabaseSchema {
  organisations: Organisation[];
  users: StoredUser[];
  sessions: StoredSession[];
  projects: Project[];
  investigations: LeakInvestigation[];
}

interface AuthContext {
  user: StoredUser;
  org: Organisation;
  session: StoredSession;
  authMode: 'bearer' | 'cookie';
}

interface AuthedRequest extends Request {
  auth?: AuthContext;
}

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.data');
const FILES_DIR = path.resolve(DATA_DIR, 'files');
const DB_PATH = path.resolve(DATA_DIR, 'traceguard-db.json');
const SESSION_COOKIE_NAME = 'tg_session';

// Session signing key read from process.env with a secure in-memory CSPRNG fallback
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

fs.mkdirSync(FILES_DIR, { recursive: true });

function loadDatabase(): DatabaseSchema {
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      return {
        organisations: Array.isArray(parsed.organisations) ? parsed.organisations : [],
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        investigations: Array.isArray(parsed.investigations) ? parsed.investigations : [],
      };
    } catch {
      // Fall through to clean store
    }
  }
  return {
    organisations: [],
    users: [],
    sessions: [],
    projects: [],
    investigations: [],
  };
}

let db: DatabaseSchema = loadDatabase();

function saveDatabase(): void {
  const tempPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tempPath, DB_PATH);
}

function safeFileKey(rawKey: string): string {
  const cleaned = rawKey.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned || cleaned.length > 80) {
    throw new Error('Invalid file identifier');
  }
  return cleaned;
}

function resolveBlobPath(blobKey: string): string {
  const key = safeFileKey(blobKey);
  const resolved = path.resolve(FILES_DIR, `${key}.bin`);
  if (!resolved.startsWith(FILES_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return resolved;
}

function writeBlob(blobKey: string, data: Buffer): void {
  const target = resolveBlobPath(blobKey);
  fs.writeFileSync(target, data);
}

function readBlob(blobKey: string): Buffer | null {
  const target = resolveBlobPath(blobKey);
  if (!fs.existsSync(target)) return null;
  return fs.readFileSync(target);
}

function deleteBlob(blobKey: string): void {
  try {
    const target = resolveBlobPath(blobKey);
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  } catch {
    // Ignore invalid or missing blob cleanup
  }
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signSessionToken(sessionId: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(sessionId).digest('hex');
  return `${sessionId}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [sessionId, sig] = parts;
  if (!sessionId || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(sessionId).digest('hex');
  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expected, 'hex');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return sessionId;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = decodeURIComponent(pair.slice(idx + 1).trim());
    if (key) result[key] = val;
  }
  return result;
}

function setSessionCookie(res: Response, token: string, maxAgeMs: number): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
    maxAge: maxAgeMs,
  });
}

function clearSessionCookie(res: Response): void {
  res.cookie(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
    maxAge: 0,
  });
}

function normalizeOrgName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function isStrongPassword(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (password.length > 128) return 'Password must be at most 128 characters.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include both letters and numbers.';
  }
  return null;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function createSessionForUser(user: StoredUser, rememberMe: boolean, userAgent: string): {
  session: StoredSession;
  token: string;
  maxAgeMs: number;
} {
  const now = Date.now();
  const maxAgeMs = rememberMe ? 14 * 86400_000 : 12 * 3600_000;
  const session: StoredSession = {
    id: `sess_${crypto.randomUUID()}`,
    userId: user.id,
    orgId: user.orgId,
    createdAt: new Date(now).toISOString(),
    lastActiveAt: new Date(now).toISOString(),
    expiresAt: new Date(now + maxAgeMs).toISOString(),
    userAgent: userAgent.slice(0, 180) || 'Web Client',
    rememberMe,
  };
  db.sessions.push(session);
  // Keep at most 20 most recent sessions per user
  const userSessions = db.sessions.filter((s) => s.userId === user.id);
  if (userSessions.length > 20) {
    const oldestId = userSessions[0]?.id;
    db.sessions = db.sessions.filter((s) => s.id !== oldestId);
  }
  saveDatabase();
  return { session, token: signSessionToken(session.id), maxAgeMs };
}

function authenticateRequest(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  let token: string | null = null;
  let authMode: 'bearer' | 'cookie' = 'bearer';

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
    authMode = 'bearer';
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      token = cookies[SESSION_COOKIE_NAME];
      authMode = 'cookie';
    }
  }

  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  // CSRF defense for cookie-authenticated mutating routes
  if (authMode === 'cookie' && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const requestedWith = req.headers['x-requested-with'];
    const originHeader = req.headers.origin;
    const expectedHost = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0]?.trim();
    let originMatches = false;
    if (originHeader && expectedHost) {
      try {
        originMatches = new URL(originHeader).host === expectedHost;
      } catch {
        originMatches = false;
      }
    }
    if (!originMatches && requestedWith !== 'XMLHttpRequest') {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
  }

  const sessionId = verifySessionToken(token);
  if (!sessionId) {
    res.status(401).json({ error: 'Invalid or expired session.' });
    return;
  }

  const session = db.sessions.find((s) => s.id === sessionId);
  if (!session || new Date(session.expiresAt).getTime() <= Date.now()) {
    if (session) {
      db.sessions = db.sessions.filter((s) => s.id !== sessionId);
      saveDatabase();
    }
    clearSessionCookie(res);
    res.status(401).json({ error: 'Session has expired. Please sign in again.' });
    return;
  }

  const user = db.users.find((u) => u.id === session.userId && u.orgId === session.orgId);
  const org = db.organisations.find((o) => o.id === session.orgId);
  if (!user || !org) {
    res.status(401).json({ error: 'Account not found.' });
    return;
  }

  session.lastActiveAt = new Date().toISOString();
  req.auth = { user, org, session, authMode };
  next();
}

function buildPublicProfile(user: StoredUser, org: Organisation) {
  return {
    id: user.id,
    orgId: org.id,
    orgName: org.name,
    fullName: user.fullName,
    role: user.role,
    createdAt: user.createdAt,
  };
}

function getOrgStats(orgId: string) {
  const orgProjects = db.projects.filter((p) => p.orgId === orgId);
  const orgInvestigations = db.investigations.filter((i) => i.orgId === orgId);
  return {
    totalProjects: orgProjects.length,
    totalRecipients: orgProjects.reduce((sum, p) => sum + p.recipients.length, 0),
    documentsGenerated: orgProjects.reduce((sum, p) => sum + p.generatedDocuments.length, 0),
    leakInvestigations: orgInvestigations.length,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));

  // --- AUTHENTICATION ROUTES ---

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const orgName = typeof req.body?.orgName === 'string' ? req.body.orgName.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (fullName.length < 2 || fullName.length > 80) {
      res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
      return;
    }
    if (orgName.length < 2 || orgName.length > 100) {
      res.status(400).json({ error: 'Organisation name must be between 2 and 100 characters.' });
      return;
    }
    const pwdIssue = isStrongPassword(password);
    if (pwdIssue) {
      res.status(400).json({ error: pwdIssue });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const normalized = normalizeOrgName(orgName);
    const existingOrg = db.organisations.find((o) => normalizeOrgName(o.name) === normalized);
    if (existingOrg) {
      res.status(409).json({
        error: 'An organisation with that name is already registered. Please sign in instead.',
      });
      return;
    }

    const now = new Date().toISOString();
    const org: Organisation = {
      id: `org_${crypto.randomUUID().slice(0, 10)}`,
      name: orgName,
      createdAt: now,
      emailVerificationEnabled: false,
    };

    const { salt, hash } = hashPassword(password);
    const user: StoredUser = {
      id: `usr_${crypto.randomUUID().slice(0, 10)}`,
      orgId: org.id,
      fullName,
      role: 'Owner',
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
    };

    db.organisations.push(org);
    db.users.push(user);

    const { token } = createSessionForUser(
      user,
      false,
      req.headers['user-agent'] || 'Web Client',
    );
    saveDatabase();

    res.status(201).json({
      token,
      user: buildPublicProfile(user, org),
      organisation: org,
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const orgName = typeof req.body?.orgName === 'string' ? req.body.orgName.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rememberMe = Boolean(req.body?.rememberMe);

    if (!orgName || !password) {
      res.status(400).json({ error: 'Organisation name and password are required.' });
      return;
    }

    const normalized = normalizeOrgName(orgName);
    const org = db.organisations.find((o) => normalizeOrgName(o.name) === normalized);
    if (!org) {
      res.status(401).json({ error: 'Invalid organisation name or password.' });
      return;
    }

    const user = db.users.find((u) => u.orgId === org.id);
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid organisation name or password.' });
      return;
    }

    const { token, maxAgeMs } = createSessionForUser(
      user,
      rememberMe,
      req.headers['user-agent'] || 'Web Client',
    );
    if (rememberMe) {
      setSessionCookie(res, token, maxAgeMs);
    }

    res.json({
      token,
      user: buildPublicProfile(user, org),
      organisation: org,
    });
  });

  app.get('/api/auth/session', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    // Issue a fresh bearer token bound to the current active session so React memory stays synced
    const token = signSessionToken(auth.session.id);
    res.json({
      token,
      user: buildPublicProfile(auth.user, auth.org),
      organisation: auth.org,
    });
  });

  app.post('/api/auth/logout', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    db.sessions = db.sessions.filter((s) => s.id !== auth.session.id);
    saveDatabase();
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/sessions', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const now = Date.now();
    const active = db.sessions
      .filter((s) => s.userId === auth.user.id && s.orgId === auth.org.id && new Date(s.expiresAt).getTime() > now)
      .map((s) => ({
        id: s.id,
        createdAt: s.createdAt,
        lastActiveAt: s.lastActiveAt,
        userAgent: s.userAgent,
        rememberMe: s.rememberMe,
        isCurrent: s.id === auth.session.id,
      }))
      .sort((a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime());

    res.json({ sessions: active });
  });

  app.delete('/api/auth/sessions/:sessionId', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const targetId = req.params.sessionId;
    if (targetId === auth.session.id) {
      res.status(400).json({ error: 'Use Logout to end your current session.' });
      return;
    }
    const before = db.sessions.length;
    db.sessions = db.sessions.filter(
      (s) => !(s.id === targetId && s.userId === auth.user.id && s.orgId === auth.org.id),
    );
    if (db.sessions.length !== before) {
      saveDatabase();
    }
    res.json({ ok: true });
  });

  // --- SETTINGS ROUTES ---

  app.patch('/api/settings/profile', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : auth.user.fullName;
    const orgName = typeof req.body?.orgName === 'string' ? req.body.orgName.trim() : auth.org.name;

    if (fullName.length < 2 || fullName.length > 80) {
      res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
      return;
    }
    if (orgName.length < 2 || orgName.length > 100) {
      res.status(400).json({ error: 'Organisation name must be between 2 and 100 characters.' });
      return;
    }

    const normalized = normalizeOrgName(orgName);
    const conflict = db.organisations.find(
      (o) => o.id !== auth.org.id && normalizeOrgName(o.name) === normalized,
    );
    if (conflict) {
      res.status(409).json({ error: 'Another organisation already uses this name.' });
      return;
    }

    auth.user.fullName = fullName;
    auth.org.name = orgName;
    saveDatabase();

    res.json({
      user: buildPublicProfile(auth.user, auth.org),
      organisation: auth.org,
    });
  });

  app.post('/api/settings/password', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (!verifyPassword(currentPassword, auth.user.passwordSalt, auth.user.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    const issue = isStrongPassword(newPassword);
    if (issue) {
      res.status(400).json({ error: issue });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'New passwords do not match.' });
      return;
    }

    const { salt, hash } = hashPassword(newPassword);
    auth.user.passwordSalt = salt;
    auth.user.passwordHash = hash;
    saveDatabase();

    res.json({ ok: true });
  });

  // --- DASHBOARD & PROJECTS ROUTES (ALL STRICTLY ISOLATED BY orgId) ---

  app.get('/api/dashboard', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const projects = db.projects
      .filter((p) => p.orgId === orgId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    res.json({
      stats: getOrgStats(orgId),
      recentProjects: projects.slice(0, 8),
    });
  });

  app.get('/api/projects', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const projects = db.projects
      .filter((p) => p.orgId === orgId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json({ projects });
  });

  app.post('/api/projects', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';

    if (name.length < 2 || name.length > 120) {
      res.status(400).json({ error: 'Project name must be between 2 and 120 characters.' });
      return;
    }

    const now = new Date().toISOString();
    const project: Project = {
      id: `proj_${crypto.randomUUID().slice(0, 8)}`,
      orgId,
      name,
      description: description.slice(0, 600),
      status: 'draft',
      createdAt: now,
      updatedAt: now,
      originalDocument: null,
      recipients: [],
      generatedDocuments: [],
    };

    db.projects.push(project);
    saveDatabase();
    res.status(201).json({ project });
  });

  app.get('/api/projects/:id', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const project = db.projects.find((p) => p.id === req.params.id && p.orgId === orgId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ project });
  });

  app.patch('/api/projects/:id', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const project = db.projects.find((p) => p.id === req.params.id && p.orgId === orgId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    if (typeof req.body?.name === 'string') {
      const name = req.body.name.trim();
      if (name.length < 2 || name.length > 120) {
        res.status(400).json({ error: 'Project name must be between 2 and 120 characters.' });
        return;
      }
      project.name = name;
    }
    if (typeof req.body?.description === 'string') {
      project.description = req.body.description.trim().slice(0, 600);
    }
    if (req.body?.status === 'active' || req.body?.status === 'draft' || req.body?.status === 'archived') {
      project.status = req.body.status;
    }
    if (Array.isArray(req.body?.recipients)) {
      const sanitized: Recipient[] = [];
      for (const r of req.body.recipients) {
        const rName = typeof r?.name === 'string' ? r.name.trim() : '';
        const rEmail = typeof r?.email === 'string' ? r.email.trim() : '';
        if (rName.length < 1 || !isValidEmail(rEmail)) {
          res.status(400).json({ error: `Invalid recipient entry: ${rName || rEmail || 'missing fields'}` });
          return;
        }
        const existing = project.recipients.find((er) => er.id === r.id);
        sanitized.push({
          id: existing?.id || `rec_${crypto.randomUUID().slice(0, 8)}`,
          name: rName.slice(0, 100),
          email: rEmail.slice(0, 160),
          phone: typeof r?.phone === 'string' && r.phone.trim() ? r.phone.trim().slice(0, 40) : undefined,
          whatsapp: typeof r?.whatsapp === 'string' && r.whatsapp.trim() ? r.whatsapp.trim().slice(0, 40) : undefined,
        });
      }
      project.recipients = sanitized;
      const validRecipientIds = new Set(sanitized.map((r) => r.id));
      project.generatedDocuments = project.generatedDocuments.filter((d) =>
        validRecipientIds.has(d.recipientId),
      );
    }

    project.updatedAt = new Date().toISOString();
    saveDatabase();
    res.json({ project });
  });

  app.delete('/api/projects/:id', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const idx = db.projects.findIndex((p) => p.id === req.params.id && p.orgId === orgId);
    if (idx === -1) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const [removed] = db.projects.splice(idx, 1);
    deleteBlob(`orig_${removed.id}`);
    for (const doc of removed.generatedDocuments) {
      deleteBlob(`doc_${doc.id}`);
    }
    saveDatabase();
    res.json({ ok: true });
  });

  app.post('/api/projects/:id/document', authenticateRequest, async (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const project = db.projects.find((p) => p.id === req.params.id && p.orgId === orgId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const useSample = Boolean(req.body?.useSample);
    let filename = '';
    let mimeType = '';
    let buffer: Buffer;
    let format: DocumentFormat | null = null;

    if (useSample) {
      const sampleFormat: DocumentFormat =
        req.body?.sampleFormat === 'docx' || req.body?.sampleFormat === 'txt' ? req.body.sampleFormat : 'pdf';
      format = sampleFormat;
      const cleanSlug = project.name.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 32) || 'Confidential_Brief';
      filename = `${cleanSlug}_Original.${sampleFormat}`;
      const body = [
        `CONFIDENTIAL DOCUMENT — ${project.name.toUpperCase()}`,
        project.description || 'Prepared strictly for authorized distribution recipients.',
        '',
        'Clause 1 — Non-Disclosure & Attribution',
        'This file contains recipient-bound TraceGuard cryptographic markers.',
        'Unauthorized redistribution or public disclosure is traceable to the issued copy.',
      ].join('\n');

      if (sampleFormat === 'txt') {
        mimeType = 'text/plain';
        buffer = Buffer.from(body, 'utf-8');
      } else if (sampleFormat === 'docx') {
        mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        buffer = Buffer.from(await buildValidDocxFromText(project.name, body, 'ORIGINAL-SOURCE'));
      } else {
        mimeType = 'application/pdf';
        buffer = Buffer.from(buildValidPdfFromText(project.name, body, 'ORIGINAL-SOURCE'));
      }
    } else {
      filename = typeof req.body?.filename === 'string' ? path.basename(req.body.filename.trim()) : '';
      mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
      const contentBase64 = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '';

      format = detectDocumentFormat(filename, mimeType);
      if (!filename || !format || !contentBase64) {
        res.status(400).json({ error: 'Please upload a valid PDF, DOCX, or TXT document.' });
        return;
      }

      buffer = Buffer.from(contentBase64, 'base64');
      if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
        res.status(400).json({ error: 'Document must be between 1 byte and 15 MB.' });
        return;
      }
    }

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const now = new Date().toISOString();
    writeBlob(`orig_${project.id}`, buffer);

    project.originalDocument = {
      filename,
      format,
      mimeType:
        mimeType ||
        (format === 'pdf'
          ? 'application/pdf'
          : format === 'docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : 'text/plain'),
      sizeBytes: buffer.length,
      uploadedAt: now,
      sha256,
    };
    project.updatedAt = now;
    saveDatabase();

    res.json({ project });
  });

  app.post('/api/projects/:id/generate', authenticateRequest, async (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const project = db.projects.find((p) => p.id === req.params.id && p.orgId === orgId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (!project.originalDocument) {
      res.status(400).json({ error: 'Upload an original document before generating fingerprinted copies.' });
      return;
    }
    if (project.recipients.length === 0) {
      res.status(400).json({ error: 'Add at least one recipient before generating documents.' });
      return;
    }

    const originalBuffer = readBlob(`orig_${project.id}`);
    if (!originalBuffer) {
      res.status(500).json({ error: 'Original document binary could not be located on server.' });
      return;
    }

    const format = project.originalDocument.format;
    const baseName = project.originalDocument.filename.replace(/\.(pdf|docx|txt)$/i, '');
    const generated: GeneratedDocument[] = [];
    const now = new Date().toISOString();

    for (const recipient of project.recipients) {
      const existing = project.generatedDocuments.find((d) => d.recipientId === recipient.id);
      const fingerprintId =
        existing?.fingerprintId ||
        (() => {
          const raw = crypto
            .createHash('sha256')
            .update(`${project.id}:${recipient.id}:${crypto.randomUUID()}`)
            .digest('hex')
            .toUpperCase();
          return `TG-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
        })();

      const checksum = fnv1aHex(`${fingerprintId}:${format}:${orgId}`);
      const fingerprintedBytes = await embedFingerprintIntoDocument(
        originalBuffer,
        format,
        fingerprintId,
        checksum,
        project.name,
      );

      const docId = existing?.id || `doc_${crypto.randomUUID().slice(0, 8)}`;
      const safeSlug = recipient.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'recipient';
      const docFilename = `${baseName}_${safeSlug}.${format}`;

      writeBlob(`doc_${docId}`, Buffer.from(fingerprintedBytes));

      generated.push({
        id: docId,
        projectId: project.id,
        recipientId: recipient.id,
        recipientName: recipient.name,
        recipientEmail: recipient.email,
        fingerprintId,
        checksum,
        filename: docFilename,
        format,
        sizeBytes: fingerprintedBytes.length,
        generatedAt: now,
      });
    }

    project.generatedDocuments = generated;
    if (project.status === 'draft') {
      project.status = 'active';
    }
    project.updatedAt = now;
    saveDatabase();

    res.json({ project });
  });

  app.get('/api/projects/:id/download-original', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const project = db.projects.find((p) => p.id === req.params.id && p.orgId === orgId);
    if (!project || !project.originalDocument) {
      res.status(404).json({ error: 'Original document not found.' });
      return;
    }
    const blob = readBlob(`orig_${project.id}`);
    if (!blob) {
      res.status(404).json({ error: 'Document file missing.' });
      return;
    }
    res.setHeader('Content-Type', project.originalDocument.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${project.originalDocument.filename}"`);
    res.send(blob);
  });

  app.get(
    '/api/projects/:id/documents/:docId/download',
    authenticateRequest,
    (req: AuthedRequest, res: Response) => {
      const orgId = req.auth!.org.id;
      const project = db.projects.find((p) => p.id === req.params.id && p.orgId === orgId);
      if (!project) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const doc = project.generatedDocuments.find((d) => d.id === req.params.docId);
      if (!doc) {
        res.status(404).json({ error: 'Generated document not found.' });
        return;
      }
      const blob = readBlob(`doc_${doc.id}`);
      if (!blob) {
        res.status(404).json({ error: 'Document file missing.' });
        return;
      }

      const contentType =
        doc.format === 'pdf'
          ? 'application/pdf'
          : doc.format === 'docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : 'text/plain; charset=utf-8';

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${doc.filename}"`);
      res.send(blob);
    },
  );

  app.get('/api/projects/:id/download-zip', authenticateRequest, async (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const project = db.projects.find((p) => p.id === req.params.id && p.orgId === orgId);
    if (!project || project.generatedDocuments.length === 0) {
      res.status(404).json({ error: 'No generated documents available for this project.' });
      return;
    }

    const zip = new JSZip();
    const manifestRows = ['Recipient Name,Recipient Email,Fingerprint ID,Filename,Generated At'];

    for (const doc of project.generatedDocuments) {
      const blob = readBlob(`doc_${doc.id}`);
      if (blob) {
        zip.file(doc.filename, blob);
        manifestRows.push(
          `"${doc.recipientName.replace(/"/g, '""')}","${doc.recipientEmail}","${doc.fingerprintId}","${doc.filename}","${doc.generatedAt}"`,
        );
      }
    }
    zip.file('traceguard_manifest.csv', manifestRows.join('\n'));

    const archive = await zip.generateAsync({ type: 'nodebuffer' });
    const safeProjectSlug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'project';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${safeProjectSlug}_fingerprinted_bundle.zip"`);
    res.send(archive);
  });

  // --- LEAK INVESTIGATION ROUTES ---

  app.get('/api/investigations', authenticateRequest, (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const items = db.investigations
      .filter((i) => i.orgId === orgId)
      .sort((a, b) => new Date(b.investigatedAt).getTime() - new Date(a.investigatedAt).getTime());
    res.json({ investigations: items });
  });

  app.post('/api/investigations/analyze', authenticateRequest, async (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const filename = typeof req.body?.filename === 'string' ? path.basename(req.body.filename.trim()) : '';
    const contentBase64 = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '';
    const textExcerpt = typeof req.body?.textExcerpt === 'string' ? req.body.textExcerpt : '';

    let bytes: Uint8Array;
    let format: DocumentFormat | 'text_excerpt';
    let effectiveFilename = filename || 'pasted_excerpt.txt';

    if (textExcerpt.trim().length > 0 && !contentBase64) {
      bytes = new TextEncoder().encode(textExcerpt);
      format = 'text_excerpt';
      effectiveFilename = filename || 'pasted_text_excerpt.txt';
    } else if (contentBase64) {
      const detected = detectDocumentFormat(effectiveFilename, req.body?.mimeType);
      if (!detected) {
        res.status(400).json({ error: 'Only PDF, DOCX, and TXT files are supported for investigation.' });
        return;
      }
      bytes = Buffer.from(contentBase64, 'base64');
      format = detected;
    } else {
      res.status(400).json({ error: 'Upload a file or paste a text excerpt to investigate.' });
      return;
    }

    if (bytes.length === 0 || bytes.length > 15 * 1024 * 1024) {
      res.status(400).json({ error: 'Uploaded content must be between 1 byte and 15 MB.' });
      return;
    }

    const orgProjects = db.projects.filter((p) => p.orgId === orgId);
    const analysis = await analyzeUploadedDocument(bytes, effectiveFilename, format, orgProjects);

    const record: LeakInvestigation = {
      id: `inv_${crypto.randomUUID().slice(0, 8)}`,
      orgId,
      ...analysis,
      investigatedAt: new Date().toISOString(),
    };

    db.investigations.unshift(record);
    saveDatabase();
    res.status(201).json({ investigation: record });
  });

  app.post('/api/investigations/sample-test', authenticateRequest, async (req: AuthedRequest, res: Response) => {
    const orgId = req.auth!.org.id;
    const mode = req.body?.mode === 'uncertain' || req.body?.mode === 'inconclusive' ? req.body.mode : 'confirmed';
    const orgProjects = db.projects.filter((p) => p.orgId === orgId && p.generatedDocuments.length > 0);

    let bytes: Uint8Array;
    let filename: string;
    let format: DocumentFormat | 'text_excerpt';

    if (mode === 'confirmed' && orgProjects.length > 0) {
      const targetDoc = orgProjects[0].generatedDocuments[0];
      const blob = readBlob(`doc_${targetDoc.id}`);
      if (blob) {
        bytes = blob;
        filename = `suspected_leak_${targetDoc.filename}`;
        format = targetDoc.format;
      } else {
        bytes = new TextEncoder().encode('Sample leak document unavailable.');
        filename = 'sample_copy.txt';
        format = 'txt';
      }
    } else if (mode === 'uncertain' && orgProjects.length > 0) {
      const targetDoc = orgProjects[0].generatedDocuments[0];
      // Simulate a re-exported text excerpt containing a truncated identifier without valid checksum
      const excerpt = `Confidential Excerpt\nReference Fragment: ${targetDoc.fingerprintId}\n[Checksum stripped during screenshot OCR / re-export]`;
      bytes = new TextEncoder().encode(excerpt);
      filename = 'reexported_excerpt_capture.txt';
      format = 'text_excerpt';
    } else {
      bytes = new TextEncoder().encode(
        'Public Press Release Draft — No confidential watermarking or TraceGuard signature present.',
      );
      filename = 'unwatermarked_external_copy.txt';
      format = 'txt';
    }

    const analysis = await analyzeUploadedDocument(bytes, filename, format, orgProjects);
    const record: LeakInvestigation = {
      id: `inv_${crypto.randomUUID().slice(0, 8)}`,
      orgId,
      ...analysis,
      investigatedAt: new Date().toISOString(),
    };

    db.investigations.unshift(record);
    saveDatabase();
    res.status(201).json({ investigation: record });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const httpServer = http.createServer(app);

  // --- VITE / STATIC FRONTEND SERVING ---

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TraceGuard server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TraceGuard server:', err);
  process.exit(1);
});
