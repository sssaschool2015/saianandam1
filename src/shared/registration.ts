export interface RegistrationInput {
  parentName: string;
  studentName: string;
  phoneNumber: string;
  address: string;
  email: string;
  photoDataUrl: string;
  dishNote?: string;
}

export interface PublicPassRecord {
  passId: string;
  parentName: string;
  studentName: string;
  phoneNumber: string;
  address: string;
  email: string;
  dishNote: string;
  photoUrl: string;
  registeredAt: string;
  checkedIn: boolean;
  checkedInAt: string | null;
  parentEmailSent: boolean;
}

export interface OrganizerRegistrationRecord extends PublicPassRecord {
  sheetSynced: boolean;
  sheetSyncedAt: string | null;
  organizerNotified: boolean;
  organizerNotifiedAt: string | null;
  parentEmailSentAt: string | null;
}

export interface StoredRegistrationRecord extends OrganizerRegistrationRecord {
  passTokenHash: string;
  photoFileName: string;
}

export interface EventMeta {
  hostelName: string;
  schoolName: string;
  eventTitle: string;
  passBannerTitle: string;
  organizerEmail: string;
  eventDateLabel: string;
  venueLabel: string;
  reportingTimeLabel: string;
  sheetId: string | null;
  sheetUrl: string | null;
  sheetTitle: string | null;
  logoUrl: string;
  smtpConfigured: boolean;
  totalRegistered: number;
}

export interface ValidationResult {
  ok: boolean;
  errors: Record<string, string>;
}

export const EVENT_DEFAULTS = {
  hostelName: 'Sri Satya Sai Anandam Hostel',
  schoolName: 'Sri Satya Sai Anandam School',
  eventTitle: 'Parents Food Competition',
  passBannerTitle: 'Sri Satya Sai Anandam Hostel Food Competition Pass',
  defaultOrganizerEmail: 'sssaschool2015@gmail.com',
  eventDateLabel: 'Annual Hostel Celebration',
  venueLabel: 'Main Courtyard Dining Hall',
  reportingTimeLabel: '9:00 AM Check-In',
  defaultLogoPath: '/src/assets/images/school_crest_logo_1797924771589.jpg',
};

export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const ALLOWED_PHOTO_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function normalizePhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function formatPhoneDisplay(raw: string): string {
  const normalized = normalizePhoneNumber(raw);
  if (normalized.length === 10) {
    return `+91 ${normalized.slice(0, 5)} ${normalized.slice(5)}`;
  }
  return raw.trim();
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 160) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function parseImageDataUrl(
  dataUrl: string,
): { mime: string; base64: string; ext: string } | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(
    dataUrl.trim(),
  );
  if (!match) return null;
  const mime = match[1];
  if (!ALLOWED_PHOTO_MIMES.has(mime)) return null;
  const base64 = match[2].replace(/\s+/g, '');
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return { mime, base64, ext };
}

export function validateRegistrationInput(input: RegistrationInput): ValidationResult {
  const errors: Record<string, string> = {};

  const parentName = input.parentName?.trim() ?? '';
  if (parentName.length < 2) {
    errors.parentName = "Please enter the parent's full name.";
  } else if (parentName.length > 100) {
    errors.parentName = "Parent's name must be 100 characters or fewer.";
  }

  const studentName = input.studentName?.trim() ?? '';
  if (studentName.length < 2) {
    errors.studentName = "Please enter the student's full name.";
  } else if (studentName.length > 100) {
    errors.studentName = "Student's name must be 100 characters or fewer.";
  }

  const phoneDigits = normalizePhoneNumber(input.phoneNumber ?? '');
  if (phoneDigits.length < 10 || phoneDigits.length > 15) {
    errors.phoneNumber = 'Please enter a valid 10-digit phone number.';
  }

  const address = input.address?.trim() ?? '';
  if (address.length < 5) {
    errors.address = 'Please enter your complete residential address.';
  } else if (address.length > 260) {
    errors.address = 'Address must be 260 characters or fewer.';
  }

  const email = input.email?.trim() ?? '';
  if (!isValidEmail(email)) {
    errors.email = 'Please enter a valid email address to receive your pass.';
  }

  if (!input.photoDataUrl || !input.photoDataUrl.trim()) {
    errors.photoDataUrl = 'Please upload a clear pass photo.';
  } else {
    const parsed = parseImageDataUrl(input.photoDataUrl);
    if (!parsed) {
      errors.photoDataUrl = 'Photo must be a JPG, PNG, or WebP image.';
    } else if (estimateDataUrlBytes(input.photoDataUrl) > PHOTO_MAX_BYTES) {
      errors.photoDataUrl = 'Photo must be smaller than 2 MB.';
    }
  }

  if (input.dishNote && input.dishNote.trim().length > 120) {
    errors.dishNote = 'Dish note must be 120 characters or fewer.';
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
  };
}

