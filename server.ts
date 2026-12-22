import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import ExcelJS from 'exceljs';
import nodemailer from 'nodemailer';
import {
  EVENT_DEFAULTS,
  OrganizerRegistrationRecord,
  PublicPassRecord,
  SPREADSHEET_HEADERS,
  StoredRegistrationRecord,
  buildOrganizerNotificationEmailContent,
  buildParentPassEmailContent,
  estimateDataUrlBytes,
  extractSpreadsheetId,
  formatRegistrationDate,
  generatePassId,
  normalizePhoneNumber,
  parseImageDataUrl,
  registrationToSpreadsheetRow,
  validateRegistrationInput,
} from './src/shared/registration';

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const PHOTOS_DIR = path.resolve(DATA_DIR, 'photos');
const REGISTRATIONS_FILE = path.resolve(DATA_DIR, 'registrations.json');
const SETTINGS_FILE = path.resolve(DATA_DIR, 'settings.json');
const EXCEL_FILE = path.resolve(DATA_DIR, 'registrations.xlsx');

const SESSION_SECRET = process.env.PASS_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');
const ORGANIZER_EMAIL = (
  process.env.ORGANIZER_EMAIL || EVENT_DEFAULTS.defaultOrganizerEmail
)
  .trim()
  .toLowerCase();

interface StoredSettings {
  sheetId: string | null;
  sheetUrl: string | null;
  sheetTitle: string | null;
  eventDateLabel: string;
  venueLabel: string;
  reportingTimeLabel: string;
  customLogoFileName: string | null;
  sequenceCounter: number;
}

const DEFAULT_SETTINGS: StoredSettings = {
  sheetId: null,
  sheetUrl: null,
  sheetTitle: null,
  eventDateLabel: EVENT_DEFAULTS.eventDateLabel,
  venueLabel: EVENT_DEFAULTS.venueLabel,
  reportingTimeLabel: EVENT_DEFAULTS.reportingTimeLabel,
  customLogoFileName: null,
  sequenceCounter: 0,
};

function ensureStorageDirs(): void {
  fs.mkdirSync(PHOTOS_DIR, { recursive: true });
}

function safeResolve(baseDir: string, fileName: string): string {
  const cleaned = path.basename(fileName);
  const resolved = path.resolve(baseDir, cleaned);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, value: unknown): void {
  ensureStorageDirs();
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(value, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function loadRegistrations(): StoredRegistrationRecord[] {
  return readJsonFile<StoredRegistrationRecord[]>(REGISTRATIONS_FILE, []);
}

function saveRegistrations(records: StoredRegistrationRecord[]): void {
  writeJsonAtomic(REGISTRATIONS_FILE, records);
}

function loadSettings(): StoredSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...readJsonFile<Partial<StoredSettings>>(SETTINGS_FILE, {}),
  };
}

