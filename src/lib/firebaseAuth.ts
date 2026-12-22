import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import bundledFirebaseConfig from '../../firebase-applet-config.json';
import { resolveFirebaseConfig } from '../utils/firebaseErrors';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/gmail.send',
];

const resolved = resolveFirebaseConfig(bundledFirebaseConfig, {
  VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  VITE_FIREBASE_MESSAGING_SENDER_ID: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
});

export const firebaseConfigError: string | null = resolved.error;
export const firebaseProjectId: string | undefined = resolved.config?.projectId;
export const firestoreDatabaseId: string | undefined =
  typeof bundledFirebaseConfig.firestoreDatabaseId === 'string' &&
  bundledFirebaseConfig.firestoreDatabaseId.trim()
    ? bundledFirebaseConfig.firestoreDatabaseId.trim()
    : undefined;

let appInstance: ReturnType<typeof initializeApp> | null = null;
let authInstance: Auth | null = null;
let initError: string | null = resolved.error;

if (resolved.config) {
  try {
    appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(resolved.config);
    authInstance = getAuth(appInstance);
  } catch (err) {
    initError =
      err instanceof Error ? `Firebase failed to initialize: ${err.message}` : 'Firebase failed to initialize.';
  }
}

export const firebaseApp = appInstance;
export const firebaseAuthInstance = authInstance;
export const firebaseInitError: string | null = initError;

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

let isSigningIn = false;
// Keep Google OAuth access token strictly in JS memory (never localStorage/sessionStorage).
let cachedAccessToken: string | null = null;

export function initOrganizerAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
) {
  if (!authInstance) {
    onAuthFailure?.();
    return () => {};
  }
  return onAuthStateChanged(authInstance, (user) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function signInOrganizerWithGoogle(): Promise<{
  user: User;
  accessToken: string;
}> {
  if (!authInstance) {
    throw new Error(firebaseInitError || 'Firebase Authentication is not configured.');
  }
  isSigningIn = true;
  try {
    const result = await signInWithPopup(authInstance, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not retrieve Google authorization token. Please try again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getInMemoryAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutOrganizer(): Promise<void> {
  if (authInstance) {
    await authInstance.signOut();
  }
  cachedAccessToken = null;
}
