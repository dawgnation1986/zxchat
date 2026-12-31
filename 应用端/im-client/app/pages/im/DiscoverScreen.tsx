// ZXChat IM Kit 新增：发现页（朋友圈 / 文件传输助手 / 转账记录 / 扫一扫）
import React from "react";
import { Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTheme } from "@/theme/useTheme";
import { TopBar } from "./ui";

const ENTRIES = [
  { label: "朋友圈", desc: "好友动态 · 点赞评论", route: "/pages/im/MomentsScreen" },
  { label: "文件传输助手", desc: "跨设备传文件 · 文件仅保留 3 天", route: "/pages/im/FileAssistantScreen" },
  { label: "转账记录", desc: "收款 / 退还 / 超时退回", route: "/pages/im/TransferHistoryScreen" },
  { label: "扫一扫", desc: "扫群二维码 / 名片", route: "/pages/chats/screens/code-scanner/index" },
];

export default function DiscoverScreen() {
  const { themeColor } = useTheme();
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeColor.bg2 }}>
      <TopBar title="发现" />
      <View style={{ marginTop: 12 }}>
        {ENTRIES.map((e) => (
          <Pressable
            key={e.label}
            onPress={() => router.push(e.route as any)}
            style={[styles.row, { backgroundColor: themeColor.bg1, borderBottomColor: themeColor.line1 }]}
          >
            <View style={{ width: 38, height: 38, borderRadius: 8, backgroundColor: themeColor.brandLight || themeColor.bg3, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: themeColor.primary, fontSize: 15, fontWeight: "700" }}>{e.label.slice(0, 1)}</Text>
            </View>
            <View style={{ marginLeft: 12, flex: 1 }}>
              <Text style={{ color: themeColor.text5, fontSize: 16, fontWeight: "600" }}>{e.label}</Text>
              <Text style={{ color: themeColor.text4, fontSize: 12, marginTop: 2 }}>{e.desc}</Text>
            </View>
            <Text style={{ color: themeColor.text4, fontSize: 18 }}>›</Text>
          </Pressable>
        ))}
      </View>
      <Text style={{ color: themeColor.text4, fontSize: 12, textAlign: "center", marginTop: 20 }}>
        更多功能（视频号 / 直播 / 小程序等）暂不在本期范围
      </Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
});
