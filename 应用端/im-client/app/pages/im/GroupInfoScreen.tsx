// ZXChat IM Kit 新增：群资料 / 群管理（公告、全员禁言、成员角色/禁言/移出、退出、解散）
import React, { useCallback, useState } from "react";
import { Alert, FlatList, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useRecoilState } from "recoil";
import { useTheme } from "@/theme/useTheme";
import { userState } from "app/store/user";
import {
  apiGroupApprove,
  apiGroupDetail,
  apiGroupDissolve,
  apiGroupKick,
  apiGroupLeave,
  apiGroupMute,
  apiGroupMuteAll,
  apiGroupRole,
  apiGroupUpdate,
  type ImGroup,
} from "@/utils/im";
import { Avatar, PillButton, TopBar } from "./ui";

export default function GroupInfoScreen() {
  const { themeColor } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ group_id?: string }>();
  const groupId = Number(params.group_id || 0);
  const [userStore] = useRecoilState(userState);
  const myId = Number(userStore.userInfo?._id || 0);
  const [group, setGroup] = useState<ImGroup | null>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [pending, setPending] = useState<any[]>([]);
  const [editing, setEditing] = useState<"name" | "notice" | "">("");
  const [draft, setDraft] = useState("");

  const load = useCallback(async () => {
    if (!groupId) return;
    try {
      const res = await apiGroupDetail(groupId);
      setGroup(res.group);
      setMembers(res.members || []);
      setPending(res.pending || []);
    } catch (e: any) {
      Alert.alert("加载失败", e?.message || "");
    }
  }, [groupId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!group) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: themeColor.bg2 }}>
        <TopBar title="群聊信息" onBack={() => router.back()} />
      </SafeAreaView>
    );
  }

  const isAdmin = Number(group.my_role) >= 1;
  const isOwner = Number(group.my_role) === 2;

  const saveEdit = async () => {
    try {
      if (editing === "name") await apiGroupUpdate(groupId, { name: draft.trim() });
      if (editing === "notice") await apiGroupUpdate(groupId, { notice: draft.trim() });
      setEditing("");
      setDraft("");
      load();
    } catch (e: any) {
      Alert.alert("保存失败", e?.message || "");
    }
  };

  const toggleMuteAll = async () => {
    try {
      await apiGroupMuteAll(groupId, Number(group.muted_all) !== 1);
      load();
    } catch (e: any) {
      Alert.alert("操作失败", e?.message || "");
    }
  };

  const memberMenu = (m: any) => {
    if (m.id === myId || !isAdmin) return;
    const targetIsOwner = Number(m.role) === 2;
    const targetIsAdmin = Number(m.role) === 1;
    if (targetIsOwner) return;
    const actions: any[] = [];
    if (isOwner) {
      actions.push({
        text: targetIsAdmin ? "取消管理员" : "设为管理员",
        onPress: async () => {
          try {
            await apiGroupRole(groupId, m.id, targetIsAdmin ? 0 : 1);
            load();
          } catch (e: any) {
            Alert.alert("操作失败", e?.message || "");
          }
        },
      });
    }
    if (isOwner || !targetIsAdmin) {
      actions.push({
        text: m.muted ? "解除禁言" : "禁言 10 分钟",
        onPress: async () => {
          try {
            await apiGroupMute(groupId, m.id, m.muted ? 0 : 10);
            load();
          } catch (e: any) {
            Alert.alert("操作失败", e?.message || "");
          }
        },
      });
      actions.push({
        text: "移出群聊",
        style: "destructive",
        onPress: () => {
          Alert.alert("移出成员", `确定把 ${m.group_nickname || m.nickname} 移出群聊？`, [
            { text: "取消", style: "cancel" },
            {
              text: "移出",
              style: "destructive",
              onPress: async () => {
                try {
                  await apiGroupKick(groupId, m.id);
                  load();
                } catch (e: any) {
                  Alert.alert("操作失败", e?.message || "");
                }
              },
            },
          ]);
        },
      });
    }
    actions.push({ text: "取消", style: "cancel" });
    Alert.alert(m.group_nickname || m.nickname, `角色：${["成员", "管理员", "群主"][Number(m.role) || 0]}`, actions);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeColor.bg2 }}>
      <TopBar title="群聊信息" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <View style={[styles.card, { backgroundColor: themeColor.bg1 }]}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Avatar uri={group.avatar} name={group.name} size={52} />
            <View style={{ marginLeft: 12, flex: 1 }}>
              {editing === "name" ? (
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  autoFocus
                  style={[styles.input, { borderColor: themeColor.line2, color: themeColor.text5 }]}
                />
              ) : (
                <Text style={{ color: themeColor.text5, fontSize: 17, fontWeight: "700" }}>{group.name}</Text>
              )}
              <Text style={{ color: themeColor.text4, fontSize: 12, marginTop: 4 }}>
                {group.member_count}/{group.max_members} 人 · 单文件上限 {group.file_quota_mb}MB
              </Text>
            </View>
            {isAdmin ? (
              editing === "name" ? (
                <PillButton label="保存" small onPress={saveEdit} />
              ) : (
                <PillButton
                  label="改群名"
                  small
                  kind="ghost"
                  onPress={() => {
                    setEditing("name");
                    setDraft(group.name);
                  }}
                />
              )
            ) : null}
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: themeColor.bg1, marginTop: 10 }]}>
          <Text style={{ color: themeColor.text3, fontSize: 12, marginBottom: 6 }}>群公告</Text>
          {editing === "notice" ? (
            <>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                multiline
                placeholder="输入群公告（500 字内）"
                placeholderTextColor={themeColor.text4}
                style={[styles.input, { borderColor: themeColor.line2, color: themeColor.text5, minHeight: 70, textAlignVertical: "top" }]}
              />
              <View style={{ flexDirection: "row" }}>
                <PillButton label="保存公告" small onPress={saveEdit} />
                <View style={{ width: 8 }} />
                <PillButton label="取消" small kind="ghost" onPress={() => setEditing("")} />
              </View>
            </>
          ) : (
            <>
              <Text style={{ color: themeColor.text5, fontSize: 14, lineHeight: 20 }}>{group.notice || "暂无公告"}</Text>
              {isAdmin ? (
                <View style={{ marginTop: 8 }}>
                  <PillButton
                    label="编辑公告"
                    small
                    kind="ghost"
                    onPress={() => {
                      setEditing("notice");
                      setDraft(group.notice || "");
                    }}
                  />
                </View>
              ) : null}
            </>
          )}
        </View>

        <View style={[styles.card, { backgroundColor: themeColor.bg1, marginTop: 10 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ color: themeColor.text5, fontSize: 14 }}>全员禁言</Text>
            {isAdmin ? (
              <PillButton label={Number(group.muted_all) === 1 ? "关闭全员禁言" : "开启全员禁言"} small onPress={toggleMuteAll} />
            ) : (
              <Text style={{ color: themeColor.text4 }}>{Number(group.muted_all) === 1 ? "已开启" : "未开启"}</Text>
            )}
          </View>
          <Text style={{ color: themeColor.text4, fontSize: 12, marginTop: 8 }}>邀请码：{group.invite_code || "—"}</Text>
        </View>

        {pending.length ? (
          <View style={[styles.card, { backgroundColor: themeColor.bg1, marginTop: 10 }]}>
            <Text style={{ color: themeColor.text3, fontSize: 12, marginBottom: 6 }}>入群申请（{pending.length}）</Text>
            {pending.map((p) => (
              <View key={p.id} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 6 }}>
                <Avatar uri={p.avatar} name={p.nickname} size={34} />
                <Text style={{ color: themeColor.text5, flex: 1, marginLeft: 10 }}>{p.nickname || p.username}</Text>
                <PillButton
                  label="同意"
                  small
                  onPress={async () => {
                    try {
                      await apiGroupApprove(groupId, p.id, "approve");
                      load();
                    } catch (e: any) {
                      Alert.alert("操作失败", e?.message || "");
                    }
                  }}
                />
                <View style={{ width: 6 }} />
                <PillButton
                  label="拒绝"
                  small
                  kind="ghost"
                  onPress={async () => {
                    try {
                      await apiGroupApprove(groupId, p.id, "reject");
                      load();
                    } catch (e: any) {
                      Alert.alert("操作失败", e?.message || "");
                    }
                  }}
                />
              </View>
            ))}
          </View>
        ) : null}

        <View style={[styles.card, { backgroundColor: themeColor.bg1, marginTop: 10 }]}>
          <Text style={{ color: themeColor.text3, fontSize: 12, marginBottom: 4 }}>群成员（{members.length}）· 长按可管理</Text>
          <FlatList
            data={members}
            scrollEnabled={false}
            keyExtractor={(m) => String(m.id)}
            renderItem={({ item }) => (
              <Pressable onLongPress={() => memberMenu(item)} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 7 }}>
                <Avatar uri={item.avatar} name={item.nickname} size={36} />
                <View style={{ marginLeft: 10, flex: 1 }}>
                  <Text style={{ color: themeColor.text5, fontSize: 14 }}>
                    {item.group_nickname || item.nickname}
                    {item.id === myId ? "（我）" : ""}
                  </Text>
                  <Text style={{ color: themeColor.text4, fontSize: 11 }}>
                    @{item.username}
                    {Number(item.role) === 2 ? " · 群主" : Number(item.role) === 1 ? " · 管理员" : ""}
                    {item.muted ? " · 已禁言" : ""}
                  </Text>
                </View>
              </Pressable>
            )}
          />
        </View>

        <View style={{ height: 16 }} />
        {isOwner ? (
          <PillButton
            label="解散群聊"
            kind="danger"
            onPress={() => {
              Alert.alert("解散群聊", "解散后群聊将不可用，确定解散？", [
                { text: "取消", style: "cancel" },
                {
                  text: "解散",
                  style: "destructive",
                  onPress: async () => {
                    try {
                      await apiGroupDissolve(groupId);
                      router.replace("/(tabs)");
                    } catch (e: any) {
                      Alert.alert("操作失败", e?.message || "");
                    }
                  },
                },
              ]);
            }}
          />
        ) : (
          <PillButton
            label="退出群聊"
            kind="danger"
            onPress={() => {
              Alert.alert("退出群聊", "确定退出该群聊？", [
                { text: "取消", style: "cancel" },
                {
                  text: "退出",
                  style: "destructive",
                  onPress: async () => {
                    try {
                      await apiGroupLeave(groupId);
                      router.replace("/(tabs)");
                    } catch (e: any) {
                      Alert.alert("操作失败", e?.message || "");
                    }
                  },
                },
              ]);
            }}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 12, padding: 12 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, fontSize: 14 },
});
