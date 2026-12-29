const fs = require('fs');
const path = require('path');

/**
 * Loads optional gitignored `.env.local` overrides into `process.env`
 * without overriding already-provided CI/shell environment variables.
 */
function loadLocalEnvOverrides() {
  const envPath = path.join(__dirname, '.env.local');
  if (!fs.existsSync(envPath)) return;
  try {
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^\s*([^#=\s]+)\s*=\s*(.*)\s*$/);
      if (!match) continue;
      const key = match[1];
      let val = match[2].trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore local env read errors
  }
}

module.exports = ({ config }) => {
  loadLocalEnvOverrides();

  const bundleId = (process.env.SPARKBOX_BUNDLE_ID || '').trim() || config.ios.bundleIdentifier;
  const appGroupId = (process.env.SPARKBOX_APP_GROUP_ID || '').trim() || 'group.com.sparkbox.app';
  const includeWidgets = process.env.SPARKBOX_INCLUDE_WIDGETS !== 'false';
  const easProjectId = (process.env.SPARKBOX_EAS_PROJECT_ID || '').trim();
  const easOwner = (process.env.SPARKBOX_EAS_OWNER || '').trim();
  const displayName = (process.env.SPARKBOX_DISPLAY_NAME || '').trim();
  const widgetBundleId = `${bundleId}.ExpoWidgetsTarget`;

  const next = {
    ...config,
    ios: {
      ...config.ios,
      bundleIdentifier: bundleId,
      infoPlist: {
        ...config.ios.infoPlist,
        ...(displayName ? { CFBundleDisplayName: displayName } : {}),
      },
    },
    extra: {
      ...config.extra,
      eas: {
        ...(config.extra?.eas || {}),
        ...(easProjectId ? { projectId: easProjectId } : {}),
      },
    },
  };

  if (easOwner) {
    next.owner = easOwner;
  }

  if (easProjectId) {
    next.updates = {
      ...config.updates,
      enabled: true,
      url: `https://u.expo.dev/${easProjectId}`,
      requestHeaders: {
        'expo-channel-name': process.env.SPARKBOX_UPDATE_CHANNEL || 'production',
      },
    };
  }

  if (!includeWidgets) {
    next.plugins = (config.plugins || []).filter(
      (p) => !(Array.isArray(p) ? p[0] === 'expo-widgets' : p === 'expo-widgets')
    );
    if (next.extra?.eas?.build?.experimental?.ios) {
      next.extra.eas.build.experimental.ios.appExtensions = [];
    }
  } else {
    next.plugins = (config.plugins || []).map((p) => {
      if (Array.isArray(p) && p[0] === 'expo-widgets' && p[1]) {
        return [
          'expo-widgets',
          {
            ...p[1],
            bundleIdentifier: widgetBundleId,
            groupIdentifier: appGroupId,
          },
        ];
      }
      return p;
    });

    if (next.extra?.eas?.build?.experimental?.ios?.appExtensions) {
      next.extra.eas.build.experimental.ios.appExtensions =
        next.extra.eas.build.experimental.ios.appExtensions.map((ext) =>
          ext.targetName === 'ExpoWidgetsTarget'
            ? {
                ...ext,
                bundleIdentifier: widgetBundleId,
                entitlements: {
                  'com.apple.security.application-groups': [appGroupId],
                },
              }
            : ext
        );
    }
  }

  return next;
};
