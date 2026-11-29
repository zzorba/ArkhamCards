import {
  RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import useDebouncedEffect from 'use-debounced-effect-hook';

import {
  find,
  forEach,
  keys,
  range,
  uniq,
  flatMap,
} from 'lodash';
import deepEqual from 'deep-equal';
import { ngettext, msgid, t } from 'ttag';
import { useDispatch, useSelector } from 'react-redux';
import useArkhamBuildCustomCards from '@data/hooks/useArkhamBuildCustomCards';

import { useAppDispatch } from '@app/store';
import {
  arkhamBuildArkhamDbUuid,
  arkhamBuildDeckId,
  CampaignId,
  Customizations,
  Deck,
  DeckId,
  EditDeckState,
  isArkhamBuildDeck,
  isArkhamDbDeckId,
  ParsedDeck,
  Slots,
} from '@actions/types';
import { useDeck } from '@data/hooks';
import {
  Toggles,
  useComponentVisible,
  useDeckWithFetch,
  usePlayerCardsFunc,
} from '@components/core/hooks';
import {
  finishDeckEdit,
  startDeckEdit,
} from '@components/deck/actions';
import { CardsMap } from '@data/types/Card';
import {
  parseMetaSlots,
  parseCustomizationDecision,
  parseCustomizations,
  parseDeck,
} from '@lib/parseDeck';
import { AppState, makeDeckEditsSelector } from '@reducers';
import { DeckActions } from '@data/remote/decks';
import LatestDeckT from '@data/interfaces/LatestDeckT';
import ArkhamCardsAuthContext from '@lib/ArkhamCardsAuthContext';
import { RANDOM_BASIC_WEAKNESS, RAVEN_QUILL_CODE } from '@app_constants';
import { ShowAlert } from './dialogs';
import useSingleCard from '@components/card/useSingleCard';
import { useCardMap } from '@components/card/useCardList';
import LanguageContext from '@lib/i18n/LanguageContext';
import { PARALLEL_JIM_CODE } from '@data/deck/specialMetaSlots';
import { DeckEditContext } from './DeckEditContext';
import { useNavigation } from '@react-navigation/native';

export function xpString(xp: number): string {
  return ngettext(msgid`${xp} XP`, `${xp} XP`, xp);
}
export function useDeckXpStrings(
  parsedDeck?: ParsedDeck,
  totalXp?: boolean
): [string | undefined, string | undefined] {
  return useMemo(() => {
    if (!parsedDeck) {
      return [undefined, undefined];
    }
    if (parsedDeck.deck?.previousDeckId) {
      const adjustedXp = totalXp
        ? parsedDeck.experience
        : parsedDeck.availableExperience;
      const unspent =
        parsedDeck.availableExperience - (parsedDeck.changes?.spentXp || 0);
      if (unspent === 0) {
        return [xpString(adjustedXp), t`0 unspent`];
      }
      if (unspent < 0) {
        const overspent = Math.abs(unspent);
        return [xpString(adjustedXp), t`${overspent} overspent`];
      }
      const unspentXpStr = unspent;
      return [
        xpString(adjustedXp),
        ngettext(
          msgid`${unspentXpStr} unspent`,
          `${unspentXpStr} unspent`,
          unspent
        ),
      ];
    }
    const adjustedXp = parsedDeck.experience;
    return [xpString(adjustedXp), undefined];
  }, [parsedDeck, totalXp]);
}

export function useSimpleDeckEdits(
  id: DeckId | undefined
): EditDeckState | undefined {
  const deckEditsSelector = useMemo(makeDeckEditsSelector, []);
  return useSelector((state: AppState) => deckEditsSelector(state, id));
}

export function useLiveCustomizations(
  deck: LatestDeckT | undefined,
): Customizations | undefined {
  const { deckEdits } = useContext(DeckEditContext);
  const meta = deckEdits?.meta;
  const slots = deckEdits?.slots;
  const ravenChoice = meta?.[`cus_${RAVEN_QUILL_CODE}`];
  const codes = useMemo(() => {
    const ravenQuillChoices = flatMap(
      parseCustomizationDecision(ravenChoice),
      (choice) => {
        if (!choice.choice) {
          return [];
        }
        return choice.choice?.split('^') || [];
      }
    );
    const slotCodes = slots ? keys(slots) : [];
    return [...ravenQuillChoices, ...slotCodes];
  }, [slots, ravenChoice]);
  const [cards] = useCardMap(
    codes,
    'player',
    false,
    deckEdits?.tabooSetChange !== undefined
      ? deckEdits.tabooSetChange
      : deck?.deck.taboo_id
  );
  const previousMeta = deck?.previousDeck?.meta;
  return useMemo(() => {
    if (!meta || !slots || !cards) {
      return undefined;
    }
    return parseCustomizations(
      meta,
      slots,
      cards,
      previousMeta,
      deck?.previousDeck?.slots
    )[0];
  }, [meta, slots, previousMeta, cards, deck?.previousDeck?.slots]);
}

export function useDeckEdits(
  id: DeckId | undefined,
  initialDeck?: LatestDeckT,
  initialMode?: 'edit' | 'upgrade'
): [EditDeckState | undefined, RefObject<EditDeckState | undefined>] {
  const dispatch = useAppDispatch();
  const { userId } = useContext(ArkhamCardsAuthContext);
  const [mode, setMode] = useState(initialMode);
  useEffect(() => {
    if (initialDeck && id !== undefined) {
      const editable =
        !initialDeck.owner?.id || !userId || initialDeck.owner.id === userId;
      dispatch(startDeckEdit(id, initialDeck, editable, mode));
      setMode(undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDeck, id]);
  useEffect(() => {
    if (initialDeck && id !== undefined) {
      return () => {
        dispatch(finishDeckEdit(id));
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const otherDeckEdits: EditDeckState | undefined = useMemo(() => {
    if (userId && initialDeck?.owner?.id && userId !== initialDeck.owner.id) {
      return {
        xpAdjustment: initialDeck.deck.xp_adjustment || 0,
        slots: initialDeck.deck.slots || {},
        ignoreDeckLimitSlots: initialDeck.deck.ignoreDeckLimitSlots || {},
        meta: initialDeck.deck.meta || {},
        side: initialDeck.deck.sideSlots || {},
        mode: 'view',
        editable: false,
      };
    }
    return undefined;
  }, [userId, initialDeck]);
  const reduxDeckEdits = useSimpleDeckEdits(id);
  const deckEditsRef = useRef<EditDeckState>(undefined);
  const deckEdits = otherDeckEdits || reduxDeckEdits;
  useEffect(() => {
    deckEditsRef.current = deckEdits;
  }, [deckEdits]);
  return [deckEdits, deckEditsRef];
}

export interface ParsedDeckResults {
  id: DeckId | undefined;
  deck?: Deck;
  deckT?: LatestDeckT;
  cards?: CardsMap;
  previousDeck?: Deck;
  deckEdits?: EditDeckState;
  deckEditsRef: RefObject<EditDeckState | undefined>;
  tabooSetId: number;
  visible: boolean;
  editable: boolean;
  parsedDeck?: ParsedDeck;
  parsedDeckRef: RefObject<ParsedDeck | undefined>;
  mode: 'upgrade' | 'edit' | 'view';
  cardsMissing: boolean;
  dirty: RefObject<boolean>;
}

const EMPTY_CARD_CODES: string[] = [];

function useParsedDeckHelper(
  id: DeckId | undefined,
  deck: LatestDeckT | undefined,
  {
    initialMode,
    fetchIfMissing,
    waitForEdits,
  }: {
    fetchIfMissing?: boolean;
    waitForEdits?: boolean;
    initialMode?: 'upgrade' | 'edit';
  } = {}
): ParsedDeckResults {
  // Custom cards from arkham.build decks must be in the database before we look up cards.
  const customCardCodes = useArkhamBuildCustomCards(deck?.deck);
  const dirtyRef = useRef<boolean>(true);
  const [deckEdits, deckEditsRef] = useDeckEdits(
    id,
    fetchIfMissing ? deck : undefined,
    initialMode
  );
  const tabooSetId =
    deckEdits?.tabooSetChange !== undefined
      ? deckEdits.tabooSetChange
      : deck?.deck.taboo_id || 0;

  const ravenQuillMeta = deckEdits?.meta[`cus_${RAVEN_QUILL_CODE}`];
  const ravenQuillChoices = useMemo(() => flatMap(
    parseCustomizationDecision(ravenQuillMeta),
    (choice) => {
      if (!choice.choice) {
        return [];
      }
      return choice.choice?.split('^') || [];
    }
  ), [ravenQuillMeta])
  const alternateBack = deckEdits?.meta.alternate_back;
  const alternateFront = deckEdits?.meta.alternate_front;
  const extraDeck = deckEdits?.meta.extra_deck
  const extraDeckCodes = useMemo(() => alternateBack === PARALLEL_JIM_CODE ?
    [
      ...keys(parseMetaSlots(deck?.deck.meta?.extra_deck)),
      ...keys(parseMetaSlots(extraDeck)),
      ...keys(parseMetaSlots(deck?.previousDeck?.meta?.extra_deck)),
    ] : [], [extraDeck, alternateBack, deck]);
  const allCardCodes = useMemo(() => uniq([
    ...(deck ? [deck.investigator] : []),
    ...(deck ? keys(deck.deck.slots) : []),
    ...(deck ? keys(deck.deck.sideSlots) : []),
    ...(deck ? keys(deck.deck.ignoreDeckLimitSlots) : []),
    ...keys(deckEdits?.side),
    ...keys(deckEdits?.slots),
    ...keys(deckEdits?.ignoreDeckLimitSlots),
    ...(alternateBack ? [alternateBack] : []),
    ...(alternateFront ? [alternateFront] : []),
    ...extraDeckCodes,
    ...keys(deck?.previousDeck?.slots || {}),
    ...keys(deck?.previousDeck?.ignoreDeckLimitSlots || {}),
    ...ravenQuillChoices,
  ]), [deckEdits?.side, deckEdits?.slots, deckEdits?.ignoreDeckLimitSlots, deck, ravenQuillChoices, extraDeckCodes, alternateBack, alternateFront]);
  const [loadedCards, cardsLoading, cardsMissing] = usePlayerCardsFunc(
    () => customCardCodes ? allCardCodes : EMPTY_CARD_CODES,
    [allCardCodes, customCardCodes],
    false,
    tabooSetId,
  );
  // Until the custom cards have been written and then fetched, treat cards as still loading.
  const cards = useMemo(() => {
    if (!customCardCodes || !loadedCards) {
      return undefined;
    }
    if (find(customCardCodes, code => !loadedCards[code] && allCardCodes.indexOf(code) !== -1)) {
      return undefined;
    }
    return loadedCards;
  }, [customCardCodes, loadedCards, allCardCodes]);
  const visible = useComponentVisible();
  const initialized = useRef(false);
  const [parsedDeck, setParsedDeck] = useState<ParsedDeck | undefined>(
    undefined
  );
  const parsedDeckRef = useRef<ParsedDeck | undefined>(parsedDeck);
  const { listSeperator } = useContext(LanguageContext);
  useEffect(() => {
    if (
      deck &&
      cards &&
      fetchIfMissing &&
      !parsedDeck &&
      !initialized.current &&
      (deckEdits || !waitForEdits)
    ) {
      initialized.current = true;
      const pd = parseDeck(
        deck.deck.investigator_code,
        deck.deck.meta || {},
        deck.deck.slots || {},
        deck.deck.ignoreDeckLimitSlots,
        deck.deck.sideSlots || {},
        cards,
        listSeperator,
        deck.previousDeck,
        deck.deck.xp_adjustment || 0,
        deck.deck
      );
      parsedDeckRef.current = pd;
      setParsedDeck(pd);
    }
  }, [deck, deckEdits, waitForEdits, cards, fetchIfMissing, listSeperator, parsedDeck]);

  useDebouncedEffect(
    () => {
      if (cards && visible && deckEdits && deck) {
        const pd = parseDeck(
          deck.deck.investigator_code,
          deckEdits.meta,
          deckEdits.slots,
          deckEdits.ignoreDeckLimitSlots,
          deckEdits.side,
          cards,
          listSeperator,
          deck.previousDeck,
          deckEdits.xpAdjustment,
          deck.deck
        );
        parsedDeckRef.current = pd;
        dirtyRef.current = false;
        setParsedDeck(pd);
      } else {
        dirtyRef.current = true;
      }
    },
    [cards, deck, listSeperator, deckEdits, visible],
    200
  );
  return {
    id,
    deck: deck?.deck,
    deckT: deck,
    cards,
    previousDeck: deck?.previousDeck,
    tabooSetId,
    deckEdits,
    deckEditsRef,
    visible,
    parsedDeck,
    parsedDeckRef,
    editable: !!deckEdits?.editable,
    mode: deckEdits?.mode || initialMode || 'view',
    cardsMissing: !cardsLoading && cardsMissing,
    dirty: dirtyRef,
  };
}

/**
 * A deck opened by its ArkhamDB id (e.g. from a campaign) uses the copy that arkham.build
 * serves when we have one, so it is viewed and saved as that arkham.build deck.
 */
export function usePreferredDeckId(id: DeckId): DeckId {
  const copyUuid = isArkhamDbDeckId(id) ? arkhamBuildArkhamDbUuid(id.id) : undefined;
  const copyUser = useSelector((state: AppState) => {
    const copy = copyUuid ? state.decks.all[copyUuid] : undefined;
    return copy && isArkhamBuildDeck(copy) ? copy.arkhambuild_user : undefined;
  });
  const copyOwner = useSelector((state: AppState) => {
    const copy = copyUuid ? state.decks.all[copyUuid] : undefined;
    return copy && isArkhamBuildDeck(copy) ? copy.arkhamdb_owner : undefined;
  });
  return useMemo(() => {
    if (!copyUser || !isArkhamDbDeckId(id)) {
      return id;
    }
    return arkhamBuildDeckId(copyUser, `${id.id}`, 'arkhamdb', copyOwner);
  }, [id, copyUser, copyOwner]);
}

export function useParsedDeckWithFetch(
  id: DeckId,
  actions: DeckActions,
  initialMode?: 'upgrade' | 'edit'
): ParsedDeckResults {
  const deck = useDeckWithFetch(id, actions);
  return useParsedDeckHelper(id, deck, {
    initialMode,
    fetchIfMissing: true,
    waitForEdits: true,
  });
}

export function useParsedDeck(
  id: DeckId | undefined,
  initialMode?: 'upgrade' | 'edit'
): ParsedDeckResults {
  const deck = useDeck(id);
  return useParsedDeckHelper(id, deck, { initialMode });
}

export interface DeckEditState {
  slotDeltas: {
    removals: Slots;
    additions: Slots;
    ignoreDeckLimitChanged: boolean;
  };
  hasPendingEdits: boolean;
  addedBasicWeaknesses: string[];
  mode: 'edit' | 'upgrade' | 'view';
}

export function useDeckEditState({
  deck,
  visible,
  deckEdits,
  cards,
  mode,
}: ParsedDeckResults): DeckEditState {
  const [hasPendingEdits, setHasPendingEdits] = useState(false);
  const [slotDeltas, setSlotDeltas] = useState<{
    removals: Slots;
    additions: Slots;
    ignoreDeckLimitChanged: boolean;
    sideChanged: boolean;
  }>({
    removals: {},
    additions: {},
    ignoreDeckLimitChanged: false,
    sideChanged: false,
  });

  useEffect(() => {
    if (!visible || !deck || !deckEdits) {
      return;
    }
    const slotDeltas: {
      removals: Slots;
      additions: Slots;
      ignoreDeckLimitChanged: boolean;
      sideChanged: boolean;
    } = {
      removals: {},
      additions: {},
      ignoreDeckLimitChanged: false,
      sideChanged: !!find(
        uniq([...keys(deck.sideSlots || {}), ...keys(deckEdits.side)]),
        (code) => {
          return (deck.sideSlots?.[code] || 0) !== (deckEdits.side[code] || 0);
        }
      ),
    };
    forEach(deck.slots, (deckCount, code) => {
      const currentDeckCount = deckEdits.slots[code] || 0;
      if (deckCount > currentDeckCount) {
        slotDeltas.removals[code] = deckCount - currentDeckCount;
      }
    });
    forEach(deckEdits.slots, (currentCount, code) => {
      const ogDeckCount = deck.slots?.[code] || 0;
      if (ogDeckCount < currentCount) {
        slotDeltas.additions[code] = currentCount - ogDeckCount;
      }
      const ogIgnoreCount = (deck.ignoreDeckLimitSlots || {})[code] || 0;
      if (ogIgnoreCount !== (deckEdits.ignoreDeckLimitSlots[code] || 0)) {
        slotDeltas.ignoreDeckLimitChanged = true;
      }
    });

    const originalTabooSet: number = deck.taboo_id || 0;
    const metaChanged = !deepEqual(deckEdits.meta, deck.meta || {});
    setHasPendingEdits(
      (deckEdits.nameChange && deck.name !== deckEdits.nameChange) ||
        (deckEdits.tagsChange !== undefined &&
          deck.tags !== deckEdits.tagsChange) ||
        (deckEdits.descriptionChange &&
          deck.description_md !== deckEdits.descriptionChange) ||
        (deckEdits.tabooSetChange !== undefined &&
          originalTabooSet !== deckEdits.tabooSetChange) ||
        (deck.previousDeckId &&
          (deck.xp_adjustment || 0) !== deckEdits.xpAdjustment) ||
        keys(slotDeltas.removals).length > 0 ||
        keys(slotDeltas.additions).length > 0 ||
        slotDeltas.ignoreDeckLimitChanged ||
        slotDeltas.sideChanged ||
        metaChanged
    );
    setSlotDeltas(slotDeltas);
  }, [deck, deckEdits, visible]);

  const addedBasicWeaknesses = useMemo(() => {
    if (!cards || !deck) {
      return [];
    }
    const addedWeaknesses: string[] = [];
    forEach(slotDeltas.additions, (addition, code) => {
      const card = cards[code];
      if (card && card.subtype_code === 'basicweakness') {
        forEach(range(0, addition), () => addedWeaknesses.push(code));
      }
    });
    return addedWeaknesses;
  }, [deck, cards, slotDeltas]);

  return {
    slotDeltas,
    addedBasicWeaknesses,
    hasPendingEdits,
    mode: hasPendingEdits && mode === 'view' ? 'edit' : mode,
  };
}

export function useShowDrawWeakness({
  id,
  campaignId,
  deck,
  showAlert,
  deckEditsRef,
  assignedWeaknesses,
}: {
  id: DeckId;
  showAlert: ShowAlert;
  deck: LatestDeckT | undefined;
  campaignId?: CampaignId;
  deckEditsRef: RefObject<EditDeckState | undefined>;
  assignedWeaknesses?: string[];
}): (alwaysReplaceRandomBasicWeakness?: boolean) => void {
  const navigation = useNavigation();
  const [investigator] = useSingleCard(
    deck?.investigator,
    'player',
    deck?.deck.taboo_id || 0
  );
  const [unsavedAssignedWeaknesses, setUnsavedAssignedWeaknesses] = useState<
    string[]
  >(assignedWeaknesses || []);
  const dispatch = useDispatch();
  const saveWeakness = useCallback(
    (code: string, replaceRandomBasicWeakness: boolean) => {
      if (!deckEditsRef.current) {
        return;
      }
      if (
        replaceRandomBasicWeakness &&
        deckEditsRef.current.slots[RANDOM_BASIC_WEAKNESS] > 0
      ) {
        dispatch({
          type: 'UPDATE_DECK_EDIT_COUNTS',
          countType: 'slots',
          operation: 'dec',
          id,
          code: RANDOM_BASIC_WEAKNESS,
        });
      }
      dispatch({
        type: 'UPDATE_DECK_EDIT_COUNTS',
        countType: 'slots',
        operation: 'inc',
        id,
        code,
      });
      setUnsavedAssignedWeaknesses([...unsavedAssignedWeaknesses, code]);
    },
    [
      unsavedAssignedWeaknesses,
      id,
      deckEditsRef,
      dispatch,
      setUnsavedAssignedWeaknesses,
    ]
  );

  const editCollection = useCallback(() => {
    navigation.navigate('My.Collection', {});
  }, [navigation]);

  const showWeaknessDialog = useCallback(
    (alwaysReplaceRandomBasicWeakness?: boolean) => {
      if (!deckEditsRef.current) {
        return;
      }
      navigation.navigate('Weakness.Draw', {
        investigator,
        slots: deckEditsRef.current.slots,
        saveWeakness,
        alwaysReplaceRandomBasicWeakness,
      });
    },
    [navigation, investigator, deckEditsRef, saveWeakness]
  );
  const drawWeakness = useCallback(
    (alwaysReplaceRandomBasicWeakness?: boolean) => {
      showAlert(
        t`Draw Basic Weakness`,
        t`This deck does not seem to be part of a campaign yet.\n\nIf you add this deck to a campaign, the app can keep track of the available weaknesses between multiple decks.\n\nOtherwise, you can draw random weaknesses from your entire collection.`,
        [
          {
            text: t`Draw From Collection`,
            icon: 'draw',
            style: 'default',
            onPress: () => showWeaknessDialog(alwaysReplaceRandomBasicWeakness),
          },
          { text: t`Edit Collection`, icon: 'edit', onPress: editCollection },
          { text: t`Cancel`, style: 'cancel' },
        ]
      );
    },
    [showWeaknessDialog, editCollection, showAlert]
  );

  const showCampaignWeaknessDialog = useCallback(
    (alwaysReplaceRandomBasicWeakness?: boolean) => {
      if (!campaignId || !deckEditsRef.current) {
        return;
      }
      navigation.navigate('Dialog.CampaignDrawWeakness', {
        campaignId,
        deckSlots: deckEditsRef.current.slots,
        saveWeakness,
        unsavedAssignedCards: unsavedAssignedWeaknesses,
        alwaysReplaceRandomBasicWeakness,
        investigator,
      });
    },
    [
      navigation,
      campaignId,
      investigator,
      deckEditsRef,
      unsavedAssignedWeaknesses,
      saveWeakness,
    ]
  );

  return campaignId ? showCampaignWeaknessDialog : drawWeakness;
}

interface UpdateDeckAction {
  type: 'update-deck';
  initialTags: string[];
}

interface SetToggleAction {
  type: 'set-toggle';
  key: string | number;
  value: boolean;
}

interface ToggleAction {
  type: 'toggle';
  key: string;
}

interface DeckTagsState {
  deckTags: Toggles;
  initialTags: string[];
  dirty: boolean;
}

type DeckTagsAction = UpdateDeckAction | SetToggleAction | ToggleAction;

function isDirty(originalDeckTags: string[], tags: Toggles) {
  return (
    !!find(originalDeckTags, (t) => !tags[t]) ||
    !!find(
      tags,
      (value, t) => !!value && !find(originalDeckTags, (t2) => t === t2)
    )
  );
}

interface DeckTagsResult {
  deckTags: Toggles;
  toggleDeckTag: (tag: string) => void;
  setDeckTag: (tag: string, value: boolean) => void;
  setInitialTags: (tags: string[]) => void;
  dirty: boolean;
}

export function useDeckTags(): DeckTagsResult {
  const [{ deckTags, dirty }, updateTags] = useReducer(
    (state: DeckTagsState, action: DeckTagsAction): DeckTagsState => {
      switch (action.type) {
        case 'set-toggle':
        case 'toggle': {
          const toggles = {
            ...state.deckTags,
            [action.key]:
              action.type === 'set-toggle'
                ? action.value
                : !state.deckTags[action.key],
          };
          return {
            initialTags: state.initialTags,
            deckTags: toggles,
            dirty: isDirty(state.initialTags, toggles),
          };
        }
        case 'update-deck': {
          const toggles: Toggles = {};
          forEach(action.initialTags, (t) => {
            toggles[t] = true;
          });
          return {
            initialTags: action.initialTags,
            deckTags: toggles,
            dirty: false,
          };
        }
      }
    },
    { initialTags: [], deckTags: {}, dirty: false }
  );
  const toggleDeckTag = useCallback(
    (tag: string) => {
      updateTags({ type: 'toggle', key: tag });
    },
    [updateTags]
  );
  const setDeckTag = useCallback(
    (tag: string, value: boolean) => {
      updateTags({ type: 'set-toggle', key: tag, value });
    },
    [updateTags]
  );
  const setInitialTags = useCallback(
    (initialTags: string[]) => {
      updateTags({ type: 'update-deck', initialTags });
    },
    [updateTags]
  );
  return {
    deckTags,
    dirty,
    toggleDeckTag,
    setDeckTag,
    setInitialTags,
  };
}
