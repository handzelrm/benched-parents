const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Signs release builds with Sideline's own key instead of the shared debug key. The key and its
 * passwords stay outside the project, in ~/.gradle/gradle.properties (SIDELINE_RELEASE_*). Without
 * them the release build falls back to the debug key, so the project still builds elsewhere.
 */
module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (g.includes('SIDELINE_RELEASE_STORE_FILE')) return cfg;
    g = g.replace(/signingConfigs \{\n/, `signingConfigs {
        release {
            if (project.hasProperty('SIDELINE_RELEASE_STORE_FILE')) {
                storeFile file(SIDELINE_RELEASE_STORE_FILE)
                storePassword SIDELINE_RELEASE_STORE_PASSWORD
                keyAlias SIDELINE_RELEASE_KEY_ALIAS
                keyPassword SIDELINE_RELEASE_KEY_PASSWORD
            }
        }
`);
    g = g.replace(
      /(release \{[^{}]*?)signingConfig signingConfigs\.debug/,
      "$1signingConfig project.hasProperty('SIDELINE_RELEASE_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
    );
    cfg.modResults.contents = g;
    return cfg;
  });
};
