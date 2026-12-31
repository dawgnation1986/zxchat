// ZXChat IM Kit 新增：允许明文 HTTP（局域网联调 / 自建服务器 http 部署时 Android 9+ 需要）
const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withCleartext(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const application = manifest.application && manifest.application[0];
    if (application) {
      application.$["android:usesCleartextTraffic"] = "true";
    }
    return cfg;
  });
};
