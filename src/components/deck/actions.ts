import { flatMap, map, filter, forEach, keys, range, sortBy, uniq, values } from 'lodash';
import { ThunkAction } from 'redux-thunk';
import { Action } from 'redux';

import { getEnvVar } from '@lib/env';

import { newLocalDeck, updateLocalDeck, upgradeLocalDeck } from './localHelper';
import { handleAuthErrors, handleArkhamBuildAuthErrors } from './authHelper';
import {
  NEW_DECK_AVAILABLE,
  UPDATE_DECK,
  DELETE_DECK,
  REPLACE_LOCAL_DECK,
  RESET_DECK_CHECKLIST,
  SET_DECK_CHECKLIST_CARD,
  ReplaceLocalDeckAction,
  Deck,
  DeckMeta,
  DeckProblemType,
  Slots,
  ResetDeckChecklistAction,
  SetDeckChecklistCardAction,
  UpdateDeckEditCountsAction,
  UPDATE_DECK_EDIT_COUNTS,
  UpdateDeckEditAction,
  UPDATE_DECK_EDIT,
  EditDeckState,
  START_DECK_EDIT,
  FinishDeckEditAction,
  FINISH_DECK_EDIT,
  DeckId,
  getDeckId,
  ArkhamDbDeck,
  ArkhamDbDeckId,
  ArkhamBuildDeck,
  SET_UPLOADED_DECKS,
  SetUploadedDecksAction,
  UploadedCampaignId,
  StartDeckEditAction,
  UPLOAD_DECK,
  LocalDeck,
  GroupedUploadedDecks,
  CustomizationDecision,
  SortType,
  SET_INVESTIGATOR_SORT,
  SetInvestigatorSortAction,
  isArkhamBuildDeckId,
  campaignDeckId,
  isArkhamBuildDeck,
} from '@actions/types';
import { login, arkhamBuildLogin } from '@actions';
import { saveDeck, loadDeck, upgradeDeck, newCustomDeck, UpgradeDeckResult, deleteDeck } from '@lib/authApi';
import {
  ArkhamBuildDeckContent,
  createDeck as createArkhamBuildDeck,
  deleteDeck as deleteArkhamBuildDeck,
  getProfile as getArkhamBuildProfile,
  updateDeck as updateArkhamBuildDeck,
  upgradeDeck as upgradeArkhamBuildDeck,
} from '@lib/arkhamBuildApi';
import { buildFanMadeContent, metaCardCodes } from '@data/arkhamBuildCards';
import { getKnownFanMadeContent } from '@data/fanMadeContent';
import { ArkhamBuildFanMadeContent, ArkhamBuildHiddenSlots } from '@data/types/ArkhamBuildFanMadeContent';
import { AppState, getDeckUploadedCampaigns } from '@reducers/index';
import { DeckActions } from '@data/remote/decks';
import LatestDeckT from '@data/interfaces/LatestDeckT';
import specialMetaSlots, { ensureConsistentMeta } from '@data/deck/specialMetaSlots';
import { parseCustomizationDecision } from '@lib/parseDeck';

const OAUTH_SITE = getEnvVar('OAUTH_SITE');

export function setInvestigatorSort(sort: SortType): SetInvestigatorSortAction {
  return {
    type: SET_INVESTIGATOR_SORT,
    sort,
  };
}
export interface ServerDeck {
  deckId: DeckId;
  hash: string | undefined;
  nextDeckId: DeckId | undefined;
  campaignId: UploadedCampaignId;
}


export function setServerDecks(
  uploadedDecks: GroupedUploadedDecks
): ThunkAction<void, AppState, unknown, SetUploadedDecksAction> {
  return async(dispatch) => {
    dispatch({ type: SET_UPLOADED_DECKS, uploadedDecks });
  };
}

function setNewDeck(
  userId: string | undefined,
  actions: DeckActions,
  id: DeckId,
  deck: Deck,
): ThunkAction<void, AppState, unknown, Action<string>> {
  return async(dispatch, getState) => {
    dispatch({
      type: NEW_DECK_AVAILABLE,
      id,
      deck,
    });
    if (deck.previousDeckId && userId) {
      const previousDeckId = deck.previousDeckId;
      const uploads = getDeckUploadedCampaigns(getState(), deck.previousDeckId);
      if (uploads?.campaignId.length) {
        await Promise.all(
          map(uploads.campaignId, campaignId => actions.createNextDeck(deck, campaignId, previousDeckId).then(() => {
            dispatch({
              type: UPLOAD_DECK,
              deckId: campaignDeckId(getDeckId(deck)),
              campaignId,
            });
          }))
        );
      }
    }
  };
}

