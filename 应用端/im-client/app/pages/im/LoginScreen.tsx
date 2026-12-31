// ZXChat IM Kit 新增：登录页（账号密码登录 / 注册 / token 登录，服务器地址可改）
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useTheme } from "@/theme/useTheme";
import { useUser } from "app/store/user";
import { apiLogin, apiRegister, getApiDomain, loadApiDomain, setApiDomain } from "@/utils/im";

type Mode = "login" | "register" | "token";

export default function LoginScreen() {
  const { themeColor } = useTheme();
  const { loginWithToken } = useUser();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [server, setServer] = useState(getApiDomain());
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [token, setTok] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    loadApiDomain()
      .then((d) => setServer(d))
      .catch(() => undefined);
  }, []);

  const applyServer = () => {
    const s = server.trim().replace(/\/+$/, "");
    if (s && s !== getApiDomain()) setApiDomain(s);
  };

  const submit = async () => {
    if (loading) return;
    setError("");
    if (mode === "token") {
      if (!token.trim()) return setError("请输入 token");
    } else {
      if (!username.trim()) return setError("请输入账号");
      if (!password) return setError("请输入密码");
      if (mode === "register" && password.length < 6) return setError("密码至少 6 位");
    }
    setLoading(true);
    try {
      applyServer();
      let tk = token.trim();
      if (mode === "login") {
        const res = await apiLogin(username.trim(), password);
        tk = res.token;
      } else if (mode === "register") {
        const res = await apiRegister(username.trim(), password, nickname.trim() || undefined);
        tk = res.token;
      }
      await loginWithToken(tk);
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e?.message || (mode === "register" ? "注册失败" : "登录失败"));
    } finally {
      setLoading(false);
    }
  };

  const tabStyle = (m: Mode) => [
    styles.tab,
    { backgroundColor: mode === m ? themeColor.primary : "transparent", borderColor: themeColor.line2 },
  ];
  const tabTextStyle = (m: Mode) => ({
    color: mode === m ? "#FFFFFF" : themeColor.text3,
    fontSize: 13,
    fontWeight: "600" as const,
  });
  const inputStyle = [styles.input, { borderColor: themeColor.line2, color: themeColor.text5, backgroundColor: themeColor.fill2 }];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: themeColor.bg2 }} contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <View style={[styles.card, { backgroundColor: themeColor.bg1 }]}>
        <Text style={[styles.logo, { color: themeColor.primary }]}>ZXChat</Text>
        <Text style={[styles.sub, { color: themeColor.text3 }]}>
          {mode === "register" ? "注册新账号，马上开始聊天" : mode === "token" ? "用已有 token 登录" : "输入账号密码登录"}
        </Text>

        <View style={styles.tabs}>
          <Pressable onPress={() => { setMode("login"); setError(""); }} style={tabStyle("login")}>
            <Text style={tabTextStyle("login")}>登录</Text>
          </Pressable>
          <Pressable onPress={() => { setMode("register"); setError(""); }} style={tabStyle("register")}>
            <Text style={tabTextStyle("register")}>注册</Text>
          </Pressable>
          <Pressable onPress={() => { setMode("token"); setError(""); }} style={tabStyle("token")}>
            <Text style={tabTextStyle("token")}>Token</Text>
          </Pressable>
        </View>

        <Text style={[styles.label, { color: themeColor.text3 }]}>服务器地址</Text>
        <TextInput
          value={server}
          onChangeText={setServer}
          placeholder="https://xxx.trycloudflare.com 或 http://192.168.x.x:3001"
          placeholderTextColor={themeColor.text4}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={inputStyle}
        />

        {mode === "token" ? (
          <>
            <Text style={[styles.label, { color: themeColor.text3 }]}>登录 token</Text>
            <TextInput
              value={token}
              onChangeText={setTok}
              placeholder="粘贴 token"
              placeholderTextColor={themeColor.text4}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              style={inputStyle}
            />
          </>
        ) : (
          <>
            <Text style={[styles.label, { color: themeColor.text3 }]}>账号</Text>
            <TextInput
              value={username}
              onChangeText={setUsername}
              placeholder="3-20 位字母、数字或下划线"
              placeholderTextColor={themeColor.text4}
              autoCapitalize="none"
              autoCorrect={false}
              style={inputStyle}
            />
            <Text style={[styles.label, { color: themeColor.text3 }]}>密码</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder={mode === "register" ? "至少 6 位" : "密码"}
              placeholderTextColor={themeColor.text4}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              style={inputStyle}
            />
            {mode === "register" ? (
              <>
                <Text style={[styles.label, { color: themeColor.text3 }]}>昵称（选填）</Text>
                <TextInput
                  value={nickname}
                  onChangeText={setNickname}
                  placeholder="别人看到的名字"
                  placeholderTextColor={themeColor.text4}
                  style={inputStyle}
                />
              </>
            ) : null}
          </>
        )}

        {error ? <Text style={{ color: themeColor.danger5, fontSize: 12, marginBottom: 8 }}>{error}</Text> : null}
        <Pressable onPress={submit} style={[styles.btn, { backgroundColor: themeColor.primary, opacity: loading ? 0.6 : 1 }]}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{mode === "register" ? "注册并登录" : "登录"}</Text>}
        </Pressable>
        <Text style={[styles.tip, { color: themeColor.text4 }]}>
          体验账号：demo_a / zxchat123（可自行注册新账号）。连不上时检查服务器地址是否可访问；临时隧道地址重启后会变。
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 20 },
  card: { width: "100%", maxWidth: 420, borderRadius: 16, padding: 22 },
  logo: { fontSize: 28, fontWeight: "700", textAlign: "center", marginBottom: 6 },
  sub: { fontSize: 13, textAlign: "center", marginBottom: 16 },
  tabs: { flexDirection: "row", justifyContent: "center", marginBottom: 14 },
  tab: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6, marginHorizontal: 4 },
  label: { fontSize: 12, marginBottom: 5 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 12 },
  btn: { borderRadius: 8, paddingVertical: 12, alignItems: "center", marginBottom: 12 },
  btnText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  tip: { fontSize: 11, lineHeight: 17 },
});