function saveSettings(settings: StoredSettings): void {
  writeJsonAtomic(SETTINGS_FILE, settings);
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signEphemeralPassToken(passId: string, ttlSeconds = 60 * 60 * 24 * 14): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${passId}.${exp}`;
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return `v1.${exp}.${sig}`;
}

function verifyPassAccessToken(record: StoredRegistrationRecord, token: string | null): boolean {
  if (!token) return false;
  const trimmed = token.trim();
  if (!trimmed) return false;

  if (trimmed.startsWith('v1.')) {
    const parts = trimmed.split('.');
    if (parts.length !== 3) return false;
    const exp = Number(parts[1]);
    const sig = parts[2];
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
    const expected = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(`${record.passId}.${exp}`)
      .digest('hex');
    return constantTimeEqual(sig, expected);
  }

  return constantTimeEqual(sha256Hex(trimmed), record.passTokenHash);
}

function toPublicPass(
  record: StoredRegistrationRecord,
  accessToken: string,
): PublicPassRecord {
  return {
    passId: record.passId,
    parentName: record.parentName,
    studentName: record.studentName,
    phoneNumber: record.phoneNumber,
    address: record.address,
    email: record.email,
    dishNote: record.dishNote,
    photoUrl: `/api/passes/${encodeURIComponent(record.passId)}/photo?token=${encodeURIComponent(accessToken)}`,
    registeredAt: record.registeredAt,
    checkedIn: record.checkedIn,
    checkedInAt: record.checkedInAt,
    parentEmailSent: record.parentEmailSent,
  };
}

function toOrganizerRecord(record: StoredRegistrationRecord): OrganizerRegistrationRecord {
  const { passTokenHash: _hash, photoFileName: _file, ...rest } = record;
  return {
    ...rest,
    photoUrl: `/api/admin/registrations/${encodeURIComponent(record.passId)}/photo`,
  };
}

async function rebuildExcelWorkbook(records: StoredRegistrationRecord[]): Promise<void> {
  ensureStorageDirs();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = EVENT_DEFAULTS.hostelName;
  workbook.created = new Date();
  workbook.modified = new Date();

  const sheet = workbook.addWorksheet('Registrations', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  // Title banner
  sheet.mergeCells('A1:J1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'Sri Satya Sai Anandam Hostel — Parents Food Competition Registrations';
  titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFF8EC' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF7A1F2B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(1).height = 32;

  // Metadata row
  sheet.mergeCells('A2:J2');
  const metaCell = sheet.getCell('A2');
  metaCell.value = `Total Entries: ${records.length}   |   Updated: ${formatRegistrationDate(new Date().toISOString())}`;
  metaCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF665345' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F0E3' } };
  metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(2).height = 22;

  // Header row
  const headerRow = sheet.getRow(3);
  SPREADSHEET_HEADERS.forEach((label, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = label;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF241911' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEDCB9' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFC6963D' } },
      bottom: { style: 'medium', color: { argb: 'FF7A1F2B' } },
      left: { style: 'thin', color: { argb: 'FFE6DAC4' } },
      right: { style: 'thin', color: { argb: 'FFE6DAC4' } },
    };
  });
  headerRow.height = 26;

  // Data rows
  records.forEach((rec, index) => {
    const values = registrationToSpreadsheetRow(toOrganizerRecord(rec));
    const row = sheet.addRow(values);
    row.height = 22;
    const isEven = index % 2 === 1;
    row.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 10.5, color: { argb: 'FF241911' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      if (isEven) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFCF7' } };
      }
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE6DAC4' } },
      };
    });
  });

  const colWidths = [18, 24, 24, 18, 28, 36, 22, 22, 18, 18];
  colWidths.forEach((width, idx) => {
    sheet.getColumn(idx + 1).width = width;
  });

  sheet.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: Math.max(3, records.length + 3), column: 10 },
  };

  const tmpExcel = `${EXCEL_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await workbook.xlsx.writeFile(tmpExcel);
  fs.renameSync(tmpExcel, EXCEL_FILE);
}

function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim(),
  );
}

async function sendSmtpEmailsIfConfigured(
  record: StoredRegistrationRecord,
  passToken: string,
  totalCount: number,
  originUrl: string,
): Promise<{ parentSent: boolean; organizerNotified: boolean }> {
  if (!isSmtpConfigured()) {
    return { parentSent: false, organizerNotified: false };
  }

  try {
    const port = Number(process.env.SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST!.trim(),
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER!.trim(),
        pass: process.env.SMTP_PASS!.trim(),
      },
    });

    const fromAddress = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER!.trim();
    const passLink = `${originUrl}/?view=pass&passId=${encodeURIComponent(record.passId)}&token=${encodeURIComponent(passToken)}`;
    const orgRecord = toOrganizerRecord(record);

    let parentSent = false;
    let organizerNotified = false;

    try {
      const parentEmail = buildParentPassEmailContent(orgRecord, passLink);
      await transporter.sendMail({
        from: fromAddress,
        to: record.email,
        subject: parentEmail.subject,
        text: parentEmail.textBody,
        html: parentEmail.htmlBody,
      });
      parentSent = true;
    } catch (err) {
      console.error('SMTP parent email error:', err);
    }

    try {
      const notifyEmail = buildOrganizerNotificationEmailContent(orgRecord, totalCount);
      await transporter.sendMail({
        from: fromAddress,
        to: ORGANIZER_EMAIL,
        subject: notifyEmail.subject,
        text: notifyEmail.textBody,
        html: notifyEmail.htmlBody,
      });
      organizerNotified = true;
    } catch (err) {
      console.error('SMTP organizer notification error:', err);
    }

    return { parentSent, organizerNotified };
  } catch (err) {
    console.error('SMTP setup error:', err);
    return { parentSent: false, organizerNotified: false };
  }
}

// Simple in-memory Google access token verification cache (60s TTL)
const tokenCache = new Map<string, { email: string; expiresAt: number }>();

interface AuthedRequest extends Request {
  organizerEmail?: string;
}