function updateDeck(
  userId: string | undefined,
  actions: DeckActions,
  id: DeckId,
  deck: Deck,
  isWrite: boolean
): ThunkAction<void, AppState, unknown, Action<string>> {
  return async(dispatch, getState) => {
    dispatch({
      type: UPDATE_DECK,
      id,
      deck,
      isWrite,
    });
    if (userId) {
      // Favor previous deck id in case this is a 'new' deck being 'saved'
      const uploads = getDeckUploadedCampaigns(getState(), deck.previousDeckId || id);
      if (uploads?.campaignId.length) {
        await Promise.all(map(uploads.campaignId, campaignId => actions.updateDeck(deck, campaignId)));
      }
    }
  };
}

export function removeDeck(
  userId: string | undefined,
  actions: DeckActions,
  id: DeckId,
  deleteAllVersions?: boolean
): ThunkAction<Promise<boolean>, AppState, unknown, Action<string>> {
  return async(dispatch, getState) => {
    const uploads = getDeckUploadedCampaigns(getState(), id);
    dispatch({
      type: DELETE_DECK,
      id,
      deleteAllVersions: !!deleteAllVersions,
    });
    if (userId && uploads?.campaignId.length) {
      await Promise.all(
        map(uploads.campaignId, campaignId => {
          return actions.deleteDeck(id, campaignId, !!deleteAllVersions);
        })
      );
    }
    return true;
  };
}

export function replaceLocalDeck(
  localId: DeckId,
  deck: ArkhamDbDeck | ArkhamBuildDeck
): ReplaceLocalDeckAction {
  return {
    type: REPLACE_LOCAL_DECK,
    localId,
    deck,
  };
}

export function fetchPrivateDeck(
  userId: string | undefined,
  actions: DeckActions,
  id: ArkhamDbDeckId
): ThunkAction<void, AppState, unknown, Action<string>> {
  return async(dispatch) => {
    try {
      const deck = await loadDeck(id.id);
      dispatch(updateDeck(userId, actions, id, deck, false));
    } catch(err) {
      if (err.message === 'Not Found') {
        dispatch(removeDeck(userId, actions, id));
      }
    }
  };
}

export function fetchPublicDeck(
  userId: string | undefined,
  actions: DeckActions,
  id: ArkhamDbDeckId,
  useDeckEndpoint: boolean
): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch) => {
    const uri = `${OAUTH_SITE}api/public/${useDeckEndpoint ? 'deck' : 'decklist'}/${id.id}`;
    fetch(uri, { method: 'GET' })
      .then(response => {
        if (response.ok === true) {
          return response.json();
        }
        throw new Error(`Unexpected status: ${response.status}`);
      })
      .then(json => {
        dispatch(updateDeck(userId, actions, id, json, false));
      }).catch((err: Error) => {
        if (!useDeckEndpoint) {
          return dispatch(fetchPublicDeck(userId, actions, id, true));
        }
        console.log(err);
      });
  };
}

const handleUpgradeDeckResult = (
  userId: string | undefined,
  createDeckActions: DeckActions,
  result: UpgradeDeckResult,
): ThunkAction<void, AppState, unknown, Action<string>> => {
  return (dispatch) => {
    dispatch(updateDeck(userId, createDeckActions, getDeckId(result.deck), result.deck, false));
    dispatch(setNewDeck(userId, createDeckActions, getDeckId(result.upgradedDeck), result.upgradedDeck));
    return Promise.resolve(true);
  };
};

type DeckCardCodes = Pick<Deck, 'investigator_code' | 'slots' | 'sideSlots' | 'ignoreDeckLimitSlots' | 'meta'>;

/**
 * Decks carry the full definition of every fan-made card they reference, so
 * they work on arkham.build and on other devices. Gather them from all of the
 * fan-made content we know about.
 */
