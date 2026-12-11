import { Action } from 'redux';
import { ThunkAction } from 'redux-thunk';
import { find, forEach, values } from 'lodash';

import {
  CLEAR_DECKS,
  SET_MY_DECKS,
  MY_DECKS_START_REFRESH,
  MY_DECKS_CACHE_HIT,
  MY_DECKS_ERROR,
  ARKHAMDB_LOGIN_STARTED,
  ARKHAMDB_LOGIN,
  ARKHAMDB_LOGIN_ERROR,
  ARKHAMDB_LOGOUT,
  DISSONANT_VOICES_LOGIN_STARTED,
  DISSONANT_VOICES_LOGIN,
  DISSONANT_VOICES_LOGIN_ERROR,
  DISSONANT_VOICES_LOGOUT,
  PATREON_LOGIN_STARTED,
  PATREON_LOGIN,
  PATREON_LOGIN_ERROR,
  PATREON_LOGOUT,
  ARKHAM_BUILD_LOGIN_STARTED,
  ARKHAM_BUILD_LOGIN,
  ARKHAM_BUILD_LOGIN_ERROR,
  ARKHAM_BUILD_LOGOUT,
  ARKHAM_BUILD_SET_USER,
  SET_ARKHAM_BUILD_DECKS,
  isArkhamBuildArkhamDbDeck,
  ArkhamDbDeck,
  ArkhamBuildDeck,
  SET_PACK_DRAFT,
  SYNC_IN_COLLECTION,
  SYNC_PACK_SPOILER,
  SyncInCollectionAction,
  SyncPackSpoilerAction,
} from './types';
import { AppState, getAllPacks, getArkhamDbDecks } from '@reducers';

import { getAccessToken, signInFlow, signOutFlow, completeSignInFromRedirect } from '@lib/auth';
import * as dissonantVoices from '@lib/dissonantVoices';
import * as patreon from '@lib/patreon';
import * as arkhamBuildAuth from '@lib/arkhamBuildAuth';
import { restoreSignInsOnNewDevice, scheduleRestoreSync } from '@lib/restoreCredentials';
import { fetchDecks as fetchArkhamBuildDecks, getProfile as getArkhamBuildProfile } from '@lib/arkhamBuildApi';
import { addFanMadeContent, flushFanMadeContent } from '@data/fanMadeContent';
import { decks } from '@lib/authApi';

export function login(): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch): void => {
    dispatch({
      type: ARKHAMDB_LOGIN_STARTED,
    });
    signInFlow().then((response) => {
      if (response.success) {
        dispatch({
          type: ARKHAMDB_LOGIN,
        });
        dispatch(refreshMyDecks(false));
      } else {
        dispatch({
          type: ARKHAMDB_LOGIN_ERROR,
          error: response.error,
        });
      }
    });
  };
}

/**
 * Complete an ArkhamDB login from a cold-start OAuth redirect. Dispatched by the
 * app-level deep-link handler when the app was killed while the browser was open,
 * so the original `login()` promise no longer exists to finish the flow.
 */
export function completeArkhamDbLoginFromRedirect(
  url: string
): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch): void => {
    dispatch({ type: ARKHAMDB_LOGIN_STARTED });
    completeSignInFromRedirect(url).then((response) => {
      if (response.success) {
        dispatch({ type: ARKHAMDB_LOGIN });
        dispatch(refreshMyDecks(false));
      } else {
        dispatch({ type: ARKHAMDB_LOGIN_ERROR, error: response.error });
      }
    });
  };
}

/**
 * Complete a Patreon login from a cold-start OAuth redirect. See
 * `completeArkhamDbLoginFromRedirect`.
 */
export function completePatreonLoginFromRedirect(
  url: string
): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch): void => {
    dispatch({ type: PATREON_LOGIN_STARTED });
    patreon.completeSignInFromRedirect(url).then((response) => {
      if (response.success) {
        dispatch({ type: PATREON_LOGIN });
      } else {
        dispatch({ type: PATREON_LOGIN_ERROR, error: response.error ?? 'Unknown error' });
      }
    });
  };
}

