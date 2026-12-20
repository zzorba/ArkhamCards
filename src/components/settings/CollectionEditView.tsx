import React, { useCallback, useContext, useLayoutEffect, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSelector } from 'react-redux';
import { useRoute, RouteProp, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { t } from 'ttag';

import { BasicStackParamList, RootStackParamList } from '@navigation/types';
import { setPacksDraft, setPacksInCollection } from '@actions';
import { getAllRealPacks, getDraftPacks, getPacksInCollection } from '@reducers';
import StyleContext from '@styles/StyleContext';
import { useRemoteSettingFlag, useSettingFlag } from '@components/core/hooks';
import LoadingSpinner from '@components/core/LoadingSpinner';
import Switch from '@components/core/Switch';
import AppIcon from '@icons/AppIcon';
import { useAppDispatch } from '@app/store';
import { useUpdateRemotePack, useUpdateRemoteSetting } from '@data/remote/settings';
import CollectionPackList from './CollectionEdit/CollectionPackList';
import { SegmentedControl } from './CollectionEdit/controls';
import { buildSections, countSelected } from './CollectionEdit/sections';

export interface CollectionEditProps {
  draftMode?: boolean;
}

export default function CollectionEditView() {
  const route = useRoute<RouteProp<RootStackParamList, 'My.Collection'>>();
  const navigation = useNavigation();
  const { draftMode } = route.params;

  useLayoutEffect(() => {
    navigation.setOptions({
      title: draftMode ? t`Choose Packs` : t`Edit Collection`,
    });
  }, [navigation, draftMode]);

  const dispatch = useAppDispatch();
  const { backgroundStyle, colors, fontScale, typography } = useContext(StyleContext);
  const [draft] = useSelector(getDraftPacks);
  const [draftFromCollection, setDraftFromCollection] = useSettingFlag('draft_from_collection');
  const packs = useSelector(getAllRealPacks);
  const in_collection = useSelector(getPacksInCollection);
  const updateRemoteSetting = useUpdateRemoteSetting();
  const updateRemotePack = useUpdateRemotePack();
  const [ignoreCollection, setIgnoreCollection] = useRemoteSettingFlag('ignore_collection', updateRemoteSetting);
  const [query, setQuery] = useState('');
  const [selectedOnly, setSelectedOnly] = useState(false);

  const sections = useMemo(() => buildSections(packs, !!draftMode), [packs, draftMode]);
  const checkState = draftMode ? draft : in_collection;
  const readOnly = draftMode && draftFromCollection;
  const setPacks = useCallback((updates: { [code: string]: boolean }) => {
    if (draftMode) {
      dispatch(setPacksDraft(updates));
    } else {
      dispatch(setPacksInCollection(updates, updateRemotePack));
    }
  }, [dispatch, draftMode, updateRemotePack]);

  const onEditCollection = useCallback(() => {
    navigation.navigate('My.Collection', { draftMode: false });
  }, [navigation]);
  const onModeChange = useCallback((index: number) => setIgnoreCollection(index === 1), [setIgnoreCollection]);
  const toggleSelectedOnly = useCallback(() => setSelectedOnly(value => !value), []);
  const clearQuery = useCallback(() => setQuery(''), []);

  const header = useMemo(() => {
    if (draftMode) {
      return (
        <View style={[styles.card, { backgroundColor: colors.L30 }]}>
          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Text style={typography.large}>{ t`Use my collection` }</Text>
              <Text style={typography.smallLabel}>
                { draftFromCollection ? t`Drafting from the packs you own` : t`Choose packs for this draft below` }
              </Text>
            </View>
            <Switch
              value={draftFromCollection}
              onValueChange={setDraftFromCollection}
              accessibilityLabel={t`Use my collection`}
            />
          </View>
          { draftFromCollection && (
            <Pressable
              style={({ pressed }) => [styles.linkRow, { borderColor: colors.divider }, pressed ? styles.pressed : undefined]}
              onPress={onEditCollection}
              accessibilityRole="button"
            >
              <Text style={[typography.large, { color: colors.D20 }]}>{ t`Edit collection` }</Text>
            </Pressable>
          ) }
        </View>
      );
    }
    const [owned, total] = countSelected(sections, in_collection);
    return (
      <>
        <SegmentedControl
          options={[t`My collection`, t`All cards`]}
          selectedIndex={ignoreCollection ? 1 : 0}
          onChange={onModeChange}
        />
        { ignoreCollection ? (
          <View style={[styles.card, styles.note, { backgroundColor: colors.L30 }]}>
            <Text style={[typography.small, { color: colors.lightText }]}>
              { t`Search, deckbuilding and upgrades show every card. Your collection is kept — switch back to “My collection” to use it.` }
            </Text>
          </View>
        ) : (
          <Text style={[typography.small, styles.summary, { color: colors.lightText }]}>
            { t`Only cards from what you own are shown · ${owned} of ${total} packs` }
          </Text>
        ) }
      </>
    );
  }, [draftMode, colors, typography, draftFromCollection, setDraftFromCollection, onEditCollection, sections, in_collection, ignoreCollection, onModeChange]);

  if (!packs.length) {
    return (
      <LoadingSpinner large />
    );
  }
  const showList = draftMode || !ignoreCollection;
  return (
    <View style={[styles.flex, backgroundStyle]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        { header }
        { showList && (
          <>
            <View style={styles.searchBar}>
              <View style={[styles.search, { backgroundColor: colors.L15 }]}>
                <AppIcon name="search" size={22 * fontScale} color={colors.lightText} />
                <TextInput
                  style={[styles.searchInput, { color: colors.darkText, fontSize: (Platform.OS === 'android' ? 16 : 18) * fontScale }]}
                  value={query}
                  onChangeText={setQuery}
                  placeholder={t`Search`}
                  placeholderTextColor={colors.lightText}
                  accessibilityLabel={t`Search packs and cycles`}
                  autoCorrect={false}
                  autoCapitalize="none"
                  clearButtonMode="never"
                  returnKeyType="search"
                />
                { !!query && (
                  <Pressable onPress={clearQuery} accessibilityRole="button" accessibilityLabel={t`Clear search`} hitSlop={8}>
                    <AppIcon name="dismiss" size={22 * fontScale} color={colors.lightText} />
                  </Pressable>
                ) }
              </View>
              <Pressable
                style={[styles.pill, { backgroundColor: selectedOnly ? colors.D20 : colors.L15 }]}
                onPress={toggleSelectedOnly}
                accessibilityRole="switch"
                accessibilityState={{ checked: selectedOnly }}
              >
                <Text style={[typography.small, { color: selectedOnly ? colors.L30 : colors.darkText }]}>
                  { draftMode ? t`Selected` : t`Owned` }
                </Text>
              </Pressable>
            </View>
            <CollectionPackList
              sections={sections}
              checkState={checkState}
              query={query}
              selectedOnly={selectedOnly}
              setPacks={readOnly ? undefined : setPacks}
            />
          </>
        ) }
      </ScrollView>
    </View>
  );
}

function options<T extends BasicStackParamList>({ route }: { route: RouteProp<T, 'My.Collection'> }): NativeStackNavigationOptions {
  return { title: route.params?.draftMode ? t`Choose Packs` : t`Edit Collection` };
};
CollectionEditView.options = options;

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    paddingTop: 4,
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  card: {
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 20,
  },
  note: {
    marginTop: 16,
    padding: 14,
  },
  summary: {
    marginTop: 8,
    marginBottom: 16,
    marginHorizontal: 4,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    columnGap: 12,
  },
  linkRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
  pressed: {
    opacity: 0.6,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 8,
    marginBottom: 20,
  },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    borderRadius: 10,
    paddingHorizontal: 8,
    columnGap: 4,
  },
  searchInput: {
    flex: 1,
    fontFamily: 'Alegreya-Regular',
    paddingVertical: 4,
  },
  pill: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
