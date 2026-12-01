import React from 'react';

import DeckTabooPickerButton from './DeckTabooPickerButton';
import InvestigatorOptionsControl, { hasInvestigatorOptions } from './InvestigatorOptionsControl';
import { DeckMeta } from '@actions/types';
import useSingleCard from '@components/card/useSingleCard';
import DeckCardPoolButton, { useDerivedCardPool } from './DeckCardPoolButton';
import Card from '@data/types/Card';

interface Props {
  investigatorCode?: string;
  tabooOpen?: boolean;
  editable: boolean;
  setTabooSet?: (tabooSet: number) => void;
  hideTabooPicker?: () => void;
  tabooSetId: number;
  hasPreviousDeck?: boolean;
  showTaboo?: boolean;

  meta: DeckMeta;
  setMeta: (key: keyof DeckMeta, value?: string) => void;
  setParallel: (front: string, back: string) => void;

  firstElement?: (last: boolean) => React.ReactNode;
  parallelInvestigators: Card[] | undefined;
  isArkhamDbDeck?: boolean;
}

export default function DeckMetadataControls({
  investigatorCode,
  tabooOpen,
  editable,
  meta,
  setMeta,
  setParallel,
  setTabooSet,
  hideTabooPicker,
  tabooSetId,
  firstElement,
  hasPreviousDeck,
  showTaboo,
  parallelInvestigators,
  isArkhamDbDeck,
}: Props) {
  const [investigator] = useSingleCard(investigatorCode, 'player', tabooSetId);
  const { selectedPacks, setSelectedPacks, cardPool, setCardPool } = useDerivedCardPool(meta, setMeta);
  if (!investigator) {
    return null;
  }
  const hasOptions = hasInvestigatorOptions(investigator, parallelInvestigators);
  return (
    <>
      { !!firstElement && firstElement(!setTabooSet && !hasOptions) }
      <DeckCardPoolButton
        first={!firstElement}
        selectedPacks={selectedPacks}
        setSelectedPacks={setSelectedPacks}
        cardPool={cardPool}
        setCardPool={setCardPool}
        isArkhamDbDeck={isArkhamDbDeck}
        disabled={!editable}
      />
      { !!setTabooSet && (
        <DeckTabooPickerButton
          open={tabooOpen}
          show={showTaboo}
          disabled={!editable}
          tabooSetId={tabooSetId}
          setTabooSet={setTabooSet}
          hideTabooPicker={hideTabooPicker}
          first={!firstElement}
        />
      ) }
      <InvestigatorOptionsControl
        investigator={investigator}
        meta={meta}
        parallelInvestigators={parallelInvestigators}
        setMeta={setMeta}
        setParallel={setParallel}
        editWarning={!!hasPreviousDeck}
        disabled={!editable}
        first={!setTabooSet && !firstElement}
      />
    </>
  );
}