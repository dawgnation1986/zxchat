// ZXChat IM Kit 新增：IM 页面共用小组件（Echox token：主色 #2563EB / 背景 #F6F6F8 / 卡片白 / 圆角 6·8·12）
import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { absUrl } from "@/utils/im";

export function Avatar({ uri, name, size = 44 }: { uri?: string | null; name?: string | null; size?: number }) {
  const { themeColor } = useTheme();
  const src = uri ? absUrl(uri) : "";
  if (src) {
    return <Image source={{ uri: src }} style={{ width: size, height: size, borderRadius: size * 0.22, backgroundColor: themeColor.fill3 }} />;
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.22,
        backgroundColor: themeColor.brandLight || themeColor.bg3,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: themeColor.primary, fontSize: size * 0.42, fontWeight: "600" }}>
        {String(name || "?").trim().slice(0, 1) || "?"}
      </Text>
    </View>
  );
}

export function TopBar({
  title,
  right,
  onBack,
  subtitle,
}: {
  title: string;
  right?: React.ReactNode;
  onBack?: () => void;
  subtitle?: string;
}) {
  const { themeColor } = useTheme();
  return (
    <View style={[styles.topBar, { backgroundColor: themeColor.bg1, borderBottomColor: themeColor.line2 }]}>
      <View style={styles.topSide}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={12} style={styles.backBtn}>
            <Text style={{ color: themeColor.text5, fontSize: 18 }}>{"‹ 返回"}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ flex: 1, alignItems: "center" }}>
        <Text numberOfLines={1} style={{ color: themeColor.text5, fontSize: 17, fontWeight: "600" }}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={{ color: themeColor.text3, fontSize: 11, marginTop: 1 }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={[styles.topSide, { alignItems: "flex-end" }]}>{right}</View>
    </View>
  );
}

export function PillButton({
  label,
  onPress,
  kind = "primary",
  small,
  disabled,
}: {
  label: string;
  onPress: () => void;
  kind?: "primary" | "ghost" | "danger";
  small?: boolean;
  disabled?: boolean;
}) {
  const { themeColor } = useTheme();
  const bg = kind === "primary" ? themeColor.primary : kind === "danger" ? themeColor.danger5 : "transparent";
  const fg = kind === "ghost" ? themeColor.primary : "#FFFFFF";
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      style={{
        backgroundColor: bg,
        borderColor: kind === "ghost" ? themeColor.primary : bg,
        borderWidth: 1,
        borderRadius: 8,
        paddingHorizontal: small ? 10 : 14,
        paddingVertical: small ? 5 : 9,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text style={{ color: fg, fontSize: small ? 12 : 14, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function Empty({ text }: { text: string }) {
  const { themeColor } = useTheme();
  return (
    <View style={{ padding: 40, alignItems: "center" }}>
      <Text style={{ color: themeColor.text4, fontSize: 14 }}>{text}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 52,
  },
  topSide: { width: 84, justifyContent: "center" },
  backBtn: { paddingVertical: 6, paddingRight: 8 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 12 },
});
