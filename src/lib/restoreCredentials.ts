import { Platform } from 'react-native';
import * as Keychain from 'react-native-keychain';
import * as RestoreCredentials from 'expo-restore-credentials';
import { isEmpty } from 'lodash';

/**
 * Android zero-tap sign-in restoration (Google Play requirement, April 2027).
 *
 * The keychain never survives a move to a new phone (it is excluded from backup, see
 * plugins/withKeychainBackupExclusion.js), so we keep a copy of the sign-in entries in an
 * encrypted vault on workers.arkhamcards.com, unlocked by an Android restore key that
 * Google moves to the new device. On first launch there, we fetch the vault and write the
 * entries back so the user is still signed in to ArkhamDB, arkham.build, etc.
 *
 * Server side: arkhamblob/workers/src/restore.
 */

const RESTORE_BASE = 'https://workers.arkhamcards.com/arkham-cards/v1/restore';
const SESSION_SERVICE = 'restore-credentials';
const SYNC_DELAY_MS = 2000;
const VERBOSE = __DEV__;

interface KeychainEntry {
  kind: 'generic' | 'internet';
  // Generic passwords with no service use the keychain's default service.
  service?: string;
}

/** Every keychain entry that represents a sign-in we want to carry to a new device. */
const RESTORED_ENTRIES = {
  arkhamdb: { kind: 'generic' },
  arkhamBuild: { kind: 'generic', service: 'arkham-build' },
  patreon: { kind: 'internet', service: 'patreon' },
  dissonantVoices: { kind: 'internet', service: 'dissonantvoices' },
} satisfies Record<string, KeychainEntry>;

export type RestoredService = keyof typeof RESTORED_ENTRIES;

interface StoredCredential {
  username: string;
  password: string;
}

type Snapshot = Partial<Record<RestoredService, StoredCredential>>;

function isRestoredService(key: string): key is RestoredService {
  return key in RESTORED_ENTRIES;
}

async function readEntry(entry: KeychainEntry): Promise<StoredCredential | undefined> {
  try {
    const creds = entry.kind === 'generic' ?
      await Keychain.getGenericPassword(entry.service ? { service: entry.service } : undefined) :
      await Keychain.getInternetCredentials(entry.service ?? '');
    return creds ? { username: creds.username, password: creds.password } : undefined;
  } catch {
    // Unreadable entries (e.g. Keystore key gone) count as signed out.
    return undefined;
  }
}

async function writeEntry(entry: KeychainEntry, { username, password }: StoredCredential): Promise<void> {
  if (entry.kind === 'generic') {
    await Keychain.setGenericPassword(username, password, entry.service ? { service: entry.service } : undefined);
  } else {
    await Keychain.setInternetCredentials(entry.service ?? '', username, password);
  }
}

async function readSnapshot(): Promise<Snapshot> {
  const snapshot: Snapshot = {};
  for (const key of Object.keys(RESTORED_ENTRIES)) {
    if (isRestoredService(key)) {
      const creds = await readEntry(RESTORED_ENTRIES[key]);
      if (creds) {
        snapshot[key] = creds;
      }
    }
  }
  return snapshot;
}

async function getSessionToken(): Promise<string | null> {
  try {
    const creds = await Keychain.getGenericPassword({ service: SESSION_SERVICE });
    return creds ? creds.password : null;
  } catch {
    return null;
  }
}

async function setSessionToken(token: string | null): Promise<void> {
  if (token) {
    await Keychain.setGenericPassword(SESSION_SERVICE, token, { service: SESSION_SERVICE });
  } else {
    await Keychain.resetGenericPassword({ service: SESSION_SERVICE });
  }
}

/** The server answered with an error, as opposed to the request not getting through. */
class RestoreServerError extends Error {
  status: number;

