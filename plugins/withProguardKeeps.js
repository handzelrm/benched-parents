const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

/**
 * Release builds are shrunk with R8, which drops classes only reached by reflection. WorkManager
 * (behind expo-background-task) creates its Room database that way, so keep those classes.
 */
const RULES = `
# Sideline: WorkManager / Room (schedule-change alerts)
-keep class androidx.work.** { *; }
-keep class * extends androidx.room.RoomDatabase { <init>(...); }
-keep class androidx.room.** { *; }
`;

module.exports = function withProguardKeeps(config) {
  return withDangerousMod(config, ['android', (cfg) => {
    const file = path.join(cfg.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
    const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (!cur.includes('Sideline: WorkManager')) fs.writeFileSync(file, cur + RULES);
    return cfg;
  }]);
};
