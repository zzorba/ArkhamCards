import React, { useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import StyleContext from '@styles/StyleContext';

export type TriState = boolean | 'mixed';

export function triState(selected: number, total: number): TriState {
  if (selected === 0) {
    return false;
  }
  return selected === total ? true : 'mixed';
}

interface SegmentedProps {
  options: string[];
  selectedIndex: number;
  onChange: (index: number) => void;
  accessibilityLabel?: string;
}

export function SegmentedControl({ options, selectedIndex, onChange, accessibilityLabel }: SegmentedProps) {
  const { colors, typography } = useContext(StyleContext);
  return (
    <View style={[styles.segments, { backgroundColor: colors.L15 }]} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
      { options.map((option, idx) => {
        const selected = idx === selectedIndex;
        return (
          <Pressable
            key={option}
            style={[styles.segment, selected ? { backgroundColor: colors.L30 } : undefined]}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={selected ? undefined : () => onChange(idx)}
          >
            <Text style={[typography.text, selected ? typography.bold : undefined]} numberOfLines={1}>
              { option }
            </Text>
          </Pressable>
        );
      }) }
    </View>
  );
}

const styles = StyleSheet.create({
  segments: {
    flexDirection: 'row',
    borderRadius: 9,
    padding: 2,
  },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
});
