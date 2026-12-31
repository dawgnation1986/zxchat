// ZXChat IM Kit 新增：Token 登录页（服务器地址可选 + token 登录，对接 Node IM 的 tokens 表）
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useTheme } from "@/theme/useTheme";
import { useUser } from "app/store/user";
import { getApiDomain, loadApiDomain, setApiDomain } from "@/utils/im";

export default function LoginScreen() {
  const { themeColor } = useTheme();
  const { loginWithToken } = useUser();
  const router = useRouter();
  const [token, setTok] = useState("");
  const [server, setServer] = useState(getApiDomain());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    loadApiDomain()
      .then((d) => setServer(d))
      .catch(() => undefined);
  }, []);

  const submit = async () => {
    if (!token.trim() || loading) return;
    setLoading(true);
    setError("");
    try {
      // 允许在登录页改服务器地址（局域网 / 公网部署），留空则用构建期默认值
      if (server.trim() && server.trim().replace(/\/+$/, "") !== getApiDomain()) {
        setApiDomain(server.trim());
      }
      await loginWithToken(token.trim());
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e?.message || "登录失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.wrap, { backgroundColor: themeColor.bg2 }]}>
      <View style={[styles.card, { backgroundColor: themeColor.bg1 }]}>
        <Text style={[styles.logo, { color: themeColor.primary }]}>ZXChat</Text>
        <Text style={[styles.sub, { color: themeColor.text3 }]}>输入登录 token 进入（当前服务器：{getApiDomain()}）</Text>
        <TextInput
          value={server}
          onChangeText={setServer}
          placeholder="服务器地址（如 http://192.168.1.10:3001）"
          placeholderTextColor={themeColor.text4}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={[styles.input, { borderColor: themeColor.line2, color: themeColor.text5, backgroundColor: themeColor.fill2 }]}
        />
        <TextInput
          value={token}
          onChangeText={setTok}
          placeholder="登录 token"
          placeholderTextColor={themeColor.text4}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          style={[styles.input, { borderColor: themeColor.line2, color: themeColor.text5, backgroundColor: themeColor.fill2 }]}
        />
        {error ? <Text style={{ color: themeColor.danger5, fontSize: 12, marginBottom: 8 }}>{error}</Text> : null}
        <Pressable
          onPress={submit}
          style={[styles.btn, { backgroundColor: themeColor.primary, opacity: loading ? 0.6 : 1 }]}
        >
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>登录</Text>}
        </Pressable>
        <Text style={[styles.tip, { color: themeColor.text4 }]}>
          本地联调：token 来自 im-server 的 echox.tokens 表（未过期且对应 status=1 的用户）{"\n"}
          示例 SQL：SELECT token FROM tokens WHERE expires_at &gt; NOW() LIMIT 1;
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  card: { width: "100%", maxWidth: 420, borderRadius: 16, padding: 24 },
  logo: { fontSize: 28, fontWeight: "700", textAlign: "center", marginBottom: 8 },
  sub: { fontSize: 13, textAlign: "center", marginBottom: 18 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 12 },
  btn: { borderRadius: 8, paddingVertical: 12, alignItems: "center", marginBottom: 14 },
  btnText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  tip: { fontSize: 11, lineHeight: 17 },
});
