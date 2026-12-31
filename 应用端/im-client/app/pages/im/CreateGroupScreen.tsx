// ZXChat IM Kit 新增：发起群聊（选好友 + 起名）
import React, { useCallback, useState } from "react";
import { Alert, FlatList, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTheme } from "@/theme/useTheme";
import { apiCreateGroup, apiFriends, type ImUser } from "@/utils/im";
import { Avatar, TopBar } from "./ui";

export default function CreateGroupScreen() {
  const { themeColor } = useTheme();
  const router = useRouter();
  const [name, setName] = useState("");
  const [friends, setFriends] = useState<ImUser[]>([]);
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      apiFriends()
        .then((r) => setFriends(r.list || []))
        .catch(() => undefined);
    }, []),
  );

  const toggle = (id: number) => setPicked((p) => ({ ...p, [id]: !p[id] }));
  const count = Object.values(picked).filter(Boolean).length;

  const submit = async () => {
    if (busy) return;
    if (name.trim().length < 2) {
      Alert.alert("提示", "群名称至少 2 个字");
      return;
    }
    setBusy(true);
    try {
      const res = await apiCreateGroup({
        name: name.trim(),
        member_ids: Object.keys(picked)
          .filter((k) => picked[Number(k)])
          .map(Number),
      });
      const g = res.group;
      router.replace({
        pathname: "/pages/im/ChatScreen",
        params: { conversation_id: `group:${g.id}`, name: g.name, scene: "group", group_id: String(g.id), target_id: String(g.id) },
      });
    } catch (e: any) {
      Alert.alert("创建失败", e?.message || "");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeColor.bg2 }}>
      <TopBar
        title="发起群聊"
        onBack={() => router.back()}
        right={
          <Pressable onPress={submit} disabled={busy} hitSlop={10}>
            <Text style={{ color: themeColor.primary, fontSize: 14, fontWeight: "600" }}>{busy ? "创建中…" : `完成(${count})`}</Text>
          </Pressable>
        }
      />
      <View style={{ padding: 12 }}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="群名称（2-30 字）"
          placeholderTextColor={themeColor.text4}
          style={[styles.input, { borderColor: themeColor.line2, color: themeColor.text5, backgroundColor: themeColor.bg1 }]}
        />
      </View>
      <FlatList
        data={friends}
        keyExtractor={(u) => String(u.id)}
        ListEmptyComponent={<Text style={{ color: themeColor.text4, textAlign: "center", marginTop: 24 }}>暂无好友可选</Text>}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => toggle(item.id)}
            style={[styles.row, { backgroundColor: themeColor.bg1, borderBottomColor: themeColor.line1 }]}
          >
            <View
              style={[
                styles.check,
                { borderColor: themeColor.line3, backgroundColor: picked[item.id] ? themeColor.primary : "transparent" },
              ]}
            >
              {picked[item.id] ? <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>✓</Text> : null}
            </View>
            <Avatar uri={item.avatar} name={item.nickname} size={40} />
            <Text style={{ color: themeColor.text5, fontSize: 15, marginLeft: 12 }}>{item.nickname || item.username}</Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: "center", justifyContent: "center", marginRight: 12 },
});
