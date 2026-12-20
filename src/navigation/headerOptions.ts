import { Platform } from 'react-native';
import { NativeStackNavigationOptions } from '@react-navigation/native-stack';

// iOS 27 ignores UIDesignRequiresCompatibility, so native chrome is always Liquid Glass there.
export const IOS_LIQUID_GLASS = Platform.OS === 'ios' && parseInt(`${Platform.Version}`, 10) >= 27;

// iOS 26+ draws a Liquid Glass bubble behind custom header buttons, which isn't
// legible on our faction-colored headers. Spread this into any options that set
// a colored headerStyle.
export const coloredHeaderButtonOptions: Pick<NativeStackNavigationOptions, 'headerLeftBackgroundVisible' | 'headerRightBackgroundVisible'> = {
  headerLeftBackgroundVisible: false,
  headerRightBackgroundVisible: false,
};
