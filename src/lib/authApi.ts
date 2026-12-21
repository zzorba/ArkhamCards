import { flatMap, filter, keys, map, omit, trim, forEach } from 'lodash';
import { t } from 'ttag';

import { getAccessToken } from './auth';
import { getEnvVar } from './env';
import { Deck, DeckMeta, DeckProblemType, ArkhamDbApiDeck, ArkhamDbDeck } from '@actions/types';

const OAUTH_SITE = getEnvVar('OAUTH_SITE');

const NETWORK_RETRY_DELAY_MS = 2000;

// fetch only rejects when no response came back at all (no signal, DNS failure, etc).
// Idempotent requests get one retry after a short delay before we give up.
async function fetchWithRetry(uri: string, options: RequestInit, idempotent: boolean): Promise<Response> {
  try {
    return await fetch(uri, options);
  } catch (e) {
    console.log(e);
    if (idempotent) {
      await new Promise(resolve => setTimeout(resolve, NETWORK_RETRY_DELAY_MS));
      try {
        return await fetch(uri, options);
      } catch (retryError) {
        console.log(retryError);
      }
    }
    throw new Error(t`Could not reach ArkhamDB. Please check your connection and try again.`);
  }
}

async function fetchArkhamDb(uri: string, options: RequestInit, idempotent: boolean): Promise<Response> {
  const response = await fetchWithRetry(uri, options, idempotent);
  if (response.status === 401) {
    // The token was revoked or rejected (its JSON error body must not be read as data).
    throw new Error('badAccessToken');
  }
  return response;
}

interface Params {
  [key: string]: string | number;
}

function cleanDeck(apiDeck: ArkhamDbApiDeck): ArkhamDbDeck {
  const deck: ArkhamDbDeck = {
    ...omit(apiDeck, ['previous_deck', 'next_deck', 'xp_spent']),
    local: undefined,
    uuid: undefined,
    spentXp: apiDeck.xp_spent,
  };
  if (!deck.ignoreDeckLimitSlots) {
    deck.ignoreDeckLimitSlots = {};
  }
  if (deck.meta && typeof(deck.meta) === 'string') {
    try {
      deck.meta = JSON.parse(deck.meta);
    } catch (e) {
      deck.meta = {};
    }
  }
  if (deck.tags) {
    if (deck.tags === '{}') {
      deck.tags = undefined;
    } else {
      try {
        deck.tags = filter(map(deck.tags.split(/[, ]/), x => trim(x)), x => !!x).join(' ');
      } catch (e) {
        deck.tags = undefined;
      }
    }
  }
  const slots = deck.slots;
  if (slots) {
    forEach(Object.keys(slots), code => {
      if ((slots[code] ?? 0) < 0) {
        slots[code] = 0;
      }
    });
  }
  if (apiDeck.previous_deck) {
    deck.previousDeckId = {
      id: apiDeck.previous_deck,
      arkhamdb_user: apiDeck.user_id,
      local: false,
      uuid: `${apiDeck.previous_deck}`,
    };
  }
  if (apiDeck.next_deck) {
    deck.nextDeckId = {
      id: apiDeck.next_deck,
      arkhamdb_user: apiDeck.user_id,
      local: false,
      uuid: `${apiDeck.next_deck}`,
    };
  }
  return deck;
}

interface DecksResponse {
  cacheHit: boolean;
  lastModified?: string;
  decks?: ArkhamDbDeck[];
}

export async function decks(existingLastModified?: string): Promise<DecksResponse> {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error('badAccessToken');
  }
  const uri = `${OAUTH_SITE}api/oauth2/decks?access_token=${accessToken}`;
  const headers = new Headers();
  if (existingLastModified) {
    headers.append('If-Modified-Since', existingLastModified);
  } else {
    headers.append('cache-control', 'no-cache');
    headers.append('pragma', 'no-cache');
  }
  const options: RequestInit = {
    method: 'GET',
    headers,
  };
  const response = await fetchArkhamDb(uri, options, true);
  if (response.status === 304) {
    const result: DecksResponse = {
      cacheHit: true,
    };
    return Promise.resolve(result);
  }
  if (response.status !== 200) {
    throw new Error(`Non-200 Status: ${response.status}`);
  }
  const lastModified = response.headers.get('Last-Modified');
  const json = await response.json();
  const result: DecksResponse = {
    cacheHit: false,
    lastModified: lastModified || undefined,
    decks: flatMap(json || [], deck => {
      if (deck && deck.id && deck.name && deck.slots) {
        return cleanDeck(deck);
      }
      return [];
    }),
  };
  return result;
}

export async function loadDeck(id: number): Promise<ArkhamDbDeck> {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error('badAccessToken');
  }
  const uri = `${OAUTH_SITE}api/oauth2/deck/load/${id}?access_token=${accessToken}`;
  const response = await fetchArkhamDb(uri, {
    method: 'GET',
  }, true);
  if (response.status === 500) {
    throw new Error('Not Found');
  }
  if (response.status !== 200) {
    throw new Error('Invalid Deck Status');
  }
  const deck: ArkhamDbApiDeck = await response.json();
  if (deck && deck.id && deck.name && deck.slots) {
    return cleanDeck(deck);
  }
  throw new Error('Invalid Deck Response');
}