async function verifyGoogleBearerToken(token: string): Promise<string | null> {
  const hash = sha256Hex(token);
  const cached = tokenCache.get(hash);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.email;
  }

  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { email?: string; email_verified?: boolean };
    if (!data.email || data.email_verified === false) return null;
    const normalized = data.email.trim().toLowerCase();
    tokenCache.set(hash, { email: normalized, expiresAt: Date.now() + 60_000 });
    return normalized;
  } catch {
    return null;
  }
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

async function requireOrganizerAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Organizer Google sign-in required.' });
    return;
  }
  const email = await verifyGoogleBearerToken(token);
  if (!email) {
    res.status(401).json({ error: 'Your Google session expired. Please sign in again.' });
    return;
  }
  if (email !== ORGANIZER_EMAIL) {
    res.status(403).json({
      error: `Signed in as ${email}. Only the configured organizer account (${ORGANIZER_EMAIL}) can view all registrations.`,
    });
    return;
  }
  req.organizerEmail = email;
  next();
}

// Gentle lookup rate limit (max 25 lookup tries per IP per 10 minutes)
const lookupAttempts = new Map<string, number[]>();
function checkLookupRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const existing = (lookupAttempts.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (existing.length >= 25) return false;
  existing.push(now);
  lookupAttempts.set(ip, existing);
  return true;
}

