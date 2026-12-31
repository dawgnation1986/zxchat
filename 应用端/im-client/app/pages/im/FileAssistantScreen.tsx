// ZXChat IM Kit 新增：文件传输助手（3 天 TTL 展示 / 上传 / 下载 / 过期标记）
import React, { useCallback, useState } from "react";
import { Alert, FlatList, Linking, Pressable, RefreshControl, SafeAreaView, StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useRouter } from "expo-router";
import { useTheme } from "@/theme/useTheme";
import { apiAssistantFiles, apiFileExpirePolicy, fileDownloadUrl, fileSizeText, formatTime, guessMime, remainText, uploadFile, type ImFile } from "@/utils/im";
import { Empty, PillButton, TopBar } from "./ui";

export default function FileAssistantScreen() {
  const { themeColor } = useTheme();
  const router = useRouter();
  const [files, setFiles] = useState<ImFile[]>([]);
  const [policy, setPolicy] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    try {
      const [res, pol] = await Promise.all([apiAssistantFiles(), apiFileExpirePolicy().catch(() => null)]);
      setFiles(res.list || []);
      if (pol) setPolicy(pol);
    } catch (e: any) {
      Alert.alert("加载失败", e?.message || "");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const upload = async () => {
    if (uploading) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("需要相册权限", "请在系统设置中允许访问相册");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.All, quality: 0.9 });
    if (res.canceled || !res.assets || !res.assets[0]) return;
    const a = res.assets[0];
    setUploading(true);
    try {
      await uploadFile("assistant", {
        uri: a.uri,
        name: a.fileName || `file_${Date.now()}.jpg`,
        type: guessMime(a.fileName || a.uri, a.type),
      });
      await load();
    } catch (e: any) {
      Alert.alert("上传失败", e?.message || "");
    } finally {
      setUploading(false);
    }
  };

  const ttlDays = Number(policy?.scene_ttl_days?.assistant ?? policy?.ttl_days ?? 3);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeColor.bg2 }}>
      <TopBar
        title="文件传输助手"
        onBack={() => router.back()}
        right={<PillButton label={uploading ? "上传中…" : "上传"} small onPress={upload} />}
      />
      <View style={[styles.banner, { backgroundColor: themeColor.brandLight || themeColor.bg3 }]}>
        <Text style={{ color: themeColor.primary, fontSize: 13, fontWeight: "600" }}>
          文件仅保留 {ttlDays > 0 ? `${ttlDays} 天` : "永久"}
        </Text>
        <Text style={{ color: themeColor.text3, fontSize: 12, marginTop: 3 }}>
          后台可配置（im.file.ttl_days）· 到期后自动失效并清理，过期文件不可下载
        </Text>
        <Pressable
          onPress={() =>
            router.push({ pathname: "/pages/im/ChatScreen", params: { conversation_id: "assistant", scene: "assistant", name: "文件传输助手" } })
          }
          style={{ marginTop: 8 }}
        >
          <Text style={{ color: themeColor.primary, fontSize: 13 }}>进入对话（发文字 / 文件消息）›</Text>
        </Pressable>
      </View>
      <FlatList
        data={files}
        keyExtractor={(f) => String(f.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColor.primary} />}
        ListEmptyComponent={<Empty text="还没有文件，点右上角「上传」" />}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              if (item.expired) {
                Alert.alert("文件已过期", "该文件已超过保留期限");
                return;
              }
              Linking.openURL(fileDownloadUrl(item.id)).catch(() => Alert.alert("无法打开", "下载链接打开失败"));
            }}
            style={[styles.row, { backgroundColor: themeColor.bg1, borderBottomColor: themeColor.line1, opacity: item.expired ? 0.55 : 1 }]}
          >
            <View style={[styles.iconBox, { backgroundColor: themeColor.fill2 }]}>
              <Text style={{ color: themeColor.primary, fontSize: 12, fontWeight: "700" }}>{(item.ext || "FILE").toUpperCase().slice(0, 4)}</Text>
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text numberOfLines={1} style={{ color: themeColor.text5, fontSize: 15, fontWeight: "600" }}>
                {item.name}
              </Text>
              <Text style={{ color: themeColor.text3, fontSize: 12, marginTop: 3 }}>
                {fileSizeText(item.size)} · {formatTime(item.created_at)} · {item.expired ? "已过期" : remainText(item.expires_at)}
              </Text>
              {item.expires_at ? (
                <Text style={{ color: themeColor.text4, fontSize: 11, marginTop: 2 }}>有效期至 {item.expires_at}</Text>
              ) : (
                <Text style={{ color: themeColor.text4, fontSize: 11, marginTop: 2 }}>永久有效</Text>
              )}
            </View>
            <Text style={{ color: item.expired ? themeColor.text4 : themeColor.primary, fontSize: 12 }}>{item.expired ? "已过期" : "下载"}</Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  banner: { paddingHorizontal: 14, paddingVertical: 10, margin: 12, borderRadius: 12 },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  iconBox: { width: 42, height: 42, borderRadius: 8, alignItems: "center", justifyContent: "center" },
});