export async function deleteDeck(id: number, deleteAllVersion: boolean): Promise<boolean> {
  const accessToken = await getAccessToken()
  if (!accessToken) {
    throw new Error('badAccessToken');
  }
  let uri = `${OAUTH_SITE}api/oauth2/deck/delete/${id}?access_token=${accessToken}`;
  if (deleteAllVersion) {
    uri += '&all';
  }
  const response = await fetchArkhamDb(uri, {
    method: 'DELETE',
  }, true);
  if (response.status === 500) {
    throw new Error('Not Found');
  }
  if (response.status !== 200) {
    throw new Error('Invalid Deck Status');
  }
  return await response.json();
}

function encodeParams(params: { [key: string]: string | number }) {
  return map(keys(params), key => {
    return `${encodeURIComponent(key)}=${encodeURIComponent(`${params[key]}`)}`;
  }).join('&');
}

export async function newCustomDeck(
  investigator: string,
  name: string,
  slots: { [code: string]: number },
  ignoreDeckLimitSlots: { [code: string]: number },
  problem: DeckProblemType | undefined,
  tabooSetId: number | undefined,
  meta: DeckMeta | undefined,
  description: string | undefined,
  tags: string | undefined
) {
  try {
    const deck = await newDeck(investigator, name, tabooSetId);
    return await saveDeck(
      (deck as ArkhamDbDeck).id,
      deck.name,
      slots,
      ignoreDeckLimitSlots,
      problem || '',
      0,
      0,
      tabooSetId,
      meta,
      description,
      undefined,
      tags
    );
  } catch (e) {
    console.log(e);
    throw e;
  }
}

export async function newDeck(investigator: string, name: string, tabooSetId?: number): Promise<ArkhamDbDeck> {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error('badAccessToken');
  }
  const uri = `${OAUTH_SITE}api/oauth2/deck/new?access_token=${accessToken}`;
  const params: Params = {
    investigator: investigator,
    name: name,
  };
  if (tabooSetId) {
    params.taboo = tabooSetId;
  }
  const response = await fetchArkhamDb(uri, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
    },
    body: encodeParams(params),
  }, false);
  try {
    const json = await response.json();
    if (!json.success) {
      throw new Error(json.msg);
    }
    return await loadDeck(json.msg);
  } catch (e) {
    console.log(e);
    throw e;
  }
}

export async function saveDeck(
  id: number,
  name: string,
  slots: { [code: string]: number },
  ignoreDeckLimitSlots: { [code: string]: number },
  problem: string,
  spentXp: number,
  xpAdjustment: number | undefined,
  tabooSetId: number | undefined,
  meta: DeckMeta | undefined,
  description_md: string | undefined,
  side: { [code: string]: number } | undefined,
  tags: string | undefined
): Promise<Deck> {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error('badAccessToken');
  }
  const uri = `${OAUTH_SITE}api/oauth2/deck/save/${id}?access_token=${accessToken}`;
  const bodyParams: Params = {
    name: name,
    slots: JSON.stringify(slots),
    problem: problem,
    xp_spent: spentXp,
    xp_adjustment: xpAdjustment || 0,
  };
  if (meta) {
    bodyParams.meta = JSON.stringify(meta);
  }
  if (tabooSetId) {
    bodyParams.taboo = tabooSetId;
  }
  if (ignoreDeckLimitSlots && keys(ignoreDeckLimitSlots).length) {
    bodyParams.ignored = JSON.stringify(ignoreDeckLimitSlots);
  }
  if (description_md !== undefined) {
    bodyParams.description_md = description_md;
  }
  if (side !== undefined) {
    bodyParams.side = JSON.stringify(side);
  }
  if (tags !== undefined) {
    bodyParams.tags = tags;
  }
  const body = encodeParams(bodyParams);
  const json = await fetchArkhamDb(uri, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
    },
    body,
  }, true).then(response => {
    if (response.status !== 200) {
      throw new Error(`Non-200 Status: ${response.status}`);
    }
    return response.json();
  }, err => {
    return {
      success: false,
      msg: err.message || err,
    };
  });

  if (!json.success) {
    throw new Error(json.msg);
  }
  return loadDeck(json.msg);
}

export interface UpgradeDeckResult {
  deck: Deck;
  upgradedDeck: Deck;
}

export async function upgradeDeck(
  id: number,
  xp: number,
  exiles?: string
): Promise<UpgradeDeckResult> {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error('badAccessToken');
  }
  const uri = `${OAUTH_SITE}api/oauth2/deck/upgrade/${id}?access_token=${accessToken}`;
  const params: Params = {
    xp: xp,
  };
  if (exiles) {
    params.exiles = exiles;
  }
  const body = encodeParams(params);
  const json = await fetchArkhamDb(uri, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
    },
    body,
  }, false).then(response => {
    if (response.status !== 200) {
      throw new Error(`Non-200 Status: ${response.status}`);
    }
    return response.json();
  }, err => {
    console.log(err.message || err);
    return {
      success: false,
      msg: err.message || err,
    };
  });

  if (!json.success) {
    throw new Error(json.msg);
  }
  return Promise.all([loadDeck(id), loadDeck(json.msg)]).then(values => {
    return {
      deck: values[0],
      upgradedDeck: values[1],
    };
  });
}

export default {
  decks,
  loadDeck,
  deleteDeck,
  saveDeck,
  upgradeDeck,
  newDeck,
  newCustomDeck,
};