function arkhamBuildFanMadeContent(state: AppState, deck: DeckCardCodes): ArkhamBuildFanMadeContent | undefined {
  const codes = uniq([
    deck.investigator_code,
    ...keys(deck.slots),
    ...keys(deck.sideSlots),
    ...keys(deck.ignoreDeckLimitSlots),
    ...metaCardCodes(deck.meta),
  ]);
  const sources = [
    ...flatMap(values(state.decks.all), d => d?.fan_made_content ? [d.fan_made_content] : []),
    getKnownFanMadeContent(),
  ];
  return buildFanMadeContent(codes, sources);
}

function arkhamBuildDeckContent(state: AppState, deck: Deck, hidden_slots: ArkhamBuildHiddenSlots | undefined): ArkhamBuildDeckContent {
  return {
    name: deck.name,
    investigator_code: deck.investigator_code,
    slots: deck.slots || {},
    sideSlots: deck.sideSlots,
    ignoreDeckLimitSlots: deck.ignoreDeckLimitSlots,
    taboo_id: deck.taboo_id,
    meta: deck.meta,
    fan_made_content: arkhamBuildFanMadeContent(state, deck),
    hidden_slots,
    description_md: deck.description_md,
    tags: deck.tags,
    problem: deck.problem,
    xp: deck.xp,
    xp_adjustment: deck.xp_adjustment,
    spentXp: deck.spentXp,
    exile_string: deck.exile_string,
  };
}

export const deleteDeckAction = (
  userId: string | undefined,
  actions: DeckActions,
  id: DeckId,
  deleteAllVersion: boolean
): ThunkAction<Promise<boolean>, AppState, unknown, Action<string>> => {
  return (dispatch) => {
    return new Promise<boolean>((resolve, reject) => {
      if (id.local) {
        dispatch(removeDeck(userId, actions, id, deleteAllVersion));
        resolve(true);
      } else if (isArkhamBuildDeckId(id)) {
        handleArkhamBuildAuthErrors(
          deleteArkhamBuildDeck(id.arkhambuild_source || 'account', id.arkhambuild_id, deleteAllVersion),
          () => {
            dispatch(removeDeck(userId, actions, id, deleteAllVersion));
            resolve(true);
          },
          reject,
          () => {
            dispatch(deleteDeckAction(userId, actions, id, deleteAllVersion)).then(resolve, reject);
          },
          () => {
            dispatch(arkhamBuildLogin());
          }
        );
      } else {
        const deleteDeckPromise = deleteDeck(id.id, deleteAllVersion);
        handleAuthErrors(
          deleteDeckPromise,
          () => {
            dispatch(removeDeck(userId, actions, id, deleteAllVersion));
            resolve(true);
          },
          reject,
          () => null,
          () => {
            dispatch(login());
          }
        );
      }
    });
  };
};

export const saveDeckUpgrade = (
  userId: string | undefined,
  actions: DeckActions,
  deck: Deck,
  xp: number,
  exileCounts: Slots
): ThunkAction<Promise<Deck>, AppState, unknown, Action<string>> => {
  return (dispatch, getState) => {
    return new Promise<Deck>((resolve, reject) => {
      const exileParts: string[] = [];
      forEach(exileCounts, (count, code) => {
        if (count > 0) {
          forEach(range(0, count), () => exileParts.push(code));
        }
      });
      if (deck.local) {
        const result = upgradeLocalDeck(deck, xp, exileParts);
        dispatch(handleUpgradeDeckResult(userId, actions, result));
        resolve(result.upgradedDeck);
      } else if (isArkhamBuildDeck(deck)) {
        // Compute the child deck locally, then let the server create and link it.
        const { upgradedDeck } = upgradeLocalDeck(deck, xp, exileParts);
        handleArkhamBuildAuthErrors(
          upgradeArkhamBuildDeck(
            deck.arkhambuild_user,
            deck.arkhambuild_source || 'account',
            deck.arkhambuild_id,
            arkhamBuildDeckContent(getState(), upgradedDeck, deck.hidden_slots)
          ),
          (serverDeck: Deck) => {
            dispatch(handleUpgradeDeckResult(userId, actions, {
              deck: { ...deck, nextDeckId: getDeckId(serverDeck) },
              upgradedDeck: serverDeck,
            }));
            resolve(serverDeck);
          },
          reject,
          () => {
            dispatch(saveDeckUpgrade(userId, actions, deck, xp, exileCounts))
              .then(deck => resolve(deck), reject);
          },
          () => {
            dispatch(arkhamBuildLogin());
          }
        );
      } else {
        const exiles = exileParts.join(',');
        const upgradeDeckPromise = upgradeDeck(deck.id, xp, exiles);
        handleAuthErrors(
          upgradeDeckPromise,
          result => {
            dispatch(handleUpgradeDeckResult(userId, actions, result));
            setTimeout(() => {
              resolve(result.upgradedDeck);
            }, 1000);
          },
          reject,
          // retry
          () => {
            dispatch(saveDeckUpgrade(userId, actions, deck, xp, exileCounts))
              .then(deck => resolve(deck), reject);
          },
          () => {
            dispatch(login());
          }
        );
      }
    });
  };
};

