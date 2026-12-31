// ZXChat IM Kit 新增：我的（资料 / 余额 / 主题切换 / 退出登录）
import React, { useCallback, useState } from "react";
import { Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTheme } from "@/theme/useTheme";
import { useUser } from "app/store/user";
import { getApiDomain } from "@/utils/im";
import { Avatar, PillButton, TopBar } from "./ui";

export default function ProfileScreen() {
  const { themeColor, themeName, toggleTheme } = useTheme();
  const { userStore, refreshMe, logout } = useUser();
  const router = useRouter();
  const info = userStore.userInfo;
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setBusy(true);
    await refreshMe();
    setBusy(false);
  }, [refreshMe]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const onLogout = () => {
    Alert.alert("退出登录", "确定退出当前账号？", [
      { text: "取消", style: "cancel" },
      {
        text: "退出",
        style: "destructive",
        onPress: async () => {
          await logout();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeColor.bg2 }}>
      <TopBar title="我的" />
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <View style={[styles.card, { backgroundColor: themeColor.bg1 }]}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Avatar uri={info?.avatar} name={info?.nickname || info?.act} size={58} />
            <View style={{ marginLeft: 14, flex: 1 }}>
              <Text style={{ color: themeColor.text5, fontSize: 19, fontWeight: "700" }}>{info?.nickname || info?.act || "未登录"}</Text>
              <Text style={{ color: themeColor.text4, fontSize: 13, marginTop: 3 }}>@{info?.username || "—"} · UID {info?._id}</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", marginTop: 16 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: themeColor.text4, fontSize: 12 }}>余额（元）</Text>
              <Text style={{ color: themeColor.text5, fontSize: 20, fontWeight: "700", marginTop: 3 }}>
                ¥{Number(info?.balance || 0).toFixed(2)}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: themeColor.text4, fontSize: 12 }}>回生点</Text>
              <Text style={{ color: themeColor.text5, fontSize: 20, fontWeight: "700", marginTop: 3 }}>{Number(info?.coin || 0)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: themeColor.text4, fontSize: 12 }}>支付密码</Text>
              <Text style={{ color: info?.pay_password_set ? themeColor.primary : themeColor.danger5, fontSize: 15, fontWeight: "600", marginTop: 6 }}>
                {info?.pay_password_set ? "已设置" : "未设置"}
              </Text>
            </View>
          </View>
          <View style={{ marginTop: 12, flexDirection: "row" }}>
            <PillButton label={busy ? "刷新中…" : "刷新余额"} small kind="ghost" onPress={refresh} />
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: themeColor.bg1, marginTop: 10 }]}>
          {[
            { label: "设置", desc: "账号与安全 / 通用 / 新消息通知", go: "/pages/me/setting" },
            { label: "转账记录", desc: "收款 / 退还 / 超时退回", go: "/pages/im/TransferHistoryScreen" },
            { label: "文件传输助手", desc: "文件保留 3 天（后台可配）", go: "/pages/im/FileAssistantScreen" },
          ].map((it) => (
            <Pressable
              key={it.label}
              onPress={() => router.push(it.go as any)}
              style={[styles.item, { borderBottomColor: themeColor.line1 }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: themeColor.text5, fontSize: 15 }}>{it.label}</Text>
                <Text style={{ color: themeColor.text4, fontSize: 12, marginTop: 2 }}>{it.desc}</Text>
              </View>
              <Text style={{ color: themeColor.text4, fontSize: 18 }}>›</Text>
            </Pressable>
          ))}
          <Pressable
            onPress={async () => {
              try {
                const updater = require("@/utils/updater");
                const info = await updater.checkUpdate();
                if (!info.hasUpdate) {
                  Alert.alert("检查更新", `当前已是最新版本 v${info.current}`);
                  return;
                }
                Alert.alert("发现新版本 v" + info.latest, `${info.notes || "建议更新到最新版本"}\n\n下载将优先走镜像代理`, [
                  { text: "稍后", style: "cancel" },
                  { text: "立即更新", onPress: () => updater.openUpdateDownload(info.mirrorDownloadUrl, info.downloadUrl).catch(() => undefined) },
                ]);
              } catch (e: any) {
                Alert.alert("检查更新", e?.message || "检查更新失败");
              }
            }}
            style={[styles.item, { borderBottomColor: themeColor.line1 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: themeColor.text5, fontSize: 15 }}>检查更新</Text>
              <Text style={{ color: themeColor.text4, fontSize: 12, marginTop: 2 }}>优先镜像代理下载安装包</Text>
            </View>
            <Text style={{ color: themeColor.text4, fontSize: 18 }}>›</Text>
          </Pressable>
          <Pressable onPress={() => toggleTheme(themeName === "light" ? "dark" : "light")} style={[styles.item, { borderBottomColor: themeColor.line1 }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: themeColor.text5, fontSize: 15 }}>深色模式（Echox token）</Text>
              <Text style={{ color: themeColor.text4, fontSize: 12, marginTop: 2 }}>当前：{themeName === "light" ? "浅色" : "深色"}</Text>
            </View>
            <Text style={{ color: themeColor.primary, fontSize: 13 }}>切换</Text>
          </Pressable>
          <View style={{ padding: 12 }}>
            <Text style={{ color: themeColor.text4, fontSize: 11 }}>服务地址：{getApiDomain()}</Text>
          </View>
        </View>

        <View style={{ marginTop: 20 }}>
          <PillButton label="退出登录" kind="danger" onPress={onLogout} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 12, padding: 14 },
  item: { flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
});
