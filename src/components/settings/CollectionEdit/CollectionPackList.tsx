import React, { useCallback, useContext, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { filter, map } from 'lodash';
import { t } from 'ttag';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';

import AppIcon from '@icons/AppIcon';
import EncounterIcon from '@icons/EncounterIcon';
import StyleContext from '@styles/StyleContext';
import { ChapterSection, CheckState, CollectionItem, CycleItem, matchesQuery, PackEntry } from './sections';
import ArkhamSwitch from '@components/core/ArkhamSwitch';
import { TriState, triState } from './controls';

const ROW_PADDING = 14;
const ICON_COLUMN = 26;
const CHECK_COLUMN = 52;

interface Props {
  sections: ChapterSection[];
  checkState: CheckState;
  query: string;
  selectedOnly: boolean;
  /** Undefined when the list is read-only. */
  setPacks?: (updates: { [code: string]: boolean }) => void;
}

function haptic(value: boolean) {
  ReactNativeHapticFeedback.trigger(value ? 'impactMedium' : 'impactLight');
}

function useRowText() {
  const { colors, typography } = useContext(StyleContext);
  return useMemo(() => ({
    name: [typography.large, { color: colors.darkText }],
    meta: typography.smallLabel,
    label: [typography.smallLabel, typography.uppercase],
    chapter: typography.subHeaderText,
  }), [colors, typography]);
}

function PackIcon({ code, small }: { code: string; small?: boolean }) {
  const { colors } = useContext(StyleContext);
  return (
    <View style={styles.iconColumn}>
      <EncounterIcon encounter_code={code} size={small ? 20 : 24} color={colors.darkText} pack />
    </View>
  );
}

function CheckRow({ pack, checked, onToggle, child }: {
  pack: PackEntry;
  checked: TriState;
  onToggle?: (pack: PackEntry, value: boolean) => void;
  child?: boolean;
}) {
  const text = useRowText();
  const onPress = useCallback(() => {
    if (onToggle) {
      haptic(checked !== true);
      onToggle(pack, checked !== true);
    }
  }, [onToggle, pack, checked]);
  const onValueChange = useCallback((value: boolean) => onToggle?.(pack, value), [onToggle, pack]);
  return (
    <Pressable
      style={({ pressed }) => [styles.row, child ? styles.childRow : undefined, pressed ? styles.pressed : undefined]}
      onPress={onPress}
      disabled={!onToggle}
      accessibilityRole="checkbox"
      accessibilityLabel={pack.name}
      accessibilityState={{ checked, disabled: !onToggle }}
    >
      <PackIcon code={pack.icon} small={child} />
      <Text style={[text.name, styles.main]} numberOfLines={2}>{ pack.name }</Text>
      <View style={styles.trailingCheck}>
        <ArkhamSwitch
          value={checked === true}
          mixed={checked === 'mixed'}
          disabled={!onToggle}
          onValueChange={onValueChange}
          accessibilityLabel={pack.name}
        />
      </View>
    </Pressable>
  );
}

function CoreRow({ checkState, setPacks }: { checkState: CheckState; setPacks?: Props['setPacks'] }) {
  const { colors, typography } = useContext(StyleContext);
  const text = useRowText();
  const owned = !checkState.no_core;
  const second = owned && !!checkState.core;
  const toggleOwned = useCallback(() => {
    if (setPacks) {
      haptic(!owned);
      setPacks(owned ? { no_core: true, core: false } : { no_core: false });
    }
  }, [setPacks, owned]);
  const onOwnedChange = useCallback((value: boolean) => {
    setPacks?.(value ? { no_core: false } : { no_core: true, core: false });
  }, [setPacks]);
  const toggleSecond = useCallback(() => {
    if (setPacks) {
      haptic(!second);
      setPacks({ core: !second });
    }
  }, [setPacks, second]);
  const name = t`Core Set (2016)`;
  return (
    <View style={styles.groupRow}>
      <Pressable
        style={({ pressed }) => [styles.row, styles.groupMain, pressed ? styles.pressed : undefined]}
        onPress={toggleOwned}
        disabled={!setPacks}
        accessibilityRole="checkbox"
        accessibilityLabel={name}
        accessibilityState={{ checked: owned, disabled: !setPacks }}
      >
        <PackIcon code="core" />
        <Text style={[text.name, styles.main]} numberOfLines={2}>{ name }</Text>
      </Pressable>
      { owned && (
        <Pressable
          style={[
            styles.chip,
            { borderColor: second ? colors.D20 : colors.L10, backgroundColor: second ? colors.D20 : undefined },
            !setPacks ? styles.disabled : undefined,
          ]}
          onPress={toggleSecond}
          disabled={!setPacks}
          accessibilityRole="switch"
          accessibilityLabel={t`Second copy of the Core Set`}
          accessibilityState={{ checked: second, disabled: !setPacks }}
        >
          <Text style={[typography.small, typography.bold, { color: second ? colors.L30 : colors.lightText }]}>
            { t`2×` }
          </Text>
        </Pressable>
      ) }
      <View style={styles.checkButton}>
        <ArkhamSwitch
          value={owned}
          disabled={!setPacks}
          onValueChange={onOwnedChange}
          accessibilityLabel={t`Own the Core Set`}
        />
      </View>
    </View>
  );
}

function countOf(packs: PackEntry[], checkState: CheckState): string {
  const n = filter(packs, pack => !!checkState[pack.code]).length;
  const total = packs.length;
  return n ? t`${n} of ${total}` : t`${total} packs`;
}

function CycleRow({ item, checkState, setPacks, query, selectedOnly, expanded, onToggleExpanded, showOriginal, onToggleOriginal }: {
  item: CycleItem;
  checkState: CheckState;
  setPacks?: Props['setPacks'];
  query: string;
  selectedOnly: boolean;
  expanded: boolean;
  onToggleExpanded: (key: string) => void;
  showOriginal: boolean | undefined;
  onToggleOriginal: (key: string, shown: boolean) => void;
}) {
  const { colors } = useContext(StyleContext);
  const text = useRowText();
  const filtering = !!query || selectedOnly;
  const nameMatch = !query || matchesQuery(item.name, query);
  const visible = useCallback((packs: PackEntry[]) => filter(packs, pack =>
    (nameMatch || matchesQuery(pack.name, query)) && (!selectedOnly || !!checkState[pack.code])
  ), [nameMatch, query, selectedOnly, checkState]);
  const currentPacks = visible(item.packs);
  const originalPacks = item.original ? visible(item.original.packs) : [];

  const selected = filter(item.packs, pack => !!checkState[pack.code]).length;
  const state = triState(selected, item.packs.length);
  const onSelectAll = useCallback((value: boolean) => {
    const updates: { [code: string]: boolean } = {};
    item.packs.forEach(pack => {
      updates[pack.code] = value;
    });
    setPacks?.(updates);
  }, [setPacks, item.packs]);
  const onTogglePack = useCallback((pack: PackEntry, value: boolean) => {
    setPacks?.({ [pack.code]: value });
  }, [setPacks]);
  const onPressExpand = useCallback(() => onToggleExpanded(item.key), [onToggleExpanded, item.key]);

  const originalSelected = item.original ? filter(item.original.packs, pack => !!checkState[pack.code]).length : 0;
  const originalShown = filtering || (showOriginal ?? originalSelected > 0);
  const onPressOriginal = useCallback(() => onToggleOriginal(item.key, !originalShown), [onToggleOriginal, item.key, originalShown]);

  if (!currentPacks.length && !originalPacks.length) {
    return null;
  }
  const open = filtering || expanded;
  const originalTitle = item.original?.year ? t`Original release · ${item.original.year}` : t`Original release`;
  return (
    <>
      <View style={styles.groupRow}>
        <Pressable
          style={({ pressed }) => [styles.row, styles.groupMain, pressed ? styles.pressed : undefined]}
          onPress={onPressExpand}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
        >
          <View style={[styles.iconColumn, open ? undefined : styles.collapsedChevron]}>
            <AppIcon name="expand_more" size={24} color={colors.lightText} />
          </View>
          <View style={styles.main}>
            <Text style={text.name} numberOfLines={2}>{ item.name }</Text>
            <Text style={text.meta}>{ countOf(item.packs, checkState) }</Text>
          </View>
        </Pressable>
        <View style={styles.checkButton}>
          <ArkhamSwitch
            value={state === true}
            mixed={state === 'mixed'}
            disabled={!setPacks}
            onValueChange={onSelectAll}
            accessibilityLabel={t`Select all of ${item.name}`}
          />
        </View>
      </View>
      { open && (
        <View style={{ backgroundColor: colors.L20 }}>
          { map(currentPacks, pack => (
            <View key={pack.code} style={[styles.separator, { borderColor: colors.divider }]}>
              <CheckRow pack={pack} checked={!!checkState[pack.code]} onToggle={setPacks ? onTogglePack : undefined} child />
            </View>
          )) }
          { !!item.original && originalPacks.length > 0 && (
            <>
              <Pressable
                style={({ pressed }) => [styles.originalRow, styles.separator, { borderColor: colors.divider }, pressed ? styles.pressed : undefined]}
                onPress={onPressOriginal}
                disabled={filtering}
                accessibilityRole="button"
                accessibilityState={{ expanded: originalShown, disabled: filtering }}
              >
                <Text style={[text.label, styles.main]} numberOfLines={1}>{ originalTitle }</Text>
                <Text style={text.meta}>{ countOf(item.original.packs, checkState) }</Text>
                <AppIcon name={originalShown ? 'expand_less' : 'expand_more'} size={20} color={colors.lightText} />
              </Pressable>
              { originalShown && map(originalPacks, pack => (
                <View key={pack.code} style={[styles.separator, { borderColor: colors.divider }]}>
                  <CheckRow pack={pack} checked={!!checkState[pack.code]} onToggle={setPacks ? onTogglePack : undefined} child />
                </View>
              )) }
            </>
          ) }
        </View>
      ) }
    </>
  );
}

function isItemVisible(item: CollectionItem, checkState: CheckState, query: string, selectedOnly: boolean): boolean {
  switch (item.type) {
    case 'core':
      return (!query || matchesQuery(t`Core Set (2016)`, query)) && (!selectedOnly || !checkState.no_core);
    case 'single':
      return (!query || matchesQuery(item.pack.name, query)) && (!selectedOnly || !!checkState[item.pack.code]);
    case 'cycle': {
      const nameMatch = !query || matchesQuery(item.name, query);
      return !!filter([...item.packs, ...(item.original?.packs ?? [])], pack =>
        (nameMatch || matchesQuery(pack.name, query)) && (!selectedOnly || !!checkState[pack.code])
      ).length;
    }
  }
}

export default function CollectionPackList({ sections, checkState, query: rawQuery, selectedOnly, setPacks }: Props) {
  const { colors } = useContext(StyleContext);
  const text = useRowText();
  const query = rawQuery.trim().toLocaleLowerCase();
  const [expanded, setExpanded] = useState<{ [key: string]: boolean | undefined }>({});
  const [showOriginal, setShowOriginal] = useState<{ [key: string]: boolean | undefined }>({});
  const onToggleExpanded = useCallback((key: string) => {
    setExpanded(current => ({ ...current, [key]: !current[key] }));
  }, []);
  const onToggleOriginal = useCallback((key: string, shown: boolean) => {
    setShowOriginal(current => ({ ...current, [key]: shown }));
  }, []);
  const onTogglePack = useCallback((pack: PackEntry, value: boolean) => {
    setPacks?.({ [pack.code]: value });
  }, [setPacks]);

  const visibleSections = useMemo(() => filter(
    map(sections, section => ({
      ...section,
      items: filter(section.items, item => isItemVisible(item, checkState, query, selectedOnly)),
    })),
    section => section.items.length > 0
  ), [sections, checkState, query, selectedOnly]);

  if (!visibleSections.length) {
    return (
      <Text style={[text.meta, styles.empty]}>{ t`No packs match.` }</Text>
    );
  }
  return (
    <>
      { map(visibleSections, section => (
        <View key={section.key}>
          <Text style={[text.chapter, styles.chapterLabel]}>{ section.title }</Text>
          <View style={[styles.card, { backgroundColor: colors.L30 }]}>
            { map(section.items, (item, idx) => (
              <View key={item.key} style={idx > 0 ? [styles.separator, { borderColor: colors.divider }] : undefined}>
                { item.type === 'core' && <CoreRow checkState={checkState} setPacks={setPacks} /> }
                { item.type === 'single' && (
                  <CheckRow pack={item.pack} checked={!!checkState[item.pack.code]} onToggle={setPacks ? onTogglePack : undefined} />
                ) }
                { item.type === 'cycle' && (
                  <CycleRow
                    item={item}
                    checkState={checkState}
                    setPacks={setPacks}
                    query={query}
                    selectedOnly={selectedOnly}
                    expanded={!!expanded[item.key]}
                    onToggleExpanded={onToggleExpanded}
                    showOriginal={showOriginal[item.key]}
                    onToggleOriginal={onToggleOriginal}
                  />
                ) }
              </View>
            )) }
          </View>
        </View>
      )) }
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 24,
  },
  chapterLabel: {
    marginHorizontal: 4,
    marginBottom: 6,
  },
  separator: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingLeft: ROW_PADDING,
    paddingRight: ROW_PADDING,
  },
  childRow: {
    minHeight: 46,
  },
  pressed: {
    opacity: 0.6,
  },
  main: {
    flex: 1,
    minWidth: 0,
  },
  iconColumn: {
    width: ICON_COLUMN,
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collapsedChevron: {
    transform: [{ rotate: '-90deg' }],
  },
  trailingCheck: {
    marginLeft: 12,
    marginRight: -4,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  groupMain: {
    flex: 1,
    paddingRight: 4,
  },
  checkButton: {
    width: CHECK_COLUMN,
    minHeight: CHECK_COLUMN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    minWidth: 44,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
  },
  disabled: {
    opacity: 0.45,
  },
  originalRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: ROW_PADDING + ICON_COLUMN + 12,
    paddingRight: ROW_PADDING,
    columnGap: 8,
  },
  empty: {
    textAlign: 'center',
    paddingVertical: 32,
  },
});
