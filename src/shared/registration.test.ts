import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMimeEmail,
  extractSpreadsheetId,
  formatPhoneDisplay,
  generatePassId,
  isValidEmail,
  normalizePhoneNumber,
  registrationToSpreadsheetRow,
  sanitizeSpreadsheetCell,
  toBase64Url,
  validateRegistrationInput,
} from './registration';

const VALID_PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

test('normalizePhoneNumber strips prefixes and formatting', () => {
  assert.equal(normalizePhoneNumber('+91 98765-43210'), '9876543210');
  assert.equal(normalizePhoneNumber('09876543210'), '9876543210');
  assert.equal(normalizePhoneNumber('9876543210'), '9876543210');
  assert.equal(formatPhoneDisplay('9876543210'), '+91 98765 43210');
});

test('isValidEmail validates basic email formats', () => {
  assert.equal(isValidEmail('parent@example.com'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(isValidEmail('a@b'), false);
});

test('validateRegistrationInput accepts complete valid input', () => {
  const result = validateRegistrationInput({
    parentName: 'Lakshmi Narayana',
    studentName: 'Sai Karthik',
    phoneNumber: '98765 43210',
    address: '14 Lotus Enclave, Puttaparthi, AP 515134',
    email: 'lakshmi@example.com',
    photoDataUrl: VALID_PHOTO,
    dishNote: 'Ragi Halwa',
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, {});
});

test('validateRegistrationInput rejects missing or invalid fields', () => {
  const result = validateRegistrationInput({
    parentName: 'A',
    studentName: '',
    phoneNumber: '1234',
    address: 'Hi',
    email: 'not-an-email',
    photoDataUrl: 'data:text/html;base64,PHNjcmlwdD4=',
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.parentName);
  assert.ok(result.errors.studentName);
  assert.ok(result.errors.phoneNumber);
  assert.ok(result.errors.address);
  assert.ok(result.errors.email);
  assert.ok(result.errors.photoDataUrl);
});

test('generatePassId pads sequence numbers cleanly', () => {
  assert.equal(generatePassId(1, 2026), 'SSSAH-2026-001');
  assert.equal(generatePassId(42, 2026), 'SSSAH-2026-042');
  assert.equal(generatePassId(128, 2026), 'SSSAH-2026-128');
});

test('sanitizeSpreadsheetCell prevents formula injection', () => {
  assert.equal(sanitizeSpreadsheetCell('=CMD()'), "'=CMD()");
  assert.equal(sanitizeSpreadsheetCell('+123'), "'+123");
  assert.equal(sanitizeSpreadsheetCell('-50'), "'-50");
  assert.equal(sanitizeSpreadsheetCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(sanitizeSpreadsheetCell('Meera Devi'), 'Meera Devi');
});

test('registrationToSpreadsheetRow outputs sanitized 10-column row', () => {
  const row = registrationToSpreadsheetRow({
    passId: 'SSSAH-2026-003',
    parentName: '=EvilParent',
    studentName: 'Arjun',
    phoneNumber: '9988776655',
    email: 'arjun@example.com',
    address: '12 Temple Road',
    dishNote: 'Pongal',
    photoUrl: '/api/passes/SSSAH-2026-003/photo',
    registeredAt: '2026-12-21T10:00:00.000Z',
    checkedIn: false,
    checkedInAt: null,
    sheetSynced: false,
    sheetSyncedAt: null,
    organizerNotified: false,
    organizerNotifiedAt: null,
    parentEmailSent: true,
    parentEmailSentAt: '2026-12-21T10:01:00.000Z',
  });
  assert.equal(row.length, 10);
  assert.equal(row[0], 'SSSAH-2026-003');
  assert.equal(row[1], "'=EvilParent");
  assert.equal(row[9], 'Sent');
});

test('extractSpreadsheetId parses URLs and raw IDs', () => {
  const id = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms';
  assert.equal(
    extractSpreadsheetId(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`),
    id,
  );
  assert.equal(extractSpreadsheetId(id), id);
  assert.equal(extractSpreadsheetId('short'), null);
});

test('buildMimeEmail and toBase64Url encode valid multipart MIME', () => {
  const mime = buildMimeEmail({
    to: 'parent@example.com',
    subject: 'Food Competition Pass',
    htmlBody: '<p>Hello</p>',
    textBody: 'Hello',
  });
  assert.ok(mime.includes('To: parent@example.com'));
  assert.ok(mime.includes('multipart/alternative'));
  assert.ok(mime.includes('<p>Hello</p>'));
  const encoded = toBase64Url(mime);
  assert.equal(encoded.includes('+'), false);
  assert.equal(encoded.includes('/'), false);
  assert.equal(encoded.endsWith('='), false);
});
