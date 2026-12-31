// ZXChat IM Kit 客户端 SDK（改造：把 wechat-clone-v2 的 mock 接口层对接到 Node IM 服务 `/api/im` + Socket.IO `/im`）
// 约定：REST 返回 `{ ok:true, ...data }`；失败抛 ImError（message 为服务端中文提示）
import AsyncStorage from "@react-native-async-storage/async-storage";
import io, { Socket } from "socket.io-client";
import config from "@/config/index";

const DEFAULT_API_DOMAIN: string = (config as any).apiDomain || "http://127.0.0.1:3001";
const API_DOMAIN_KEY = "zxchat_api_domain";
let runtimeApiDomain = "";

/** 运行时可改的服务器地址（登录页可填；留空用构建期 EXPO_PUBLIC_API_DOMAIN） */
export function getApiDomain(): string {
  return (runtimeApiDomain || DEFAULT_API_DOMAIN).replace(/\/+$/, "");
}
export function setApiDomain(v: string): void {
  runtimeApiDomain = String(v || "").trim().replace(/\/+$/, "");
  if (runtimeApiDomain) AsyncStorage.setItem(API_DOMAIN_KEY, runtimeApiDomain).catch(() => undefined);
  else AsyncStorage.removeItem(API_DOMAIN_KEY).catch(() => undefined);
}
export async function loadApiDomain(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(API_DOMAIN_KEY);
    if (saved) runtimeApiDomain = saved;
  } catch {
    /* ignore */
  }
  return getApiDomain();
}
const TOKEN_KEY = "zxchat_token";
const USER_KEY = "zxchat_user";

export class ImError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = "ImError";
    this.status = status;
  }
}

let token = "";
let socket: Socket | null = null;

export function getToken(): string {
  return token;
}

export async function loadToken(): Promise<string> {
  if (token) return token;
  const saved = await AsyncStorage.getItem(TOKEN_KEY);
  token = saved || "";
  return token;
}

export function setToken(next: string): void {
  token = String(next || "").trim();
  if (token) AsyncStorage.setItem(TOKEN_KEY, token).catch(() => undefined);
  else AsyncStorage.removeItem(TOKEN_KEY).catch(() => undefined);
}

export async function saveUser(user: any): Promise<void> {
  if (user) AsyncStorage.setItem(USER_KEY, JSON.stringify(user)).catch(() => undefined);
  else AsyncStorage.removeItem(USER_KEY).catch(() => undefined);
}

