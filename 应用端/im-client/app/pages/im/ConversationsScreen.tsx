// ZXChat IM Kit 新增：消息首页（会话列表 + 长按菜单 + 快捷入口），数据来自 GET /api/im/conversations
import React, { useCallback, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useRecoilState, useRecoilValue } from "recoil";
import { useTheme } from "@/theme/useTheme";
import { conversationsState } from "app/store/imStore";
import { apiConversations, apiSetPrefs, formatTime, type ImConversation } from "@/utils/im";
import { Avatar, Empty } from "./ui";

export default function ConversationsScreen() {
  const { themeColor } = useTheme();
  const router = useRouter();
  const [list, setList] = useRecoilState(conversationsState);
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiConversations();
      setList(res.list || []);
    } catch {
      /* 保留旧数据 */
    }
  }, [setList]);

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

  const openChat = (c: ImConversation) => {
    router.push({
      pathname: "/pages/im/ChatScreen",
      params: {
        conversation_id: c.conversation_id,
        name: c.name,
        scene: c.scene,
        target_id: String(c.target_id || 0),
        group_id: c.scene === "group" ? String(c.target_id) : "",
      },
    });
  };

  const openPref = async (c: ImConversation, patch: any) => {
    try {
      await apiSetPrefs({ conversation_id: c.conversation_id, ...patch });
      await load();
    } catch (e: any) {
      Alert.alert("操作失败", e?.message || "");
    }
  };

  const onLongPress = (c: ImConversation) => {
    const marked = !!c.unread_mark;
    const options: any[] = [
      {
        text: marked ? "标为已读" : "标为未读",
        onPress: () => openPref(c, marked ? { unread_mark: 0 } : { unread_mark: 1, hidden: 0 }),
      },
      {
        text: c.pinned ? "取消置顶" : "置顶该聊天",
        onPress: () => openPref(c, { pinned: c.pinned ? 0 : 1 }),
      },
      {
        text: c.muted ? "关闭消息免打扰" : "消息免打扰",
        onPress: () => openPref(c, { muted: c.muted ? 0 : 1 }),
      },
      {
        text: "删除该聊天（仅隐藏，新消息恢复）",
        style: "destructive",
        onPress: () => openPref(c, { hidden: 1, pinned: 0 }),
      },
      { text: "取消", style: "cancel" },
    ];
    Alert.alert(c.name, "会话操作", options);
  };

  const quickActions = [
    { label: "发起群聊", go: "/pages/im/CreateGroupScreen" },
    { label: "添加朋友", go: "/pages/im/ContactsScreen" },
    { label: "文件传输助手", go: '/pages/im/ChatScreen?conversation_id=assistant&scene=assistant&name=文件传输助手' },
    { label: "朋友圈", go: "/pages/im/MomentsScreen" },
    { label: "转账记录", go: "/pages/im/TransferHistoryScreen" },
  ];

  const renderItem = ({ item }: { item: ImConversation }) => {
    const unread = Number(item.unread || 0);
    return (
      <Pressable
        onPress={() => openChat(item)}
        onLongPress={() => onLongPress(item)}
        delayLongPress={350}
        style={[styles.row, { backgroundColor: themeColor.bg1, borderBottomColor: themeColor.line1 }]}
      >
        <View>
          <Avatar uri={item.avatar} name={item.name} size={46} />
          {unread > 0 ? (
            <View style={[styles.badge, { backgroundColor: item.muted ? themeColor.text4 : themeColor.danger5 }]}>
              <Text style={styles.badgeText}>{unread > 99 ? "99+" : String(unread)}</Text>
            </View>
          ) : item.unread_mark ? (
            <View style={[styles.dot, { backgroundColor: themeColor.danger5 }]} />
          ) : null}
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text numberOfLines={1} style={[styles.name, { color: themeColor.text5 }]}>
              {item.name}
            </Text>
            {item.pinned || item.pinned_default ? (
              <Text style={[styles.tag, { color: themeColor.text4, backgroundColor: themeColor.fill3 }]}>置顶</Text>
            ) : null}
            {item.muted ? (
              <Text style={[styles.tag, { color: themeColor.text4, backgroundColor: themeColor.fill3 }]}>免打扰</Text>
            ) : null}
            <Text style={[styles.time, { color: themeColor.text4 }]}>{formatTime(item.last_time)}</Text>
          </View>
          <Text numberOfLines={1} style={[styles.preview, { color: themeColor.text3 }]}>
            {item.last_message ? item.last_message.content : "暂无消息"}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeColor.bg2 }}>
      <View style={[styles.bigHeader, { backgroundColor: themeColor.bg1, borderBottomColor: themeColor.line2 }]}>
        <Text style={[styles.bigTitle, { color: themeColor.text5 }]}>消息</Text>
        <Pressable onPress={() => setMenuOpen((v) => !v)} hitSlop={10} style={[styles.plusBtn, { backgroundColor: themeColor.fill2 }]}>
          <Text style={{ color: themeColor.text5, fontSize: 20, fontWeight: "600", lineHeight: 22 }}>＋</Text>
        </Pressable>
      </View>
      {menuOpen ? (
        <View style={[styles.menu, { backgroundColor: themeColor.bg1, borderColor: themeColor.line2 }]}>
          {quickActions.map((a) => (
            <Pressable
              key={a.label}
              onPress={() => {
                setMenuOpen(false);
                router.push(a.go as any);
              }}
              style={[styles.menuItem, { borderBottomColor: themeColor.line1 }]}
            >
              <Text style={{ color: themeColor.text5, fontSize: 14 }}>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <FlatList
        data={list}
        keyExtractor={(item) => item.conversation_id}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColor.primary} />}
        ListEmptyComponent={<Empty text="还没有会话，点右上角 ＋ 发起群聊或添加朋友" />}
        contentContainerStyle={{ paddingBottom: 24 }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bigHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  bigTitle: { fontSize: 24, fontWeight: "800", letterSpacing: 0.3 },
  plusBtn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
  name: { fontSize: 16, fontWeight: "600", maxWidth: 150 },
  tag: { fontSize: 10, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1, marginLeft: 6, overflow: "hidden" },
  time: { fontSize: 11, marginLeft: "auto" as any },
  preview: { fontSize: 13, marginTop: 4 },
  badge: { position: "absolute", top: -5, right: -6, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  dot: { position: "absolute", top: -2, right: -2, width: 9, height: 9, borderRadius: 5 },
  menu: { position: "absolute", top: 52, right: 10, zIndex: 20, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 4, minWidth: 150 },
  menuItem: { paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
});
