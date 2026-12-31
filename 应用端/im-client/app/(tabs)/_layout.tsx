// ZXChat IM Kit 改造：底部 Tab（消息 / 联系人 / 发现 / 我的），页面自带 TopBar，隐藏默认 Header
import { Tabs } from "expo-router";
import { Text } from "react-native";
import ContactsIcon from "@/icons/tabs/contacts.svg";
import ContactsActiveIcon from "@/icons/tabs/contacts-active.svg";
import DiscoverActiveIcon from "@/icons/tabs/discover.svg";
import DiscoverIcon from "@/icons/tabs/discover-active.svg";
import MeActiveIcon from "@/icons/tabs/me-active.svg";
import MeIcon from "@/icons/tabs/me.svg";
import ChatIcon from "@/icons/tabs/chats.svg";
import ChatActiveIcon from "@/icons/tabs/chats-active.svg";
import "../../global.css";
import { useTheme } from "@/theme/useTheme";

const TabText = ({ children, color }: { children: string; color: string }) => (
  <Text style={{ fontSize: 11, color }}>{children}</Text>
);

export default function TabsLayout() {
  const { themeColor } = useTheme();
  return (
    <Tabs
      initialRouteName="index"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: themeColor.primary,
        tabBarInactiveTintColor: themeColor.text4,
        tabBarStyle: { backgroundColor: themeColor.bg1, borderTopColor: themeColor.line2 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          tabBarLabel: ({ color }) => <TabText color={color}>消息</TabText>,
          tabBarIcon: ({ focused }) => (focused ? <ChatActiveIcon /> : <ChatIcon />),
        }}
      />
      <Tabs.Screen
        name="contacts"
        options={{
          tabBarLabel: ({ color }) => <TabText color={color}>联系人</TabText>,
          tabBarIcon: ({ focused }) => (focused ? <ContactsActiveIcon /> : <ContactsIcon />),
        }}
      />
      <Tabs.Screen
        name="discover"
        options={{
          tabBarLabel: ({ color }) => <TabText color={color}>发现</TabText>,
          tabBarIcon: ({ focused }) => (focused ? <DiscoverActiveIcon /> : <DiscoverIcon />),
        }}
      />
      <Tabs.Screen
        name="me"
        options={{
          tabBarLabel: ({ color }) => <TabText color={color}>我的</TabText>,
          tabBarIcon: ({ focused }) => (focused ? <MeActiveIcon /> : <MeIcon width={26} height={26} />),
        }}
      />
    </Tabs>
  );
}
