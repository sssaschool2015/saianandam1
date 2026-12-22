import {
  EVENT_DEFAULTS,
  OrganizerRegistrationRecord,
  SPREADSHEET_HEADERS,
  buildMimeEmail,
  buildOrganizerNotificationEmailContent,
  buildParentPassEmailContent,
  registrationToSpreadsheetRow,
  toBase64Url,
} from '../shared/registration';

export interface CreatedSheetResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheetTabName: string;
}

async function fetchJson<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: { message?: string } | string };
      if (typeof body.error === 'string') message = body.error;
      else if (body.error?.message) message = body.error.message;
    } catch {
      // Keep generic message
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

/**
 * Create a new formatted Google Sheet for the Food Competition registrations.
 */
export async function createFoodCompetitionSheet(
  accessToken: string,
): Promise<CreatedSheetResult> {
  const title = `${EVENT_DEFAULTS.hostelName} — Food Competition Registrations`;
  const data = await fetchJson<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: Array<{ properties?: { title?: string; sheetId?: number } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [
        {
          properties: {
            title: 'Registrations',
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  const sheetTabName = data.sheets?.[0]?.properties?.title || 'Registrations';
  const sheetIdNum = data.sheets?.[0]?.properties?.sheetId ?? 0;

  // Write headers
  await fetchJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(data.spreadsheetId)}/values/${encodeURIComponent(`'${sheetTabName}'!A1:J1`)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: [SPREADSHEET_HEADERS] }),
    },
  );

  // Style header row cleanly
  await fetchJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(data.spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: { sheetId: sheetIdNum, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 10 },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.48, green: 0.12, blue: 0.17 },
                  textFormat: { bold: true, foregroundColor: { red: 1, green: 0.97, blue: 0.92 } },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          },
        ],
      }),
    },
  );

  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetUrl: data.spreadsheetUrl,
    title,
    sheetTabName,
  };
}

/**
 * Resolve the actual first tab name of an existing spreadsheet (never hardcode "Sheet1").
 */
export async function getFirstSheetMetadata(
  accessToken: string,
  spreadsheetId: string,
): Promise<{ title: string; sheetTabName: string }> {
  const meta = await fetchJson<{
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  return {
    title: meta.properties?.title || 'Competition Registrations',
    sheetTabName: meta.sheets?.[0]?.properties?.title || 'Sheet1',
  };
}

/**
 * Replace the live registration table cleanly in the linked Google Sheet so edits,
 * check-ins, and email statuses stay directly reflected with zero duplicate rows.
 */
export async function syncRegistrationsToGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  records: OrganizerRegistrationRecord[],
): Promise<{ title: string; sheetTabName: string; rowCount: number }> {
  const { title, sheetTabName } = await getFirstSheetMetadata(accessToken, spreadsheetId);
  const escapedTab = `'${sheetTabName.replace(/'/g, "''")}'`;

  // Clear old rows in columns A:J first so deletions/status updates reflect accurately
  await fetchJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A:J`)}:clear`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  const ordered = [...records].reverse(); // Oldest first so Excel/Sheet reads chronologically
  const values = [SPREADSHEET_HEADERS, ...ordered.map(registrationToSpreadsheetRow)];

  await fetchJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A1:J${values.length}`)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values }),
    },
  );

  return { title, sheetTabName, rowCount: records.length };
}

async function sendGmailRaw(
  accessToken: string,
  to: string,
  subject: string,
  htmlBody: string,
  textBody: string,
): Promise<void> {
  const rawMime = buildMimeEmail({ to, subject, htmlBody, textBody });
  await fetchJson('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: toBase64Url(rawMime) }),
  });
}

export async function sendParentPassViaGmail(
  accessToken: string,
  record: OrganizerRegistrationRecord,
  passLink: string,
): Promise<void> {
  const { subject, htmlBody, textBody } = buildParentPassEmailContent(record, passLink);
  await sendGmailRaw(accessToken, record.email, subject, htmlBody, textBody);
}

export async function sendOrganizerNotificationViaGmail(
  accessToken: string,
  organizerEmail: string,
  record: OrganizerRegistrationRecord,
  totalCount: number,
): Promise<void> {
  const { subject, htmlBody, textBody } = buildOrganizerNotificationEmailContent(record, totalCount);
  await sendGmailRaw(accessToken, organizerEmail, subject, htmlBody, textBody);
}