export async function loadUser(): Promise<any> {
  try {
    const raw = await AsyncStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function absUrl(path?: string | null): string {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  return `${getApiDomain()}/uploads/${String(path).replace(/^\/+/, "")}`;
}

/* ------------------------------------------------------------ REST */

export async function imFetch<T = any>(path: string, options: { method?: string; body?: any; form?: FormData } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: any;
  if (options.form) {
    body = options.form;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  let res: any;
  try {
    res = await fetch(getApiDomain() + path, { method: options.method || "GET", headers, body });
  } catch (e: any) {
    throw new ImError("网络异常，请检查网络或服务地址", 0);
  }
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok || !json || json.ok !== true) {
    throw new ImError((json && json.error) || `请求失败（${res.status}）`, res.status);
  }
  return json as T;
}

/* ------------------------------------------------------------ 类型 */

export type ImUser = { id: number; username: string; nickname: string; avatar: string };

export type ImMessage = {
  msg_id: number;
  seq: number;
  client_msg_id?: string | null;
  scope: "dm" | "group" | "public" | "assistant";
  conversation_id: string;
  group_id?: number;
  from_id: number;
  to_id?: number;
  content: string;
  images: string[];
  voice: any;
  type: string;
  extra?: any;
  file_id?: number;
  recalled_at?: string | null;
  created_at: string;
  sender?: ImUser | null;
  sender_group_nickname?: string;
  sender_role?: number;
  pending?: boolean;
  failed?: boolean;
};

export type ImConversation = {
  conversation_id: string;
  scene: "dm" | "group" | "assistant" | "public";
  target_id: number;
  name: string;
  avatar: string;
  unread: number;
  pinned?: number;
  muted?: number;
  unread_mark?: number;
  pinned_default?: number;
  my_role?: number;
  last_time: string;
  last_message?: { msg_id?: number; type: string; content: string; from_id: number; time: string } | null;
};

export type ImFile = {
  id: number;
  uploader_id: number;
  scene: string;
  group_id?: number;
  name: string;
  ext: string;
  size: number;
  mime: string;
  url: string;
  expires_at: string | null;
  expired: boolean;
  expired_at: string | null;
  created_at: string;
};

export type ImTransfer = {
  id: number;
  from_id: number;
  to_id: number;
  amount: number;
  note: string;
  status: "pending" | "accepted" | "refunded" | "expired";
  msg_id: number;
  expires_at: string;
  accepted_at?: string | null;
  refunded_at?: string | null;
  created_at: string;
  direction?: "in" | "out";
  from?: ImUser | null;
  to?: ImUser | null;
};

export type ImMoment = {
  id: number;
  user_id: number;
  user: ImUser | null;
  content: string;
  images: string[];
  location: string;
  visibility: "public" | "friends" | "private";
  created_at: string;
  likes: { user_id: number; user: ImUser | null }[];
  liked: boolean;
  comments: {
    id: number;
    user_id: number;
    user: ImUser | null;
    reply_to: number;
    reply_to_user: ImUser | null;
    content: string;
    created_at: string;
  }[];
};

/* ------------------------------------------------------------ 消息工具（去重/排序） */

export function sortMessages(list: ImMessage[]): ImMessage[] {
  return [...list].sort((a, b) => (a.seq || a.msg_id || 0) - (b.seq || b.msg_id || 0));
}

/** 合并新消息：按 msg_id 去重；本地乐观消息（client_msg_id）被服务端回包替换 */
export function mergeMessage(list: ImMessage[], incoming: ImMessage): ImMessage[] {
  const out = [...list];
  let idx = out.findIndex((m) => m.msg_id && incoming.msg_id && m.msg_id === incoming.msg_id);
  if (idx < 0 && incoming.client_msg_id) {
    idx = out.findIndex((m) => m.client_msg_id && m.client_msg_id === incoming.client_msg_id);
  }
  if (idx >= 0) out[idx] = { ...out[idx], ...incoming, pending: false, failed: false };
  else out.push(incoming);
  return sortMessages(out);
}

/* ------------------------------------------------------------ Socket */

const EVENT_NAMES = [
  "im:ready",
  "im:error",
  "im:message",
  "im:conversation",
  "im:read",
  "im:recalled",
  "im:group_update",
  "im:transfer",
  "im:message_update",
  "im:moment",
  "im:call",
];

export function getSocket(): Socket | null {
  return socket;
}

export function isSocketConnected(): boolean {
  return !!socket && socket.connected;
}

export function connectSocket(): Socket {
  disconnectSocket();
  socket = io(`${getApiDomain()}/im`, {
    auth: { token },
    query: { token },
    transports: ["websocket"],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 8000,
    timeout: 8000,
    autoConnect: true,
  });
  // 心跳：每 25s 发一次 im:ping（服务端 ACK 返回 pong）
  const pingTimer = setInterval(() => {
    if (socket && socket.connected) socket.emit("im:ping", {});
  }, 25000);
  socket.on("disconnect", () => undefined);
  (socket as any).__pingTimer = pingTimer;
  return socket;
}

export function disconnectSocket(): void {
  if (socket) {
    try {
      const t = (socket as any).__pingTimer;
      if (t) clearInterval(t);
      socket.removeAllListeners();
      socket.disconnect();
    } catch {
      /* ignore */
    }
    socket = null;
  }
}

export function onIm(event: string, handler: (data: any) => void): () => void {
  if (!socket) return () => undefined;
  socket.on(event, handler);
  return () => {
    try {
      socket?.off(event, handler);
    } catch {
      /* ignore */
    }
  };
}

export function emitAck<T = any>(event: string, payload: any, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!socket || !socket.connected) {
      reject(new ImError("连接已断开，请稍后重试", 0));
      return;
    }
    (socket as any).timeout(timeoutMs).emit(event, payload, (err: any, res: any) => {
      if (err) {
        reject(new ImError("请求超时，请检查网络", 0));
        return;
      }
      if (!res || res.ok === false) {
        reject(new ImError((res && res.error) || "操作失败", 400));
        return;
      }
      resolve(res as T);
    });
  });
}

