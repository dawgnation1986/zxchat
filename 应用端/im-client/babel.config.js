module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      ["babel-preset-expo", { jsxImportSource: "nativewind" }],
      "nativewind/babel",
    ],

    plugins: [
      [
        "module-resolver",
        {
          extensions: [".tsx", ".ts", ".js", ".json"],
          // ZXChat IM Kit 修复：与 tsconfig.json paths 对齐（原配置缺 alias，Metro 解析不了 @/...）
          alias: {
            "@/icons": "./assets/icon",
            "@/pages": "./app/pages",
            "@/hooks": "./app/hooks",
            "@/utils": "./app/utils",
            "@/const": "./app/const",
            "@/component": "./app/component",
            "@/theme": "./theme",
            "@/assets": "./assets",
            "@/mocks": "./mocks",
            "@/config": "./app/config",
            app: "./app",
            utils: "./utils",
            "@": "./",
          },
        },
      ],
      "react-native-reanimated/plugin",
    ],
  };
};
