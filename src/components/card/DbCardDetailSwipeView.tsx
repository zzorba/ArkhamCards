import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useRoute, RouteProp, useNavigation } from '@react-navigation/native';
import { RootStackParamList } from '@navigation/types';
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  Platform,
  View,
  Text,
} from 'react-native';

import { ScrollView } from 'react-native-gesture-handler';
import SnapCarousel from 'react-native-snap-carousel';
import { type SharedValue } from 'react-native-reanimated';
import { useSelector } from 'react-redux';
import { msgid, ngettext, t } from 'ttag';
import { find, filter, map, slice, sortBy, sumBy } from 'lodash';

import CardDetailComponent from './CardDetailView/CardDetailComponent';
import { cardShareUrl, rightButtonsForCard } from './CardDetailView';
import ArkhamCardsAuthContext from '@lib/ArkhamCardsAuthContext';
import { makeTabooSetSelector, AppState, getPackSpoilers, getPacksInCollection } from '@reducers';
import Card from '@data/types/Card';
import COLORS from '@styles/colors';
import { HeaderButtonWithId } from '@components/core/HeaderButton';
import StyleContext from '@styles/StyleContext';
import { useToggles, useCards, useSettingValue } from '@components/core/hooks';
import DatabaseContext from '@data/sqlite/DatabaseContext';
import { where } from '@data/sqlite/query';
import { FOOTER_HEIGHT, PreLoadedDeckNavFooter } from '@components/deck/DeckNavFooter';
import { FactionCodeType } from '@app_constants';
import FloatingDeckQuantityComponent from '@components/cardlist/CardSearchResult/ControlComponent/FloatingDeckQuantityComponent';
import { AttachableDefinition, Customizations, DeckId } from '@actions/types';
import CardCustomizationOptions from './CardDetailView/CardCustomizationOptions';
import { ParsedDeckResults, useParsedDeck } from '@components/deck/hooks';
import { CustomizationChoice } from '@data/types/CustomizationOption';
import LanguageContext from '@lib/i18n/LanguageContext';
import { getArkhamDbDomain } from '@lib/i18n/LanguageProvider';
import { getSystemLanguage } from '@lib/i18n';
import { useAttachableCards } from '@components/deck/useParsedDeckComponent';
import RoundedFactionBlock from '@components/core/RoundedFactionBlock';
import RoundedFactionHeader from '@components/core/RoundedFactionHeader';
import space, { m, s } from '@styles/space';
import CardSearchResult from '@components/cardlist/CardSearchResult';
import { DeckEditContext, ParsedDeckContextProvider, useAllCardCustomizations, useCardCustomizations, useDeckAttachmentSlots } from '@components/deck/DeckEditContext';
import { getDeckScreenOptions } from '@components/nav/helper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface CardDetailSwipeProps {
  cardCodes: string[];
  controls?: ('deck' | 'side' | 'extra' | 'special' | 'ignore' | 'bonded' | 'checklist' | 'attachment')[];
  initialCards?: Card[];
  initialIndex: number;
  showAllSpoilers?: boolean;
  tabooSetId?: number;
  deckId?: DeckId;
  faction?: FactionCodeType;
  editable?: boolean;
  customizationsEditable?: boolean;
  initialCustomizations: Customizations | undefined;
  headerBackgroundColor?: string;
}

type Props = CardDetailSwipeProps;