export interface SaveDeckChanges {
  name?: string;
  description?: string;
  tags?: string;
  slots?: Slots;
  ignoreDeckLimitSlots?: Slots;
  side?: Slots,
  problem?: string;
  spentXp?: number;
  xpAdjustment?: number;
  tabooSetId?: number;
  meta?: DeckMeta;
}

export const saveDeckChanges = (
  userId: string | undefined,
  actions: DeckActions,
  deck: Deck,
  changes: SaveDeckChanges,
): ThunkAction<Promise<Deck>, AppState, unknown, Action<string>> => {
  return (dispatch, getState): Promise<Deck> => {
    return new Promise((resolve, reject) => {
      if (deck.local || isArkhamBuildDeck(deck)) {
        const newDeck = updateLocalDeck(
          deck,
          changes.name || deck.name,
          changes.slots || deck.slots || {},
          changes.ignoreDeckLimitSlots || deck.ignoreDeckLimitSlots || {},
          ((changes.problem !== undefined && changes.problem !== null) ? changes.problem : (deck.problem || '')) as DeckProblemType,
          (changes.spentXp !== undefined && changes.spentXp !== null) ? changes.spentXp : (deck.spentXp || 0),
          (changes.xpAdjustment !== undefined && changes.xpAdjustment !== null) ? changes.xpAdjustment : (deck.xp_adjustment || 0),
          changes.tabooSetId !== undefined ? changes.tabooSetId : deck.taboo_id,
          (changes.meta !== undefined && changes.meta !== null) ? changes.meta : deck.meta,
          (changes.description !== undefined && changes.description !== null) ? changes.description : deck.description_md,
          changes.side || deck.sideSlots || {},
          changes.tags === undefined ? deck.tags : changes.tags,
        );
        if (deck.local) {
          newDeck.fan_made_content = arkhamBuildFanMadeContent(getState(), newDeck);
        }
        if (isArkhamBuildDeck(deck)) {
          handleArkhamBuildAuthErrors(
            updateArkhamBuildDeck(
              deck.arkhambuild_user,
              deck.arkhambuild_source || 'account',
              deck.arkhambuild_id,
              arkhamBuildDeckContent(getState(), newDeck, deck.hidden_slots)
            ),
            (serverDeck: Deck) => {
              dispatch(updateDeck(userId, actions, getDeckId(serverDeck), serverDeck, true));
              resolve(serverDeck);
            },
            reject,
            () => {
              dispatch(saveDeckChanges(userId, actions, deck, changes))
                .then(deck => resolve(deck), reject);
            },
            () => {
              dispatch(arkhamBuildLogin());
            }
          );
          return;
        }
        dispatch(updateDeck(userId, actions, getDeckId(newDeck), newDeck, true));
        setTimeout(() => {
          resolve(newDeck);
        }, 1000);
      } else {
        const savePromise = saveDeck(
          deck.id,
          changes.name || deck.name,
          changes.slots || deck.slots || {},
          changes.ignoreDeckLimitSlots || deck.ignoreDeckLimitSlots || {},
          (changes.problem !== undefined && changes.problem !== null) ? changes.problem : (deck.problem || ''),
          (changes.spentXp !== undefined && changes.spentXp !== null) ? changes.spentXp : (deck.spentXp || 0),
          (changes.xpAdjustment !== undefined && changes.xpAdjustment !== null) ? changes.xpAdjustment : (deck.xp_adjustment || 0),
          changes.tabooSetId !== undefined ? changes.tabooSetId : deck.taboo_id,
          (changes.meta !== undefined && changes.meta !== null) ? changes.meta : deck.meta,
          (changes.description !== undefined && changes.description !== null) ? changes.description : deck.description_md,
          changes.side || deck.sideSlots || {},
          changes.tags === undefined ? deck.tags : changes.tags,
        );
        handleAuthErrors<Deck>(
          savePromise,
          // onSuccess
          (deck: Deck) => {
            dispatch(updateDeck(userId, actions, getDeckId(deck), deck, true));
            resolve(deck);
          },
          reject,
          () => {
            dispatch(saveDeckChanges(userId, actions, deck, changes))
              .then(deck => resolve(deck), reject);
          },
          // login
          () => {
            dispatch(login());
          }
        );
      }
    });
  };
};