/* ------------------------------------------------------------ API：账号 / 配置 */

/** 账号密码登录（公开接口）→ 返回 token 与用户信息 */
export const apiLogin = (username: string, password: string) =>
  imFetch<{ token: string; user: ImUser }>("/api/im/auth/login", { method: "POST", body: { username, password } });

/** 注册并自动登录（公开接口） */
export const apiRegister = (username: string, password: string, nickname?: string) =>
  imFetch<{ token: string; user: ImUser }>("/api/im/auth/register", { method: "POST", body: { username, password, nickname } });

export const apiConfig = () => imFetch<{ config: Record<string, any> }>("/api/im/config");
export const apiMe = () => imFetch<{ user: ImUser & { balance: number; coin: number; pay_password_set: boolean } }>("/api/im/me");
export const apiFriends = () => imFetch<{ list: ImUser[] }>("/api/im/friends");
export const apiSearchUsers = (q: string) =>
  imFetch<{ list: (ImUser & { is_friend: boolean; followed: boolean })[] }>(`/api/im/users/search?q=${encodeURIComponent(q)}`);

/* ------------------------------------------------------------ API：会话 / 消息 */

export const apiConversations = () => imFetch<{ list: ImConversation[] }>("/api/im/conversations");
export const apiSetPrefs = (body: { conversation_id?: string; scene?: string; target_id?: number; pinned?: number; muted?: number; hidden?: number; unread_mark?: number }) =>
  imFetch<{ pref: any }>("/api/im/conversations/prefs", { method: "POST", body });
export const apiMessages = (conversationId: string, afterSeq = 0, limit = 50) =>
  imFetch<{ list: ImMessage[]; max_seq: number; has_more: boolean }>(
    `/api/im/conversations/${encodeURIComponent(conversationId)}/messages?after_seq=${afterSeq}&limit=${limit}`,
  );
export const apiRead = (conversationId: string) =>
  imFetch(`/api/im/conversations/${encodeURIComponent(conversationId)}/read`, { method: "POST", body: {} });
export const apiSendMessage = (body: {
  scope: "dm" | "group" | "public" | "assistant";
  to_id?: number;
  group_id?: number;
  content?: string;
  images?: string[];
  voice?: any;
  client_msg_id?: string;
}) => imFetch<{ msg_id: number; seq: number; conversation_id: string; message: ImMessage }>("/api/im/messages", { method: "POST", body });
export const apiRecall = (msgId: number, conversationId: string) =>
  imFetch(`/api/im/messages/${msgId}/recall`, { method: "POST", body: { conversation_id: conversationId } });

/* ------------------------------------------------------------ API：群 */

export type ImGroup = {
  id: number;
  name: string;
  avatar: string;
  description: string;
  notice: string;
  owner_id: number;
  join_mode: number;
  invite_code: string;
  muted_all: number;
  member_count: number;
  max_members: number;
  file_quota_mb: number;
  my_role: number;
  my_status: number;
  my_nickname: string;
  muted: boolean;
  muted_until_text: string;
  created_at: string;
};

export const apiGroups = () => imFetch<{ list: (ImGroup & { last_message: string; last_time: string; unread: number })[] }>("/api/im/groups");
export const apiCreateGroup = (body: { name: string; description?: string; join_mode?: number; member_ids?: number[] }) =>
  imFetch<{ group: ImGroup }>("/api/im/groups", { method: "POST", body });