function AttachmentSection({ card, attachment, attachmentCards, width }: { width: number; card: Card, attachment: AttachableDefinition; attachmentCards: Card[] }) {
  const { typography } = useContext(StyleContext);
  const sorted = useMemo(() => sortBy(attachmentCards, a => a.name), [attachmentCards]);
  const slots = useDeckAttachmentSlots(attachment);
  const total = useMemo(() => sumBy(Object.values(slots), c => c), [slots]);

  const errorMessage = useMemo(() => {
    if (total > attachment.targetSize) {
      return t`Too many selected`;
    }
    const limit = attachment.limit;
    if (limit) {
      let too_many_by_name = false;
      Object.keys(slots).forEach((code) => {
        const count = slots[code];
        if (count > limit) {
          too_many_by_name = true;
          return;
        }
        const card = find(attachmentCards, c => c.code === code);
        const allNamedCards = filter(attachmentCards, c => c.name === card?.name);
        const totalByName = sumBy(allNamedCards, c => {
          return c ? slots[c.code] : 0;
        });
        if (totalByName > limit) {
          too_many_by_name = true;
          return;
        }
      });
      if (too_many_by_name) {
        if (limit === 1) {
          return t`Each card must be different`
        }
        return ngettext(
          msgid`Limit of ${limit} card`,
          `Limit of ${limit} cards`,
          limit
        );
      }
    }
    return undefined;
  }, [total, slots, attachment, attachmentCards])
  return (
    <View style={space.paddingSideS}>
      <RoundedFactionBlock faction={card.factionCode()} header={
        <RoundedFactionHeader
          width={width - s * 2}
          faction={card.factionCode()}
        >
          <View style={[space.paddingSideS, { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }]}>
            <Text style={[typography.cardName, { color: '#FFFFFF', flex: 1 }]}>
              {attachment.name}
            </Text>
            <View>
              <Text style={[typography.right, typography.small, { color: '#FFFFFF' }]}>
                { t`${total} of ${attachment.targetSize}` }
              </Text>
              { !!errorMessage && (
                <Text style={[typography.right, typography.small, { color: '#FFFFFF' }]}>
                  { errorMessage }
                </Text>
              )}
            </View>
          </View>
        </RoundedFactionHeader>
      }>
        { map(sorted, (c, idx) => (
          <CardSearchResult
            key={c.code}
            noSidePadding
            noBorder={idx === sorted.length - 1}
            card={c}
            control={{ type: 'attachment', attachment }} />
        ))}
      </RoundedFactionBlock>
    </View>
  );
}

