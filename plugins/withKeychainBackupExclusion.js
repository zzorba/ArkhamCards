const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

/**
 * Config plugin to keep react-native-keychain's store out of Android backups.
 *
 * Keychain entries are encrypted with hardware-bound Android Keystore keys, which never
 * leave the device. If the store is restored onto a new phone (cloud backup or
 * device-to-device transfer), every read fails with E_CRYPTO_FAILED. Excluding it means
 * a new device starts with an empty keychain, which Restore Credentials then refills
 * (see src/lib/restoreCredentials.ts). Everything else is still backed up as before.
 */
const KEYCHAIN_EXCLUDES = `
    <exclude domain="file" path="datastore/RN_KEYCHAIN.preferences_pb" />
    <exclude domain="sharedpref" path="RN_KEYCHAIN.xml" />`;

// Android 11 and below.
const FULL_BACKUP_CONTENT = `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>${KEYCHAIN_EXCLUDES}
</full-backup-content>
`;

// Android 12 and above.
const DATA_EXTRACTION_RULES = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>${KEYCHAIN_EXCLUDES}
  </cloud-backup>
  <device-transfer>${KEYCHAIN_EXCLUDES}
  </device-transfer>
</data-extraction-rules>
`;

const withKeychainBackupExclusion = (config) => {
  config = withDangerousMod(config, ['android', (config) => {
    const xmlDir = path.join(config.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    fs.mkdirSync(xmlDir, { recursive: true });
    fs.writeFileSync(path.join(xmlDir, 'keychain_backup_rules.xml'), FULL_BACKUP_CONTENT);
    fs.writeFileSync(path.join(xmlDir, 'keychain_data_extraction_rules.xml'), DATA_EXTRACTION_RULES);
    return config;
  }]);
  return withAndroidManifest(config, (config) => {
    const application = config.modResults.manifest.application[0];
    application.$['android:fullBackupContent'] = '@xml/keychain_backup_rules';
    application.$['android:dataExtractionRules'] = '@xml/keychain_data_extraction_rules';
    return config;
  });
};

module.exports = withKeychainBackupExclusion;