export function generatePassId(sequenceNumber: number, year = 2026): string {
  const safeSeq = Math.max(1, Math.floor(sequenceNumber));
  return `SSSAH-${year}-${String(safeSeq).padStart(3, '0')}`;
}

/**
 * Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) when exporting
 * user-provided text to Excel (.xlsx) or Google Sheets.
 */
export function sanitizeSpreadsheetCell(value: string): string {
  const str = String(value ?? '');
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function registrationToSpreadsheetRow(
  record: OrganizerRegistrationRecord,
): string[] {
  return [
    sanitizeSpreadsheetCell(record.passId),
    sanitizeSpreadsheetCell(record.parentName),
    sanitizeSpreadsheetCell(record.studentName),
    sanitizeSpreadsheetCell(record.phoneNumber),
    sanitizeSpreadsheetCell(record.email),
    sanitizeSpreadsheetCell(record.address),
    sanitizeSpreadsheetCell(record.dishNote || 'Not specified'),
    sanitizeSpreadsheetCell(formatRegistrationDate(record.registeredAt)),
    sanitizeSpreadsheetCell(record.checkedIn ? 'Checked In' : 'Pending Check-In'),
    sanitizeSpreadsheetCell(record.parentEmailSent ? 'Sent' : 'Pending'),
  ];
}

export const SPREADSHEET_HEADERS = [
  'Pass ID',
  "Parent's Name",
  "Student's Name",
  'Phone Number',
  'Email Address',
  'Address',
  'Signature Dish',
  'Registered At',
  'Check-In Status',
  'Pass Email Status',
];

export function formatRegistrationDate(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,})/.exec(trimmed);
  if (urlMatch) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export function escapeHtml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function encodeHeaderWord(value: string): string {
  const cleaned = value.replace(/[\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(cleaned)) return cleaned;
  const bytes = new TextEncoder().encode(cleaned);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

export function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function buildMimeEmail(params: {
  to: string;
  subject: string;
  htmlBody: string;
  textBody: string;
}): string {
  const safeTo = params.to.replace(/[\r\n]+/g, '').trim();
  const boundary = `sssa_boundary_${Math.random().toString(36).slice(2, 12)}`;
  const lines = [
    `To: ${safeTo}`,
    `Subject: ${encodeHeaderWord(params.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    params.textBody,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    params.htmlBody,
    '',
    `--${boundary}--`,
  ];
  return lines.join('\r\n');
}

export function buildParentPassEmailContent(
  record: OrganizerRegistrationRecord,
  passLink: string,
): { subject: string; htmlBody: string; textBody: string } {
  const subject = `Your Food Competition Pass (${record.passId}) — Sri Satya Sai Anandam Hostel`;
  const textBody = [
    `Namaskaram ${record.parentName},`,
    '',
    `Thank you for registering for the Sri Satya Sai Anandam Hostel Parents Food Competition!`,
    '',
    `Pass ID: ${record.passId}`,
    `Parent's Name: ${record.parentName}`,
    `Student's Name: ${record.studentName}`,
    `Phone Number: ${formatPhoneDisplay(record.phoneNumber)}`,
    `Address: ${record.address}`,
    record.dishNote ? `Signature Dish: ${record.dishNote}` : '',
    '',
    `Open or download your private pass card securely:`,
    passLink,
    '',
    `Please keep your Pass ID and registered phone number handy for event check-in.`,
    `Warm regards,`,
    `Sri Satya Sai Anandam Hostel`,
  ]
    .filter(Boolean)
    .join('\n');

  const safeParent = escapeHtml(record.parentName);
  const safeStudent = escapeHtml(record.studentName);
  const safePhone = escapeHtml(formatPhoneDisplay(record.phoneNumber));
  const safeAddress = escapeHtml(record.address);
  const safePassId = escapeHtml(record.passId);
  const safeDish = escapeHtml(record.dishNote || 'To be announced');
  const safeLink = /^https?:\/\//i.test(passLink) ? escapeHtml(passLink) : '#';

  const htmlBody = `
  <div style="font-family: 'Segoe UI', Arial, sans-serif; background: #fffcf7; padding: 28px; color: #241911;">
    <div style="max-width: 580px; margin: 0 auto; background: #ffffff; border: 1px solid #d6c3a1; border-radius: 14px; overflow: hidden;">
      <div style="padding: 20px 24px; text-align: center; border-bottom: 2px solid #c6963d; background: #fdf7eb;">
        <div style="font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: #7a1f2b; font-weight: 700;">Sri Satya Sai Anandam School</div>
        <div style="font-size: 24px; font-weight: 700; color: #241911; margin-top: 4px;">Sri Satya Sai Anandam Hostel</div>
        <div style="font-size: 13px; color: #665345; margin-top: 2px;">Parents Food Competition · Pass ${safePassId}</div>
      </div>
      <div style="padding: 24px;">
        <p style="margin: 0 0 16px; font-size: 15px; line-height: 1.6;">
          Namaskaram <strong>${safeParent}</strong>, your registration is confirmed! Below are your official pass details.
        </p>
        <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 20px;">
          <tr>
            <td style="padding: 8px 0; color: #665345; border-bottom: 1px solid #efe6d5; width: 40%;">Parent's Name</td>
            <td style="padding: 8px 0; font-weight: 600; border-bottom: 1px solid #efe6d5;">${safeParent}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #665345; border-bottom: 1px solid #efe6d5;">Student's Name</td>
            <td style="padding: 8px 0; font-weight: 600; border-bottom: 1px solid #efe6d5;">${safeStudent}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #665345; border-bottom: 1px solid #efe6d5;">Phone Number</td>
            <td style="padding: 8px 0; font-weight: 600; border-bottom: 1px solid #efe6d5;">${safePhone}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #665345; border-bottom: 1px solid #efe6d5;">Address</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #efe6d5;">${safeAddress}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #665345;">Signature Dish</td>
            <td style="padding: 8px 0;">${safeDish}</td>
          </tr>
        </table>
        <div style="text-align: center; margin: 24px 0;">
          <a href="${safeLink}" style="display: inline-block; background: #d97706; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px;">
            View &amp; Download My Pass Card
          </a>
        </div>
        <p style="margin: 0; font-size: 12px; color: #665345; line-height: 1.5;">
          Your pass link is private to you. You can also retrieve it anytime from the portal using your Pass ID (${safePassId}) and registered phone number.
        </p>
      </div>
      <div style="background: #7a1f2b; color: #fff8ec; text-align: center; padding: 12px 16px; font-size: 13px; font-weight: 600; letter-spacing: 0.02em;">
        Sri Satya Sai Anandam Hostel Food Competition Pass
      </div>
    </div>
  </div>`;

  return { subject, htmlBody, textBody };
}

export function buildOrganizerNotificationEmailContent(
  record: OrganizerRegistrationRecord,
  totalCount: number,
): { subject: string; htmlBody: string; textBody: string } {
  const subject = `New Food Competition Registration: ${record.parentName} (${record.passId})`;
  const textBody = [
    `New registration received for Sri Satya Sai Anandam Hostel Parents Food Competition.`,
    '',
    `Pass ID: ${record.passId}`,
    `Parent's Name: ${record.parentName}`,
    `Student's Name: ${record.studentName}`,
    `Phone Number: ${formatPhoneDisplay(record.phoneNumber)}`,
    `Email Address: ${record.email}`,
    `Address: ${record.address}`,
    `Signature Dish: ${record.dishNote || 'Not specified'}`,
    `Registered At: ${formatRegistrationDate(record.registeredAt)}`,
    `Total Registrations: ${totalCount}`,
  ].join('\n');

  const htmlBody = `
  <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #241911; background: #fffcf7; padding: 24px;">
    <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e6dac4; border-radius: 12px; padding: 24px;">
      <h2 style="margin: 0 0 8px; color: #7a1f2b; font-size: 20px;">New Registration Received</h2>
      <p style="margin: 0 0 18px; color: #665345; font-size: 14px;">Pass <strong>${escapeHtml(record.passId)}</strong> · Total entries: <strong>${totalCount}</strong></p>
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: #665345; width: 38%;">Parent's Name</td><td style="padding: 6px 0; font-weight: 600;">${escapeHtml(record.parentName)}</td></tr>
        <tr><td style="padding: 6px 0; color: #665345;">Student's Name</td><td style="padding: 6px 0; font-weight: 600;">${escapeHtml(record.studentName)}</td></tr>
        <tr><td style="padding: 6px 0; color: #665345;">Phone Number</td><td style="padding: 6px 0;">${escapeHtml(formatPhoneDisplay(record.phoneNumber))}</td></tr>
        <tr><td style="padding: 6px 0; color: #665345;">Email Address</td><td style="padding: 6px 0;">${escapeHtml(record.email)}</td></tr>
        <tr><td style="padding: 6px 0; color: #665345;">Address</td><td style="padding: 6px 0;">${escapeHtml(record.address)}</td></tr>
        <tr><td style="padding: 6px 0; color: #665345;">Signature Dish</td><td style="padding: 6px 0;">${escapeHtml(record.dishNote || 'Not specified')}</td></tr>
      </table>
    </div>
  </div>`;

  return { subject, htmlBody, textBody };
}
