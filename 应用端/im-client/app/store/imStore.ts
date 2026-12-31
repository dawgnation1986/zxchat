// ZXChat IM Kit 新增：客户端 IM 状态（会话列表 / 消息缓存 / 客户端配置）
import { atom } from "recoil";
import type { ImConversation, ImMessage } from "@/utils/im";

export const conversationsState = atom<ImConversation[]>({
  key: "im/conversations",
  default: [],
});

/** key = conversation_id（dm:min:max / group:id / public / assistant） */
export const messagesState = atom<Record<string, ImMessage[]>>({
  key: "im/messages",
  default: {},
});

export const imConfigState = atom<Record<string, any>>({
  key: "im/config",
  default: {},
});
