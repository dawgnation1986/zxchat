// ZXChat IM Kit 新增：登录页（账号密码登录 / 注册 / token 登录，服务器地址可改）
import React, { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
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
  const [advanced, setAdvanced] = useState(false);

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

  const inputStyle = [styles.input, { borderColor: themeColor.line2, color: themeColor.text5, backgroundColor: themeColor.fill2 }];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView style={{ flex: 1, backgroundColor: themeColor.bg2 }} contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <LinearGradient colors={["#2563EB", "#3B82F6", "#60A5FA"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.logoCircle}>
            <Text style={styles.logoLetter}>Z</Text>
          </View>
          <Text style={styles.heroTitle}>ZXChat</Text>
          <Text style={styles.heroSub}>像微信一样简单的即时通讯</Text>
        </LinearGradient>

        <View style={[styles.card, { backgroundColor: themeColor.bg1 }]}>
          <View style={styles.tabs}>
            {(
              [
                ["login", "登录"],
                ["register", "注册"],
                ["token", "Token"],
              ] as [Mode, string][]
            ).map(([m, label]) => (
              <Pressable
                key={m}
                onPress={() => {
                  setMode(m);
                  setError("");
                }}
                style={[styles.tab, mode === m ? { backgroundColor: themeColor.primary } : null]}
              >
                <Text style={[styles.tabText, mode === m ? { color: "#fff" } : { color: themeColor.text3 }]}>{label}</Text>
              </Pressable>
            ))}
          </View>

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

          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable onPress={submit} style={[styles.btn, { backgroundColor: themeColor.primary, opacity: loading ? 0.6 : 1 }]}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{mode === "register" ? "注册并登录" : "登录"}</Text>}
          </Pressable>

          <Pressable onPress={() => setAdvanced((v) => !v)} style={styles.advToggle}>
            <Text style={{ color: themeColor.text4, fontSize: 12 }}>{advanced ? "收起服务器设置 ▴" : "服务器设置 ▾"}</Text>
          </Pressable>
          {advanced ? (
            <>
              <Text style={[styles.label, { color: themeColor.text3 }]}>服务器地址</Text>
              <TextInput
                value={server}
                onChangeText={setServer}
                placeholder="http://服务器IP:3001"
                placeholderTextColor={themeColor.text4}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={inputStyle}
              />
            </>
          ) : (
            <Text style={styles.serverHint}>当前服务器：{getApiDomain()}</Text>
          )}
          <Text style={[styles.tip, { color: themeColor.text4 }]}>体验账号：demo_a / zxchat123，也可以自己注册</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, paddingBottom: 32 },
  hero: { paddingTop: 72, paddingBottom: 56, alignItems: "center", borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  logoCircle: { width: 64, height: 64, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  logoLetter: { color: "#fff", fontSize: 34, fontWeight: "800" },
  heroTitle: { color: "#fff", fontSize: 28, fontWeight: "800", letterSpacing: 0.5 },
  heroSub: { color: "rgba(255,255,255,0.88)", fontSize: 13, marginTop: 6 },
  card: { marginHorizontal: 18, marginTop: -30, borderRadius: 18, padding: 20, shadowColor: "#0F172A", shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  tabs: { flexDirection: "row", backgroundColor: "#F3F4F6", borderRadius: 10, padding: 3, marginBottom: 16 },
  tab: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 8 },
  tabText: { fontSize: 13.5, fontWeight: "600" },
  label: { fontSize: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 11, fontSize: 15, marginBottom: 12 },
  error: { color: "#EF4444", fontSize: 12, marginBottom: 8 },
  btn: { borderRadius: 10, paddingVertical: 13, alignItems: "center", marginTop: 4, marginBottom: 12 },
  btnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  advToggle: { alignItems: "center", paddingVertical: 6 },
  serverHint: { color: "#9CA3AF", fontSize: 11, textAlign: "center", marginTop: 4 },
  tip: { fontSize: 11, lineHeight: 17, textAlign: "center", marginTop: 8 },
});
