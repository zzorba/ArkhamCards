const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('@expo/config-plugins');

/**
 * Config plugin to copy custom SF Symbols (assets/symbols/*.symbolset) into the
 * iOS asset catalog, so native views can reference them by name.
 * The symbol sets are generated from assets/icomoon/project.json.
 */
const withSymbolAssets = (config) => {
  return withDangerousMod(config, [
    'ios',
    (config) => {
      const { projectRoot, platformProjectRoot, projectName } = config.modRequest;
      const source = path.join(projectRoot, 'assets', 'symbols');
      const catalog = path.join(platformProjectRoot, projectName, 'Images.xcassets');
      for (const entry of fs.readdirSync(source)) {
        if (entry.endsWith('.symbolset')) {
          fs.cpSync(path.join(source, entry), path.join(catalog, entry), { recursive: true });
        }
      }
      return config;
    },
  ]);
};

module.exports = withSymbolAssets;