export type DeckTarget = 'local' | 'arkhamdb' | 'arkhambuild';

export interface NewDeckParams {
  local: boolean;
  deckTarget?: DeckTarget;
  deckName: string;
  investigatorCode: string;
  slots: Slots;
  ignoreDeckLimitSlots?: Slots;
  tabooSetId?: number;
  meta?: DeckMeta;
  problem?: DeckProblemType;
  description?: string;
  tags?: string;
}
export const saveNewDeck = (
  userId: string | undefined,
  actions: DeckActions,
  params: NewDeckParams
): ThunkAction<Promise<Deck>, AppState, unknown, Action<string>> => {
  return (dispatch, getState): Promise<Deck> => {
    return new Promise<Deck>(async(resolve, reject) => {
      const target = params.deckTarget || (params.local ? 'local' : 'arkhamdb');
      if (target === 'local') {
        const deck = newLocalDeck(
          params.deckName,
          params.investigatorCode,
          params.slots,
          params.tabooSetId,
          params.meta,
          params.problem,
          params.description,
          params.tags
        );
        deck.fan_made_content = arkhamBuildFanMadeContent(getState(), deck);
        dispatch(setNewDeck(userId, actions, getDeckId(deck), deck));
        setTimeout(() => {
          resolve(deck);
        }, 1000);
      } else if (target === 'arkhambuild') {
        try {
          const profile = await getArkhamBuildProfile();
          const deckCodes: DeckCardCodes = {
            investigator_code: params.investigatorCode,
            slots: params.slots,
            ignoreDeckLimitSlots: params.ignoreDeckLimitSlots || {},
            meta: params.meta,
          };
          const deck = await createArkhamBuildDeck(profile.id, {
            name: params.deckName,
            investigator_code: params.investigatorCode,
            slots: params.slots,
            ignoreDeckLimitSlots: params.ignoreDeckLimitSlots,
            taboo_id: params.tabooSetId,
            meta: params.meta,
            fan_made_content: arkhamBuildFanMadeContent(getState(), deckCodes),
            description_md: params.description,
            tags: params.tags,
            problem: params.problem,
          });
          dispatch(setNewDeck(userId, actions, getDeckId(deck), deck));
          resolve(deck);
        } catch (e) {
          reject(e);
        }
      } else {
        const newDeckPromise = newCustomDeck(
          params.investigatorCode,
          params.deckName,
          params.slots,
          params.ignoreDeckLimitSlots || {},
          params.problem,
          params.tabooSetId,
          params.meta,
          params.description,
          params.tags
        );
        handleAuthErrors<Deck>(
          newDeckPromise,
          // onSuccess
          (deck: Deck) => {
            dispatch(setNewDeck(userId, actions, getDeckId(deck), deck));
            resolve(deck);
          },
          reject,
          () => {
            dispatch(saveNewDeck(userId, actions, params)).then(deck => resolve(deck), reject);
          },
          // login
          () => {
            dispatch(login());
          }
        );
      }
    });
  };
};