export const apiGroupDetail = (id: number) =>
  imFetch<{ group: ImGroup; members: any[]; pending: any[] }>(`/api/im/groups/${id}`);
export const apiGroupMembers = (id: number) => imFetch<{ members: any[]; pending: any[] }>(`/api/im/groups/${id}/members`);
export const apiGroupUpdate = (id: number, body: { name?: string; description?: string; notice?: string; join_mode?: number }) =>
  imFetch<{ group: ImGroup }>(`/api/im/groups/${id}`, { method: "POST", body });
export const apiGroupAddMembers = (id: number, memberIds: number[]) =>
  imFetch<{ added: number; pending: number; group: ImGroup }>(`/api/im/groups/${id}/members`, { method: "POST", body: { member_ids: memberIds } });
export const apiGroupRole = (id: number, userId: number, role: number) =>
  imFetch(`/api/im/groups/${id}/role`, { method: "POST", body: { user_id: userId, role } });
export const apiGroupMute = (id: number, userId: number, minutes: number) =>
  imFetch(`/api/im/groups/${id}/mute`, { method: "POST", body: { user_id: userId, minutes } });
export const apiGroupMuteAll = (id: number, mutedAll: boolean) =>
  imFetch(`/api/im/groups/${id}/mute-all`, { method: "POST", body: { muted_all: mutedAll ? 1 : 0 } });
export const apiGroupKick = (id: number, userId: number) =>
  imFetch(`/api/im/groups/${id}/kick`, { method: "POST", body: { user_id: userId } });
export const apiGroupNickname = (id: number, userId: number, nickname: string) =>
  imFetch(`/api/im/groups/${id}/nickname`, { method: "POST", body: { user_id: userId, nickname } });
export const apiGroupApprove = (id: number, userId: number, action: "approve" | "reject") =>
  imFetch(`/api/im/groups/${id}/approve`, { method: "POST", body: { user_id: userId, action } });
export const apiGroupLeave = (id: number) => imFetch(`/api/im/groups/${id}/leave`, { method: "POST", body: {} });
export const apiGroupDissolve = (id: number) => imFetch(`/api/im/groups/${id}/dissolve`, { method: "POST", body: {} });
export const apiGroupJoin = (id: number, code = "") => imFetch(`/api/im/groups/${id}/join`, { method: "POST", body: { code } });
export const apiGroupPreview = (params: { id?: number; code?: string }) =>
  imFetch(`/api/im/groups/preview?id=${params.id || ""}&code=${encodeURIComponent(params.code || "")}`);
export const apiGroupMessages = (id: number, afterSeq = 0) =>
  imFetch<{ list: ImMessage[]; group: ImGroup; mine: { role: number; nickname: string }; max_seq: number }>(`/api/im/groups/${id}/messages?after_seq=${afterSeq}`);
export const apiGroupUpload = (id: number, file: { uri: string; name?: string; type?: string }) => {
  const fd = new FormData();
  fd.append("file", { uri: file.uri, name: file.name || "file", type: file.type || "application/octet-stream" } as any);
  return imFetch<{ file: ImFile; message: ImMessage }>(`/api/im/groups/${id}/files`, { method: "POST", form: fd });
};

/* ------------------------------------------------------------ API：文件 */

export function uploadFile(scene: "assistant" | "group" | "dm" | "moment", file: { uri: string; name?: string; type?: string }, extra?: { group_id?: number; to_id?: number }) {
  const fd = new FormData();
  fd.append("scene", scene);
  if (extra?.group_id) fd.append("group_id", String(extra.group_id));
  if (extra?.to_id) fd.append("to_id", String(extra.to_id));
  fd.append("file", { uri: file.uri, name: file.name || "file", type: file.type || "application/octet-stream" } as any);
  return imFetch<{ file: ImFile; message?: ImMessage }>("/api/im/files", { method: "POST", form: fd });
}
export const apiAssistantFiles = () => imFetch<{ list: ImFile[] }>("/api/im/files/assistant");
export const apiFileMeta = (id: number) => imFetch<{ file: ImFile }>(`/api/im/files/${id}?meta=1`);
export const apiFileExpirePolicy = () => imFetch<any>("/api/im/files/expire");
export function fileDownloadUrl(id: number): string {
  return `${getApiDomain()}/api/im/files/${id}?token=${encodeURIComponent(token)}`;
}

