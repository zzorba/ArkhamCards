import React, { RefObject, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRoute, RouteProp, useNavigation, usePreventRemove } from '@react-navigation/native';
import { RootStackParamList } from '@navigation/types';
import { find, forEach, flatMap, uniqBy, keys, map, filter, sortBy } from 'lodash';
import {
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
} from 'react-native';
import { Action } from 'redux';
import { ThunkDispatch } from 'redux-thunk';
import { useDispatch, useSelector } from 'react-redux';
import { ngettext, msgid, t, c } from 'ttag';
import SideMenu from 'react-native-side-menu-updated';
import { FloatingAction } from 'react-native-floating-action';
import { format } from 'date-fns';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import MenuButton from '@components/core/MenuButton';
import BasicButton from '@components/core/BasicButton';
import withLoginState, { LoginStateProps } from '@components/core/withLoginState';
import useCopyDeckDialog from '@components/deck/useCopyDeckDialog';
import { deleteDeckAction } from '@components/deck/actions';
import { CampaignId, CardId, DeckId, DEFAULT_SORT, EditDeckState, getDeckId, INVESTIGATOR_PROBLEM, isArkhamBuildArkhamDbDeck, isArkhamBuildDeck, isArkhamBuildDeckId, TOO_FEW_CARDS, UPDATE_DECK_EDIT } from '@actions/types';
import Card from '@data/types/Card';
import DeckViewTab from './DeckViewTab';
import { PreLoadedDeckNavFooter } from '@components/deck/DeckNavFooter';
import { AppState, getShowCustomContent } from '@reducers';
import space, { xs, s } from '@styles/space';
import COLORS from '@styles/colors';
import { showCardCharts, showDrawSimulator } from '@components/nav/helper';
import StyleContext from '@styles/StyleContext';
import { useParsedDeckWithFetch, usePreferredDeckId, useShowDrawWeakness } from '@components/deck/hooks';
import { useAdjustXpDialog, AlertButton, useAlertDialog, useBasicDialog, useSaveDialog, useSimpleTextDialog, useUploadLocalDeckDialog, useDialog } from '@components/deck/dialogs';
import { Toggles, useBackButton, useCopyAction, useEffectUpdate, useFlag, useRequiredCards, useSettingValue, useTabooSet, useToggles } from '@components/core/hooks';
import DeckBubbleHeader from '@components/deck/section/DeckBubbleHeader';
import { CUSTOM_INVESTIGATOR } from '@app_constants';
import { arkhamBuildLogin } from '@actions';
import AppIcon from '@icons/AppIcon';
import LoadingSpinner from '@components/core/LoadingSpinner';
import HeaderButton from '@components/core/HeaderButton';
import HeaderTitle from '@components/core/HeaderTitle';
import DeckButton from '@components/deck/controls/DeckButton';
import DeckProblemBanner from '@components/deck/DeckProblemBanner';
import ArkhamCardsAuthContext from '@lib/ArkhamCardsAuthContext';
import { useCampaign, useMyDecks } from '@data/hooks';
import { DeckActions, useDeckActions } from '@data/remote/decks';
import LanguageContext from '@lib/i18n/LanguageContext';
import { useBondedFromCards } from '@components/card/CardDetailView/BondedCardsComponent';
import FilterBuilder from '@lib/filters';
import useCardsFromQuery from '@components/card/useCardsFromQuery';
import ArkhamButton from '@components/core/ArkhamButton';
import { localizeTag, tagKey } from '@components/deck/TagChiclet';
import LatestDeckT from '@data/interfaces/LatestDeckT';
import useTagPile from '@components/deck/useTagPile';
import { PARALLEL_JIM_CODE } from '@data/deck/specialMetaSlots';
import { parseMetaSlots } from '@lib/parseDeck';
import { ParsedDeckContextProvider } from '../DeckEditContext';
import { ListCard } from '@data/types/ListCard';
import { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { coloredHeaderButtonOptions } from '@navigation/headerOptions';
import { withCachedCards } from '@data/sqlite/withCachedCards';

export interface DeckDetailProps {
  id: DeckId;
  initialMode?: 'upgrade' | 'edit';
  title?: string;
  subtitle?: string;
  campaignId: CampaignId | undefined;
  modal?: boolean;
  fromCampaign?: boolean;
  headerBackgroundColor?: string;
}

const SHOW_DRAFT_CARDS = true;

// Props no longer needed since we get everything from route params
type DeckDispatch = ThunkDispatch<AppState, unknown, Action<string>>;

function formatTabooStart(date_start: string | undefined, locale: string) {
  if (!date_start) {
    return '';
  }
  const date = new Date(Date.parse(date_start));
  if (locale === 'fr' || locale === 'it') {
    return format(date, 'dd/MM/yyyy');
  }
  return format(date, 'yyyy/MM/dd');
}


function useUpgradeCardsByName(cards: Card[], tabooSetOverride?: number): [Card[], boolean] {
  const cardsByNameQuery = useMemo(() => {
    const filterBuilder = new FilterBuilder('cards_by_name');
    const query = filterBuilder.upgradeCardsByNameFilter(flatMap(cards, card => card.xp !== undefined ? card.real_name : []));
    return query;
  }, [cards]);
  const [upgradeCards, loading] = useCardsFromQuery({ query: cardsByNameQuery, tabooSetOverride });
  return [
    useMemo(() => uniqBy([...upgradeCards, ...cards], c => c.code), [upgradeCards, cards]),
    loading,
  ];
}

function useTagsDialog(
  deck: LatestDeckT | undefined,
  deckEditsRef: RefObject<EditDeckState | undefined>,
  deckActions: DeckActions,
  editable: boolean
): [React.ReactNode, string, () => void] {
  const { listSeperator } = useContext(LanguageContext);
  const [{ myDecks }] = useMyDecks(deckActions);
  const dispatch = useDispatch();
  const allTags = useMemo(() => {
    const r: { [tag: string]: DeckId[] | undefined } = {};
    forEach(myDecks, d => {
      if (d && d.tags?.length) {
        forEach(d.tags, t => {
          if (!r[t]) {
            r[t] = [d.id];
          } else {
            r[t]?.push(d.id);
          }
        });
      }
    });
    return r;
  }, [myDecks]);
  const onTagsUpdate = useCallback((toggles: Toggles) => {
    if (deck && deckEditsRef.current) {
      const hasDiff =
        !!find(deck?.tags, t => !toggles[t]) ||
        !!find(toggles, (value, t) => !!value && !find(deck?.tags, t2 => t === t2));
      if (hasDiff) {
        const tagsChange = flatMap(toggles, (value, t) => value ? t : []).join(' ');
        if (deckEditsRef.current.tagsChange !== tagsChange) {
          dispatch({
            type: UPDATE_DECK_EDIT,
            id: deck?.id,
            updates: {
              tagsChange,
            },
          });
        }
      } else {
        if (deckEditsRef.current.tagsChange !== undefined && deckEditsRef.current.tagsChange !== (deck.tags?.join(',') || '')) {
          dispatch({
            type: UPDATE_DECK_EDIT,
            id: deck?.id,
            updates: {
              tagsChange: deck.tags,
            },
          });
        }
      }
    }
  }, [deck, deckEditsRef, dispatch]);
  const [deckTags, toggleDeckTag, setDeckTag, syncTags] = useToggles(() => {
    if (deck?.tags) {
      const r: Toggles = {};
      forEach(deck.tags, t => {
        r[t] = true;
      });
      return r;
    }
    return {};
  }, onTagsUpdate);
  useEffectUpdate(() => {
    if (deck) {
      const r: Toggles = {};
      forEach(deck.tags, t => {
        r[t] = true;
      });
      syncTags(r);
    }
  }, [deck]);
  const allTagsList = useMemo(() => uniqBy(keys(allTags), tagKey), [allTags]);
  const [tagPile, setAddVisible] = useTagPile({ deckTags, toggleDeckTag, setDeckTag, allTags: allTagsList, editable });
  const { dialog, showDialog } = useDialog({
    title: editable ? t`Edit deck tags` : t`Deck tags`,
    content: tagPile,
    allowDismiss: true,
  });
  const tagString = useMemo(() => {
    if (!deck?.tags) {
      return c('tags').t`None`;
    }
    return sortBy(map(deck.tags, t => localizeTag(t)), t => t).join(listSeperator);
  }, [deck?.tags, listSeperator]);
  const showTheDialog = useCallback(() => {
    setAddVisible(false);
    showDialog();
  }, [setAddVisible, showDialog]);
  return [dialog, tagString, showTheDialog];
}


function DeckDetailView({
  signedIn,
  login,
}: LoginStateProps) {
  const route = useRoute<RouteProp<RootStackParamList, 'Deck'>>();
  const navigation = useNavigation();

  // Extract all params from route
  const { id: routeId, title, subtitle, campaignId, modal, initialMode, fromCampaign } = route.params;
  const id = usePreferredDeckId(routeId);

  const { lang, arkhamDbDomain } = useContext(LanguageContext);
  const { backgroundStyle, colors, darkMode, typography, width } = useContext(StyleContext);
  const deckActions = useDeckActions();
  const campaign = useCampaign(campaignId);
  const dispatch = useDispatch();
  const deckDispatch: DeckDispatch = useDispatch();
  const { userId, arkhamDbUser, arkhamDb, arkhamBuild: arkhamBuildSignedIn, arkhamBuildUser } = useContext(ArkhamCardsAuthContext);
  const singleCardView = useSettingValue('single_card');
  const parsedDeckObj = useParsedDeckWithFetch(id, deckActions, initialMode);
  const [xpAdjustmentDialog, showXpAdjustmentDialog] = useAdjustXpDialog(parsedDeckObj);
  const {
    deck,
    deckT,
    cards: deckCards,
    deckEdits,
    deckEditsRef,
    visible,
    parsedDeck,
    tabooSetId,
    cardsMissing,
  } = parsedDeckObj;
  const tabooSet = useTabooSet(tabooSetId);

  const [cardsMissingMessage, setCardsMissingMessage] = useState(false);
  useEffect(() => {
    if (!cardsMissing) {
      setCardsMissingMessage(false);
    } else {
      let canceled = false;
      setTimeout(() => {
        if (!canceled) {
          setCardsMissingMessage(true);
        }
      }, 3000);
      return () => {
        canceled = true;
      };
    }
  }, [cardsMissing, cardsMissingMessage]);

  const deckId = useMemo(() => deck ? getDeckId(deck) : id, [deck, id]);
  const { savingDialog, saveEdits, handleBackPress, addedBasicWeaknesses, hasPendingEdits, mode, confirmedRef } = useSaveDialog(parsedDeckObj, navigation);
  const [
    deletingDialog,
    deleting,
    setDeleting,
  ] = useBasicDialog(t`Deleting`);
  const [menuOpen, toggleMenuOpen, setMenuOpen] = useFlag(false);
  const [fabOpen, toggleFabOpen, setFabOpen] = useFlag(false);
  const [tabooOpen, setTabooOpen] = useState(false);
  const problem = parsedDeck?.problem;
  const extraProblem = parsedDeck?.problem;
  const name = deckEdits?.nameChange !== undefined ? deckEdits.nameChange : deck?.name;
  const flatDeckCards = useMemo(() => {
    const extraDeckSlots = parsedDeck?.investigator.back.code === PARALLEL_JIM_CODE ? parseMetaSlots(deckEdits?.meta.extra_deck) : {};
    return [
      ...(parsedDeck?.investigator ? [parsedDeck.investigator.front, parsedDeck.investigator.back] : []),
      ...flatMap(deckCards, c =>
        c && ((deckEdits?.slots[c.code] || 0) > 0 || (deckEdits?.ignoreDeckLimitSlots[c.code] || 0) > 0 || (extraDeckSlots[c.code] || 0) > 0) ? c : []),
    ];
  }, [deckCards, deckEdits, parsedDeck?.investigator]);
  const [possibleUpgradeCards] = useUpgradeCardsByName(flatDeckCards, tabooSetId)
  const [bondedCards] = useBondedFromCards(flatDeckCards, DEFAULT_SORT, tabooSetId);
  const [requiredCards] = useRequiredCards(parsedDeck?.investigator, tabooSetId);
  const cards = useMemo(() => {
    const r = {
      ...deckCards,
    };
    forEach(bondedCards, card => {
      r[card.code] = card;
    });
    forEach(possibleUpgradeCards, card => {
      r[card.code] = card;
    });
    forEach(requiredCards, card => {
      r[card.code] = card;
    })
    return r;
  }, [bondedCards, deckCards, possibleUpgradeCards, requiredCards]);
  const bondedCardsByName = useMemo(() => {
    const r: {
      [name: string]: Card[];
    } = {};
    forEach(bondedCards, card => {
      if (card.bonded_name) {
        if (r[card.bonded_name]) {
          r[card.bonded_name].push(card);
        } else {
          r[card.bonded_name] = [card];
        }
      }
    });
    return r;
  }, [bondedCards]);
  const showCustomContent = useSelector(getShowCustomContent);
  const cardsByName = useMemo(() => {
    const cardsByName: {
      [name: string]: Card[];
    } = {};
    forEach(possibleUpgradeCards, card => {
      if (card) {
        if (card.custom() && !showCustomContent) {
          return;
        }
        const real_name = card.real_name.toLowerCase();
        if (cardsByName[real_name]) {
          cardsByName[real_name].push(card);
        } else {
          cardsByName[real_name] = [card];
        }
      }
    });
    return cardsByName;
  }, [showCustomContent, possibleUpgradeCards]);

  const setMode = useCallback((mode: 'view' | 'edit' | 'upgrade') => {
    dispatch({
      type: UPDATE_DECK_EDIT,
      id,
      updates: {
        mode,
      },
    });
  }, [dispatch, id]);
  const [alertDialog, showAlert] = useAlertDialog();

  // Handle back button/gesture with usePreventRemove hook
  // Only prevent when there are pending edits AND not yet confirmed to avoid visual glitches on edge swipe
  usePreventRemove(hasPendingEdits && !confirmedRef.current, ({ data }) => {
    // Only intercept back/pop actions when we have pending edits
    if (data.action.type === 'POP' || data.action.type === 'GO_BACK') {
      if (!handleBackPress()) {
        // handleBackPress returned false (confirmed or no pending edits), allow navigation
        navigation.dispatch(data.action);
      }
      // handleBackPress returned true (showing dialog), don't dispatch the action
    } else {
      // Allow other navigation actions
      navigation.dispatch(data.action);
    }
  });

  useBackButton(handleBackPress);
  const hasInvestigator = !!parsedDeck?.investigator;
  const factionColor = useMemo(() => colors.faction[parsedDeck?.faction ?? 'neutral'].background, [parsedDeck, colors.faction]);

  // Set initial header buttons immediately with route params to prevent button flash
  useEffect(() => {
    if (!hasInvestigator) {
      const textColor = '#FFFFFF';
      navigation.setOptions({
        headerLeft: modal && Platform.OS === 'ios' ? () => (
          <TouchableOpacity onPress={handleBackPress}>
            <Text style={{ color: textColor, fontSize: 16 }}>{t`Done`}</Text>
          </TouchableOpacity>
        ) : modal && Platform.OS === 'android' ? () => (
          <HeaderButton
            iconName="arrow_back"
            onPress={handleBackPress}
            color={textColor}
            accessibilityLabel={t`Back`}
          />
        ) : undefined,
        headerRight: () => (
          <HeaderButton
            iconName="menu"
            onPress={toggleMenuOpen}
            color={textColor}
            accessibilityLabel={t`Menu`}
          />
        ),
      });
    }
  }, [hasInvestigator, modal, navigation, handleBackPress, toggleMenuOpen]);

  useEffect(() => {
    if (hasInvestigator) {
      const textColors = {
        view: '#FFFFFF',
        edit: COLORS.L30,
        upgrade: COLORS.D30,
      };
      const textColor = textColors[mode];
      const backgroundColors = {
        view: factionColor,
        edit: darkMode ? COLORS.D20 : COLORS.D10,
        upgrade: colors.upgrade,
      };
      const statusBarStyles: { [key: string]: 'light' | 'dark' | undefined } = {
        view: 'light',
        edit: 'light',
        upgrade: 'dark',
      };
      const backgroundColor = backgroundColors[mode];
      const statusBarStyle = statusBarStyles[mode];
      const titles = {
        view: parsedDeck.investigator.front.name,
        upgrade: t`Upgrading deck`,
        edit: t`Editing deck`,
      };

      const leftButtons = modal ? [
        Platform.OS === 'ios' ? {
          text: t`Done`,
          id: 'back',
          color: textColor,
        } : {
          icon: 'arrow-left',
          id: 'androidBack',
          color: textColor,
        },
      ] : [];


      navigation.setOptions({
        title: titles[mode],
        headerTitle: mode === 'view' ? () => (
          <HeaderTitle
            title={parsedDeck.investigator.front.name ?? title ?? ''}
            subtitle={name || subtitle}
            color={textColor}
          />
        ) : undefined,
        headerStyle: {
          backgroundColor,
        },
        headerTitleStyle: {
          fontFamily: 'Alegreya-Medium',
          fontSize: 20,
          fontWeight: '500',
          color: textColor,
        },
        headerTintColor: textColor,
        statusBarStyle,
        ...coloredHeaderButtonOptions,
        headerLeft: leftButtons.length > 0 ? () => (
          leftButtons[0].text ? (
            <TouchableOpacity onPress={handleBackPress}>
              <Text style={{ color: textColor, fontSize: 16 }}>{leftButtons[0].text}</Text>
            </TouchableOpacity>
          ) : (
            <HeaderButton
              iconName="arrow_back"
              onPress={handleBackPress}
              color={textColor}
              accessibilityLabel={t`Back`}
            />
          )
        ) : undefined,
        headerRight: () => (
          <HeaderButton
            iconName="menu"
            onPress={toggleMenuOpen}
            color={textColor}
            accessibilityLabel={t`Menu`}
          />
        ),
      });
    }
  }, [modal, hasInvestigator, darkMode, navigation, mode, colors, factionColor, name, subtitle, title, handleBackPress, toggleMenuOpen, parsedDeck]);
  const [uploadLocalDeckDialog, uploadLocalDeck] = useUploadLocalDeckDialog(deckActions, deck, parsedDeck);
  useEffect(() => {
    if (!deck) {
      if (!deleting && !id.local && !id.serverId) {
        showAlert(
          t`Deck has been deleted`,
          isArkhamBuildDeckId(id) ?
            t`It looks like you deleted this deck from arkham.build.\n\n If it was part of a campaign you can add the same investigator back to restore your campaign data.` :
            t`It looks like you deleted this deck from ArkhamDB.\n\n If it was part of a campaign you can add the same investigator back to restore your campaign data.`,
          [{
            text: t`Okay`,
            onPress: () => {
              confirmedRef.current = true;
              navigation.goBack();
            },
          }],
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck]);

  const deleteDeck = useCallback((deleteAllVersions: boolean) => {
    if (!deleting) {
      setDeleting(true);

      deckDispatch(deleteDeckAction(userId, deckActions, id, deleteAllVersions)).then(() => {
        confirmedRef.current = true;
        navigation.goBack();
        setDeleting(false);
      });
    }
  }, [id, deleting, userId, deckActions, setDeleting, deckDispatch, confirmedRef, navigation]);

  const deleteAllDecks = useCallback(() => {
    deleteDeck(true);
  }, [deleteDeck]);

  const deleteSingleDeck = useCallback(() => {
    deleteDeck(false);
  }, [deleteDeck]);

  const actuallyDeleteBrokenDeck = useCallback(() => {
    if (!deleting) {
      setDeleting(true);

      deckDispatch(deleteDeckAction(userId, deckActions, id, false)).then(() => {
        confirmedRef.current = true;
        navigation.goBack();
        setDeleting(false);
      });
    }
  }, [id, deckDispatch, deckActions, deleting, userId, setDeleting, navigation, confirmedRef]);
  const deleteBrokenDeck = useCallback(() => {
    showAlert(
      t`Delete broken deck`,
      t`Looks like we are having trouble loading this deck for some reason`,
      [
        { text: t`Cancel`, style: 'cancel' },
        { text: t`Delete`, style: 'destructive', onPress: actuallyDeleteBrokenDeck },
      ]
    );
  }, [actuallyDeleteBrokenDeck, showAlert]);

  const onChecklistPressed = useCallback(() => {
    if (!deckEditsRef.current) {
      return;
    }
    setFabOpen(false);
    setMenuOpen(false);
    navigation.navigate('Deck.Checklist', {
      id: deckId,
      slots: deckEditsRef.current.slots,
      tabooSetOverride: tabooSetId,
      campaignId,
    });
  }, [navigation, campaignId, deckId, tabooSetId, deckEditsRef, setFabOpen, setMenuOpen]);

  const showDrawWeakness = useShowDrawWeakness({
    deck: deckT,
    id,
    campaignId,
    showAlert,
    deckEditsRef,
    assignedWeaknesses: addedBasicWeaknesses,
  });

  const onEditSpecialPressed = useCallback(() => {
    if (!deckEditsRef.current?.mode || deckEditsRef.current.mode === 'view') {
      setMode('edit');
    }
    setFabOpen(false);
    setMenuOpen(false);
    navigation.navigate('Deck.EditSpecial', {
      campaignId: campaign?.id,
      id,
      assignedWeaknesses: addedBasicWeaknesses,
      headerBackgroundColor: parsedDeck ? colors.faction[parsedDeck.faction ?? 'neutral'].background : undefined,
    });
  }, [navigation, setFabOpen, setMenuOpen, id, campaign, addedBasicWeaknesses, deckEditsRef, setMode, parsedDeck, colors]);

  const onEditExtraPressed = useCallback(() => {
    if (!deck || !cards) {
      return;
    }
    if (!deckEditsRef.current?.mode || deckEditsRef.current.mode === 'view') {
      setMode('edit');
    }
    setFabOpen(false);
    setMenuOpen(false);
    navigation.navigate('Deck.EditAddCards', {
      id,
      deckType: 'extra',
      title: t`Edit Spirit Deck`,
    });
  }, [deck, cards, deckEditsRef, setMode, setFabOpen, setMenuOpen, navigation, id]);

  const onEditSidePressed = useCallback(() => {
    if (!deckEditsRef.current?.mode || deckEditsRef.current.mode === 'view') {
      setMode('edit');
    }
    setFabOpen(false);
    setMenuOpen(false);
    navigation.navigate('Deck.EditAddCards', {
      id,
      deckType: 'side',
      title: t`Edit Side Deck`,
    });
  }, [deckEditsRef, setMode, setFabOpen, setMenuOpen, navigation, id]);
  const onDraftCards = useCallback(() => {
    setFabOpen(false);
    setMenuOpen(false);
    if (problem && problem.reason !== TOO_FEW_CARDS && problem.reason !== INVESTIGATOR_PROBLEM) {
      showAlert(
        t`Please correct invalid deck issues`,
        t`This deck currently contains one or more forbidden cards.\n\nPlease address these outstanding deck issues before drafting cards.`
      );
      return;
    }
    if (problem?.reason !== TOO_FEW_CARDS && problem?.reason !== INVESTIGATOR_PROBLEM) {
      showAlert(
        t`Deck is full`,
        t`This deck is full.\n\nRemove some cards or create a new deck if you would like to draft.\n\nAt the moment it is only possible to draft level 0 cards using the app.`,
      );
      return;

    }
    if (!deckEditsRef.current?.mode || deckEditsRef.current.mode === 'view') {
      setMode('edit');
    }
    navigation.navigate('Deck.DraftCards', {
      id,
      campaignId,
      headerBackgroundColor: parsedDeck ? colors.faction[parsedDeck.faction ?? 'neutral'].background : undefined,
    });
  }, [campaignId, problem, setFabOpen, setMenuOpen, showAlert, deckEditsRef, setMode, navigation, id, parsedDeck, colors]);

  const onDraftExtraCards = useCallback(() => {
    setFabOpen(false);
    setMenuOpen(false);
    if (extraProblem && extraProblem.reason !== TOO_FEW_CARDS) {
      showAlert(
        t`Please correct invalid deck issues`,
        t`This deck currently contains one or more forbidden cards.\n\nPlease address these outstanding deck issues before drafting cards.`
      );
      return;
    }
    if (extraProblem?.reason !== TOO_FEW_CARDS) {
      showAlert(
        t`Deck is full`,
        t`This deck is full.\n\nRemove some cards or create a new deck if you would like to draft.\n\nAt the moment it is only possible to draft level 0 cards using the app.`,
      );
      return;

    }
    if (!deckEditsRef.current?.mode || deckEditsRef.current.mode === 'view') {
      setMode('edit');
    }
    navigation.navigate('Deck.DraftCards', {
      id,
      campaignId,
      mode: 'extra',
      headerBackgroundColor: parsedDeck ? colors.faction[parsedDeck.faction ?? 'neutral'].background : undefined,
    });
  }, [campaignId, extraProblem, setFabOpen, setMenuOpen, showAlert, deckEditsRef, setMode, navigation, id, parsedDeck, colors]);

  const onAddCardsPressed = useCallback(() => {
    if (!deckEditsRef.current?.mode || deckEditsRef.current.mode === 'view') {
      setMode('edit');
    }
    setFabOpen(false);
    setMenuOpen(false);
    navigation.navigate('Deck.EditAddCards', {
      id,
    });
  }, [deckEditsRef, setMode, setFabOpen, setMenuOpen, navigation, id]);

  const onUpgradePressed = useCallback(() => {
    setFabOpen(false);
    setMenuOpen(false);
    navigation.navigate('Deck.Upgrade', {
      id: deckId,
      showNewDeck: true,
      campaignId: campaign?.id,
      headerBackgroundColor: colors.upgrade,
    });
  }, [deckId, campaign, navigation, setFabOpen, setMenuOpen, colors]);
  const [copyDialog, showCopyDialog] = useCopyDeckDialog({ campaign, deckId: id, signedIn, actions: deckActions })
  const toggleCopyDialog = useCallback(() => {
    setFabOpen(false);
    setMenuOpen(false);
    showCopyDialog();
  }, [showCopyDialog, setFabOpen, setMenuOpen]);

  const showTabooPicker = useCallback(() => {
    setTabooOpen(true);
    setFabOpen(false);
    setMenuOpen(false);
  }, [setMenuOpen, setFabOpen, setTabooOpen]);

  const hideTabooPicker = useCallback(() => {
    setTabooOpen(false);
  }, [setTabooOpen]);

  const updateDeckName = useCallback((name: string) => {
    dispatch({
      type: UPDATE_DECK_EDIT,
      id,
      updates: {
        nameChange: name,
      },
    });
  }, [dispatch, id]);
  const showDescription = useCallback(() => {
    if (parsedDeck) {
      navigation.navigate('Deck.Description', {
        id,
        headerBackgroundColor: colors.faction[parsedDeck.faction ?? 'neutral'].background,
      });
    }
    setFabOpen(false);
    setMenuOpen(false);
  }, [parsedDeck, navigation, id, setFabOpen, setMenuOpen, colors]);
  const [editNameDialog, showEditNameDialog] = useSimpleTextDialog({
    title: t`Deck name`,
    onValueChange: updateDeckName,
    value: name || '',
  });
  const authedForEdits: boolean = !!deck && (
    deck.local ||
    (isArkhamBuildDeck(deck) ?
      // Until the signed in account is known, assume it owns the deck.
      (arkhamBuildSignedIn && (!arkhamBuildUser || deck.arkhambuild_user === arkhamBuildUser)) :
      ((arkhamDb && !arkhamDbUser) || deck.user_id === arkhamDbUser))
  );
  const editable = !!deckEdits?.editable && authedForEdits;
  const suggestArkhamDbLogin = !!deckEdits?.editable && !authedForEdits;
  const onEditPressed = useCallback(() => {
    setFabOpen(false);
    setMode('edit');
  }, [setMode, setFabOpen]);
  const buttons = useMemo(() => {
    if (!parsedDeck || !deck || deck.nextDeckId) {
      return null;
    }
    if (!hasPendingEdits && editable) {
      if (!deckEdits?.mode || deckEdits.mode !== 'view') {
        return null;
      }
      const { normalCardCount: normalCards, totalCardCount } = parsedDeck;
      const normalCardCount = ngettext(msgid`${normalCards} card`, `${normalCards} cards`, normalCards);
      const unspentXp = parsedDeck.availableExperience > 0 && parsedDeck.changes ? (parsedDeck.availableExperience - parsedDeck.changes.spentXp) : 0;
      const details = unspentXp > 0 ?
        ngettext(msgid`${unspentXp} XP unspent`, `${unspentXp} XP unspent`, unspentXp) :
        ngettext(msgid`${normalCardCount} · ${totalCardCount} total`, `${normalCardCount} · ${totalCardCount} total`, totalCardCount);
      const showUpgradeButton = !campaign || !campaign.guided;
      return (
        <View style={[styles.row, space.marginS]}>
          <View style={[showUpgradeButton ? space.marginRightXs : undefined, styles.flex]}>
            <DeckButton
              title={t`Edit`}
              detail={details}
              icon="edit"
              onPress={onEditPressed}
            />
          </View>
          { !!showUpgradeButton && (
            <View style={[space.marginLeftXs, styles.flex]}>
              <DeckButton
                title={t`Upgrade`}
                detail={t`Add scenario XP`}
                icon="upgrade"
                color="gold"
                onPress={onUpgradePressed}
              />
            </View>
          ) }
        </View>
      );
    }
    return null;
  }, [deck, hasPendingEdits, editable, parsedDeck, deckEdits, campaign, onEditPressed, onUpgradePressed]);

  const showCardUpgradeDialog = useCallback((card: ListCard, mode: 'extra' | undefined) => {
    if (!parsedDeck) {
      return;
    }
    navigation.navigate('Dialog.CardUpgrade', {
      id,
      cardsByName: cardsByName[card.real_name.toLowerCase()] || [],
      investigator: parsedDeck.investigator,
      mode,
      cardName: card.name,
    });
  }, [cardsByName, parsedDeck, id, navigation]);

  const customContent = parsedDeck?.customContent;
  const uploadToArkhamDB = useCallback(() => {
    if (!deck) {
      return;
    }
    setFabOpen(false);
    setMenuOpen(false);
    if (hasPendingEdits) {
      showAlert(
        t`Save Local Changes`,
        t`Please save any local edits to this deck before sharing to ArkhamDB`
      );
    } else if (deck.nextDeckId || deck.previousDeckId) {
      showAlert(
        t`Unsupported Operation`,
        t`This deck contains next/previous versions with upgrades, so we cannot upload it to ArkhamDB at this time.\n\nIf you would like to upload it, you can use Clone to upload a clone of the current deck.`
      );
    } else if (!signedIn) {
      showAlert(
        t`Sign in to ArkhamDB`,
        t`ArkhamDB is a popular deck building site where you can manage and share decks with others.\n\nSign in to access your decks or share decks you have created with others.`,
        [
          { text: t`Cancel`, style: 'cancel' },
          { text: t`Sign In`, onPress: login },
        ],
      );
    } else {
      const hasCustomContent = customContent || find([...keys(deck.slots), ...keys(deck.sideSlots), ...keys(deck.ignoreDeckLimitSlots)], code => code.startsWith('z'));
      if (hasCustomContent) {
        showAlert(
          t`Deck contains custom content`,
          t`Sorry, this deck cannot be uploaded to ArkhamDB because it contains fan-made/preview content that ArkhamDB does not recognize.\n\nPlease remove these cards from the deck list and try again.`
        );
      } else {
        showAlert(
          t`Upload to ArkhamDB`,
          t`You can upload your deck to ArkhamDB to share with others.\n\nAfter doing this you will need network access to make changes to the deck.`,
          [
            { text: t`Cancel`, style: 'cancel' },
            { text: t`Upload`, onPress: () => uploadLocalDeck('arkhamdb') },
          ],
        );
      }
    }
  }, [signedIn, login, deck, customContent, hasPendingEdits, showAlert, setFabOpen, setMenuOpen, uploadLocalDeck]);
  const uploadToArkhamBuild = useCallback(() => {
    if (!deck) {
      return;
    }
    setFabOpen(false);
    setMenuOpen(false);
    if (hasPendingEdits) {
      showAlert(
        t`Save Local Changes`,
        t`Please save any local edits to this deck before sharing to arkham.build`
      );
    } else if (deck.nextDeckId || deck.previousDeckId) {
      showAlert(
        t`Unsupported Operation`,
        t`This deck contains next/previous versions with upgrades, so we cannot upload it to arkham.build at this time.\n\nIf you would like to upload it, you can use Clone to upload a clone of the current deck.`
      );
    } else if (!arkhamBuildSignedIn) {
      showAlert(
        t`Sign in to arkham.build`,
        t`arkham.build is a deck building site where you can manage and share decks with others, including decks with fan-made content.\n\nSign in to access your decks or share decks you have created with others.`,
        [
          { text: t`Cancel`, style: 'cancel' },
          { text: t`Sign In`, onPress: () => deckDispatch(arkhamBuildLogin()) },
        ],
      );
    } else {
      showAlert(
        t`Upload to arkham.build`,
        t`You can upload your deck to arkham.build to share with others.\n\nAfter doing this you will need network access to make changes to the deck.`,
        [
          { text: t`Cancel`, style: 'cancel' },
          { text: t`Upload`, onPress: () => uploadLocalDeck('arkhambuild') },
        ],
      );
    }
  }, [arkhamBuildSignedIn, deckDispatch, deck, hasPendingEdits, showAlert, setFabOpen, setMenuOpen, uploadLocalDeck]);

  const viewDeck = useCallback(() => {
    if (deck && !deck.local && (!isArkhamBuildDeck(deck) || isArkhamBuildArkhamDbDeck(deck))) {
      Linking.openURL(`${arkhamDbDomain}/deck/view/${isArkhamBuildDeck(deck) ? deck.arkhambuild_id : deck.id}`);
    }
  }, [deck, arkhamDbDomain]);

  const viewArkhamBuild = useCallback(() => {
    if (deck && !deck.local) {
      // arkham.build can also show ArkhamDB decks by their ArkhamDB id.
      Linking.openURL(`https://arkham.build/deck/view/${isArkhamBuildDeck(deck) ? deck.arkhambuild_id : deck.id}`);
    }
  }, [deck]);

  const deleteDeckPressed = useCallback(() => {
    if (!deck) {
      return;
    }
    setFabOpen(false);
    setMenuOpen(false);
    const options: AlertButton[] = [{
      text: t`Cancel`,
      style: 'cancel',
    }];
    const isLatestUpgrade = deck.previousDeckId && !deck.nextDeckId;
    if (isLatestUpgrade) {
      options.push({
        text: t`Delete this upgrade (${deck.version})`,
        onPress: deleteSingleDeck,
        style: 'destructive',
      });
      options.push({
        text: t`Delete all versions`,
        onPress: deleteAllDecks,
        style: 'destructive',
      });
    } else {
      const isUpgraded = !!deck.nextDeckId;
      options.push({
        text: isUpgraded ? t`Delete all versions` : t`Delete`,
        onPress: deleteAllDecks,
        style: 'destructive',
      });
    }
    showAlert(
      t`Delete deck`,
      t`Are you sure you want to delete this deck?`,
      options,
    );
  }, [deck, setFabOpen, setMenuOpen, deleteSingleDeck, deleteAllDecks, showAlert]);

  const showCardChartsPressed = useCallback(() => {
    setFabOpen(false);
    setMenuOpen(false);
    if (parsedDeck) {
      showCardCharts(navigation, colors, parsedDeck);
    }
  }, [parsedDeck, navigation, colors, setFabOpen, setMenuOpen]);

  const showUpgradeHistoryPressed = useCallback(() => {
    setFabOpen(false);
    setMenuOpen(false);
    if (parsedDeck) {
      navigation.navigate('Deck.History', {
        id,
        campaign,
        investigator: parsedDeck.investigator.front,
        headerBackgroundColor: colors.faction[parsedDeck.faction ?? 'neutral'].background,
      });
    }
  }, [id, campaign, navigation, parsedDeck, colors, setFabOpen, setMenuOpen]);

  const showDrawSimulatorPressed = useCallback(() => {
    setFabOpen(false);
    setMenuOpen(false);
    if (parsedDeck) {
      showDrawSimulator(navigation, colors, parsedDeck);
    }
  }, [parsedDeck, navigation, colors, setFabOpen, setMenuOpen]);
  // The id the deck has on its own service, not the key we store it under.
  const publicDeckId = isArkhamBuildDeckId(deckId) ? deckId.arkhambuild_id : deckId.uuid;
  const copyDeckId = useCopyAction(publicDeckId, t`Deck id copied!`);
  const onCopyDeckId = useCallback(() => {
    setMenuOpen(false);
    copyDeckId();
  }, [setMenuOpen, copyDeckId]);

  const copyDeckUrl = useCopyAction(`${arkhamDbDomain}/deck/view/${publicDeckId}`, t`Link to deck copied!`);
  const copyArkhamBuildUrl = useCopyAction(`https://arkham.build/deck/view/${publicDeckId}`, t`Link to deck copied!`);
  const onCopyUrl = useCallback(() => {
    setMenuOpen(false);
    copyDeckUrl();
  }, [copyDeckUrl, setMenuOpen]);
  const onCopyArkhamBuild = useCallback(() => {
    setMenuOpen(false);
    copyArkhamBuildUrl();
  }, [copyArkhamBuildUrl, setMenuOpen]);

  const [tagsDialog, tagString, showTagsDialog] = useTagsDialog(
    deckT,
    deckEditsRef,
    deckActions,
    editable
  );

  const onShowTagsDialog = useCallback(() => {
    setMenuOpen(false);
    showTagsDialog();
  }, [setMenuOpen, showTagsDialog]);
  const safeArea = useSafeAreaInsets();
  const sideMenu = useMemo(() => {
    if (!deck || !parsedDeck || deckEdits?.xpAdjustment === undefined) {
      return null;
    }
    const {
      normalCardCount,
      totalCardCount,
    } = parsedDeck;
    const xp = (deck.xp || 0) + deckEdits.xpAdjustment;
    const adjustment = deckEdits.xpAdjustment >= 0 ? `+${deckEdits.xpAdjustment}` : `${deckEdits.xpAdjustment}`;
    const xpString = t`${xp} (${adjustment}) XP`;
    return (
      <ScrollView style={[styles.menu, backgroundStyle, space.paddingS]}>
        <View style={{ height: safeArea.top }} />
        <DeckBubbleHeader title={t`Deck`} />
        { editable && (
          <>
            <MenuButton
              icon="name"
              onPress={showEditNameDialog}
              onLongPress={!deck.local ? onCopyDeckId : undefined}
              numberOfLines={2}
              title={deckEdits.nameChange || deck.name}
              description={!deck.local ? t`Deck #${publicDeckId}` : undefined}
            />
            <MenuButton
              title={t`Taboo`}
              onPress={showTabooPicker}
              icon="taboo"
              description={tabooSet ? formatTabooStart(tabooSet.date_start, lang) : t`None`}
            />
          </>
        ) }
        <MenuButton
          title={t`Tags`}
          description={tagString}
          onPress={onShowTagsDialog}
          icon="tag"
        />
        <MenuButton
          title={t`Notes`}
          description={t`Free-form text records`}
          onPress={showDescription}
          icon="edit"
          last
        />
        <DeckBubbleHeader title={t`Tools`} />
        <MenuButton
          onPress={showCardChartsPressed}
          title={t`Charts`}
          numberOfLines={2}
          icon="chart"
          description={t`For balancing and evaluating`}
        />
        <MenuButton
          onPress={showDrawSimulatorPressed}
          title={t`Draw Simulator`}
          numberOfLines={2}
          icon="draw"
          description={t`Check your deck stability`}
        />
        <MenuButton
          icon="checklist"
          onPress={onChecklistPressed}
          title={t`Checklist`}
          description={t`For easy deck assembly`}
          last
        />
        { editable && (
          <>
            <DeckBubbleHeader title={t`Cards`} />
            <MenuButton
              onPress={onAddCardsPressed}
              icon="card-outline"
              title={t`Deck Cards`}
              description={ngettext(
                msgid`${normalCardCount} Card (${totalCardCount} Total)`,
                `${normalCardCount} Cards (${totalCardCount} Total)`,
                normalCardCount
              )}
            />
            <MenuButton
              onPress={onEditSpecialPressed}
              icon="special_cards"
              title={t`Special Cards`}
              description={t`Story assets and weaknesses`}
              last={!SHOW_DRAFT_CARDS}
            />
            { !!SHOW_DRAFT_CARDS && !deck.previousDeckId && (
              <MenuButton
                onPress={onDraftCards}
                icon="draft"
                title={t`Draft Cards`}
                description={t`Build a deck randomly`}
                last
              />
            ) }
          </>
        ) }
        { (editable || (!deck.nextDeckId && !!deck.previousDeckId)) && (
          <DeckBubbleHeader title={t`Campaign`} />
        ) }
        { editable && (
          <>
            { !!deck.previousDeckId && (
              <MenuButton
                icon="xp"
                onPress={showXpAdjustmentDialog}
                title={t`Available XP`}
                description={xpString}
              />
            ) }
            <MenuButton
              icon="upgrade"
              onPress={onUpgradePressed}
              title={t`Upgrade Deck`}
              disabled={!!hasPendingEdits}
              description={hasPendingEdits ? t`Save changes before upgrading` : undefined}
              last={!deck.previousDeckId}
              numberOfLines={2}
            />
          </>
        ) }
        { (!deck.nextDeckId && !!deck.previousDeckId) && (
          <MenuButton
            icon="deck"
            onPress={showUpgradeHistoryPressed}
            title={t`Upgrade History`}
            numberOfLines={2}
            last
          />
        ) }
        <DeckBubbleHeader title={t`Options`} />
        <MenuButton
          icon="copy"
          onPress={toggleCopyDialog}
          title={t`Clone deck`}
        />
        { deck.local && !(deck.investigator_code === CUSTOM_INVESTIGATOR || (deck.investigator_code || '').startsWith('z') || parsedDeck.investigator?.front.custom() || parsedDeck.investigator?.back.custom()) && editable && (
          <MenuButton
            icon="world"
            onPress={uploadToArkhamDB}
            title={t`Upload to ArkhamDB`}
            numberOfLines={2}
            last={!editable}
          />
        ) }
        { deck.local && deck.investigator_code !== CUSTOM_INVESTIGATOR && editable && (
          <MenuButton
            icon="world"
            onPress={uploadToArkhamBuild}
            title={t`Upload to arkham.build`}
            numberOfLines={2}
          />
        ) }
        { !deck.local && (!isArkhamBuildDeck(deck) || isArkhamBuildArkhamDbDeck(deck)) && (
          <MenuButton
            icon="world"
            title={t`View on ArkhamDB`}
            description={t`Open in browser`}
            onPress={viewDeck}
            onLongPress={onCopyUrl}
          />
        ) }
        { !deck.local && (
          <MenuButton
            icon="world"
            title={t`View on arkham.build`}
            description={t`Open in browser`}
            onPress={viewArkhamBuild}
            onLongPress={onCopyArkhamBuild}
            last={!editable}
          />
        )}
        { editable && (
          <MenuButton
            icon="trash"
            title={t`Delete deck`}
            onPress={deleteDeckPressed}
            last
          />
        ) }
        <View style={{ height: safeArea.bottom + s }} />
      </ScrollView>
    );
  }, [safeArea, backgroundStyle, lang, onAddCardsPressed, editable, deck, publicDeckId, deckEdits?.xpAdjustment, deckEdits?.nameChange, hasPendingEdits, tabooSet, parsedDeck,
    showUpgradeHistoryPressed, toggleCopyDialog, deleteDeckPressed, viewDeck, uploadToArkhamDB, uploadToArkhamBuild, showDescription,
    onUpgradePressed, showCardChartsPressed, showDrawSimulatorPressed, showEditNameDialog, showXpAdjustmentDialog, showTabooPicker,
    onEditSpecialPressed, onChecklistPressed, onDraftCards, onCopyDeckId, onCopyUrl, tagString,
    onShowTagsDialog, onCopyArkhamBuild, viewArkhamBuild,
  ]);

  const fabIcon = useMemo(() => {
    const iconColor = (mode !== 'view' || fabOpen) ? colors.L30 : '#FFFFFF';
    return <AppIcon name="plus-button" color={iconColor} size={32} />;
  }, [mode, fabOpen, colors]);

  const items = useMemo(() => [{
    text: t`Draw simulator`,
    icon: <AppIcon name="draw" color={colors.L30} size={34} />,
    name: 'draw_simulator',
    position: 1,
  },
  {
    text: t`Charts`,
    name: 'charts',
    icon: <AppIcon name="chart" color={colors.L30} size={34} />,
    position: 2,
  },
  ...(editable && mode === 'view' ? [{
    text: t`Upgrade with XP`,
    name: 'upgrade',
    icon: <AppIcon name="upgrade"color={colors.L30} size={32} />,
    position: 3,
  }] : []),
  ...(editable && !!SHOW_DRAFT_CARDS && !deck?.previousDeckId ? [{
    position: 4,
    text: t`Draft cards`,
    name: 'draft',
    icon: <AppIcon name="draft" color={colors.L30} size={32} />,
  }] : []),
  ...(editable ? [{
    position: 5,
    text: t`Add cards`,
    name: 'add_cards',
    icon: <AppIcon name="addcard" color={colors.L30} size={32} />,
  }] : []),
  ...(editable && mode === 'view' ? [{
    position: 5,
    text: t`Edit`,
    name: 'edit',
    icon: <AppIcon name="edit" color={colors.L30} size={32} />,
  }] : [])].map((item, idx) => ({
    ...item,
    position: idx + 1,
    color: colors.D20,
    margin: s,
  })), [deck?.previousDeckId, colors, editable, mode]);
  const onPressItem = useCallback((name?: string) => {
    switch (name) {
      case 'draw_simulator':
        showDrawSimulatorPressed();
        break;
      case 'charts':
        showCardChartsPressed();
        break;
      case 'upgrade':
        onUpgradePressed();
        break;
      case 'draft':
        onDraftCards();
        break;
      case 'add_cards':
        onAddCardsPressed();
        break;
      case 'edit':
        onEditPressed();
        break;
    }
  }, [onUpgradePressed, onDraftCards, onAddCardsPressed, onEditPressed, showCardChartsPressed, showDrawSimulatorPressed]);
  const insets = useSafeAreaInsets();
  const extraRequiredCards = useMemo(() => {
    if (mode === 'view' || !requiredCards) {
      return [];
    }
    const requiredCardIds: CardId[] = map(
      filter(requiredCards, c => !deck?.slots?.[c.code]),
      c => {
        return {
          id: c.code,
          quantity: parsedDeck?.slots[c.code] || 0,
          invalid: false,
          limited: false,
        };
      });
    return requiredCardIds
  }, [requiredCards, mode, parsedDeck?.slots, deck?.slots]);

  const [showDeleteBrokenDeck, setShowDeleteBrokenDeck] = useState(false);
  useEffect(() => {
    setTimeout(() => {
      setShowDeleteBrokenDeck(true);
    }, 3000);
  }, [setShowDeleteBrokenDeck]);

  const fabPosition = useMemo(() => ({
    vertical: insets.bottom + s + xs,
    horizontal: s + xs,
  }), [insets]);

  if (!deck) {
    return (
      <View style={[styles.activityIndicatorContainer, backgroundStyle]}>
        <LoadingSpinner large inline />
        { !!showDeleteBrokenDeck && (
          <BasicButton
            title={t`Delete Deck`}
            onPress={deleteBrokenDeck}
            color={COLORS.red}
          />
        ) }
      </View>
    );
  }
  /*
  if (parsedDeck?.problem) {
    forEach(keys(parsedDeck.slots), (code) => {
      const count = parsedDeck.slots[code];
      if (!find([
        ...(parsedDeck.normalCards.Assets ?? []),
        ...(parsedDeck.specialCards.Assets ?? []),
      ], (group) => !!find(group.data, cardId => cardId.id == code)) &&
        !find([
          ...parsedDeck.normalCards.Enemy ?? [],
          ...parsedDeck.normalCards.Event ?? [],
          ...parsedDeck.normalCards.Skill ?? [],
          ...parsedDeck.normalCards.Treachery ?? [],
          ...parsedDeck.specialCards.Enemy ?? [],
          ...parsedDeck.specialCards.Event ?? [],
          ...parsedDeck.specialCards.Skill ?? [],
          ...parsedDeck.specialCards.Treachery ?? [],
        ] , (cardId) => cardId.id == code)
      ) {
        console.log(`Couuld not find card ${code}`);
      }
    });
  }*/
  if (!parsedDeck || !cards || cardsMissing) {
    return (
      <View style={[styles.activityIndicatorContainer, backgroundStyle]}>
        <LoadingSpinner large inline />
        { cardsMissingMessage && (
          <View style={space.paddingSideM}>
            <Text style={[typography.text, space.paddingBottomS]}>
              {t`This deck contains new cards that the app hasn't seen before.\n\nPlease go to the 'Settings' tab and choose 'Check for card updates.'\n\nWhen it is finished, you can try to load the deck again.`}
            </Text>
            <View>
              <ArkhamButton
                icon="dismiss"
                title={t`Done`}
                onPress={handleBackPress}
              />
            </View>
          </View>
        ) }
      </View>
    );
  }
  const menuWidth = Math.min(width * 0.60, 240);
  const showTaboo: boolean = !!(tabooSetId !== deck.taboo_id && (tabooSetId || deck.taboo_id));
  const theProblem = problem ?? extraProblem;

  return (
    <ParsedDeckContextProvider parsedDeckObj={parsedDeckObj}>
      <View style={[styles.flex, backgroundStyle]}>
        <SideMenu
          isOpen={menuOpen}
          onChange={setMenuOpen}
          menu={sideMenu}
          openMenuOffset={menuWidth}
          autoClosing
          menuPosition="right"
        >
          <View>
            <View style={[styles.container, backgroundStyle, { paddingBottom: insets.bottom }] }>
              <DeckViewTab
                campaignId={campaignId}
                fromCampaign={fromCampaign}
                visible={visible}
                deckId={id}
                suggestArkhamDbLogin={suggestArkhamDbLogin}
                investigator={parsedDeck.investigator}
                deck={deck}
                editable={editable}
                tabooSet={tabooSet}
                tabooSetId={tabooSetId}
                showTaboo={showTaboo}
                tabooOpen={tabooOpen}
                hideTabooPicker={hideTabooPicker}
                singleCardView={singleCardView}
                parsedDeck={parsedDeck}
                problem={problem ?? extraProblem}
                hasPendingEdits={hasPendingEdits}
                cards={cards}
                cardsByName={cardsByName}
                bondedCardsByName={bondedCardsByName}
                requiredCards={extraRequiredCards}
                buttons={buttons}
                showDrawWeakness={showDrawWeakness}
                showDraftCards={SHOW_DRAFT_CARDS ? onDraftCards : undefined}
                showDraftExtraCards={SHOW_DRAFT_CARDS ? onDraftExtraCards : undefined}
                showEditCards={onAddCardsPressed}
                showEditSpecial={deck.nextDeckId ? undefined : onEditSpecialPressed}
                showEditSide={deck.nextDeckId ? undefined : onEditSidePressed}
                showEditExtra={onEditExtraPressed}
                showDeckHistory={showUpgradeHistoryPressed}
                showXpAdjustmentDialog={showXpAdjustmentDialog}
                showCardUpgradeDialog={showCardUpgradeDialog}
                signedIn={signedIn}
                login={login}
                width={width}
                deckEdits={deckEdits}
                deckEditsRef={deckEditsRef}
                mode={mode}
              />
              { !!theProblem && mode !== 'view' && (
                <DeckProblemBanner
                  problem={theProblem}
                />
              ) }
              { mode !== 'view' && (
                <PreLoadedDeckNavFooter
                  parsedDeckObj={parsedDeckObj}
                  control="fab"
                  onPress={saveEdits}
                />
              ) }
              <FloatingAction
                color={(mode !== 'view' || fabOpen) ? colors.D10 : factionColor}
                floatingIcon={fabIcon}
                onPressMain={toggleFabOpen}
                onPressItem={onPressItem}
                position="right"
                distanceToEdge={fabPosition}
                // shadowStyle={shadow.large}
                // fixNativeFeedbackRadius
                actions={items}
              />
            </View>
          </View>
        </SideMenu>
        { editNameDialog }
        { xpAdjustmentDialog }
        { savingDialog }
        { uploadLocalDeckDialog }
        { deletingDialog }
        { copyDialog }
        { alertDialog }
        { tagsDialog }
      </View>
    </ParsedDeckContextProvider>
  );
}

const DeckDetailViewWithLogin = withLoginState(withCachedCards<LoginStateProps>(DeckDetailView));

export const DeckDetailViewOptions = ({ route }: { route: RouteProp<RootStackParamList, 'Deck'> }): NativeStackNavigationOptions => {
  const { title, subtitle, headerBackgroundColor } = route.params;
  const textColor = '#FFFFFF';

  const baseOptions: NativeStackNavigationOptions = {
    ...(headerBackgroundColor ? {
      headerStyle: {
        backgroundColor: headerBackgroundColor,
      },
      headerTintColor: textColor,
      headerTitleStyle: {
        fontFamily: 'Alegreya-Medium',
        fontSize: 20,
        fontWeight: '500',
        color: textColor,
      },
      statusBarStyle: 'light' as const,
      ...coloredHeaderButtonOptions,
    } : {}),
  };

  if (!title || !subtitle) {
    return {
      title: t`Deck`,
      ...baseOptions,
    };
  }

  return {
    title: title,
    headerTitle: () => (
      <HeaderTitle
        title={title}
        subtitle={subtitle}
        color={textColor}
      />
    ),
    ...baseOptions,
  };
};

export default DeckDetailViewWithLogin;

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    position: 'relative',
    height: '100%',
    width: '100%',
  },
  activityIndicatorContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  menu: {
    borderLeftWidth: 2,
    borderColor: COLORS.darkGray,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