function getRequestOrigin(req: Request): string {
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && /^https?:\/\//i.test(appUrl) && !appUrl.includes('MY_APP_URL')) {
    return appUrl.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function getLogoUrl(settings: StoredSettings): string {
  if (settings.customLogoFileName) {
    return `/api/logo?v=${encodeURIComponent(settings.customLogoFileName)}`;
  }
  return EVENT_DEFAULTS.defaultLogoPath;
}

async function createApp() {
  ensureStorageDirs();
  const existingRecords = loadRegistrations();
  if (!fs.existsSync(EXCEL_FILE)) {
    await rebuildExcelWorkbook(existingRecords);
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public non-PII event metadata only
  app.get('/api/meta', (_req, res) => {
    const settings = loadSettings();
    const records = loadRegistrations();
    res.json({
      hostelName: EVENT_DEFAULTS.hostelName,
      schoolName: EVENT_DEFAULTS.schoolName,
      eventTitle: EVENT_DEFAULTS.eventTitle,
      passBannerTitle: EVENT_DEFAULTS.passBannerTitle,
      organizerEmail: ORGANIZER_EMAIL,
      eventDateLabel: settings.eventDateLabel,
      venueLabel: settings.venueLabel,
      reportingTimeLabel: settings.reportingTimeLabel,
      sheetId: null, // Never expose organizer sheet ID publicly
      sheetUrl: null,
      sheetTitle: null,
      logoUrl: getLogoUrl(settings),
      smtpConfigured: isSmtpConfigured(),
      totalRegistered: records.length,
    });
  });

  app.get('/api/logo', (_req, res) => {
    const settings = loadSettings();
    if (settings.customLogoFileName) {
      try {
        const logoPath = safeResolve(DATA_DIR, settings.customLogoFileName);
        if (fs.existsSync(logoPath)) {
          res.sendFile(logoPath);
          return;
        }
      } catch {
        // Fallback below
      }
    }
    res.redirect(EVENT_DEFAULTS.defaultLogoPath);
  });

  // Frictionless parent registration — no login required
  app.post('/api/register', async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const input = {
        parentName: String(body.parentName ?? ''),
        studentName: String(body.studentName ?? ''),
        phoneNumber: String(body.phoneNumber ?? ''),
        address: String(body.address ?? ''),
        email: String(body.email ?? ''),
        photoDataUrl: String(body.photoDataUrl ?? ''),
        dishNote: body.dishNote ? String(body.dishNote) : '',
      };

      const validation = validateRegistrationInput(input);
      if (!validation.ok) {
        res.status(400).json({ error: 'Please fix the highlighted fields.', errors: validation.errors });
        return;
      }

      const parsedPhoto = parseImageDataUrl(input.photoDataUrl);
      if (!parsedPhoto) {
        res.status(400).json({ error: 'Invalid photo format.', errors: { photoDataUrl: 'Please upload a JPG, PNG, or WebP image.' } });
        return;
      }

      const records = loadRegistrations();
      const normalizedPhone = normalizePhoneNumber(input.phoneNumber);
      const cleanStudent = input.studentName.trim().toLowerCase();

      const duplicate = records.find(
        (r) =>
          normalizePhoneNumber(r.phoneNumber) === normalizedPhone &&
          r.studentName.trim().toLowerCase() === cleanStudent,
      );
      if (duplicate) {
        res.status(409).json({
          error: `A registration for ${input.studentName.trim()} with this phone number already exists. Use "My Pass" with Pass ID ${duplicate.passId} and your phone number to view or download it.`,
        });
        return;
      }

      const settings = loadSettings();
      const nextSeq = Math.max(settings.sequenceCounter, records.length) + 1;
      const passId = generatePassId(nextSeq, new Date().getFullYear());
      const passToken = crypto.randomBytes(32).toString('hex');
      const photoFileName = `${passId}.${parsedPhoto.ext}`;
      const photoPath = safeResolve(PHOTOS_DIR, photoFileName);

      fs.writeFileSync(photoPath, Buffer.from(parsedPhoto.base64, 'base64'));

      const nowIso = new Date().toISOString();
      const newRecord: StoredRegistrationRecord = {
        passId,
        parentName: input.parentName.trim(),
        studentName: input.studentName.trim(),
        phoneNumber: normalizedPhone,
        address: input.address.trim(),
        email: input.email.trim().toLowerCase(),
        dishNote: input.dishNote.trim(),
        photoUrl: `/api/passes/${encodeURIComponent(passId)}/photo`,
        photoFileName,
        passTokenHash: sha256Hex(passToken),
        registeredAt: nowIso,
        checkedIn: false,
        checkedInAt: null,
        sheetSynced: false,
        sheetSyncedAt: null,
        organizerNotified: false,
        organizerNotifiedAt: null,
        parentEmailSent: false,
        parentEmailSentAt: null,
      };

      records.unshift(newRecord);
      settings.sequenceCounter = nextSeq;
      saveRegistrations(records);
      saveSettings(settings);
      await rebuildExcelWorkbook(records);

      // Optional automatic real-time email dispatch when SMTP secrets are set
      const emailResult = await sendSmtpEmailsIfConfigured(
        newRecord,
        passToken,
        records.length,
        getRequestOrigin(req),
      );
      if (emailResult.parentSent || emailResult.organizerNotified) {
        if (emailResult.parentSent) {
          newRecord.parentEmailSent = true;
          newRecord.parentEmailSentAt = new Date().toISOString();
        }
        if (emailResult.organizerNotified) {
          newRecord.organizerNotified = true;
          newRecord.organizerNotifiedAt = new Date().toISOString();
        }
        saveRegistrations(records);
        await rebuildExcelWorkbook(records);
      }

      res.status(201).json({
        pass: toPublicPass(newRecord, passToken),
        passToken,
        smtpSent: emailResult.parentSent,
      });
    } catch (err) {
      console.error('Registration error:', err);
      res.status(500).json({ error: 'Unable to save registration right now. Please try again.' });
    }
  });

  // Private single-pass lookup requiring exact Pass ID + registered Phone Number
  app.post('/api/passes/lookup', (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkLookupRateLimit(ip)) {
      res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
      return;
    }

    const passIdInput = String(req.body?.passId ?? '').trim().toUpperCase();
    const phoneInput = normalizePhoneNumber(String(req.body?.phoneNumber ?? ''));

    if (!passIdInput || phoneInput.length < 10) {
      res.status(400).json({ error: 'Please enter both your Pass ID and registered 10-digit phone number.' });
      return;
    }

    const records = loadRegistrations();
    const found = records.find((r) => r.passId.toUpperCase() === passIdInput);
    if (!found || !constantTimeEqual(normalizePhoneNumber(found.phoneNumber), phoneInput)) {
      res.status(404).json({ error: 'No matching pass found. Please check your Pass ID and registered phone number.' });
      return;
    }

    const ephemeralToken = signEphemeralPassToken(found.passId);
    res.json({
      pass: toPublicPass(found, ephemeralToken),
      passToken: ephemeralToken,
    });
  });

  // Private single-pass read (requires valid pass token)
  app.get('/api/passes/:passId', (req: Request, res: Response) => {
    const passId = String(req.params.passId ?? '').trim().toUpperCase();
    const token =
      (req.headers['x-pass-token'] as string | undefined) ||
      (req.query.token as string | undefined) ||
      null;

    const records = loadRegistrations();
    const found = records.find((r) => r.passId.toUpperCase() === passId);
    if (!found || !verifyPassAccessToken(found, token)) {
      res.status(403).json({ error: 'Access denied. Valid private pass link required.' });
      return;
    }

    res.json({ pass: toPublicPass(found, token!) });
  });

  // Private parent pass photo stream
  app.get('/api/passes/:passId/photo', (req: Request, res: Response) => {
    const passId = String(req.params.passId ?? '').trim().toUpperCase();
    const token =
      (req.headers['x-pass-token'] as string | undefined) ||
      (req.query.token as string | undefined) ||
      null;

    const records = loadRegistrations();
    const found = records.find((r) => r.passId.toUpperCase() === passId);
    if (!found || !verifyPassAccessToken(found, token)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    try {
      const photoPath = safeResolve(PHOTOS_DIR, found.photoFileName);
      if (!fs.existsSync(photoPath)) {
        res.status(404).json({ error: 'Photo not found.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.sendFile(photoPath);
    } catch {
      res.status(400).json({ error: 'Invalid photo path.' });
    }
  });

  // -------- Organizer Admin Routes (Google Bearer Token verified) --------

  app.get('/api/admin/registrations', requireOrganizerAuth, (req: AuthedRequest, res: Response) => {
    const records = loadRegistrations();
    const settings = loadSettings();
    res.json({
      organizerEmail: req.organizerEmail,
      registrations: records.map(toOrganizerRecord),
      settings: {
        sheetId: settings.sheetId,
        sheetUrl: settings.sheetUrl,
        sheetTitle: settings.sheetTitle,
        eventDateLabel: settings.eventDateLabel,
        venueLabel: settings.venueLabel,
        reportingTimeLabel: settings.reportingTimeLabel,
        logoUrl: getLogoUrl(settings),
        smtpConfigured: isSmtpConfigured(),
      },
    });
  });

  app.get('/api/admin/registrations/:passId/photo', requireOrganizerAuth, (req: Request, res: Response) => {
    const passId = String(req.params.passId ?? '').trim().toUpperCase();
    const records = loadRegistrations();
    const found = records.find((r) => r.passId.toUpperCase() === passId);
    if (!found) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }
    try {
      const photoPath = safeResolve(PHOTOS_DIR, found.photoFileName);
      if (!fs.existsSync(photoPath)) {
        res.status(404).json({ error: 'Photo not found.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.sendFile(photoPath);
    } catch {
      res.status(400).json({ error: 'Invalid photo path.' });
    }
  });

  app.get('/api/admin/pass-link/:passId', requireOrganizerAuth, (req: Request, res: Response) => {
    const passId = String(req.params.passId ?? '').trim().toUpperCase();
    const records = loadRegistrations();
    const found = records.find((r) => r.passId.toUpperCase() === passId);
    if (!found) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }
    const token = signEphemeralPassToken(found.passId, 60 * 60 * 24 * 60);
    const link = `${getRequestOrigin(req)}/?view=pass&passId=${encodeURIComponent(found.passId)}&token=${encodeURIComponent(token)}`;
    res.json({ passLink: link });
  });

  app.get('/api/admin/excel', requireOrganizerAuth, async (_req: Request, res: Response) => {
    try {
      const records = loadRegistrations();
      await rebuildExcelWorkbook(records);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="Sri-Satya-Sai-Anandam-Food-Competition-Registrations.xlsx"',
      );
      res.sendFile(EXCEL_FILE);
    } catch (err) {
      console.error('Excel export error:', err);
      res.status(500).json({ error: 'Could not generate Excel file.' });
    }
  });

  app.patch('/api/admin/registrations/:passId/checkin', requireOrganizerAuth, async (req: Request, res: Response) => {
    const passId = String(req.params.passId ?? '').trim().toUpperCase();
    const checkedIn = Boolean(req.body?.checkedIn);
    const records = loadRegistrations();
    const target = records.find((r) => r.passId.toUpperCase() === passId);
    if (!target) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }
    target.checkedIn = checkedIn;
    target.checkedInAt = checkedIn ? new Date().toISOString() : null;
    saveRegistrations(records);
    await rebuildExcelWorkbook(records);
    res.json({ registration: toOrganizerRecord(target) });
  });

  app.post('/api/admin/registrations/mark-status', requireOrganizerAuth, async (req: Request, res: Response) => {
    const passIds = Array.isArray(req.body?.passIds) ? (req.body.passIds as string[]) : [];
    const field = String(req.body?.field ?? '');
    if (!['sheetSynced', 'parentEmailSent', 'organizerNotified'].includes(field)) {
      res.status(400).json({ error: 'Invalid status field.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const records = loadRegistrations();
    const idSet = new Set(passIds.map((id) => String(id).trim().toUpperCase()));
    let updated = 0;

    for (const rec of records) {
      if (idSet.has(rec.passId.toUpperCase())) {
        if (field === 'sheetSynced') {
          rec.sheetSynced = true;
          rec.sheetSyncedAt = nowIso;
        } else if (field === 'parentEmailSent') {
          rec.parentEmailSent = true;
          rec.parentEmailSentAt = nowIso;
        } else if (field === 'organizerNotified') {
          rec.organizerNotified = true;
          rec.organizerNotifiedAt = nowIso;
        }
        updated += 1;
      }
    }

    saveRegistrations(records);
    await rebuildExcelWorkbook(records);
    res.json({ updated, registrations: records.map(toOrganizerRecord) });
  });

  app.post('/api/admin/settings', requireOrganizerAuth, (req: Request, res: Response) => {
    const current = loadSettings();
    if (typeof req.body?.sheetIdInput === 'string') {
      const trimmed = req.body.sheetIdInput.trim();
      if (!trimmed) {
        current.sheetId = null;
        current.sheetUrl = null;
        current.sheetTitle = null;
      } else {
        const extracted = extractSpreadsheetId(trimmed);
        if (!extracted) {
          res.status(400).json({ error: 'Please paste a valid Google Sheet URL or spreadsheet ID.' });
          return;
        }
        current.sheetId = extracted;
        current.sheetUrl = `https://docs.google.com/spreadsheets/d/${extracted}/edit`;
        if (typeof req.body?.sheetTitle === 'string' && req.body.sheetTitle.trim()) {
          current.sheetTitle = req.body.sheetTitle.trim().slice(0, 120);
        }
      }
    }
    if (typeof req.body?.eventDateLabel === 'string' && req.body.eventDateLabel.trim()) {
      current.eventDateLabel = req.body.eventDateLabel.trim().slice(0, 80);
    }
    if (typeof req.body?.venueLabel === 'string' && req.body.venueLabel.trim()) {
      current.venueLabel = req.body.venueLabel.trim().slice(0, 100);
    }
    if (typeof req.body?.reportingTimeLabel === 'string' && req.body.reportingTimeLabel.trim()) {
      current.reportingTimeLabel = req.body.reportingTimeLabel.trim().slice(0, 80);
    }
    saveSettings(current);
    res.json({
      settings: {
        ...current,
        logoUrl: getLogoUrl(current),
        smtpConfigured: isSmtpConfigured(),
      },
    });
  });

  app.post('/api/admin/logo', requireOrganizerAuth, (req: Request, res: Response) => {
    const dataUrl = String(req.body?.logoDataUrl ?? '');
    if (!dataUrl) {
      const settings = loadSettings();
      settings.customLogoFileName = null;
      saveSettings(settings);
      res.json({ logoUrl: getLogoUrl(settings) });
      return;
    }
    const parsed = parseImageDataUrl(dataUrl);
    if (!parsed || estimateDataUrlBytes(dataUrl) > 1024 * 1024) {
      res.status(400).json({ error: 'School logo must be a JPG, PNG, or WebP image under 1 MB.' });
      return;
    }
    const fileName = `custom-logo-${Date.now()}.${parsed.ext}`;
    const dest = safeResolve(DATA_DIR, fileName);
    fs.writeFileSync(dest, Buffer.from(parsed.base64, 'base64'));
    const settings = loadSettings();
    settings.customLogoFileName = fileName;
    saveSettings(settings);
    res.json({ logoUrl: getLogoUrl(settings) });
  });

  app.delete('/api/admin/registrations/:passId', requireOrganizerAuth, async (req: Request, res: Response) => {
    const passId = String(req.params.passId ?? '').trim().toUpperCase();
    const records = loadRegistrations();
    const idx = records.findIndex((r) => r.passId.toUpperCase() === passId);
    if (idx === -1) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }
    const [removed] = records.splice(idx, 1);
    try {
      const photoPath = safeResolve(PHOTOS_DIR, removed.photoFileName);
      if (fs.existsSync(photoPath)) fs.unlinkSync(photoPath);
    } catch {
      // Ignore cleanup errors
    }
    saveRegistrations(records);
    await rebuildExcelWorkbook(records);
    res.json({ deletedPassId: removed.passId, total: records.length });
  });

  // Return JSON 404 for unknown API routes before SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Frontend serving
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Food competition portal listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