/* ------------------------------------------------------------ API：转账 */

export const apiTransfers = (scope: "all" | "in" | "out" = "all") => imFetch<{ list: ImTransfer[] }>(`/api/im/transfers?scope=${scope}`);
export const apiCreateTransfer = (body: { to_id: number; amount: number | string; note?: string }) =>
  imFetch<{ transfer: ImTransfer; message: ImMessage }>("/api/im/transfers", { method: "POST", body });
export const apiAcceptTransfer = (id: number) => imFetch<{ transfer: ImTransfer }>(`/api/im/transfers/${id}/accept`, { method: "POST", body: {} });
export const apiRefundTransfer = (id: number) => imFetch<{ transfer: ImTransfer }>(`/api/im/transfers/${id}/refund`, { method: "POST", body: {} });

/* ------------------------------------------------------------ API：朋友圈 */

export const apiMoments = (scope: "friends" | "mine" = "friends", beforeId = 0, limit = 20) =>
  imFetch<{ list: ImMoment[]; has_more: boolean }>(`/api/im/moments?scope=${scope}&before_id=${beforeId}&limit=${limit}`);
export const apiCreateMoment = (body: { content: string; images?: string[]; location?: string; visibility?: "public" | "friends" | "private" }) =>
  imFetch<{ moment: ImMoment }>("/api/im/moments", { method: "POST", body });
export const apiDeleteMoment = (id: number) => imFetch(`/api/im/moments/${id}`, { method: "DELETE" });
export const apiLikeMoment = (id: number) => imFetch<{ liked: boolean; likes_count: number }>(`/api/im/moments/${id}/like`, { method: "POST", body: {} });
export const apiCommentMoment = (id: number, content: string, replyTo = 0) =>
  imFetch<{ comment: any }>(`/api/im/moments/${id}/comments`, { method: "POST", body: { content, reply_to: replyTo } });

/* ------------------------------------------------------------ 展示工具 */

export function formatTime(input?: string | null): string {
  if (!input) return "";
  const d = new Date(String(input).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(input);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (sameDay) return hm;
  const md = `${d.getMonth() + 1}/${d.getDate()}`;
  return d.getFullYear() === now.getFullYear() ? `${md} ${hm}` : `${d.getFullYear()}/${md}`;
}

export function remainText(expiresAt?: string | null): string {
  if (!expiresAt) return "永久有效";
  const end = new Date(String(expiresAt).replace(" ", "T")).getTime();
  const diff = end - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return "已过期";
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  if (days > 0) return `剩余 ${days} 天 ${hours} 小时`;
  if (hours > 0) return `剩余 ${hours} 小时 ${mins} 分`;
  return `剩余 ${mins} 分钟`;
}

/** 从文件名 / 类型推断 MIME（ImagePickerAsset 在 expo-image-picker 14 没有 mimeType 字段） */
export function guessMime(name?: string | null, kind?: string): string {
  const ext = String(name || "").split(".").pop()?.toLowerCase() || "";
  const map: Record<string, string> = {
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", bmp: "image/bmp",
    mp4: "video/mp4", mov: "video/quicktime", mp3: "audio/mpeg", wav: "audio/wav", pdf: "application/pdf", txt: "text/plain",
  };
  if (map[ext]) return map[ext];
  if (kind === "video") return "video/mp4";
  if (kind === "image" || !kind) return "image/jpeg";
  return "application/octet-stream";
}

export function fileSizeText(size: number): string {
  if (!size) return "0 B";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}

export { EVENT_NAMES };
