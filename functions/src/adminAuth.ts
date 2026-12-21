import { HttpsError } from 'firebase-functions/v2/https';
import type { Auth } from 'firebase-admin/auth';

/**
 * Server-side administrator authorization.
 *
 * An administrator is a Firebase Auth account whose ID token carries the
 * custom claim `admin: true`. Custom claims are signed into the token by
 * Firebase and can only be set with the Admin SDK, so a learner's client
 * cannot grant itself the role. The browser never decides who is an admin.
 */
export const ADMIN_CLAIM = 'admin';
/** Claim used by the retired reviewer workflow; removed whenever the admin role is changed. */
const RETIRED_CLAIMS = ['reviewer'];

interface CallableAuth {
  uid?: string;
  token?: Record<string, unknown>;
}

/** Returns the administrator's UID, or throws unauthenticated / permission-denied. */
export function requireAdmin(auth: CallableAuth | undefined | null): string {
  const uid = auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in with an administrator account.');
  if (auth?.token?.[ADMIN_CLAIM] !== true) {
    throw new HttpsError('permission-denied', 'This account is not authorised to manage question sets.');
  }
  return uid;
}

/** Grants or revokes the admin claim for an existing account, keeping unrelated claims. */
export async function setAdminClaim(auth: Auth, email: string, grant: boolean): Promise<{ uid: string; admin: boolean }> {
  const user = await auth.getUserByEmail(email);
  const claims: Record<string, unknown> = { ...(user.customClaims ?? {}) };
  for (const retired of RETIRED_CLAIMS) delete claims[retired];
  if (grant) claims[ADMIN_CLAIM] = true;
  else delete claims[ADMIN_CLAIM];
  await auth.setCustomUserClaims(user.uid, claims);
  return { uid: user.uid, admin: grant };
}
