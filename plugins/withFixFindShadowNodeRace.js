const { withMainApplication } = require('@expo/config-plugins');

/**
 * Config plugin to turn on React Native's fixFindShadowNodeByTagRaceCondition
 * feature flag on Android.
 *
 * Without it, focusing a TextInput inside a ScrollView can crash with a SIGSEGV in
 * UIManager::findShadowNodeByTag_DEPRECATED (via findNextFocusableElement), which
 * reads a shadow tree's root node without keeping it alive. RN 0.86 ships the fix
 * behind this flag, defaulting to false.
 *
 * loadReactNative() already overrides the flags with the stable release defaults
 * and flags can only be overridden once, so we force-override them right after it,
 * keeping the same stable defaults and changing only this one flag.
 * ReactNativeFeatureFlagsOverrides_RNOSS_Stable_Android is final and adds nothing
 * to ReactNativeNewArchitectureFeatureFlagsDefaults, so we extend that instead.
 * Recheck this if a React Native upgrade adds overrides to the stable class.
 */
const withFixFindShadowNodeRace = (config) => {
  return withMainApplication(config, (config) => {
    if (config.modResults.language !== 'kt') {
      throw new Error('withFixFindShadowNodeRace only supports a Kotlin MainApplication');
    }
    config.modResults.contents = addFlagOverrideKotlin(config.modResults.contents);
    return config;
  });
};

const IMPORTS = [
  'import com.facebook.react.internal.featureflags.ReactNativeFeatureFlags',
  'import com.facebook.react.internal.featureflags.ReactNativeNewArchitectureFeatureFlagsDefaults',
];

const OVERRIDE = `
    // Added by plugins/withFixFindShadowNodeRace.js
    if (DefaultNewArchitectureEntryPoint.releaseLevel == ReleaseLevel.STABLE) {
      ReactNativeFeatureFlags.dangerouslyForceOverride(object : ReactNativeNewArchitectureFeatureFlagsDefaults() {
        override fun fixFindShadowNodeByTagRaceCondition(): Boolean = true
      })
    }`;

function addFlagOverrideKotlin(mainApplication) {
  if (mainApplication.includes('fixFindShadowNodeByTagRaceCondition')) {
    return mainApplication;
  }
  if (!/^\s*loadReactNative\(this\)\s*$/m.test(mainApplication)) {
    throw new Error('withFixFindShadowNodeRace: could not find loadReactNative(this) in MainApplication');
  }

  IMPORTS.forEach((line) => {
    if (!mainApplication.includes(line)) {
      mainApplication = mainApplication.replace(
        /^(import com\.facebook\.react\.defaults\.DefaultNewArchitectureEntryPoint)$/m,
        `$1\n${line}`
      );
    }
  });

  return mainApplication.replace(/^(\s*loadReactNative\(this\))$/m, `$1${OVERRIDE}`);
}

module.exports = withFixFindShadowNodeRace;
