import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bell,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  LogOut,
  Mail,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  EventMeta,
  OrganizerRegistrationRecord,
  formatPhoneDisplay,
  formatRegistrationDate,
} from '../shared/registration';
import {
  firebaseInitError,
  firebaseProjectId,
  initOrganizerAuth,
  signInOrganizerWithGoogle,
  signOutOrganizer,
} from '../lib/firebaseAuth';
import {
  type FormattedAuthError,
  formatFirebaseAuthError,
  isJsonResponse,
} from '../utils/firebaseErrors';
import {
  backupRegistrationsToFirestore,
  deleteRegistrationFromFirestore,
  saveEventSettingsToFirestore,
  saveSheetConfigToFirestore,
} from '../lib/firestoreSync';
import {
  createFoodCompetitionSheet,
  sendOrganizerNotificationViaGmail,
  sendParentPassViaGmail,
  syncRegistrationsToGoogleSheet,
} from '../lib/googleWorkspace';
import { ConfirmModal } from './ConfirmModal';

interface OrganizerDeskProps {
  meta: EventMeta;
  onMetaUpdated: () => void;
}

interface PendingConfirm {
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  tone?: 'default' | 'danger';
  action: () => Promise<void>;
}

function AuthorizedPhoto({
  passId,
  accessToken,
  alt,
}: {
  passId: string;
  accessToken: string;
  alt: string;
}) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    fetch(`/api/admin/registrations/${encodeURIComponent(passId)}/photo`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [passId, accessToken]);

  if (!src) {
    return (
      <div className="w-10 h-12 rounded-md bg-[#F7F0E3] border border-[#E6DAC4] shrink-0" />
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      className="w-10 h-12 rounded-md object-cover border border-[#C6963D] shrink-0"
    />
  );
}