export function logout(): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch, getState) => {
    dispatch({
      type: ARKHAMDB_LOGIN_STARTED,
    });
    signOutFlow().then(() => {
      const arkhamBuildArkhamDbIds: number[] = [];
      forEach(getState().decks.all, deck => {
        if (deck && isArkhamBuildArkhamDbDeck(deck)) {
          arkhamBuildArkhamDbIds.push(parseInt(deck.arkhambuild_id, 10));
        }
      });
      dispatch({
        type: ARKHAMDB_LOGOUT,
        arkhamBuildArkhamDbIds,
      });
    });
  };
}

export function verifyLogin(): ThunkAction<
  void,
  AppState,
  unknown,
  Action<string>
  > {
  return (dispatch) => {
    getAccessToken().then((accessToken) => {
      if (accessToken) {
        dispatch({
          type: ARKHAMDB_LOGIN,
        });
      } else {
        dispatch({
          type: ARKHAMDB_LOGOUT,
        });
      }
    });
  };
}

export function dissonantVoicesLogin(): ThunkAction<
  void,
  AppState,
  unknown,
  Action<string>
  > {
  return (dispatch): void => {
    dispatch({
      type: DISSONANT_VOICES_LOGIN_STARTED,
    });
    dissonantVoices.signInFlow().then((response) => {
      if (response.success) {
        dispatch({
          type: DISSONANT_VOICES_LOGIN,
        });
      } else {
        dispatch({
          type: DISSONANT_VOICES_LOGIN_ERROR,
          error: response.error,
        });
      }
    }, (error) => {
      dispatch({
        type: DISSONANT_VOICES_LOGIN_ERROR,
        error: error?.message || error || '',
      });
    });
  };
}

export function dissonantVoicesLogout(): ThunkAction<
  void,
  AppState,
  unknown,
  Action<string>
  > {
  return (dispatch) => {
    dispatch({
      type: DISSONANT_VOICES_LOGIN_STARTED,
    });
    dissonantVoices.signOutFlow().then(() => {
      dispatch({
        type: DISSONANT_VOICES_LOGOUT,
      });
    });
  };
}

export function dissonantVoicesVerifyLogin(): ThunkAction<
  void,
  AppState,
  unknown,
  Action<string>
  > {
  return (dispatch) => {
    dispatch({
      type: DISSONANT_VOICES_LOGIN_STARTED,
    });
    dissonantVoices.getAccessToken().then((accessToken) => {
      if (accessToken) {
        dispatch({
          type: DISSONANT_VOICES_LOGIN,
        });
      } else {
        dispatch({
          type: DISSONANT_VOICES_LOGOUT,
        });
      }
    }, () => {
      dispatch({
        type: DISSONANT_VOICES_LOGOUT,
      });
    });
  };
}

export function patreonLogin(): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch): void => {
    dispatch({ type: PATREON_LOGIN_STARTED });
    patreon.signInFlow().then((response) => {
      if (response.success) {
        dispatch({ type: PATREON_LOGIN });
      } else {
        dispatch({ type: PATREON_LOGIN_ERROR, error: response.error ?? 'Unknown error' });
      }
    });
  };
}

export function patreonLogout(): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch) => {
    dispatch({ type: PATREON_LOGIN_STARTED });
    patreon.signOutFlow().then(() => {
      dispatch({ type: PATREON_LOGOUT });
    });
  };
}

export function patreonVerifyLogin(): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch) => {
    patreon.verifyLogin().then((isPatron) => {
      dispatch({ type: isPatron ? PATREON_LOGIN : PATREON_LOGOUT });
    });
  };
}

