// ZXChat IM Kit 新增：根布局（Recoil + 基础组件 ConfigProvider/Portal + 主题 + 登录门禁 + IM 实时连接）
import { Stack } from "expo-router";
import { RecoilRoot } from "recoil";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { ConfigProvider } from "@/component/base/ConfigProvider";
import { ThemeProvider, useTheme } from "@/theme/useTheme";
import { PusherProvider } from "@/hooks/usePusherProvider";
import { useUser } from "app/store/user";
import { loadApiDomain } from "@/utils/im";
import LoginScreen from "@/pages/im/LoginScreen";

// 旧组件（Dialog / Toast / ImagePreview / PhoneCalling 等）统一从 app/_layout 引用 PortalRef
export { PortalRef } from "@/component/base/ConfigProvider";

function Gate({ children }: { children: React.ReactNode }) {
  const { userStore, restore } = useUser();
  const { themeColor } = useTheme();
  const [restoring, setRestoring] = useState(true);

  useEffect(() => {
    loadApiDomain()
      .catch(() => undefined)
      .then(() => restore())
      .catch(() => undefined)
      .finally(() => setRestoring(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (restoring) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: themeColor.bg2 }}>
        <ActivityIndicator color={themeColor.primary} />
      </View>
    );
  }
  if (!userStore.userInfo?._id) return <LoginScreen />;
  return <PusherProvider>{children}</PusherProvider>;
}

export default function RootLayout() {
  return (
    <RecoilRoot>
      <ConfigProvider>
        <ThemeProvider>
          <Gate>
            <Stack screenOptions={{ headerShown: false }} />
          </Gate>
        </ThemeProvider>
      </ConfigProvider>
    </RecoilRoot>
  );
}