export const saveClonedDeck = (
  userId: string | undefined,
  actions: DeckActions,
  deckTarget: DeckTarget,
  cloneDeck: Deck,
  deckName: string
): ThunkAction<Promise<Deck>, AppState, unknown, Action<string>> => {
  return (dispatch): Promise<Deck> => {
    return new Promise<Deck>((resolve, reject) => {
      dispatch(saveNewDeck(userId, actions, {
        local: deckTarget === 'local',
        deckTarget,
        deckName,
        investigatorCode: cloneDeck.investigator_code,
        slots: cloneDeck.slots || {},
        ignoreDeckLimitSlots: cloneDeck.ignoreDeckLimitSlots,
        tabooSetId: cloneDeck.taboo_id,
        meta: cloneDeck.meta,
        problem: cloneDeck.problem,
        description: cloneDeck.description_md,
      })).then(deck => {
        setTimeout(() => {
          dispatch(saveDeckChanges(
            userId,
            actions,
            deck,
            {
              slots: cloneDeck.slots,
              ignoreDeckLimitSlots: cloneDeck.ignoreDeckLimitSlots,
              problem: cloneDeck.problem,
              spentXp: 0,
              xpAdjustment: 0,
              tabooSetId: cloneDeck.taboo_id,
              description: cloneDeck.description_md,
              side: cloneDeck.sideSlots,
            }
          )).then(resolve, reject);
        },
        // Slow it down to avoid ADB race conditions
        1000);
      }, reject);
    });
  };
};

export const uploadLocalDeck = (
  userId: string | undefined,
  actions: DeckActions,
  replaceLocalDeckRequest: (localDeckId: string, deckId: DeckId) => Promise<void>,
  localDeck: LocalDeck,
  deckTarget: 'arkhamdb' | 'arkhambuild'
): ThunkAction<Promise<Deck>, AppState, unknown, Action<string>> => {
  return async(dispatch, getState): Promise<Deck> => {
    const uploads = getDeckUploadedCampaigns(getState(), getDeckId(localDeck));
    const deck = await dispatch(saveClonedDeck(
      userId,
      actions,
      deckTarget,
      localDeck,
      localDeck.name
    ));
    if (deck.local) {
      throw new Error(`Uploaded deck came back local`);
    }
    dispatch(replaceLocalDeck(getDeckId(localDeck), deck));
    if (userId && uploads?.campaignId.length) {
      await replaceLocalDeckRequest(localDeck.uuid, getDeckId(deck));
      // The campaigns still hold the local deck's contents (and no ArkhamDB owner, so they can't
      // find the deck), so send them the uploaded deck. The upload itself already worked, so a
      // failure here is only logged.
      try {
        await Promise.all(map(uploads.campaignId, campaignId => actions.updateDeck(deck, campaignId)));
      } catch (e) {
        console.log(`Could not update campaigns with uploaded deck: ${e}`);
      }
    }
    return deck;
  };
};


export function incIgnoreDeckSlot(id: DeckId, code: string, limit?: number): UpdateDeckEditCountsAction {
  return {
    type: UPDATE_DECK_EDIT_COUNTS,
    id,
    code: code,
    operation: 'inc',
    limit,
    countType: 'ignoreDeckLimitSlots',
  };
}

export function decIgnoreDeckSlot(id: DeckId, code: string): UpdateDeckEditCountsAction {
  return {
    type: UPDATE_DECK_EDIT_COUNTS,
    id,
    code: code,
    operation: 'dec',
    countType: 'ignoreDeckLimitSlots',
  };
}

export function setIgnoreDeckSlot(id: DeckId, code: string, value: number): UpdateDeckEditCountsAction {
  return {
    type: UPDATE_DECK_EDIT_COUNTS,
    id,
    code: code,
    value,
    operation: 'set',
    countType: 'ignoreDeckLimitSlots',
  };
}

export function incDeckSlot(id: DeckId, code: string, limit: number | undefined, mode?: 'side' | 'extra' | 'ignore'): UpdateDeckEditCountsAction {
  return {
    type: UPDATE_DECK_EDIT_COUNTS,
    id,
    code: code,
    operation: 'inc',
    limit,
    countType: mode === 'ignore' ? 'ignoreDeckLimitSlots' : (mode ?? 'slots'),
  };
}

export function decDeckSlot(id: DeckId, code: string, mode?: 'side' | 'extra' | 'ignore'): UpdateDeckEditCountsAction {
  return {
    type: UPDATE_DECK_EDIT_COUNTS,
    id,
    code: code,
    operation: 'dec',
    countType: mode === 'ignore' ? 'ignoreDeckLimitSlots' : (mode ?? 'slots'),
  };
}


export function incDeckAttachmentSlot(id: DeckId, code: string, limit: number | undefined, attachment_code: string): UpdateDeckEditCountsAction {
  return {
    type: UPDATE_DECK_EDIT_COUNTS,
    id,
    code: code,
    operation: 'inc',
    limit,
    countType: 'attachment',
    attachment_code,
  };
}

