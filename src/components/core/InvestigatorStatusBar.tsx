import React from 'react';
import { StatusBar } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

import Card from '@data/types/Card';

interface Props {
  investigator?: Card;
  mode?: 'view' | 'edit' | 'upgrade';
}

export default function InvestigatorStatusBar({ mode = 'view' }: Props) {
  const isFocused = useIsFocused();

  const statusBarStyles: { [key: string]: 'light' | 'dark' } = {
    view: 'light',
    edit: 'light',
    upgrade: 'dark',
  };

  const barStyle = statusBarStyles[mode] === 'light' ? 'light-content' : 'dark-content';

  return isFocused ? (
    <StatusBar
      barStyle={barStyle}
    />
  ) : null;
}