export function arkhamBuildLogin(): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch): void => {
    dispatch({ type: ARKHAM_BUILD_LOGIN_STARTED });
    arkhamBuildAuth.signInFlow().then((response) => {
      if (response.success) {
        dispatch({ type: ARKHAM_BUILD_LOGIN });
        dispatch(refreshMyArkhamBuildDecks());
      } else {
        dispatch({ type: ARKHAM_BUILD_LOGIN_ERROR, error: response.error ?? 'Unknown error' });
      }
    });
  };
}

export function arkhamBuildLogout(): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch) => {
    dispatch({ type: ARKHAM_BUILD_LOGIN_STARTED });
    arkhamBuildAuth.signOutFlow().then(() => {
      dispatch({ type: ARKHAM_BUILD_LOGOUT });
    });
  };
}

export function arkhamBuildVerifyLogin(): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch) => {
    arkhamBuildAuth.getAccessToken().then((accessToken) => {
      if (accessToken) {
        dispatch({ type: ARKHAM_BUILD_LOGIN });
      } else {
        dispatch({ type: ARKHAM_BUILD_LOGOUT });
      }
    }, () => {
      dispatch({ type: ARKHAM_BUILD_LOGOUT });
    });
  };
}

export function completeArkhamBuildLoginFromRedirect(
  url: string
): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch): void => {
    dispatch({ type: ARKHAM_BUILD_LOGIN_STARTED });
    arkhamBuildAuth.completeSignInFromRedirect(url).then((response) => {
      if (response.success) {
        dispatch({ type: ARKHAM_BUILD_LOGIN });
      } else {
        dispatch({ type: ARKHAM_BUILD_LOGIN_ERROR, error: response.error ?? 'Unknown error' });
      }
    });
  };
}

/**
 * Run once at launch. On a new Android device, silently restores the sign-ins from the
 * previous device (see @lib/restoreCredentials); then makes sure this device's restore
 * vault is up to date.
 */
export function restoreSignIns(): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch): void => {
    restoreSignInsOnNewDevice().then((restored) => {
      forEach(restored, (service) => {
        switch (service) {
          case 'arkhamdb':
            dispatch({ type: ARKHAMDB_LOGIN });
            dispatch(refreshMyDecks(false));
            break;
          case 'arkhamBuild':
            dispatch({ type: ARKHAM_BUILD_LOGIN });
            dispatch(refreshMyArkhamBuildDecks());
            break;
          case 'patreon':
            dispatch(patreonVerifyLogin());
            break;
          case 'dissonantVoices':
            dispatch(dissonantVoicesVerifyLogin());
            break;
        }
      });
      // Must come after the restore attempt: an early sync on a new device would see an
      // empty keychain before the restore has refilled it.
      scheduleRestoreSync();
    });
  };
}

export function refreshMyArkhamBuildDecks(): ThunkAction<Promise<ArkhamBuildDeck[]>, AppState, unknown, Action<string>> {
  return async(dispatch, getState) => {
    const state = getState();
    if (!state.arkhamBuild.status) {
      return [];
    }
    try {
      const profile = await getArkhamBuildProfile();
      dispatch({ type: ARKHAM_BUILD_SET_USER, user: profile.id });
      const response = await fetchArkhamBuildDecks(profile.id);
      // Deck lists need the custom cards (e.g. a fan-made investigator) before the decks show up.
      forEach(response.decks, deck => addFanMadeContent(deck.fan_made_content));
      await flushFanMadeContent();
      dispatch({
        type: SET_ARKHAM_BUILD_DECKS,
        decks: response.decks,
        arkhamDbAvailable: response.arkhamDbAvailable,
        timestamp: new Date(),
      });
      return response.decks;
    } catch (error) {
      console.log(`[arkham.build] Error fetching decks: ${error.message || error}`);
      return [];
    }
  };
}

export function clearDecks(): Action<string> {
  return {
    type: CLEAR_DECKS,
  };
}

function getDecksLastModified(state: AppState): string | undefined {
  return values(state.decks.all) ? state.decks.lastModified : undefined;
}

