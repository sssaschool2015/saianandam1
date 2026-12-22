import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import {
  EVENT_DEFAULTS,
  OrganizerRegistrationRecord,
  normalizePhoneNumber,
} from '../shared/registration';
import {
  firebaseApp,
  firebaseAuthInstance,
  firestoreDatabaseId,
} from './firebaseAuth';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let dbInstance: Firestore | null = null;
if (firebaseApp) {
  dbInstance = firestoreDatabaseId
    ? getFirestore(firebaseApp, firestoreDatabaseId)
    : getFirestore(firebaseApp);
}

export const db = dbInstance;

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const currentUser = firebaseAuthInstance?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function saveEventSettingsToFirestore(params: {
  eventDateLabel: string;
  venueLabel: string;
  reportingTimeLabel: string;
}): Promise<void> {
  if (!db) return;
  const path = 'events/food-competition';
  try {
    await setDoc(doc(db, 'events', 'food-competition'), {
      hostelName: EVENT_DEFAULTS.hostelName.slice(0, 100),
      schoolName: EVENT_DEFAULTS.schoolName.slice(0, 100),
      eventDateLabel: params.eventDateLabel.trim().slice(0, 80),
      venueLabel: params.venueLabel.trim().slice(0, 100),
      reportingTimeLabel: params.reportingTimeLabel.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveSheetConfigToFirestore(
  uid: string,
  params: {
    sheetId: string;
    sheetUrl: string;
    sheetTitle: string;
  },
): Promise<void> {
  if (!db) return;
  const path = 'organizerConfig/googleSheet';
  try {
    await setDoc(doc(db, 'organizerConfig', 'googleSheet'), {
      sheetId: params.sheetId.trim().slice(0, 120),
      sheetUrl: params.sheetUrl.trim().slice(0, 300),
      sheetTitle: (params.sheetTitle || 'Competition Registrations').trim().slice(0, 140),
      updatedBy: uid.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function backupRegistrationsToFirestore(
  uid: string,
  records: OrganizerRegistrationRecord[],
): Promise<number> {
  if (!db) {
    throw new Error('Firebase Firestore is not configured for this deployment.');
  }

  let syncedCount = 0;
  for (const rec of records) {
    const safePassId = rec.passId.trim().toUpperCase();
    const path = `registrations/${safePassId}`;
    const docRef = doc(db, 'registrations', safePassId);
    const normalizedPhone = normalizePhoneNumber(rec.phoneNumber).slice(0, 15);

    const payload = {
      passId: safePassId,
      parentName: rec.parentName.trim().slice(0, 100),
      studentName: rec.studentName.trim().slice(0, 100),
      phoneNumber: normalizedPhone,
      email: rec.email.trim().toLowerCase().slice(0, 160),
      address: rec.address.trim().slice(0, 260),
      dishNote: (rec.dishNote || '').trim().slice(0, 120),
      registeredAt: rec.registeredAt.slice(0, 40),
      checkedIn: Boolean(rec.checkedIn),
      sheetSynced: Boolean(rec.sheetSynced),
      parentEmailSent: Boolean(rec.parentEmailSent),
      organizerNotified: Boolean(rec.organizerNotified),
      syncedBy: uid.slice(0, 128),
    };

    try {
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        await updateDoc(docRef, {
          parentName: payload.parentName,
          studentName: payload.studentName,
          phoneNumber: payload.phoneNumber,
          email: payload.email,
          address: payload.address,
          dishNote: payload.dishNote,
          registeredAt: payload.registeredAt,
          checkedIn: payload.checkedIn,
          sheetSynced: payload.sheetSynced,
          parentEmailSent: payload.parentEmailSent,
          organizerNotified: payload.organizerNotified,
          syncedBy: payload.syncedBy,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      syncedCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
  return syncedCount;
}

export async function deleteRegistrationFromFirestore(passId: string): Promise<void> {
  if (!db) return;
  const safePassId = passId.trim().toUpperCase();
  const path = `registrations/${safePassId}`;
  try {
    await deleteDoc(doc(db, 'registrations', safePassId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
