import React, { useCallback, useContext, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from 'ttag';

import { ParsedDeck } from '@actions/types';
import getLocalizedTraits from '@components/filter/CardFilterView/getLocalizedTraits';
import StyleContext from '@styles/StyleContext';
import space from '@styles/space';

interface Props {
  parsedDeck: ParsedDeck;
  width: number;
}

export default function TraitsChart({ parsedDeck: { deckCards }, width }: Props) {
  const { colors, typography } = useContext(StyleContext);
  const [showAll, setShowAll] = useState(false);
  const showAllTraits = useCallback(() => setShowAll(true), []);
  const barData = useMemo(() => {
    const traitCounts = new Map<string, { trait: string; value: number }>();
    deckCards.forEach(card => {
      const cardTraits = new Set(
        (card.real_traits || '')
          .split('.')
          .map(trait => trait.trim())
          .filter(Boolean)
      );
      cardTraits.forEach(trait => {
        const key = trait.toLowerCase();
        const item = traitCounts.get(key);
        if (item) {
          item.value += 1;
        } else {
          traitCounts.set(key, { trait, value: 1 });
        }
      });
    });

    const localizedTraits = getLocalizedTraits();
    return Array.from(traitCounts.values())
      .sort((a, b) => b.value - a.value || a.trait.localeCompare(b.trait))
      .map(({ trait, value }) => ({
        key: trait.toLowerCase(),
        trait: localizedTraits[trait] || trait,
        value,
      }));
  }, [deckCards]);

  if (barData.length === 0) {
    return null;
  }

  const maxValue = barData[0].value;

  return (
    <View style={[styles.wrapper, space.marginBottomL, { width }]}>
      <Text style={[typography.large, typography.center]}>
        { t`Card Traits` }
      </Text>
      {(showAll ? barData : barData.slice(0, 5)).map(item => (
        <View key={item.key} style={styles.row}>
          <Text style={[typography.small, styles.label]}>{item.trait}</Text>
          <View style={styles.barArea}>
            <View style={[styles.bar, { width: `${item.value / maxValue * 100}%` }]} />
          </View>
          <Text style={[typography.small, styles.value, { color: colors.darkText }]}>
            {item.value}
          </Text>
        </View>
      ))}
      {!showAll && barData.length > 5 && (
        <Pressable
          accessibilityRole="button"
          onPress={showAllTraits}
          style={styles.showAll}
        >
          <Text style={[typography.small, typography.underline, { color: colors.navButton }]}>
            { t`Show all (${barData.length})` }
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: 'column',
    position: 'relative',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  label: {
    minWidth: 110,
    paddingTop: 2,
    paddingBottom: 2,
    paddingRight: 8,
  },
  barArea: {
    flex: 1,
  },
  bar: {
    height: 24,

    backgroundColor: '#444',
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  value: {
    minWidth: 32,
    textAlign: 'right',
  },
  showAll: {
    alignSelf: 'center',
    marginTop: 8,
  },
});
