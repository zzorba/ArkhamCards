import React from 'react';

export interface LanguageContextType {
  lang: string;
  useCardTraits: boolean;
  listSeperator: string;
  colon: string;
  usePingFang: boolean;
  // Simplified Chinese italic card fonts have been downloaded and loaded.
  useChineseItalic: boolean;
  audioLangs: string[];
  arkhamDbDomain: string;
}

export const LanguageContext = React.createContext<LanguageContextType>({ lang: 'en', useCardTraits: true, listSeperator: ', ', colon: ': ', usePingFang: false, useChineseItalic: false, arkhamDbDomain: 'https://arkhamdb.com', audioLangs: [] });

export default LanguageContext;
