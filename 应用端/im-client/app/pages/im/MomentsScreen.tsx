// ZXChat IM Kit 新增：朋友圈（发布/可见范围/图片/点赞/评论/删除），对接 /api/im/moments
import React, { useCallback, useState } from "react";
import {
  Alert,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useRouter } from "expo-router";
import { useRecoilState } from "recoil";
import { useTheme } from "@/theme/useTheme";
import { userState } from "app/store/user";
import {
  absUrl,
  apiCommentMoment,
  apiCreateMoment,
  apiDeleteMoment,
  apiLikeMoment,
  apiMoments,
  fileDownloadUrl,
  formatTime,
  guessMime,
  uploadFile,
  type ImMoment,
} from "@/utils/im";
import { Avatar, Empty, PillButton, TopBar } from "./ui";

const VISIBILITIES: { key: "public" | "friends" | "private"; label: string }[] = [
  { key: "public", label: "公开" },
  { key: "friends", label: "好友可见" },
  { key: "private", label: "仅自己" },
];

function imgUri(img: string): string {
  return img.startsWith("file:") ? fileDownloadUrl(Number(img.slice(5))) : absUrl(img);
}

export default function MomentsScreen() {
  const { themeColor } = useTheme();
  const router = useRouter();
  const [userStore] = useRecoilState(userState);
  const myId = Number(userStore.userInfo?._id || 0);
  const [list, setList] = useState<ImMoment[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [text, setText] = useState("");
  const [visibility, setVisibility] = useState<"public" | "friends" | "private">("friends");
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [commentFor, setCommentFor] = useState<number>(0);
  const [commentText, setCommentText] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await apiMoments("friends", 0, 30);
      setList(res.list || []);
    } catch (e: any) {
      // 未登录/功能关闭时给明确提示
      if (String(e?.message || "").includes("关闭")) Alert.alert("提示", e.message);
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

  const addImage = async () => {
    if (images.length >= 9) {
      Alert.alert("提示", "最多 9 张图片");
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("需要相册权限", "请在系统设置中允许访问相册");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.8 });
    if (res.canceled || !res.assets || !res.assets[0]) return;
    const a = res.assets[0];
    setBusy(true);
    try {
      const up = await uploadFile("moment", {
        uri: a.uri,
        name: a.fileName || `moment_${Date.now()}.jpg`,
        type: guessMime(a.fileName || a.uri, a.type || "image"),
      });
      setImages((prev) => [...prev, `file:${up.file.id}`]);
    } catch (e: any) {
      Alert.alert("上传失败", e?.message || "");
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    if (busy) return;
    const content = text.trim();
    if (!content && !images.length) {
      Alert.alert("提示", "写点什么或选几张图片吧");
      return;
    }
    setBusy(true);
    try {
      await apiCreateMoment({ content, images, visibility });
      setText("");
      setImages([]);
      setVisibility("friends");
      setComposerOpen(false);
      await load();
    } catch (e: any) {
      Alert.alert("发布失败", e?.message || "");
    } finally {
      setBusy(false);
    }
  };

  const toggleLike = async (m: ImMoment) => {
    try {
      await apiLikeMoment(m.id);
      await load();
    } catch (e: any) {
      Alert.alert("操作失败", e?.message || "");
    }
  };

  const submitComment = async (m: ImMoment) => {
    const content = commentText.trim();
    if (!content) return;
    try {
      await apiCommentMoment(m.id, content);
      setCommentFor(0);
      setCommentText("");
      await load();
    } catch (e: any) {
      Alert.alert("评论失败", e?.message || "");
    }
  };

  const removeMoment = (m: ImMoment) => {
    Alert.alert("删除动态", "确定删除这条朋友圈？", [
      { text: "取消", style: "cancel" },
      {
        text: "删除",
        style: "destructive",
        onPress: async () => {
          try {
            await apiDeleteMoment(m.id);
            setList((prev) => prev.filter((x) => x.id !== m.id));
          } catch (e: any) {
            Alert.alert("删除失败", e?.message || "");
          }
        },
      },
    ]);
  };

  const renderItem = ({ item }: { item: ImMoment }) => {
    const mine = item.user_id === myId;
    return (
      <Pressable
        onLongPress={() => (mine ? removeMoment(item) : undefined)}
        delayLongPress={450}
        style={[styles.card, { backgroundColor: themeColor.bg1, borderBottomColor: themeColor.line2 }]}
      >
        <View style={{ flexDirection: "row" }}>
          <Avatar uri={item.user?.avatar} name={item.user?.nickname} size={40} />
          <View style={{ marginLeft: 10, flex: 1 }}>
            <Text style={{ color: themeColor.primary, fontSize: 15, fontWeight: "600" }}>
              {item.user?.nickname || `用户${item.user_id}`}
            </Text>
            {item.content ? (
              <Text style={{ color: themeColor.text5, fontSize: 15, lineHeight: 22, marginTop: 4 }}>{item.content}</Text>
            ) : null}
            {item.images?.length ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 8 }}>
                {item.images.map((img, i) => (
                  <Image
                    key={i}
                    source={{ uri: imgUri(img) }}
                    style={{ width: 92, height: 92, borderRadius: 6, marginRight: 5, marginBottom: 5, backgroundColor: themeColor.fill3 }}
                  />
                ))}
              </View>
            ) : null}
            {item.location ? (
              <Text style={{ color: themeColor.text4, fontSize: 12, marginTop: 4 }}>📍 {item.location}</Text>
            ) : null}
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
              <Text style={{ color: themeColor.text4, fontSize: 12 }}>{formatTime(item.created_at)}</Text>
              {item.visibility !== "friends" ? (
                <Text style={{ color: themeColor.text4, fontSize: 11, marginLeft: 8 }}>
                  {item.visibility === "private" ? "仅自己可见" : "公开"}
                </Text>
              ) : null}
              <Pressable onPress={() => toggleLike(item)} hitSlop={8} style={{ marginLeft: "auto" as any, paddingHorizontal: 8 }}>
                <Text style={{ color: item.liked ? themeColor.danger5 : themeColor.text3, fontSize: 13 }}>
                  {item.liked ? "♥ 已赞" : "♡ 赞"}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setCommentFor(commentFor === item.id ? 0 : item.id);
                  setCommentText("");
                }}
                hitSlop={8}
                style={{ paddingHorizontal: 8 }}
              >
                <Text style={{ color: themeColor.text3, fontSize: 13 }}>评论</Text>
              </Pressable>
            </View>

            {item.likes?.length ? (
              <Text style={{ color: themeColor.text3, fontSize: 13, marginTop: 6 }}>
                ♥ {item.likes.map((l) => l.user?.nickname || `用户${l.user_id}`).join("、")}
              </Text>
            ) : null}
            {item.comments?.length ? (
              <View style={{ backgroundColor: themeColor.fill2, borderRadius: 6, padding: 8, marginTop: 6 }}>
                {item.comments.map((c) => (
                  <Text key={c.id} style={{ color: themeColor.text5, fontSize: 13, lineHeight: 19 }}>
                    <Text style={{ color: themeColor.primary, fontWeight: "600" }}>
                      {c.user?.nickname || `用户${c.user_id}`}
                    </Text>
                    {c.reply_to_user ? ` 回复 ${c.reply_to_user.nickname}` : ""}：{c.content}
                  </Text>
                ))}
              </View>
            ) : null}
            {commentFor === item.id ? (
              <View style={{ flexDirection: "row", marginTop: 8 }}>
                <TextInput
                  value={commentText}
                  onChangeText={setCommentText}
                  placeholder="评论…"
                  placeholderTextColor={themeColor.text4}
                  autoFocus
                  style={[styles.commentInput, { borderColor: themeColor.line2, color: themeColor.text5, backgroundColor: themeColor.fill2 }]}
                />
                <PillButton label="发送" small onPress={() => submitComment(item)} />
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeColor.bg2 }}>
      <TopBar
        title="朋友圈"
        onBack={() => router.back()}
        right={
          <Pressable onPress={() => setComposerOpen((v) => !v)} hitSlop={10}>
            <Text style={{ color: themeColor.primary, fontSize: 14, fontWeight: "600" }}>{composerOpen ? "收起" : "发布"}</Text>
          </Pressable>
        }
      />
      {composerOpen ? (
        <ScrollView style={{ backgroundColor: themeColor.bg1, maxHeight: 320 }} contentContainerStyle={{ padding: 12 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            placeholder="这一刻的想法…"
            placeholderTextColor={themeColor.text4}
            style={[styles.composerInput, { borderColor: themeColor.line2, color: themeColor.text5, backgroundColor: themeColor.fill2 }]}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 8 }}>
            {images.map((img) => (
              <Pressable key={img} onPress={() => setImages((prev) => prev.filter((x) => x !== img))}>
                <Image source={{ uri: imgUri(img) }} style={{ width: 70, height: 70, borderRadius: 6, marginRight: 6, marginBottom: 6 }} />
              </Pressable>
            ))}
            <Pressable onPress={addImage} style={[styles.addImg, { borderColor: themeColor.line3 }]}>
              <Text style={{ color: themeColor.text4, fontSize: 22 }}>＋</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}>
            {VISIBILITIES.map((v) => (
              <Pressable
                key={v.key}
                onPress={() => setVisibility(v.key)}
                style={[
                  styles.chip,
                  { borderColor: visibility === v.key ? themeColor.primary : themeColor.line2, backgroundColor: visibility === v.key ? themeColor.brandLight || themeColor.bg3 : "transparent" },
                ]}
              >
                <Text style={{ color: visibility === v.key ? themeColor.primary : themeColor.text3, fontSize: 12 }}>{v.label}</Text>
              </Pressable>
            ))}
            <Pressable
              onPress={publish}
              disabled={busy}
              style={[styles.publishBtn, { backgroundColor: themeColor.primary, opacity: busy ? 0.6 : 1 }]}
            >
              <Text style={{ color: "#fff", fontWeight: "600", fontSize: 13 }}>{busy ? "处理中…" : "发表"}</Text>
            </Pressable>
          </View>
        </ScrollView>
      ) : null}
      <FlatList
        data={list}
        keyExtractor={(m) => String(m.id)}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColor.primary} />}
        ListEmptyComponent={<Empty text="还没有动态，点右上角「发布」写第一条" />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  composerInput: { borderWidth: 1, borderRadius: 8, padding: 10, minHeight: 76, fontSize: 15, textAlignVertical: "top" },
  addImg: { width: 70, height: 70, borderRadius: 6, borderWidth: 1, borderStyle: "dashed", alignItems: "center", justifyContent: "center" },
  chip: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, marginRight: 6 },
  publishBtn: { marginLeft: "auto" as any, borderRadius: 8, paddingHorizontal: 16, paddingVertical: 7 },
  commentInput: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, marginRight: 8, fontSize: 13 },
});
