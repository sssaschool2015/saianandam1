export interface FirebaseClientConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

export interface FirebaseEnvOverrides {
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_AUTH_DOMAIN?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_STORAGE_BUCKET?: string;
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
}

export interface ResolvedFirebaseConfig {
  config: FirebaseClientConfig | null;
  error: string | null;
}

export interface FormattedAuthError {
  code: string;
  message: string;
  unauthorizedHostname?: string;
  consoleUrl?: string;
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function resolveFirebaseConfig(
  bundledConfig: FirebaseClientConfig | null | undefined,
  env: FirebaseEnvOverrides = {},
): ResolvedFirebaseConfig {
  const merged: FirebaseClientConfig = {
    apiKey: clean(env.VITE_FIREBASE_API_KEY) || clean(bundledConfig?.apiKey),
    authDomain: clean(env.VITE_FIREBASE_AUTH_DOMAIN) || clean(bundledConfig?.authDomain),
    projectId: clean(env.VITE_FIREBASE_PROJECT_ID) || clean(bundledConfig?.projectId),
    storageBucket: clean(env.VITE_FIREBASE_STORAGE_BUCKET) || clean(bundledConfig?.storageBucket),
    messagingSenderId:
      clean(env.VITE_FIREBASE_MESSAGING_SENDER_ID) || clean(bundledConfig?.messagingSenderId),
    appId: clean(env.VITE_FIREBASE_APP_ID) || clean(bundledConfig?.appId),
  };

  const missing: string[] = [];
  if (!merged.apiKey) missing.push('apiKey');
  if (!merged.authDomain) missing.push('authDomain');
  if (!merged.projectId) missing.push('projectId');
  if (!merged.appId) missing.push('appId');

  if (missing.length > 0) {
    return {
      config: null,
      error: `Firebase is not configured (${missing.join(', ')} missing). Ensure firebase-applet-config.json is present or set the VITE_FIREBASE_* environment variables.`,
    };
  }

  return { config: merged, error: null };
}

export function formatFirebaseAuthError(
  err: unknown,
  currentHostname: string,
  projectId?: string,
): FormattedAuthError {
  const rawCode =
    typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string'
      ? err.code
      : '';
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : '';

  const consoleUrl = projectId
    ? `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/authentication/settings`
    : undefined;

  const hostname = currentHostname.trim() || 'this domain';

  switch (rawCode) {
    case 'auth/unauthorized-domain':
      return {
        code: rawCode,
        unauthorizedHostname: hostname,
        consoleUrl,
        message: `This site's domain (${hostname}) is not authorized in Firebase Authentication. Add "${hostname}" under Firebase Console → Authentication → Settings → Authorized domains, then try signing in again.`,
      };

    case 'auth/popup-blocked':
      return {
        code: rawCode,
        message:
          'Your browser blocked the Google sign-in window. Please allow pop-ups for this site and try again.',
      };

    case 'auth/popup-closed-by-user':
      return {
        code: rawCode,
        message: 'The Google sign-in window was closed before completing sign-in. Please try again.',
      };

    case 'auth/cancelled-popup-request':
      return {
        code: rawCode,
        message: 'A previous sign-in window was replaced. Please click Sign in with Google again.',
      };

    case 'auth/operation-not-allowed':
      return {
        code: rawCode,
        consoleUrl,
        message:
          'Google Sign-In is disabled in this Firebase project. Enable the Google provider under Firebase Console → Authentication → Sign-in method.',
      };

    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid':
      return {
        code: rawCode,
        message:
          'The Firebase API key is invalid for this deployment. Check firebase-applet-config.json or your VITE_FIREBASE_API_KEY setting.',
      };

    case 'auth/configuration-not-found':
      return {
        code: rawCode,
        consoleUrl,
        message:
          'Firebase Authentication is not set up for this project yet. Open Firebase Console → Authentication and click Get Started.',
      };

    case 'auth/network-request-failed':
      return {
        code: rawCode,
        message:
          'Could not reach Google sign-in servers. Check your internet connection or browser ad-blocker and try again.',
      };

    default:
      return {
        code: rawCode || 'auth/unknown',
        message: rawMessage
          ? `Google sign-in failed: ${rawMessage}`
          : 'Google sign-in could not be completed. Please try again.',
      };
  }
}

export function isJsonResponse(contentType: string | null): boolean {
  return Boolean(contentType && contentType.toLowerCase().includes('application/json'));
}
