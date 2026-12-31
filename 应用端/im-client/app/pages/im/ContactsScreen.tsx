// ZXChat IM Kit 新增：通讯录（好友=互关；支持搜索用户发起私聊）
import React, { useCallback, useState } from "react";
import { Alert, FlatList, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useRecoilState } from "recoil";
import { useTheme } from "@/theme/useTheme";
import { userState } from "app/store/user";
import { apiFriends, apiSearchUsers, type ImUser } from "@/utils/im";
import { Avatar, Empty, TopBar } from "./ui";

export default function ContactsScreen() {
  const { themeColor } = useTheme();
  const router = useRouter();
  const [userStore] = useRecoilState(userState);
  const myId = Number(userStore.userInfo?._id || 0);
  const [friends, setFriends] = useState<ImUser[]>([]);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<(ImUser & { is_friend: boolean })[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await apiFriends();
      setFriends(res.list || []);
    } catch {
      /* ignore */
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const search = async () => {
    const kw = q.trim();
    if (!kw) {
      setResults([]);
      return;
    }
    try {
      const res = await apiSearchUsers(kw);
      setResults(res.list || []);
    } catch (e: any) {
      Alert.alert("搜索失败", e?.message || "");
    }
  };

  const openDm = (u: ImUser) => {
    const [a, b] = myId < u.id ? [myId, u.id] : [u.id, myId];
    router.push({
      pathname: "/pages/im/ChatScreen",
      params: { conversation_id: `dm:${a}:${b}`, name: u.nickname || u.username, scene: "dm", target_id: String(u.id) },
    });
  };

  const data = q.trim() && results.length ? results : friends;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeColor.bg2 }}>
      <TopBar
        title="联系人"
        right={
          <Pressable onPress={() => router.push("/pages/im/CreateGroupScreen")} hitSlop={10}>
            <Text style={{ color: themeColor.primary, fontSize: 14 }}>发起群聊</Text>
          </Pressable>
        }
      />
      <View style={{ padding: 12 }}>
        <View style={{ flexDirection: "row" }}>
          <TextInput
            value={q}
            onChangeText={setQ}
            onSubmitEditing={search}
            returnKeyType="search"
            placeholder="搜索用户名 / 昵称"
            placeholderTextColor={themeColor.text4}
            style={[styles.search, { borderColor: themeColor.line2, color: themeColor.text5, backgroundColor: themeColor.bg1 }]}
          />
          <Pressable onPress={search} style={[styles.searchBtn, { backgroundColor: themeColor.primary }]}>
            <Text style={{ color: "#fff", fontWeight: "600" }}>搜索</Text>
          </Pressable>
        </View>
      </View>
      <FlatList
        data={data}
        keyExtractor={(u) => String(u.id)}
        ListEmptyComponent={<Empty text={q.trim() ? "没有找到用户" : "还没有好友（互相关注即成为好友）"} />}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => openDm(item)}
            style={[styles.row, { backgroundColor: themeColor.bg1, borderBottomColor: themeColor.line1 }]}
          >
            <Avatar uri={item.avatar} name={item.nickname} size={42} />
            <View style={{ marginLeft: 12, flex: 1 }}>
              <Text style={{ color: themeColor.text5, fontSize: 15, fontWeight: "600" }}>{item.nickname || item.username}</Text>
              <Text style={{ color: themeColor.text4, fontSize: 12 }}>@{item.username}</Text>
            </View>
            <Text style={{ color: themeColor.primary, fontSize: 12 }}>发消息</Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  search: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 },
  searchBtn: { marginLeft: 8, borderRadius: 8, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
});