export function setDeckSlot(id: DeckId, code: string, value: number, mode?: 'side' | 'extra' | 'ignore'): UpdateDeckEditCountsAction {
  return {
    type: UPDATE_DECK_EDIT_COUNTS,
    id,
    code: code,
    operation: 'set',
    value,
    countType: mode === 'ignore' ? 'ignoreDeckLimitSlots' : (mode ?? 'slots'),
  };
}

export function setDeckTabooSet(id: DeckId, tabooSetId: number): UpdateDeckEditAction {
  return {
    type: UPDATE_DECK_EDIT,
    id,
    updates: {
      tabooSetChange: tabooSetId,
    },
  };
}


export function setDeckDescription(id: DeckId, description: string): UpdateDeckEditAction {
  return {
    type: UPDATE_DECK_EDIT,
    id,
    updates: {
      descriptionChange: description,
    },
  };
}

export function setDeckXpAdjustment(id: DeckId, xpAdjustment: number): UpdateDeckEditAction {
  return {
    type: UPDATE_DECK_EDIT,
    id,
    updates: {
      xpAdjustment,
    },
  };
}

export function updateDeckCustomizationChoice(
  id: DeckId,
  deckEdits: EditDeckState,
  code: string,
  decision: CustomizationDecision
): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch): void => {
    const key = `cus_${code}`;
    const existing = sortBy([
      ...filter(
        parseCustomizationDecision(deckEdits.meta[key]),
        d => d.index !== decision.index
      ),
      decision,
    ], d => d.index);
    const updatedMeta: DeckMeta = { ...deckEdits.meta };
    updatedMeta[key] = flatMap(existing, e => {
      if (!e.spent_xp && !e.choice) {
        return [];
      }
      const parts = [`${e.index}`, `${e.spent_xp}`];
      if (e.choice) {
        parts.push(e.choice);
      }
      return parts.join('|')
    }).join(',');
    dispatch({
      type: UPDATE_DECK_EDIT,
      id,
      updates: {
        meta: updatedMeta,
      },
    });
  };
}

export function updateDeckMeta(
  id: DeckId,
  investigator_code: string,
  deckEdits: EditDeckState,
  updates: {
    key: keyof DeckMeta | string;
    value?: string;
  }[]
): ThunkAction<void, AppState, unknown, Action<string>> {
  return (dispatch): void => {
    const updatedMeta: DeckMeta = { ...deckEdits.meta };
    forEach(updates, update => {
      if (update.value === undefined) {
        delete updatedMeta[update.key];
      } else {
        updatedMeta[update.key] = update.value as any;
        const slotUpdates = specialMetaSlots(investigator_code, update);
        if (slotUpdates) {
          forEach(slotUpdates, (count, code) => {
            dispatch(setDeckSlot(id, code, count));
          });
        }
      }
    });

    dispatch({
      type: UPDATE_DECK_EDIT,
      id,
      updates: {
        meta: ensureConsistentMeta(investigator_code, updatedMeta),
      },
    });
  };
}

export function startDeckEdit(id: DeckId, deck: LatestDeckT, editable: boolean, initialMode: undefined | 'upgrade' | 'edit'): ThunkAction<void, AppState, unknown, StartDeckEditAction> {
  return (dispatch): void => {
    dispatch({
      type: START_DECK_EDIT,
      id,
      deck: deck.deck,
      mode: initialMode,
      editable,
    });
  };
}

export function finishDeckEdit(id: DeckId): FinishDeckEditAction {
  return {
    type: FINISH_DECK_EDIT,
    id,
  };
}

export function resetDeckChecklist(
  id: DeckId
): ResetDeckChecklistAction {
  return {
    type: RESET_DECK_CHECKLIST,
    id,
  };
}

export function setDeckChecklistCard(
  id: DeckId,
  card: string,
  value: number,
  toggle: boolean
): SetDeckChecklistCardAction {
  return {
    type: SET_DECK_CHECKLIST_CARD,
    id,
    card,
    value,
    toggle,
  };
}

export default {
  fetchPrivateDeck,
  fetchPublicDeck,
  replaceLocalDeck,
  removeDeck,
  saveDeckChanges,
  saveDeckUpgrade,
  saveNewDeck,
  saveClonedDeck,
  uploadLocalDeck,
  resetDeckChecklist,
  setDeckChecklistCard,
};
