const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Release-build manifest cleanup for Google Play: drops the draw-over-other-apps permission,
 * which React Native's template adds for its developer menu and a release build never uses.
 */
const DROP = ['android.permission.SYSTEM_ALERT_WINDOW'];

module.exports = function withStoreBuild(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$['xmlns:tools'] = manifest.$['xmlns:tools'] ?? 'http://schemas.android.com/tools';
    const perms = (manifest['uses-permission'] ?? []).filter((p) => !DROP.includes(p.$['android:name']));
    for (const name of DROP) perms.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
    manifest['uses-permission'] = perms;
    return cfg;
  });
};