  constructor(path: string, status: number, code: string | undefined) {
    super(`restore ${path} failed: ${status} ${code}`);
    this.status = status;
  }
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

async function request<T>(method: string, path: string, body?: object, token?: string): Promise<T> {
  const response = await fetch(`${RESTORE_BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json: { error?: string } = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new RestoreServerError(path, response.status, json.error);
  }
  return json as T;
}

function isSupported(): boolean {
  return Platform.OS === 'android' && RestoreCredentials.isSupported();
}

async function registerRestoreKey(token: string): Promise<void> {
  const options = await request<Record<string, unknown>>('POST', '/register/options', {}, token);
  const result = await RestoreCredentials.createRestoreCredentialAsync(options);
  if (!result) {
    return;
  }
  try {
    await request('POST', '/register/verify', { credential: JSON.parse(result.responseJson) }, token);
  } catch (e) {
    // Drop the local key so the next sync registers again instead of trusting a key the
    // server never stored.
    await RestoreCredentials.clearRestoreCredentialAsync();
    throw e;
  }
}

async function syncVault(): Promise<void> {
  const snapshot = await readSnapshot();
  let token = await getSessionToken();
  if (isEmpty(snapshot)) {
    // Signed out of everything: a future device should start signed out too. Only when we
    // synced before, so a new device can't clear a restore key it hasn't used yet.
    if (token) {
      await RestoreCredentials.clearRestoreCredentialAsync();
      await request('DELETE', '/session', undefined, token).catch(() => undefined);
      await setSessionToken(null);
    }
    return;
  }
  let newSession = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!token) {
      token = (await request<{ token: string }>('POST', '/session')).token;
      await setSessionToken(token);
      newSession = true;
    }
    try {
      await request('PUT', '/vault', { payload: JSON.stringify(snapshot) }, token);
      break;
    } catch (e) {
      if (!(e instanceof RestoreServerError && e.status === 401) || attempt > 0) {
        throw e;
      }
      // The server dropped this session (pruned or signed out elsewhere); start over.
      token = null;
    }
  }
  if (token && (newSession || !RestoreCredentials.getRestoreState().hasCreatedCredential)) {
    await registerRestoreKey(token);
  }
}

let syncTimer: ReturnType<typeof setTimeout> | undefined;
let syncing: Promise<void> | undefined;

/**
 * Call after any change to a restored keychain entry (sign-in, token refresh, sign-out).
 * Debounced, serialized and fire-and-forget; failures are retried by the next call.
 */
export function scheduleRestoreSync(): void {
  if (!isSupported()) {
    return;
  }
  if (syncTimer) {
    clearTimeout(syncTimer);
  }
  syncTimer = setTimeout(() => {
    syncTimer = undefined;
    syncing = (syncing ?? Promise.resolve()).then(syncVault).catch((e: unknown) => {
      VERBOSE && console.log(`[restore] sync failed: ${errorMessage(e)}`);
    });
  }, SYNC_DELAY_MS);
}

/**
 * On the first launch on a device, silently signs back in using the restore key, if the
 * user was signed in on their previous device. Returns the services that were restored.
 */
export async function restoreSignInsOnNewDevice(): Promise<RestoredService[]> {
  if (!isSupported() || !RestoreCredentials.shouldAttemptRestore()) {
    return [];
  }
  if (!isEmpty(await readSnapshot())) {
    RestoreCredentials.markRestoreHandled();
    return [];
  }
  try {
    const options = await request<Record<string, unknown>>('POST', '/authenticate/options');
    const credential = await RestoreCredentials.getRestoreCredentialAsync(options);
    if (!credential) {
      RestoreCredentials.markRestoreHandled();
      return [];
    }
    const { token, payload } = await request<{ token: string; payload: string | null }>(
      'POST',
      '/authenticate/verify',
      { credential: JSON.parse(credential.authenticationResponseJson) }
    );
    await setSessionToken(token);
    const snapshot: Snapshot = payload ? JSON.parse(payload) : {};
    const restored: RestoredService[] = [];
    for (const key of Object.keys(snapshot)) {
      const creds = isRestoredService(key) ? snapshot[key] : undefined;
      if (isRestoredService(key) && creds) {
        await writeEntry(RESTORED_ENTRIES[key], creds);
        restored.push(key);
      }
    }
    RestoreCredentials.markRestoreHandled();
    // This device needs its own restore key for the next move.
    scheduleRestoreSync();
    VERBOSE && console.log(`[restore] restored ${restored.join(', ')}`);
    return restored;
  } catch (e: unknown) {
    // A server rejection (unknown or revoked key) is final; anything else, such as being
    // offline, leaves the attempt open so the next launch tries again.
    if (e instanceof RestoreServerError && e.status < 500) {
      RestoreCredentials.markRestoreHandled();
    }
    VERBOSE && console.log(`[restore] restore failed: ${errorMessage(e)}`);
    return [];
  }
}
