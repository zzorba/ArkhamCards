import { TextStyle } from 'react-native';
import * as Font from 'expo-font';

const ITALIC = 'ArkhamTextSC-Italic';
const BOLD_ITALIC = 'ArkhamTextSC-BoldItalic';

// Too large to bundle, so they are downloaded on demand and cached by URL.
// Upload regenerated fonts under new names, since cached copies are never refreshed.
const FONT_BASE_URL = 'https://static.arkhamcards.com/fonts';

let fontsLoading: Promise<boolean> | undefined;

export function loadSimplifiedChineseCardFonts(): Promise<boolean> {
  if (!fontsLoading) {
    fontsLoading = Font.loadAsync({
      [ITALIC]: `${FONT_BASE_URL}/${ITALIC}.ttf`,
      [BOLD_ITALIC]: `${FONT_BASE_URL}/${BOLD_ITALIC}.ttf`,
    }).then(() => true, (e) => {
      console.log(`Failed to load Simplified Chinese card fonts: ${e}`);
      // Allow a later attempt, e.g. once the network is back.
      fontsLoading = undefined;
      return false;
    });
  }
  return fontsLoading;
}

export const simplifiedChineseCardItalic: TextStyle = {
  fontFamily: ITALIC,
  fontStyle: 'italic',
  fontWeight: '400',
};

export const simplifiedChineseCardBoldItalic: TextStyle = {
  fontFamily: BOLD_ITALIC,
  fontStyle: 'italic',
  fontWeight: '700',
};
