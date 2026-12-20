import React, { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Host, Image, Picker } from '@expo/ui/swift-ui';
import { accessibilityLabel, frame, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import { t } from 'ttag';

import { toggleMythosMode } from '@components/filter/actions';
import { AppState, getMythosMode } from '@reducers';

// Segments are taller than the icons are wide; this keeps each one about square,
// so the selection reads as a circle rather than a narrow oval.
const SEGMENT_WIDTH = 48;

interface Props {
  filterId: string;
}

// A SwiftUI segmented control, which iOS 27 draws with a sliding Liquid Glass selection.
// Only used where Liquid Glass is forced; elsewhere MythosButton keeps the app's own look.
// The icons are custom SF Symbols from assets/symbols (see plugins/withSymbolAssets.js).
export default function NativeMythosToggle({ filterId }: Props) {
  const mythosMode = useSelector((state: AppState) => getMythosMode(state, filterId));
  const dispatch = useDispatch();
  const onSelectionChange = useCallback((selection: number) => {
    dispatch(toggleMythosMode(filterId, selection === 1));
  }, [dispatch, filterId]);
  return (
    <Host matchContents>
      <Picker
        selection={mythosMode ? 1 : 0}
        onSelectionChange={onSelectionChange}
        modifiers={[pickerStyle('segmented'), frame({ width: SEGMENT_WIDTH * 2 })]}
        label=""
      >
        <Image
          assetName="mythos-investigator"
          modifiers={[accessibilityLabel(t`Player Cards`), tag(0)]}
        />
        <Image
          assetName="mythos-encounter"
          modifiers={[accessibilityLabel(t`Encounter Cards`), tag(1)]}
        />
      </Picker>
    </Host>
  );
}
