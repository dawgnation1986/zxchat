// ZXChat IM Kit 改造：Socket.IO `/im` 命名空间连接 + 全局事件分发（重连/心跳/去重/排序）
import { createContext, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { useRecoilValue, useSetRecoilState } from "recoil";
import { useUser } from "app/store/user";
import { conversationsState, messagesState } from "app/store/imStore";
import {
  apiConversations,
  connectSocket,
  disconnectSocket,
  onIm,
  getSocket,
  mergeMessage,
  type ImConversation,
  type ImMessage,
} from "@/utils/im";
import eventBus from "@/utils/eventBus";

export const PusherContext = createContext(
  {} as {
    onlineUsers: { [key: string]: string };
    socket: Socket | undefined;
    connected: boolean;
  },
);

export const PusherProvider = ({ children }: { children: React.ReactNode }) => {
  const { userStore } = useUser();
  const uid = userStore.userInfo?._id;
  const [onlineUsers] = useState({});
  const [socket, setSocket] = useState<Socket>();
  const [connected, setConnected] = useState(false);
  const setConversations = useSetRecoilState(conversationsState);
  const setMessages = useSetRecoilState(messagesState);
  const uidRef = useRef<string | undefined>(uid);
  uidRef.current = uid;
  const refreshTimer = useRef<any>(null);

  useEffect(() => {
    if (!uid) {
      disconnectSocket();
      setSocket(undefined);
      setConnected(false);
      return;
    }

    const s = connectSocket();
    setSocket(s);

    const refreshConversations = () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => {
        apiConversations()
          .then((res) => setConversations(res.list || []))
          .catch(() => undefined);
      }, 250);
    };

    const offs: Array<() => void> = [];
    offs.push(
      onIm("im:ready", () => {
        setConnected(true);
        eventBus.emit("im:connected");
        refreshConversations();
      }),
    );
    s.on("connect", () => {
      setConnected(true);
      eventBus.emit("im:connected");
    });
    s.on("disconnect", () => {
      setConnected(false);
    });

    offs.push(
      onIm("im:message", (msg: ImMessage) => {
        if (!msg || !msg.conversation_id) return;
        setMessages((prev) => {
          const list = prev[msg.conversation_id] || [];
          return { ...prev, [msg.conversation_id]: mergeMessage(list, msg) };
        });
        eventBus.emit("im:message", msg);
        // 只刷新会话摘要（不整表替换消息）
        refreshConversations();
      }),
    );

    offs.push(
      onIm("im:conversation", (data: any) => {
        if (!data) return;
        setConversations((prev) =>
          prev.map((c) => {
            if (c.conversation_id !== data.conversation_id) return c;
            const fromMe = String(data.last_message?.from_id) === String(uidRef.current);
            return {
              ...c,
              last_time: data.last_message?.time || c.last_time,
              last_message: data.last_message
                ? { ...c.last_message, ...data.last_message }
                : c.last_message,
              unread: fromMe ? c.unread : (c.unread || 0) + 1,
            };
          }),
        );
        refreshConversations();
      }),
    );

    offs.push(
      onIm("im:recalled", (data: any) => {
        if (!data || !data.conversation_id) return;
        setMessages((prev) => {
          const list = prev[data.conversation_id];
          if (!list) return prev;
          return {
            ...prev,
            [data.conversation_id]: list.map((m) =>
              m.msg_id === data.msg_id ? { ...m, recalled_at: new Date().toISOString() } : m,
            ),
          };
        });
        eventBus.emit("im:recalled", data);
        refreshConversations();
      }),
    );

    offs.push(
      onIm("im:message_update", (data: any) => {
        if (!data || !data.conversation_id || !data.msg_id) return;
        setMessages((prev) => {
          const list = prev[data.conversation_id];
          if (!list) return prev;
          return {
            ...prev,
            [data.conversation_id]: list.map((m) =>
              m.msg_id === data.msg_id ? { ...m, extra: { ...(m.extra || {}), ...(data.extra || {}) } } : m,
            ),
          };
        });
        eventBus.emit("im:message_update", data);
      }),
    );

    offs.push(
      onIm("im:read", (data: any) => {
        eventBus.emit("im:read", data);
      }),
    );
    offs.push(
      onIm("im:group_update", (data: any) => {
        eventBus.emit("im:group_update", data);
        refreshConversations();
      }),
    );
    offs.push(
      onIm("im:transfer", (data: any) => {
        if (data && data.msg_id) {
          // 转账卡片状态同步（pending → accepted/refunded/expired）
          setMessages((prev) => {
            const out: Record<string, ImMessage[]> = {};
            let changed = false;
            for (const [conv, list] of Object.entries(prev)) {
              const next = list.map((m) => {
                if (m.msg_id === data.msg_id) {
                  changed = true;
                  return {
                    ...m,
                    extra: {
                      ...(m.extra || {}),
                      status: data.status,
                      amount: data.amount,
                      transfer_id: data.id,
                    },
                  };
                }
                return m;
              });
              out[conv] = next;
            }
            return changed ? out : prev;
          });
        }
        eventBus.emit("im:transfer", data);
        refreshConversations();
      }),
    );
    offs.push(
      onIm("im:moment", (data: any) => {
        eventBus.emit("im:moment", data);
      }),
    );
    offs.push(
      onIm("im:error", (data: any) => {
        if (data && data.error === "unauthorized") {
          setConnected(false);
          eventBus.emit("im:unauthorized");
        }
      }),
    );

    return () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      for (const off of offs) {
        try {
          off();
        } catch {
          /* ignore */
        }
      }
      disconnectSocket();
      setConnected(false);
    };
  }, [uid, setConversations, setMessages]);

  return (
    <PusherContext.Provider value={{ socket, onlineUsers, connected }}>
      {children}
    </PusherContext.Provider>
  );
};

export { getSocket };
