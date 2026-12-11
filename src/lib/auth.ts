import * as Keychain from 'react-native-keychain';

import { authorize, completeAuthorization, refresh, revoke, AppAuthConfig, AUTH_ALREADY_COMPLETED } from './OAuthWrapper';
import { getEnvVar } from './env';
import { scheduleRestoreSync } from './restoreCredentials';

const PROVIDER = 'arkhamdb';

const VERBOSE = __DEV__;

const OAUTH_SITE = getEnvVar('OAUTH_SITE');
const OAUTH_CLIENT_ID = getEnvVar('OAUTH_CLIENT_ID');
const OAUTH_CLIENT_SECRET = getEnvVar('OAUTH_CLIENT_SECRET');

// @ts-ignore
const config: AppAuthConfig = {
  issuer: OAUTH_SITE,
  clientId: OAUTH_CLIENT_ID,
  clientSecret: OAUTH_CLIENT_SECRET,
  redirectUrl: 'arkhamcards://auth/redirect',
  serviceConfiguration: {
    authorizationEndpoint: `${OAUTH_SITE}oauth/v2/auth`,
    tokenEndpoint: `${OAUTH_SITE}oauth/v2/token`,
    revocationEndpoint: `${OAUTH_SITE}oauth/v2/revoke`,
  },
};

async function saveAuthResponse(
  response: any
): Promise<string | null> {
  const serialized = JSON.stringify(response);
  await Keychain.setGenericPassword('arkhamdb', serialized);
  scheduleRestoreSync();
  return response.accessToken;
}

export async function setAppleRefreshToken(refreshToken: string): Promise<void> {
  await Keychain.setGenericPassword('apple-auth', refreshToken, { service: 'apple-auth' });
}

export async function getAppleRefreshToken(): Promise<string | null> {
  const creds = await Keychain.getGenericPassword({ service: 'apple-auth' });
  if (creds) {
    return creds.password;
  }
  return null;
}

export async function getRefreshToken(): Promise<string | null> {
  const creds = await Keychain.getGenericPassword();
  if (creds) {
    const data = JSON.parse(creds.password);
    return data.refreshToken;
  }
  return null;
}

// Use a singleton pattern to make sure two people don't request
// a new refresh token at the same time, which will cause a race condition and be very bad.
let _refreshPromise: Promise<string | null> | null = null;
async function doRefreshToken(refreshToken: string): Promise<string | null> {
  if (_refreshPromise) {
    VERBOSE && console.log('collapsed multiple requests to update the refresh token');
    return _refreshPromise;
  }
  try {
    _refreshPromise = refresh(config, refreshToken).then((response) => {
      VERBOSE && console.log('Successfully refreshed the token');
      return saveAuthResponse(response);
    }, (e) => {
      VERBOSE && console.log(`Error while refreshing: ${e.message || e}`);
      return null;
    });
    return await _refreshPromise;
  } finally {
    _refreshPromise = null;
  }
}

export async function getAccessToken(): Promise<string | null> {
  const creds = await Keychain.getGenericPassword();
  if (creds) {
    const data = JSON.parse(creds.password);
    const nowSeconds = new Date().getTime() / 1000;
    const expiration = new Date(
      data.accessTokenExpirationDate
    ).getTime() / 1000;
    if (expiration < nowSeconds) {
      if (data.refreshToken) {
        VERBOSE && console.log(`Token has expired, trying to refresh the arkhamdb token with: ${data.refreshToken}`);
        return await doRefreshToken(data.refreshToken);
      }
      VERBOSE && console.log('Our token has expired but we have no refresh token.');
    }
    return data.accessToken;
  }
  return null;
}

interface SignInResult {
  success: boolean;
  error?: string | Error;
}

export function prefetch(): Promise<void> {
  return Promise.resolve();
}

export async function signInFlow(): Promise<SignInResult> {
  try {
    const response = await authorize(config, PROVIDER);
    await saveAuthResponse(response);
    return {
      success: true,
    };
  } catch (err) {
    return {
      success: false,
      error: err.message || err,
    };
  }
}

/**
 * Redirect URL that belongs to the ArkhamDB sign-in flow. Used by the app-level
 * deep-link handler to decide whether a launch URL should be completed here.
 */
export const REDIRECT_URL_PREFIX = 'arkhamcards://auth/redirect';

/**
 * Complete an ArkhamDB sign-in from a redirect URL. Invoked by the cold-start
 * deep-link handler when the app was killed while the browser was open. Safe to
 * call even if the warm path already finished the exchange.
 */
export async function completeSignInFromRedirect(url: string): Promise<SignInResult> {
  try {
    const params: Record<string, string> = {};
    new URL(url).searchParams.forEach((value, key) => {
      params[key] = value;
    });
    const response = await completeAuthorization(config, PROVIDER, params);
    await saveAuthResponse(response);
    return { success: true };
  } catch (err) {
    if ((err?.message || err) === AUTH_ALREADY_COMPLETED) {
      // The warm path already completed the exchange; report the real state.
      const accessToken = await getAccessToken();
      return accessToken
        ? { success: true }
        : { success: false, error: 'Login could not be completed' };
    }
    return {
      success: false,
      error: err.message || err,
    };
  }
}

export async function signOutFlow(): Promise<void> {
  try {
    const accessToken = await getAccessToken();
    if (accessToken) {
      await revoke(config, accessToken);
    }
  } catch (e) {
    // Ignore the error, if any
  }
  try {
    const refreshToken = await getRefreshToken();
    if (refreshToken) {
      await revoke(config, refreshToken);
    }
  } catch (e) {
    // Ignore the error, if any
  }
  await Keychain.resetGenericPassword();
  scheduleRestoreSync();
}

export default {
  prefetch,
  signInFlow,
  signOutFlow,
  getAccessToken,
};