export function OrganizerDesk({ meta, onMetaUpdated }: OrganizerDeskProps) {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<FormattedAuthError | null>(
    firebaseInitError
      ? { code: 'auth/config-missing', message: firebaseInitError }
      : null,
  );
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [registrations, setRegistrations] = useState<OrganizerRegistrationRecord[]>([]);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);
  const [sheetTitle, setSheetTitle] = useState<string | null>(null);
  const [sheetInput, setSheetInput] = useState('');
  const [showSheetLinkForm, setShowSheetLinkForm] = useState(false);

  const [showSettings, setShowSettings] = useState(false);
  const [eventDateLabel, setEventDateLabel] = useState(meta.eventDateLabel);
  const [venueLabel, setVenueLabel] = useState(meta.venueLabel);
  const [reportingTimeLabel, setReportingTimeLabel] = useState(meta.reportingTimeLabel);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'pending_email' | 'checked_in'>('all');

  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const fetchAdminData = useCallback(async (accessToken: string) => {
    setLoadingData(true);
    setApiError(null);
    try {
      const res = await fetch('/api/admin/registrations', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.status === 401) {
        setNeedsAuth(true);
        setToken(null);
        setAuthNotice({
          code: 'auth/session-expired',
          message: 'Your Google session expired. Please sign in again.',
        });
        return;
      }
      if (!isJsonResponse(res.headers.get('content-type'))) {
        setApiError(
          'The backend API is not running at this URL. If you deployed this repository to a static host like GitHub Pages, deploy it on a Node.js host running "npm run build && npm start" instead.',
        );
        return;
      }
      const data = (await res.json()) as {
        registrations?: OrganizerRegistrationRecord[];
        settings?: {
          sheetId: string | null;
          sheetUrl: string | null;
          sheetTitle: string | null;
          eventDateLabel: string;
          venueLabel: string;
          reportingTimeLabel: string;
        };
        error?: string;
      };
      if (!res.ok) {
        setApiError(data.error || 'Could not load registrations.');
        return;
      }
      setRegistrations(data.registrations ?? []);
      if (data.settings) {
        setSheetId(data.settings.sheetId);
        setSheetUrl(data.settings.sheetUrl);
        setSheetTitle(data.settings.sheetTitle);
        setEventDateLabel(data.settings.eventDateLabel);
        setVenueLabel(data.settings.venueLabel);
        setReportingTimeLabel(data.settings.reportingTimeLabel);
      }
    } catch {
      setApiError('Unable to reach the server. Please try again.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initOrganizerAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        void fetchAdminData(accessToken);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      },
    );
    return unsubscribe;
  }, [fetchAdminData]);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    setApiError(null);
    setCopiedDomain(false);
    try {
      const result = await signInOrganizerWithGoogle();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
      await fetchAdminData(result.accessToken);
    } catch (err) {
      const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
      setAuthNotice(formatFirebaseAuthError(err, hostname, firebaseProjectId));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleCopyHostname = async (hostname: string) => {
    try {
      await navigator.clipboard.writeText(hostname);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSignOut = async () => {
    await signOutOrganizer();
    setRegistrations([]);
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
    setStatusMessage(null);
    setApiError(null);
  };

  const runConfirmed = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    setApiError(null);
    setStatusMessage(null);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (err) {
      setConfirmState(null);
      setApiError(err instanceof Error ? err.message : 'Action could not be completed.');
    } finally {
      setConfirmBusy(false);
    }
  };

  const markStatus = async (
    passIds: string[],
    field: 'sheetSynced' | 'parentEmailSent' | 'organizerNotified',
  ) => {
    if (!token || passIds.length === 0) return;
    const res = await fetch('/api/admin/registrations/mark-status', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ passIds, field }),
    });
    if (res.ok) {
      const data = (await res.json()) as { registrations: OrganizerRegistrationRecord[] };
      setRegistrations(data.registrations);
    }
  };

  const handleDownloadExcel = async () => {
    if (!token) return;
    setApiError(null);
    try {
      const res = await fetch('/api/admin/excel', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Could not download Excel file.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Sri-Satya-Sai-Anandam-Food-Competition-Registrations.xlsx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMessage('Excel workbook (.xlsx) downloaded.');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const promptCreateSheet = () => {
    if (!token) return;
    setConfirmState({
      title: 'Create a new Google Sheet?',
      description:
        'A new spreadsheet titled "Sri Satya Sai Anandam Hostel — Food Competition Registrations" will be created in your Google account and filled with all current entries.',
      details: [
        `Entries to sync: ${registrations.length}`,
        'Columns: Pass ID, Parent, Student, Phone, Email, Address, Dish, Time, Check-In, Email Status',
      ],
      confirmLabel: 'Create & Sync Sheet',
      action: async () => {
        const created = await createFoodCompetitionSheet(token);
        const synced = await syncRegistrationsToGoogleSheet(
          token,
          created.spreadsheetId,
          registrations,
        );
        await fetch('/api/admin/settings', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            sheetIdInput: created.spreadsheetId,
            sheetTitle: created.title,
          }),
        });
        setSheetId(created.spreadsheetId);
        setSheetUrl(created.spreadsheetUrl);
        setSheetTitle(created.title);
        if (user?.uid) {
          void saveSheetConfigToFirestore(user.uid, {
            sheetId: created.spreadsheetId,
            sheetUrl: created.spreadsheetUrl,
            sheetTitle: created.title,
          }).catch(() => {});
        }
        if (registrations.length > 0) {
          await markStatus(
            registrations.map((r) => r.passId),
            'sheetSynced',
          );
        }
        setStatusMessage(
          `Created Google Sheet and synced ${synced.rowCount} registration(s) into "${synced.sheetTabName}".`,
        );
      },
    });
  };

  const promptSyncSheet = () => {
    if (!token || !sheetId) return;
    setConfirmState({
      title: 'Update your linked Google Sheet?',
      description:
        'This will refresh the first tab of your connected Google Sheet with the latest registrations, check-in states, and email statuses.',
      details: [
        `Sheet: ${sheetTitle || sheetId}`,
        `Total rows to write: ${registrations.length} registrations + header row`,
      ],
      confirmLabel: 'Update Google Sheet',
      action: async () => {
        const synced = await syncRegistrationsToGoogleSheet(token, sheetId, registrations);
        if (registrations.length > 0) {
          await markStatus(
            registrations.map((r) => r.passId),
            'sheetSynced',
          );
        }
        setStatusMessage(
          `Synced ${synced.rowCount} registration(s) directly to "${synced.sheetTabName}".`,
        );
      },
    });
  };

  const handleSaveLinkedSheet = async () => {
    if (!token) return;
    setApiError(null);
    const res = await fetch('/api/admin/settings', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sheetIdInput: sheetInput.trim() }),
    });
    const data = (await res.json()) as {
      settings?: { sheetId: string | null; sheetUrl: string | null; sheetTitle: string | null };
      error?: string;
    };
    if (!res.ok) {
      setApiError(data.error || 'Could not link that Google Sheet.');
      return;
    }
    setSheetId(data.settings?.sheetId ?? null);
    setSheetUrl(data.settings?.sheetUrl ?? null);
    setSheetTitle(data.settings?.sheetTitle ?? null);
    if (user?.uid && data.settings?.sheetId && data.settings?.sheetUrl) {
      void saveSheetConfigToFirestore(user.uid, {
        sheetId: data.settings.sheetId,
        sheetUrl: data.settings.sheetUrl,
        sheetTitle: data.settings.sheetTitle || 'Competition Registrations',
      }).catch(() => {});
    }
    setShowSheetLinkForm(false);
    setSheetInput('');
    setStatusMessage(
      data.settings?.sheetId
        ? 'Google Sheet linked. Click "Sync to Google Sheet" to write all entries.'
        : 'Google Sheet unlinked.',
    );
  };

  const getPassLinkForEmail = async (passId: string): Promise<string> => {
    if (!token) return window.location.origin;
    const res = await fetch(`/api/admin/pass-link/${encodeURIComponent(passId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error('Could not generate private pass link.');
    const data = (await res.json()) as { passLink: string };
    return data.passLink;
  };

  const promptSendSingleParentEmail = (rec: OrganizerRegistrationRecord) => {
    if (!token) return;
    setConfirmState({
      title: `Email pass to ${rec.parentName}?`,
      description: `Send the official competition pass and private download link via your Gmail account.`,
      details: [`Recipient: ${rec.email}`, `Pass ID: ${rec.passId}`, `Student: ${rec.studentName}`],
      confirmLabel: 'Send Email',
      action: async () => {
        const passLink = await getPassLinkForEmail(rec.passId);
        await sendParentPassViaGmail(token, rec, passLink);
        await markStatus([rec.passId], 'parentEmailSent');
        setStatusMessage(`Pass ${rec.passId} emailed to ${rec.email}.`);
      },
    });
  };

  const promptSendOrganizerNotification = (rec: OrganizerRegistrationRecord) => {
    if (!token) return;
    setConfirmState({
      title: 'Send registration alert to your inbox?',
      description: `Send a summary notification for ${rec.parentName}'s entry (${rec.passId}) to ${meta.organizerEmail}.`,
      confirmLabel: 'Send Notification',
      action: async () => {
        await sendOrganizerNotificationViaGmail(
          token,
          meta.organizerEmail,
          rec,
          registrations.length,
        );
        await markStatus([rec.passId], 'organizerNotified');
        setStatusMessage(`Notification sent to ${meta.organizerEmail}.`);
      },
    });
  };

  const promptSendAllPendingEmails = () => {
    if (!token) return;
    const pending = registrations.filter((r) => !r.parentEmailSent);
    if (pending.length === 0) return;
    setConfirmState({
      title: `Email ${pending.length} pending pass(es)?`,
      description:
        'Each parent who has not received their pass yet will receive a formatted email with their Pass ID and private download link from your Gmail account.',
      details: pending.slice(0, 5).map((r) => `${r.passId} · ${r.parentName} (${r.email})`),
      confirmLabel: `Send ${pending.length} Email(s)`,
      action: async () => {
        const sentIds: string[] = [];
        for (const rec of pending) {
          const passLink = await getPassLinkForEmail(rec.passId);
          await sendParentPassViaGmail(token, rec, passLink);
          sentIds.push(rec.passId);
        }
        await markStatus(sentIds, 'parentEmailSent');
        setStatusMessage(`Sent ${sentIds.length} competition pass email(s) via Gmail.`);
      },
    });
  };

  const handleToggleCheckIn = async (rec: OrganizerRegistrationRecord) => {
    if (!token) return;
    const res = await fetch(
      `/api/admin/registrations/${encodeURIComponent(rec.passId)}/checkin`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ checkedIn: !rec.checkedIn }),
      },
    );
    if (res.ok) {
      const data = (await res.json()) as { registration: OrganizerRegistrationRecord };
      setRegistrations((prev) =>
        prev.map((item) => (item.passId === rec.passId ? data.registration : item)),
      );
    }
  };

  const promptDelete = (rec: OrganizerRegistrationRecord) => {
    if (!token) return;
    setConfirmState({
      title: `Remove ${rec.parentName}'s registration?`,
      description:
        'This deletes the entry, removes their stored pass photo, and updates the Excel workbook. This cannot be undone.',
      details: [`Pass ID: ${rec.passId}`, `Student: ${rec.studentName}`],
      confirmLabel: 'Delete Entry',
      tone: 'danger',
      action: async () => {
        const res = await fetch(
          `/api/admin/registrations/${encodeURIComponent(rec.passId)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (!res.ok) throw new Error('Could not delete registration.');
        await deleteRegistrationFromFirestore(rec.passId).catch(() => {});
        setRegistrations((prev) => prev.filter((item) => item.passId !== rec.passId));
        onMetaUpdated();
        setStatusMessage(`Removed registration ${rec.passId}.`);
      },
    });
  };

  const handleBackupToFirebase = async () => {
    if (!user?.uid) return;
    setApiError(null);
    setStatusMessage(null);
    try {
      const count = await backupRegistrationsToFirestore(user.uid, registrations);
      await saveEventSettingsToFirestore({
        eventDateLabel,
        venueLabel,
        reportingTimeLabel,
      });
      setStatusMessage(
        `Synced ${count} registration(s) and event settings to Firebase Firestore.`,
      );
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : 'Could not sync to Firebase Firestore.',
      );
    }
  };

  const handleSaveSettings = async () => {
    if (!token) return;
    const res = await fetch('/api/admin/settings', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ eventDateLabel, venueLabel, reportingTimeLabel }),
    });
    if (res.ok) {
      await saveEventSettingsToFirestore({
        eventDateLabel,
        venueLabel,
        reportingTimeLabel,
      }).catch(() => {});
      setShowSettings(false);
      onMetaUpdated();
      setStatusMessage('Event details updated.');
    }
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(file);
    });
    const res = await fetch('/api/admin/logo', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ logoDataUrl: dataUrl }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setApiError(data.error || 'Could not update school logo.');
      return;
    }
    onMetaUpdated();
    setStatusMessage('Official school logo updated across all pass cards.');
  };

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return registrations.filter((rec) => {
      if (filterMode === 'pending_email' && rec.parentEmailSent) return false;
      if (filterMode === 'checked_in' && !rec.checkedIn) return false;
      if (!q) return true;
      return (
        rec.passId.toLowerCase().includes(q) ||
        rec.parentName.toLowerCase().includes(q) ||
        rec.studentName.toLowerCase().includes(q) ||
        rec.phoneNumber.includes(q) ||
        rec.email.toLowerCase().includes(q) ||
        rec.dishNote.toLowerCase().includes(q)
      );
    });
  }, [registrations, searchQuery, filterMode]);

  const checkedInCount = registrations.filter((r) => r.checkedIn).length;
  const sheetPendingCount = registrations.filter((r) => !r.sheetSynced).length;
  const emailPendingCount = registrations.filter((r) => !r.parentEmailSent).length;

  if (isCheckingAuth) {
    return (
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-20 text-center">
        <p className="text-sm text-[#665345]">Checking organizer sign-in...</p>
      </section>
    );
  }

  if (needsAuth) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="rounded-2xl bg-white border border-[#E6DAC4] p-7 sm:p-9 text-center">
          <p className="text-xs font-semibold text-[#7A1F2B]">Organizer Access Only</p>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#241911]">
            Organizer Desk
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#665345]">
            Sign in with your authorized organizer Google account (
            <span className="font-semibold text-[#241911]">{meta.organizerEmail}</span>) to
            view parent registrations, download the live Excel workbook, sync directly to Google
            Sheets, and send food competition passes via Gmail.
          </p>

          {authNotice && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] text-left space-y-2.5"
            >
              <p className="leading-relaxed">{authNotice.message}</p>
              {(authNotice.unauthorizedHostname || authNotice.consoleUrl) && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {authNotice.unauthorizedHostname && (
                    <button
                      type="button"
                      onClick={() => void handleCopyHostname(authNotice.unauthorizedHostname!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#F3B7B7] bg-white hover:bg-[#FFF7F7] text-xs font-semibold text-[#7A1F2B] cursor-pointer"
                    >
                      {copiedDomain ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#1F6B4A]" />
                          Copied domain
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy {authNotice.unauthorizedHostname}
                        </>
                      )}
                    </button>
                  )}
                  {authNotice.consoleUrl && (
                    <a
                      href={authNotice.consoleUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#F3B7B7] bg-white hover:bg-[#FFF7F7] text-xs font-semibold text-[#7A1F2B]"
                    >
                      Open Firebase Auth Settings
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}
              <p className="text-[11px] text-[#7F1D1D]/80 font-mono">{authNotice.code}</p>
            </div>
          )}

          <div className="mt-7 flex justify-center">
            <button
              type="button"
              disabled={isSigningIn}
              onClick={handleGoogleSignIn}
              className="gsi-material-button"
            >
              <span className="gsi-material-button-icon">
                <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              </span>
              <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>
          </div>

          <p className="mt-6 text-xs text-[#665345] leading-relaxed">
            Parents do not need to sign in here — they can register freely and access only their own pass from the Register and My Pass pages.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#7A1F2B]">
            Signed in as {user?.email || meta.organizerEmail}
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-[#241911]">
            Organizer Desk
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => token && void fetchAdminData(token)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D9CEB8] bg-white hover:bg-[#F7F0E3] text-xs font-semibold text-[#241911] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowSettings((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D9CEB8] bg-white hover:bg-[#F7F0E3] text-xs font-semibold text-[#241911] cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Event &amp; Logo
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D9CEB8] bg-white hover:bg-[#FEF2F2] text-xs font-semibold text-[#7A1F2B] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {apiError && (
        <div
          role="alert"
          className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
        >
          {apiError}
        </div>
      )}

      {statusMessage && (
        <div className="rounded-lg border border-[#BBDFC9] bg-[#F0F9F4] px-4 py-3 text-sm text-[#1D4E38] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Optional Event Details & Custom School Logo panel */}
      {showSettings && (
        <div className="rounded-2xl bg-white border border-[#E6DAC4] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EFE5D1] pb-5">
            <div className="flex items-center gap-4">
              <img
                src={meta.logoUrl}
                alt="Current school crest"
                className="w-14 h-14 rounded-full object-cover border-2 border-[#C6963D]"
              />
              <div>
                <h2 className="text-sm font-semibold text-[#241911]">
                  Official School Crest Logo
                </h2>
                <p className="text-xs text-[#665345] mt-0.5">
                  Shown on the top-left of every Food Competition Pass card.
                </p>
              </div>
            </div>
            <div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleLogoUpload}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#C6963D] bg-[#FDF5E6] hover:bg-[#FCEACA] text-xs font-semibold text-[#7A1F2B] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload School Logo
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="setting-date" className="block text-xs font-semibold text-[#241911] mb-1">
                Event Date / Label
              </label>
              <input
                id="setting-date"
                type="text"
                value={eventDateLabel}
                onChange={(e) => setEventDateLabel(e.target.value)}
                className="w-full rounded-lg border border-[#D9CEB8] px-3 py-2 text-sm text-[#241911]"
              />
            </div>
            <div>
              <label htmlFor="setting-venue" className="block text-xs font-semibold text-[#241911] mb-1">
                Venue
              </label>
              <input
                id="setting-venue"
                type="text"
                value={venueLabel}
                onChange={(e) => setVenueLabel(e.target.value)}
                className="w-full rounded-lg border border-[#D9CEB8] px-3 py-2 text-sm text-[#241911]"
              />
            </div>
            <div>
              <label htmlFor="setting-time" className="block text-xs font-semibold text-[#241911] mb-1">
                Check-In Time
              </label>
              <input
                id="setting-time"
                type="text"
                value={reportingTimeLabel}
                onChange={(e) => setReportingTimeLabel(e.target.value)}
                className="w-full rounded-lg border border-[#D9CEB8] px-3 py-2 text-sm text-[#241911]"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSaveSettings}
              className="px-5 py-2 rounded-lg bg-[#7A1F2B] hover:bg-[#5C1620] text-white text-xs font-semibold cursor-pointer"
            >
              Save Event Details
            </button>
          </div>
        </div>
      )}

      {/* Key numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white border border-[#E6DAC4] p-5">
          <p className="text-xs font-medium text-[#665345]">Total Registered</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#241911] tabular-nums">
            {registrations.length}
          </p>
        </div>
        <div className="rounded-xl bg-white border border-[#E6DAC4] p-5">
          <p className="text-xs font-medium text-[#665345]">Checked In</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#1F6B4A] tabular-nums">
            {checkedInCount}
          </p>
        </div>
        <div className="rounded-xl bg-white border border-[#E6DAC4] p-5">
          <p className="text-xs font-medium text-[#665345]">Pending Sheet Sync</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#B45309] tabular-nums">
            {sheetPendingCount}
          </p>
        </div>
        <div className="rounded-xl bg-white border border-[#E6DAC4] p-5">
          <p className="text-xs font-medium text-[#665345]">Pending Pass Emails</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#7A1F2B] tabular-nums">
            {emailPendingCount}
          </p>
        </div>
      </div>

      {/* Excel, Google Sheets & Gmail action toolbar */}
      <div className="rounded-2xl bg-[#FDF5E6] border border-[#E6DAC4] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#241911]">
              Spreadsheet &amp; Email Actions
            </h2>
            <p className="text-xs text-[#665345] mt-0.5">
              {sheetId
                ? `Connected to Google Sheet${sheetTitle ? `: ${sheetTitle}` : ''}`
                : 'Live Excel (.xlsx) updates automatically on every registration. Connect Google Sheets below for direct cloud editing.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-white border border-[#D9CEB8] hover:bg-[#F7F0E3] text-xs font-semibold text-[#241911] cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#1F6B4A]" />
              Download Excel (.xlsx)
            </button>

            {sheetId ? (
              <>
                <button
                  type="button"
                  onClick={promptSyncSheet}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sync to Google Sheet
                </button>
                {sheetUrl && (
                  <a
                    href={sheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#C6963D] bg-white hover:bg-[#FFFCF7] text-xs font-semibold text-[#7A1F2B] whitespace-nowrap"
                  >
                    Open Sheet
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={promptCreateSheet}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Create Google Sheet
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSheetLinkForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#D9CEB8] bg-white hover:bg-[#F7F0E3] text-xs font-semibold text-[#241911] cursor-pointer whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5" />
              {sheetId ? 'Change Sheet' : 'Link Existing Sheet'}
            </button>

            <button
              type="button"
              onClick={() => void handleBackupToFirebase()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#D9CEB8] bg-white hover:bg-[#F7F0E3] text-xs font-semibold text-[#241911] cursor-pointer whitespace-nowrap"
            >
              <CloudUpload className="w-3.5 h-3.5 text-[#D97706]" />
              Backup to Firebase
            </button>

            <button
              type="button"
              disabled={emailPendingCount === 0}
              onClick={promptSendAllPendingEmails}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#7A1F2B] hover:bg-[#5C1620] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5" />
              Email Pending ({emailPendingCount})
            </button>
          </div>
        </div>

        {showSheetLinkForm && (
          <div className="pt-3 border-t border-[#E6DAC4] flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              placeholder="Paste your Google Sheet URL or spreadsheet ID"
              value={sheetInput}
              onChange={(e) => setSheetInput(e.target.value)}
              className="flex-1 rounded-lg border border-[#D9CEB8] bg-white px-3.5 py-2 text-sm text-[#241911]"
            />
            <button
              type="button"
              onClick={handleSaveLinkedSheet}
              className="px-4 py-2 rounded-lg bg-[#7A1F2B] hover:bg-[#5C1620] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Save Sheet Link
            </button>
          </div>
        )}
      </div>

      {/* Filter & search controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F7F0E3] border border-[#E6DAC4] self-start">
          {[
            { id: 'all' as const, label: `All (${registrations.length})` },
            { id: 'pending_email' as const, label: `Pending Email (${emailPendingCount})` },
            { id: 'checked_in' as const, label: `Checked In (${checkedInCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                filterMode === tab.id
                  ? 'bg-white text-[#241911] shadow-sm'
                  : 'text-[#665345] hover:text-[#241911]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#8A715A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search registrations"
            placeholder="Search name, student, phone, pass ID"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D9CEB8] bg-white text-sm text-[#241911] placeholder:text-[#9A8879]"
          />
        </div>
      </div>

      {/* Registrations table */}
      <div className="rounded-2xl bg-white border border-[#E6DAC4] overflow-hidden">
        {loadingData ? (
          <div className="p-10 text-center text-sm text-[#665345]">
            Loading registrations...
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-12 text-center">
            <p className="font-display text-lg font-semibold text-[#241911]">
              {registrations.length === 0
                ? 'No registrations yet'
                : 'No entries match your filter'}
            </p>
            <p className="mt-1.5 text-sm text-[#665345]">
              {registrations.length === 0
                ? 'Share the Register page with parents to begin collecting food competition entries.'
                : 'Try clearing the search query or switching filter tabs.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="bg-[#FDF5E6] border-b border-[#E6DAC4] text-xs font-semibold text-[#665345]">
                  <th className="py-3 px-4">Pass &amp; Photo</th>
                  <th className="py-3 px-4">Parent &amp; Student</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Address &amp; Dish</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE5D1] text-sm">
                {filteredRows.map((rec) => (
                  <tr key={rec.passId} className="hover:bg-[#FFFCF7] align-top">
                    <td className="py-3.5 px-4">
                      <div className="flex items-start gap-3">
                        {token && (
                          <AuthorizedPhoto
                            passId={rec.passId}
                            accessToken={token}
                            alt={`${rec.parentName} photo`}
                          />
                        )}
                        <div>
                          <p className="font-mono text-xs font-semibold text-[#7A1F2B] tabular-nums">
                            {rec.passId}
                          </p>
                          <p className="text-[11px] text-[#665345] mt-0.5 whitespace-nowrap">
                            {formatRegistrationDate(rec.registeredAt)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-[#241911]">{rec.parentName}</p>
                      <p className="text-xs text-[#665345] mt-0.5">
                        Student: {rec.studentName}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-xs font-semibold text-[#241911] tabular-nums whitespace-nowrap">
                        {formatPhoneDisplay(rec.phoneNumber)}
                      </p>
                      <p className="text-xs text-[#665345] mt-0.5 break-all">{rec.email}</p>
                    </td>
                    <td className="py-3.5 px-4 max-w-[230px]">
                      <p className="text-xs text-[#241911] leading-snug">{rec.address}</p>
                      {rec.dishNote && (
                        <p className="text-xs font-medium text-[#7A1F2B] mt-1">
                          Dish: {rec.dishNote}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs space-y-1 whitespace-nowrap">
                      <p className={rec.checkedIn ? 'text-[#1F6B4A] font-semibold' : 'text-[#665345]'}>
                        {rec.checkedIn ? 'Checked in' : 'Not checked in'}
                      </p>
                      <p className="text-[#665345]">
                        {rec.parentEmailSent ? 'Pass emailed' : 'Email pending'}
                        {' · '}
                        {rec.sheetSynced ? 'In Sheet' : 'Sheet pending'}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleCheckIn(rec)}
                          title={rec.checkedIn ? 'Undo check-in' : 'Mark checked in'}
                          aria-label={`${rec.checkedIn ? 'Undo check-in' : 'Check in'} ${rec.parentName}`}
                          className={`p-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                            rec.checkedIn
                              ? 'border-[#1F6B4A] bg-[#F0F9F4] text-[#1F6B4A]'
                              : 'border-[#D9CEB8] bg-white hover:bg-[#F7F0E3] text-[#241911]'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => promptSendSingleParentEmail(rec)}
                          title="Email pass to parent"
                          aria-label={`Email pass to ${rec.parentName}`}
                          className="p-2 rounded-lg border border-[#D9CEB8] bg-white hover:bg-[#FDF5E6] text-[#7A1F2B] cursor-pointer"
                        >
                          <Mail className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => promptSendOrganizerNotification(rec)}
                          title="Notify organizer inbox"
                          aria-label={`Send notification for ${rec.parentName}`}
                          className="p-2 rounded-lg border border-[#D9CEB8] bg-white hover:bg-[#FDF5E6] text-[#B45309] cursor-pointer"
                        >
                          <Bell className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => promptDelete(rec)}
                          title="Delete registration"
                          aria-label={`Delete registration for ${rec.parentName}`}
                          className="p-2 rounded-lg border border-[#D9CEB8] bg-white hover:bg-[#FEF2F2] text-[#665345] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        details={confirmState?.details}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirm'}
        tone={confirmState?.tone}
        busy={confirmBusy}
        onConfirm={() => void runConfirmed()}
        onCancel={() => !confirmBusy && setConfirmState(null)}
      />
    </section>
  );
}
