// ZXChat IM Kit 新增：转账记录（收款/退还/超时退回状态）
import React, { useCallback, useState } from "react";
import { Alert, FlatList, Pressable, RefreshControl, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useRecoilState } from "recoil";
import { useTheme } from "@/theme/useTheme";
import { userState } from "app/store/user";
import { apiAcceptTransfer, apiRefundTransfer, apiTransfers, formatTime, type ImTransfer } from "@/utils/im";
import { Avatar, Empty, PillButton, TopBar } from "./ui";

const STATUS_TEXT: Record<string, string> = { pending: "待收款", accepted: "已收款", refunded: "已退还", expired: "已过期退回" };

export default function TransferHistoryScreen() {
  const { themeColor } = useTheme();
  const router = useRouter();
  const [userStore] = useRecoilState(userState);
  const myId = Number(userStore.userInfo?._id || 0);
  const [list, setList] = useState<ImTransfer[]>([]);
  const [scope, setScope] = useState<"all" | "in" | "out">("all");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (s: "all" | "in" | "out" = scope) => {
      try {
        const res = await apiTransfers(s);
        setList(res.list || []);
      } catch (e: any) {
        Alert.alert("加载失败", e?.message || "");
      }
    },
    [scope],
  );

  useFocusEffect(
    useCallback(() => {
      load(scope);
    }, [load, scope]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load(scope);
    setRefreshing(false);
  };

  const act = (t: ImTransfer, action: "accept" | "refund") => {
    Alert.alert(action === "accept" ? "确认收款" : "退还转账", action === "accept" ? "确认收下这笔转账？" : "确定退还这笔转账？", [
      { text: "取消", style: "cancel" },
      {
        text: "确定",
        onPress: async () => {
          try {
            if (action === "accept") await apiAcceptTransfer(t.id);
            else await apiRefundTransfer(t.id);
            await load(scope);
          } catch (e: any) {
            Alert.alert("操作失败", e?.message || "");
            load(scope);
          }
        },
      },
    ]);
  };

  const renderItem = ({ item }: { item: ImTransfer }) => {
    const out = item.from_id === myId;
    const other = out ? item.to : item.from;
    const canAct = !out && item.status === "pending";
    return (
      <View style={[styles.row, { backgroundColor: themeColor.bg1, borderBottomColor: themeColor.line1 }]}>
        <Avatar uri={other?.avatar} name={other?.nickname} size={42} />
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={{ color: themeColor.text5, fontSize: 15, fontWeight: "600" }}>
            {out ? "转给 " : "来自 "}
            {other?.nickname || `用户${out ? item.to_id : item.from_id}`}
          </Text>
          <Text style={{ color: themeColor.text3, fontSize: 12, marginTop: 3 }}>
            {formatTime(item.created_at)} · {STATUS_TEXT[item.status] || item.status}
            {item.note ? ` · ${item.note}` : ""}
          </Text>
          {item.status === "pending" ? (
            <Text style={{ color: themeColor.text4, fontSize: 11, marginTop: 2 }}>超时自动退回：{item.expires_at}</Text>
          ) : null}
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ color: out ? themeColor.text5 : themeColor.danger5, fontSize: 16, fontWeight: "700" }}>
            {out ? "-" : "+"}¥{Number(item.amount || 0).toFixed(2)}
          </Text>
          {canAct ? (
            <View style={{ flexDirection: "row", marginTop: 6 }}>
              <PillButton label="收款" small onPress={() => act(item, "accept")} />
              <View style={{ width: 6 }} />
              <PillButton label="退还" small kind="ghost" onPress={() => act(item, "refund")} />
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeColor.bg2 }}>
      <TopBar title="转账记录" onBack={() => router.back()} />
      <View style={{ flexDirection: "row", padding: 12 }}>
        {(
          [
            { key: "all", label: "全部" },
            { key: "in", label: "收款" },
            { key: "out", label: "付款" },
          ] as const
        ).map((t) => (
          <Pressable
            key={t.key}
            onPress={() => setScope(t.key)}
            style={[
              styles.tab,
              { backgroundColor: scope === t.key ? themeColor.primary : themeColor.bg1, borderColor: themeColor.line2 },
            ]}
          >
            <Text style={{ color: scope === t.key ? "#fff" : themeColor.text3, fontSize: 13, fontWeight: "600" }}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
      <FlatList
        data={list}
        keyExtractor={(t) => String(t.id)}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColor.primary} />}
        ListEmptyComponent={<Empty text="暂无转账记录" />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 6, marginRight: 8 },
});
