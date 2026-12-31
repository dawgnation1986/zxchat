// ZXChat IM Kit 新增：聊天页（单聊 / 群聊 / 文件传输助手 / 公共群通用）
// 能力：Socket.IO 实时收发（ACK+seq 去重排序）、已读、撤回、图片、文件卡片（含有效期）、转账卡片（收款/退还）
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRecoilState } from "recoil";
import { useTheme } from "@/theme/useTheme";
import { userState } from "app/store/user";
import { messagesState } from "app/store/imStore";
import {
  absUrl,
  apiAcceptTransfer,
  apiCreateTransfer,
  apiGroupUpload,
  apiMessages,
  apiRead,
  apiRecall,
  apiRefundTransfer,
  fileDownloadUrl,
  fileSizeText,
  guessMime,
  formatTime,
  mergeMessage,
  remainText,
  sortMessages,
  uploadFile,
  type ImMessage,
} from "@/utils/im";
import useSendMsg from "@/hooks/useSendMsg";
import { Avatar, TopBar } from "./ui";

function mergeLists(a: ImMessage[], b: ImMessage[]): ImMessage[] {
  let out = [...a];
  for (const m of b) out = mergeMessage(out, m);
  return sortMessages(out);
}

export default function ChatScreen() {
  const { themeColor } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ conversation_id?: string; name?: string; scene?: string; target_id?: string; group_id?: string }>();
  const conversationId = String(params.conversation_id || "");
  const scene = (String(params.scene || (conversationId.startsWith("group:") ? "group" : conversationId.startsWith("dm:") ? "dm" : conversationId === "assistant" ? "assistant" : "public")) ||
    "dm") as "dm" | "group" | "assistant" | "public";
  const title = String(params.name || (scene === "assistant" ? "文件传输助手" : conversationId));
  const [userStore] = useRecoilState(userState);
  const myId = Number(userStore.userInfo?._id || 0);
  const targetId = useMemo(() => {
    if (scene === "dm") {
      const fromParam = Number(params.target_id || 0);
      if (fromParam) return fromParam;
      const parts = conversationId.split(":").map(Number);
      return parts[1] === myId ? parts[2] : parts[1];
    }
    return 0;
  }, [scene, params.target_id, conversationId, myId]);
  const groupId = scene === "group" ? Number(params.group_id || conversationId.replace("group:", "")) : 0;

  const [store, setStore] = useRecoilState(messagesState);
  const messages = store[conversationId] || [];
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [uploading, setUploading] = useState(false);
  const listRef = useRef<FlatList<ImMessage>>(null);
  const { send } = useSendMsg();

  const putMessages = useCallback(
    (incoming: ImMessage[]) => {
      setStore((prev) => {
        const cur = prev[conversationId] || [];
        return { ...prev, [conversationId]: mergeLists(cur, incoming) };
      });
    },
    [conversationId, setStore],
  );

  const load = useCallback(async () => {
    if (!conversationId) return;
    try {
      const res = await apiMessages(conversationId, 0, 50);
      putMessages(res.list || []);
      apiRead(conversationId).catch(() => undefined);
    } catch (e: any) {
      Alert.alert("加载失败", e?.message || "");
    }
  }, [conversationId, putMessages]);

  useEffect(() => {
    load();
  }, [load]);

  // 新消息到达即标记已读
  const lastCount = useRef(0);
  useEffect(() => {
    if (messages.length > lastCount.current) {
      lastCount.current = messages.length;
      apiRead(conversationId).catch(() => undefined);
    }
  }, [messages.length, conversationId]);

  /* ------------------------------------------------------------ 发送 */

  const doSend = async () => {
    const content = text.trim();
    if (!content || sending) return;
    setText("");
    setSending(true);
    const clientMsgId = `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const optimistic: ImMessage = {
      msg_id: 0,
      seq: Date.now(),
      client_msg_id: clientMsgId,
      scope: scene,
      conversation_id: conversationId,
      group_id: groupId || undefined,
      from_id: myId,
      to_id: scene === "dm" ? targetId : 0,
      content,
      images: [],
      voice: null,
      type: "text",
      created_at: new Date().toISOString(),
      sender: {
        id: myId,
        username: userStore.userInfo?.username || "",
        nickname: userStore.userInfo?.nickname || "",
        avatar: userStore.userInfo?.avatar || "",
      },
      pending: true,
    };
    putMessages([optimistic]);
    try {
      const res = await send({
        scope: scene,
        to_id: scene === "dm" ? targetId : undefined,
        group_id: groupId || undefined,
        content,
        client_msg_id: clientMsgId,
      });
      if (res.ok && res.message) {
        putMessages([{ ...res.message, client_msg_id: clientMsgId }]);
      } else {
        setStore((prev) => ({
          ...prev,
          [conversationId]: (prev[conversationId] || []).map((m) =>
            m.client_msg_id === clientMsgId ? { ...m, pending: false, failed: true } : m,
          ),
        }));
        Alert.alert("发送失败", res.error || "请稍后重试");
      }
    } catch (e: any) {
      Alert.alert("发送失败", e?.message || "");
    } finally {
      setSending(false);
    }
  };

  const doRecall = (m: ImMessage) => {
    Alert.alert("撤回消息", "确定撤回这条消息吗？", [
      { text: "取消", style: "cancel" },
      {
        text: "撤回",
        style: "destructive",
        onPress: async () => {
          try {
            await apiRecall(m.msg_id, conversationId);
            putMessages([{ ...m, recalled_at: new Date().toISOString() }]);
          } catch (e: any) {
            Alert.alert("撤回失败", e?.message || "");
          }
        },
      },
    ]);
  };

  const pickAndUpload = async (kind: "image" | "file") => {
    if (uploading) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("需要相册权限", "请在系统设置中允许访问相册");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      quality: 0.85,
    });
    if (res.canceled || !res.assets || !res.assets[0]) return;
    const a = res.assets[0];
    const ext = (a.fileName || "").split(".").pop() || (kind === "image" ? "jpg" : "bin");
    const file = {
      uri: a.uri,
      name: a.fileName || `${kind}_${Date.now()}.${ext}`,
      type: guessMime(a.fileName || a.uri, a.type || kind),
    };
    setUploading(true);
    try {
      if (scene === "group") {
        const r = await apiGroupUpload(groupId, file);
        if (r.message) putMessages([r.message]);
      } else if (scene === "dm") {
        const r = await uploadFile("dm", file, { to_id: targetId });
        if (r.message) putMessages([r.message]);
      } else {
        const r = await uploadFile("assistant", file);
        if (r.message) putMessages([r.message]);
      }
      setToolsOpen(false);
    } catch (e: any) {
      Alert.alert("上传失败", e?.message || "");
    } finally {
      setUploading(false);
    }
  };

  const submitTransfer = async () => {
    const num = Number(amount);
    if (!targetId || !Number.isFinite(num) || num <= 0) {
      Alert.alert("提示", "请输入正确的转账金额");
      return;
    }
    try {
      const r = await apiCreateTransfer({ to_id: targetId, amount: num, note: note.trim() });
      putMessages([r.message]);
      setTransferOpen(false);
      setToolsOpen(false);
      setAmount("");
      setNote("");
    } catch (e: any) {
      Alert.alert("转账失败", e?.message || "");
    }
  };

  const actOnTransfer = (m: ImMessage, action: "accept" | "refund") => {
    const transferId = Number(m.extra?.transfer_id || 0);
    if (!transferId) return;
    Alert.alert(action === "accept" ? "确认收款" : "退还转账", action === "accept" ? "确认收下这笔转账？" : "确定退还这笔转账？", [
      { text: "取消", style: "cancel" },
      {
        text: "确定",
        onPress: async () => {
          try {
            const r = action === "accept" ? await apiAcceptTransfer(transferId) : await apiRefundTransfer(transferId);
            putMessages([{ ...m, extra: { ...(m.extra || {}), status: r.transfer.status } }]);
          } catch (e: any) {
            Alert.alert("操作失败", e?.message || "");
            load();
          }
        },
      },
    ]);
  };

  /* ------------------------------------------------------------ 渲染 */

  const renderContent = (m: ImMessage) => {
    const mine = m.from_id === myId;
    if (m.recalled_at) {
      return (
        <View style={styles.centerTip}>
          <Text style={{ color: themeColor.text4, fontSize: 12 }}>{mine ? "你撤回了一条消息" : "对方撤回了一条消息"}</Text>
        </View>
      );
    }
    if (m.type === "system") {
      return (
        <View style={styles.centerTip}>
          <Text style={{ color: themeColor.text4, fontSize: 12 }}>{m.content}</Text>
        </View>
      );
    }
    if (m.type === "transfer") {
      const ex = m.extra || {};
      const statusText: Record<string, string> = { pending: "待收款", accepted: "已收款", refunded: "已退还", expired: "已过期退回" };
      const canAct = !mine && ex.status === "pending" && scene === "dm";
      return (
        <View style={[styles.card, { backgroundColor: themeColor.bg1, borderColor: themeColor.line2 }]}>
          <Text style={{ color: themeColor.text3, fontSize: 12 }}>转账</Text>
          <Text style={{ color: themeColor.text5, fontSize: 22, fontWeight: "700", marginVertical: 4 }}>
            ¥{Number(ex.amount || 0).toFixed(2)}
          </Text>
          {ex.note ? <Text style={{ color: themeColor.text3, fontSize: 13 }}>{ex.note}</Text> : null}
          <Text style={{ color: themeColor.text3, fontSize: 12, marginTop: 6 }}>{statusText[String(ex.status)] || ex.status}</Text>
          {canAct ? (
            <View style={{ flexDirection: "row", marginTop: 8 }}>
              <Pressable onPress={() => actOnTransfer(m, "accept")} style={[styles.smallBtn, { backgroundColor: themeColor.primary }]}>
                <Text style={styles.smallBtnText}>确认收款</Text>
              </Pressable>
              <Pressable onPress={() => actOnTransfer(m, "refund")} style={[styles.smallBtn, { backgroundColor: themeColor.fill3, marginLeft: 8 }]}>
                <Text style={[styles.smallBtnText, { color: themeColor.text4 }]}>退还</Text>
              </Pressable>
            </View>
          ) : null}
          {mine && ex.status === "pending" ? (
            <Text style={{ color: themeColor.text4, fontSize: 11, marginTop: 4 }}>等待对方收款，超时自动退回</Text>
          ) : null}
        </View>
      );
    }
    if (m.type === "file") {
      const ex = m.extra || {};
      const expired = ex.expires_at ? new Date(String(ex.expires_at).replace(" ", "T")).getTime() <= Date.now() : false;
      return (
        <Pressable
          onPress={() => {
            if (!ex.file_id) return;
            if (expired) {
              Alert.alert("文件已过期", "该文件已超过保留期限");
              return;
            }
            Linking.openURL(fileDownloadUrl(Number(ex.file_id))).catch(() => Alert.alert("无法打开", "下载链接打开失败"));
          }}
          style={[styles.card, { backgroundColor: themeColor.bg1, borderColor: themeColor.line2, opacity: expired ? 0.6 : 1 }]}
        >
          <Text style={{ color: themeColor.text5, fontSize: 15, fontWeight: "600" }} numberOfLines={2}>
            {ex.name || m.content || "文件"}
          </Text>
          <Text style={{ color: themeColor.text3, fontSize: 12, marginTop: 4 }}>
            {fileSizeText(Number(ex.size || 0))} · {expired ? "已过期" : remainText(ex.expires_at)}
          </Text>
          <Text style={{ color: themeColor.primary, fontSize: 12, marginTop: 4 }}>{expired ? "文件已过期" : "点击下载"}</Text>
        </Pressable>
      );
    }
    return (
      <View style={{ maxWidth: "76%" }}>
        <View
          style={[
            styles.bubble,
            mine
              ? { backgroundColor: themeColor.primary, borderTopRightRadius: 4 }
              : { backgroundColor: themeColor.bg1, borderTopLeftRadius: 4, borderColor: themeColor.line2, borderWidth: StyleSheet.hairlineWidth },
          ]}
        >
          {m.images?.length ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {m.images.map((img, i) => (
                <Image
                  key={i}
                  source={{ uri: img.startsWith("file:") ? fileDownloadUrl(Number(img.slice(5))) : absUrl(img) }}
                  style={{ width: 120, height: 120, borderRadius: 8, margin: 2, backgroundColor: themeColor.fill3 }}
                />
              ))}
            </View>
          ) : null}
          {m.type === "voice" ? (
            <Text style={{ color: mine ? "#fff" : themeColor.text5, fontSize: 14 }}>🎤 语音 {Math.round(Number(m.voice?.duration || 0))}″</Text>
          ) : m.content ? (
            <Text style={{ color: mine ? "#fff" : themeColor.text5, fontSize: 15, lineHeight: 21 }}>{m.content}</Text>
          ) : m.type === "image" ? null : (
            <Text style={{ color: mine ? "#fff" : themeColor.text5, fontSize: 14 }}>[{m.type}]</Text>
          )}
        </View>
        <Text style={{ color: themeColor.text4, fontSize: 10, marginTop: 2, textAlign: mine ? "right" : "left" }}>
          {m.pending ? "发送中…" : m.failed ? "发送失败" : formatTime(m.created_at)}
        </Text>
      </View>
    );
  };

  const renderItem = ({ item }: { item: ImMessage }) => {
    const mine = item.from_id === myId;
    if (item.type === "system" || item.recalled_at) return renderContent(item);
    const sender = item.sender;
    const showName = !mine && (scene === "group" || scene === "public");
    return (
      <Pressable
        onLongPress={() => {
          if (mine && item.msg_id && !item.recalled_at) doRecall(item);
        }}
        delayLongPress={400}
        style={[styles.msgRow, { flexDirection: mine ? "row-reverse" : "row" }, { alignItems: "flex-start" }]}
      >
        <Avatar uri={sender?.avatar} name={sender?.nickname || (mine ? "我" : "?")} size={38} />
        <View style={{ marginHorizontal: 8, alignItems: mine ? "flex-end" : "flex-start" }}>
          {showName ? (
            <Text style={{ color: themeColor.text4, fontSize: 11, marginBottom: 3 }}>
              {item.sender_group_nickname || sender?.nickname || `用户${item.from_id}`}
            </Text>
          ) : null}
          {renderContent(item)}
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeColor.bg3 }}>
      <TopBar
        title={title}
        onBack={() => router.back()}
        right={
          scene === "group" ? (
            <Pressable
              onPress={() => router.push({ pathname: "/pages/im/GroupInfoScreen", params: { group_id: String(groupId) } })}
              hitSlop={10}
            >
              <Text style={{ color: themeColor.primary, fontSize: 14 }}>详情</Text>
            </Pressable>
          ) : null
        }
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => String(m.msg_id || m.client_msg_id || `${m.conversation_id}_${m.seq}`)}
          renderItem={renderItem}
          contentContainerStyle={{ padding: 12 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<Text style={{ color: themeColor.text4, textAlign: "center", marginTop: 40 }}>还没有消息，打个招呼吧</Text>}
        />

        {toolsOpen ? (
          <View style={{ backgroundColor: themeColor.bg1, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: themeColor.line2, padding: 12 }}>
            {transferOpen && scene === "dm" ? (
              <View style={{ marginBottom: 10 }}>
                <TextInput
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                  placeholder="转账金额（元）"
                  placeholderTextColor={themeColor.text4}
                  style={[styles.input, { borderColor: themeColor.line2, color: themeColor.text5, backgroundColor: themeColor.fill2 }]}
                />
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="留言（选填）"
                  placeholderTextColor={themeColor.text4}
                  style={[styles.input, { borderColor: themeColor.line2, color: themeColor.text5, backgroundColor: themeColor.fill2 }]}
                />
                <Pressable onPress={submitTransfer} style={[styles.sendBtn, { backgroundColor: themeColor.primary, alignSelf: "flex-start", paddingHorizontal: 20 }]}>
                  <Text style={styles.sendBtnText}>确认转账</Text>
                </Pressable>
              </View>
            ) : null}
            <View style={{ flexDirection: "row" }}>
              {scene === "dm" ? (
                <Pressable onPress={() => setTransferOpen((v) => !v)} style={[styles.toolBtn, { backgroundColor: themeColor.fill2 }]}>
                  <Text style={{ color: themeColor.text5, fontSize: 13 }}>转账</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => pickAndUpload("image")} style={[styles.toolBtn, { backgroundColor: themeColor.fill2 }]}>
                <Text style={{ color: themeColor.text5, fontSize: 13 }}>{uploading ? "上传中…" : "图片"}</Text>
              </Pressable>
              {scene === "assistant" || scene === "group" || scene === "dm" ? (
                <Pressable onPress={() => pickAndUpload("file")} style={[styles.toolBtn, { backgroundColor: themeColor.fill2 }]}>
                  <Text style={{ color: themeColor.text5, fontSize: 13 }}>文件</Text>
                </Pressable>
              ) : null}
            </View>
            {scene === "assistant" ? (
              <Text style={{ color: themeColor.text4, fontSize: 11, marginTop: 8 }}>
                文件传输助手：文件仅保留 3 天（后台 im.file.ttl_days 可配），到期自动失效
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={[styles.inputBar, { backgroundColor: themeColor.bg1, borderTopColor: themeColor.line2 }]}>
          <Pressable onPress={() => setToolsOpen((v) => !v)} hitSlop={8} style={[styles.plusBtn, { backgroundColor: themeColor.fill2 }]}>
            <Text style={{ color: themeColor.text4, fontSize: 22, lineHeight: 24 }}>＋</Text>
          </Pressable>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="发消息…"
            placeholderTextColor={themeColor.text4}
            style={[styles.textInput, { color: themeColor.text5, backgroundColor: themeColor.fill2 }]}
            multiline
            maxLength={1000}
            onSubmitEditing={doSend}
          />
          <Pressable onPress={doSend} disabled={!text.trim() || sending} style={[styles.sendBtn, { backgroundColor: text.trim() ? themeColor.primary : themeColor.fill4 }]}>
            {sending ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.sendBtnText}>发送</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  msgRow: { marginBottom: 14 },
  centerTip: { alignItems: "center", marginBottom: 12 },
  bubble: { borderRadius: 12, paddingHorizontal: 11, paddingVertical: 8 },
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: 12, minWidth: 170 },
  smallBtn: { borderRadius: 6, paddingHorizontal: 12, paddingVertical: 6 },
  smallBtnText: { color: "#fff", fontSize: 12, fontWeight: "600" },
  inputBar: { flexDirection: "row", alignItems: "flex-end", paddingHorizontal: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
  plusBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", marginBottom: 1 },
  textInput: { flex: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, maxHeight: 110, fontSize: 15 },
  sendBtn: { marginLeft: 8, borderRadius: 8, paddingHorizontal: 14, height: 36, alignItems: "center", justifyContent: "center" },
  sendBtnText: { color: "#fff", fontSize: 14, fontWeight: "600" },
  toolBtn: { borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10, marginRight: 10 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, marginBottom: 8 },
});