function ScrollableCard(props: {
  card: Card | undefined;
  tabooSetId: number | undefined;
  customizationsEditable: boolean | undefined;
  setChoice: (code: string, choice: CustomizationChoice) => void;
  width: number;
  height: number;
  deckCount?: number;
  customizations: Customizations;
  showCardSpoiler: (card: Card) => boolean;
  toggleShowSpoilers: (code: string) => void;
  showInvestigatorCards: (code: string) => void;
  attachment?: AttachableDefinition;
  attachmentCards: Card[];
}) {
  const insets = useSafeAreaInsets();
  const {
    customizationsEditable, card, tabooSetId,
    width, height, customizations, deckCount,
    attachment, attachmentCards,
    setChoice, toggleShowSpoilers, showInvestigatorCards, showCardSpoiler,
  } = props;
  const { deckId } = useContext(DeckEditContext);
  const { backgroundStyle, colors } = useContext(StyleContext);
  const { listSeperator } = useContext(LanguageContext);
  const customizationChoices = useCardCustomizations(card, deckCount, customizations);
  const customizedCard = useMemo(() => {
    return card?.withCustomizations(listSeperator, customizationChoices);
  }, [card, listSeperator, customizationChoices]);
  if (!customizedCard) {
    return (
      <View style={[styles.wrapper, backgroundStyle, { width, height, justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.lightText} size="small" animating />
      </View>
    );
  }
  return (
    <ScrollView
      overScrollMode="never"
      showsVerticalScrollIndicator={false}
      bounces={false}
      contentContainerStyle={[backgroundStyle, { paddingBottom: insets.bottom + m }]}
    >
      <CardDetailComponent
        card={customizedCard}
        showSpoilers={showCardSpoiler(customizedCard)}
        toggleShowSpoilers={toggleShowSpoilers}
        showInvestigatorCards={showInvestigatorCards}
        width={width}
        tabooSetId={tabooSetId}
      />
      { !!customizedCard.customization_options && !!card && (
        <CardCustomizationOptions
          card={card}
          customizationOptions={customizedCard.customization_options}
          customizationChoices={customizationChoices}
          width={width}
          editable={!!customizationsEditable && !!deckCount}
          setChoice={setChoice}
        />
      ) }
      { !!card && !!deckId && !!attachment && (
        <AttachmentSection
          card={card}
          width={width}
          attachment={attachment}
          attachmentCards={attachmentCards}
        />
      )}
      { deckId !== undefined && <View style={{ width, height: FOOTER_HEIGHT }} /> }
    </ScrollView>
  );
}

function DbCardDetailSwipeView() {
  const route = useRoute<RouteProp<RootStackParamList, 'Card.Swipe'>>();
  const { deckId } = route.params;
  const parsedDeck = useParsedDeck(deckId, undefined);
  const navigation = useNavigation();
  const { colors } = useContext(StyleContext);

  useLayoutEffect(() => {
    if (parsedDeck?.parsedDeck?.investigator) {
      navigation.setOptions(getDeckScreenOptions(colors, { noTitle: true }, parsedDeck.parsedDeck?.investigator.front));
    }
  }, [parsedDeck, colors, navigation]);

  return (
    <ParsedDeckContextProvider parsedDeckObj={parsedDeck}>
      <DbCardDetailSwipeViewComponent {...route.params} parsedDeck={parsedDeck} />
    </ParsedDeckContextProvider>
  );
}
function DbCardDetailSwipeViewComponent(props: Props & { parsedDeck: ParsedDeckResults }) {
  // eslint-disable-next-line react/prop-types
  const { parsedDeck, cardCodes, editable, customizationsEditable, initialCards, showAllSpoilers, tabooSetId: tabooSetOverride, initialIndex, controls, initialCustomizations } = props;
  const navigation = useNavigation();

  const { listSeperator } = useContext(LanguageContext);
  const [customizations, setChoice] = useAllCardCustomizations(initialCustomizations);
  const deckEdits = parsedDeck?.deckEdits;
  const { backgroundStyle, width, height } = useContext(StyleContext);
  const { db } = useContext(DatabaseContext);
  const { arkhamBuild } = useContext(ArkhamCardsAuthContext);
  const tabooSetSelector: (state: AppState, tabooSetOverride?: number) => number | undefined = useMemo(makeTabooSetSelector, []);
  const tabooSetId = useSelector((state: AppState) => tabooSetSelector(state, tabooSetOverride));
  const packInCollection = useSelector(getPacksInCollection);
  const ignore_collection = useSettingValue('ignore_collection');
  const showSpoilers = useSelector(getPackSpoilers);
  const [spoilers, toggleShowSpoilers] = useToggles({});
  const [index, setIndex] = useState(initialIndex);
  const [cards, updateCards] = useCards('code', initialCards);
  const [currentCode, currentControl] = useMemo(() => {
    return [
      cardCodes[index],
      controls ? controls[index] : undefined,
    ];
  }, [cardCodes, controls, index]);
  const currentCard = useMemo(() => {
    const card = cards[currentCode];
    return card && card.withCustomizations(listSeperator, customizations[currentCode]);
  }, [listSeperator, customizations, currentCode, cards]);
  useEffect(() => {
    const nearbyCards = slice(cardCodes, Math.max(index - 10, 0), Math.min(index + 10, cardCodes.length));
    if (find(nearbyCards, code => !cards[code])) {
      const codes = filter(
        slice(cardCodes, Math.max(index - 20, 0), Math.min(index + 30, cardCodes.length)),
        code => !cards[code]
      );
      db.getCards(where(`c.code IN (:...codes)`, { codes }), tabooSetId)
        .then(newCards => {
          updateCards({ type: 'cards', cards: newCards });
        }, console.log);
    }
  }, [index, cardCodes, db, cards, tabooSetId, updateCards]);

  const showInvestigatorCards = useCallback((code: string) => {
    navigation.navigate('Browse.InvestigatorCards', {
      investigatorCode: code,
    });
  }, [navigation]);

  const showInvestigators = useCallback((code: string) => {
    navigation.navigate('Card.Investigators', {
      code,
    });
  }, [navigation]);

  const handleButtonPress = useCallback((buttonId: string) => {
    if (currentCard) {
      if (buttonId === 'share') {
        const arkhamDbDomain = getArkhamDbDomain(getSystemLanguage());
        Linking.openURL(cardShareUrl(currentCard.code, arkhamBuild, arkhamDbDomain));
      } else if (buttonId === 'deck') {
        showInvestigatorCards(currentCard.code);
      } else if (buttonId === 'faq') {
        navigation.navigate('Card.Faq', {
          id: currentCard.code,
          cardName: currentCard.name,
        });
      } else if (buttonId === 'investigator') {
        showInvestigators(currentCard.code);
      }
    }
  }, [navigation, currentCard, arkhamBuild, showInvestigatorCards, showInvestigators]);

  const backPressed = useCallback(() => {
    navigation.goBack();
  }, [navigation]);
  useEffect(() => {
    if (currentCard) {
      const buttonColor = props.headerBackgroundColor ? 'white' : COLORS.M;
      const rightButtons = rightButtonsForCard(currentCard, buttonColor);
      navigation.setOptions({
        headerRight: () => (
          <View style={{ flexDirection: 'row' }}>
            {rightButtons.map((button) => (
              <HeaderButtonWithId
                key={button.id}
                iconComponent={button.iconComponent}
                onPress={handleButtonPress}
                id={button.id}
                accessibilityLabel={button.accessibilityLabel}
              />
            ))}
          </View>
        ),
      });
    }
  }, [currentCard, navigation, props.headerBackgroundColor, handleButtonPress]);

  const showCardSpoiler = useCallback((card: Card) => {
    return !!(showAllSpoilers || showSpoilers[card.pack_code] || spoilers[card.code]);
  }, [showSpoilers, spoilers, showAllSpoilers]);
  const slots = deckEdits?.slots;
  const investigator = parsedDeck.deck?.investigator_code;
  const data: (Card | undefined)[] = useMemo(() => {
    return map(cardCodes, code => cards[code]);
  }, [cardCodes, cards]);

  const attachableCards = useAttachableCards();
  const renderCard = useCallback((
    { item: card, index: itemIndex }: {
      item: Card | undefined;
      index: number;
      animationValue?: SharedValue<number>;
    }
  ): React.ReactElement => {
    const attachment = card ? attachableCards[card.code] : undefined;
    const attachmentCards = attachment ? data.flatMap(c =>
      c && !!find(attachment.traits, t => c?.real_traits_normalized?.indexOf(`#${t}#`) !== -1) &&
      (!attachment.filter || attachment.filter(c)) ? [c] : []) : [];
    return (
      <ScrollableCard
        key={itemIndex}
        card={card}
        width={width}
        height={height}
        tabooSetId={tabooSetId}
        customizations={customizations}
        showCardSpoiler={showCardSpoiler}
        toggleShowSpoilers={toggleShowSpoilers}
        showInvestigatorCards={showInvestigatorCards}
        setChoice={setChoice}
        deckCount={card && slots?.[card.code]}
        customizationsEditable={editable || customizationsEditable}
        attachment={attachment}
        attachmentCards={attachmentCards}
      />
    );
  }, [attachableCards, data, slots, customizationsEditable, tabooSetId, editable, customizations, width, height, setChoice, showCardSpoiler, toggleShowSpoilers, showInvestigatorCards]);
  return (
    <ParsedDeckContextProvider parsedDeckObj={parsedDeck}>
      <View
        style={[styles.wrapper, backgroundStyle, { width, height }]}
      >
        <SnapCarousel
          vertical={false}
          data={data}
          firstItem={initialIndex}
          inactiveSlideOpacity={1}
          initialNumToRender={data[initialIndex]?.type_code === 'investigator' ? 1 : 2}
          maxToRenderPerBatch={3}
          renderItem={renderCard}
          sliderWidth={width}
          itemWidth={width}
          useExperimentalSnap
          onScrollIndexChanged={setIndex}
          disableIntervalMomentum
          activeSlideOffset={5}
          shouldOptimizeUpdates
          apparitionDelay={Platform.OS === 'ios' ? 50 : undefined}
        />
        { !!parsedDeck && (
          <>
            <PreLoadedDeckNavFooter
              mode={currentControl === 'extra' ? 'extra' : undefined}
              parsedDeckObj={parsedDeck}
              control="counts"
              onPress={backPressed}
            />
            { !!currentCard && (
              <DeckCardControls
                currentCard={currentCard}
                currentControl={currentControl}
                packInCollection={packInCollection}
                ignoreCollection={ignore_collection}
                investigator={investigator}
                editable={!!editable}
              />
            ) }
          </>
        ) }
        { Platform.OS === 'ios' && <View style={[styles.gutter, { height }]} /> }
      </View>
    </ParsedDeckContextProvider>
  );
}

function DeckCardControls({
  currentControl, currentCard, packInCollection, ignoreCollection, investigator, editable,
}: {
  currentCard: Card;
  currentControl?: 'deck' | 'side' | 'extra' | 'special' | 'ignore' | 'bonded' | 'checklist' | 'attachment';
  packInCollection: { [pack_code: string]: boolean };
  ignoreCollection: boolean;
  investigator: string | undefined;
  editable: boolean;

}) {
  const { deckAttachments, deckId } = useContext(DeckEditContext);
  const investigatorAttachment = useMemo(() => find(deckAttachments, a => a.code === investigator), [deckAttachments, investigator]);
  if (currentControl === 'bonded') {
    return null;
  }
  const deck_limit: number = currentCard.collectionDeckLimit(packInCollection, ignoreCollection);
  if (currentControl === 'attachment' && investigatorAttachment) {
    return (
      <FloatingDeckQuantityComponent
        card={currentCard}
        limit={deck_limit}
        mode={undefined}
        editable={editable}
        attachmentOverride={investigatorAttachment}
      />
    );
  }
  if (deckId) {
    return (
      <FloatingDeckQuantityComponent
        card={currentCard}
        limit={deck_limit}
        mode={(currentControl === 'side' || currentControl === 'extra' || currentControl === 'ignore' || currentControl === 'checklist') ? currentControl : undefined}
        editable={editable}
      />
    );
  }
  return null;
}

export default DbCardDetailSwipeView;

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    position: 'relative',
  },
  gutter: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 10,
  },
});