export function refreshMyDecks(
  cacheArkhamDb: boolean
): ThunkAction<Promise<ArkhamDbDeck[]>, AppState, unknown, Action<string>> {
  return async(dispatch, getState) => {
    if (cacheArkhamDb) {
      const [arkhamDbDecks] = getArkhamDbDecks(getState());
      return arkhamDbDecks;
    }
    dispatch({
      type: MY_DECKS_START_REFRESH,
    });
    try {
      // if (getState().signedIn.with_arkhamcards) {
      //   await
      // }
      const response = await decks(getDecksLastModified(getState()));
      if (response.cacheHit) {
        dispatch({
          type: MY_DECKS_CACHE_HIT,
          timestamp: new Date(),
        });
        const [arkhamDbDecks] = getArkhamDbDecks(getState());
        return arkhamDbDecks;
      }
      dispatch({
        type: SET_MY_DECKS,
        decks: response.decks,
        lastModified: response.lastModified,
        timestamp: new Date(),
      });
      return response.decks || [];
    } catch (error) {
      console.log(`ERROR: ${error.message || error}`);
      dispatch({
        type: MY_DECKS_ERROR,
        error: error.message || error,
      });
      throw new Error(error.message);
    }
  };
}

export function syncPackSettings(
  type: 'in_collection' | 'show_spoilers',
  updates: { [code: string]: boolean }
): SyncInCollectionAction | SyncPackSpoilerAction {
  return {
    type: type === 'in_collection' ? SYNC_IN_COLLECTION : SYNC_PACK_SPOILER,
    updates,
  };
}

type UpdateRemotePack = (
  type: 'in_collection' | 'show_spoilers',
  updates: { [code: string]: boolean }
) => void;

function setPack(
  type: 'in_collection' | 'show_spoilers',
  code: string,
  value: boolean,
  updateRemote: UpdateRemotePack | undefined
) {
  const updates = { [code]: value };
  updateRemote?.(type, updates);
  return syncPackSettings(type, updates);
}

export function setCycle(
  type: 'in_collection' | 'show_spoilers',
  cycle_code: string,
  value: boolean,
  updateRemote: UpdateRemotePack | undefined
): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch, getState) => {
    const packs = getAllPacks(getState());
    const updates: { [code: string]: boolean } = {};
    const cyclePack = find(packs, (pack) => pack.code === cycle_code);
    if (cyclePack) {
      forEach(packs, (pack) => {
        if (pack.cycle_position === cyclePack.cycle_position) {
          updates[pack.code] = value;
        }
      });
      updateRemote?.(type, updates);
      dispatch(syncPackSettings(type, updates));
    }
  };
}

export function setInCollection(
  code: string,
  value: boolean,
  updateRemote: UpdateRemotePack
) {
  return setPack('in_collection', code, value, updateRemote);
}

export function setCycleInCollection(
  cycle_code: string,
  value: boolean,
  updateRemote: UpdateRemotePack
): ThunkAction<void, AppState, unknown, Action<string>> {
  return setCycle('in_collection', cycle_code, value, updateRemote);
}

export function setPackSpoiler(
  code: string,
  value: boolean,
  updateRemote: UpdateRemotePack
) {
  return setPack('show_spoilers', code, value, updateRemote);
}

export function setCyclePackSpoiler(
  cycle_code: string,
  value: boolean,
  updateRemote: UpdateRemotePack
): ThunkAction<void, AppState, unknown, Action<string>> {
  return setCycle('show_spoilers', cycle_code, value, updateRemote);
}

export function setPackDraft(
  code: string,
  value: boolean
): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch) => {
    dispatch({
      type: SET_PACK_DRAFT,
      code,
      value,
    });
  };
}

export function setCycleDraft(
  cycle_code: string,
  value: boolean
): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch) => {
    dispatch({
      type: SET_PACK_DRAFT,
      cycle_code,
      value,
    });
  };
}

export default {
  login,
  logout,
  verifyLogin,
  refreshMyDecks,
  setPackSpoiler,
};
