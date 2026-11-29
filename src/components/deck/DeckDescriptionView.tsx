import React, { useCallback, useContext, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react';
import {
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  TextInput,
  TextInputInstance,
  View,
} from 'react-native';
import { useDispatch } from 'react-redux';
import { useRoute, RouteProp, useNavigation } from '@react-navigation/native';
import { RootStackParamList } from '@navigation/types';
import { getDeckScreenOptions, openUrl } from '@components/nav/helper';


import StyleContext from '@styles/StyleContext';
import { useFlag, useKeyboardHeight, useTabooSetId } from '@components/core/hooks';
import { useDeckEditState, useParsedDeck } from './hooks';
import CardTextComponent from '@components/card/CardTextComponent';
import space, { s, xs } from '@styles/space';
import DatabaseContext from '@data/sqlite/DatabaseContext';
import AppIcon from '@icons/AppIcon';
import { setDeckDescription } from './actions';
import DeckNavFooter from '@components/deck/DeckNavFooter';
import { DeckId } from '@actions/types';
import SimpleFab from '@components/core/SimpleFab';
import { t } from 'ttag';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface DeckDescriptionProps {
  id: DeckId;
  headerBackgroundColor: string | undefined;
}

export default function DeckDescriptionView() {
  const route = useRoute<RouteProp<RootStackParamList, 'Deck.Description'>>();
  const navigation = useNavigation();
  const { id } = route.params;
  const { db } = useContext(DatabaseContext);
  const { backgroundStyle, colors, typography } = useContext(StyleContext);
  const textInputRef = useRef<TextInputInstance>(null);
  const dispatch = useDispatch();
  const tabooSetId = useTabooSetId();
  const parsedDeckObj = useParsedDeck(id);
  const { mode } = useDeckEditState(parsedDeckObj);
  const { deck, deckEdits, parsedDeck } = parsedDeckObj;
  const factionColor = useMemo(() => colors.faction[parsedDeck?.faction ?? 'neutral'].background, [parsedDeck, colors.faction]);
  const descriptionValue = useMemo(
    () => deckEdits?.descriptionChange || deck?.description_md || '',
    [deckEdits?.descriptionChange, deck?.description_md]
  );
  const [description, setDescription] = useState(descriptionValue);
  const descriptionRef = useRef(description);
  useEffect(() => {
    descriptionRef.current = description;
  }, [description]);
  useEffect(() => {
    setDescription(descriptionValue);
  }, [descriptionValue]);
  const [edit, toggleEdit] = useFlag(false);
  const editRef = useRef(edit);
  useEffect(() => {
    editRef.current = edit;
  }, [edit]);

  useLayoutEffect(() => {
    if (parsedDeck) {
      const screenOptions = getDeckScreenOptions(
        colors,
        { title: t`Notes` },
        parsedDeck.investigator.front
      );
      navigation.setOptions(screenOptions);
    }
  }, [navigation, colors, parsedDeck]);

  const linkPressed = useCallback(async(url: string) => {
    await openUrl(navigation, url, db, colors, tabooSetId);
  }, [navigation, tabooSetId, db, colors]);
  const fabIcon = useMemo(() => (
    <AppIcon name={edit ? 'check' : 'edit'} color={mode === 'view' && !edit ? '#FFFFFF' : colors.L30} size={24} />
  ), [edit, colors, mode]);
  const saveChanges = useCallback(() => {
    dispatch(setDeckDescription(id, descriptionRef.current));
    toggleEdit();
  }, [dispatch, id, toggleEdit]);
  // Intercept navigation back to save changes
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', () => {
      if (editRef.current) {
        dispatch(setDeckDescription(id, descriptionRef.current));
      }
    });
    return unsubscribe;
  }, [navigation, id, dispatch]);

  const backPressed = useCallback(() => {
    if (editRef.current) {
      dispatch(setDeckDescription(id, descriptionRef.current));
    }
    navigation.goBack();
  }, [id, dispatch, navigation]);
  const hasDescriptionChange = description !== (deck?.description_md || '');
  const [keyboardHeight] = useKeyboardHeight();
  const onEdit = useCallback(() => {
    toggleEdit();
    if (Platform.OS === 'android') {
      setTimeout(() => {
        textInputRef.current && textInputRef.current.focus();
      }, 500);
    }
  }, [toggleEdit, textInputRef]);
  const insets = useSafeAreaInsets();
  const fab = useMemo(() => {
    return (
      <SimpleFab
        color={mode === 'view' && !edit ? factionColor : colors.D20}
        icon={fabIcon}
        onPress={edit ? saveChanges : onEdit}
        position="right"
        accessiblityLabel={t`Edit`}
        offsetX={s + xs}
        offsetY={(Platform.OS === 'ios' ? keyboardHeight : 0) + insets.bottom + s + xs}
      />
    );
  }, [edit, fabIcon, onEdit, saveChanges, colors, mode, factionColor, insets, keyboardHeight]);
  return (
    <View style={styles.wrapper}>
      { edit ? (
        <SafeAreaView style={[styles.wrapper, backgroundStyle]}>
          <TextInput
            value={description}
            ref={textInputRef}
            onChangeText={setDescription}
            autoFocus={Platform.OS === 'ios'}
            style={[space.paddingM, typography.text]}
            placeholderTextColor={colors.lightText}
            multiline
          />
        </SafeAreaView>
      ) : (
        <ScrollView contentContainerStyle={backgroundStyle} style={space.paddingM}>
          { !!deck && <CardTextComponent text={description} onLinkPress={linkPressed} /> }
        </ScrollView>
      ) }
      { (mode === 'edit' || hasDescriptionChange || edit) && (
        <DeckNavFooter
          deckId={id}
          forceShow
          control="fab"
          onPress={backPressed}
          yOffset={Platform.OS === 'ios' ? keyboardHeight : undefined} />
      ) }
      { !!deckEdits?.editable && fab }
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    flexDirection: 'column',
  },
});
