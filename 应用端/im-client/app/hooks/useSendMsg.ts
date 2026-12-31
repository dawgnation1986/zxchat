// ZXChat IM Kit 改造：发送消息（优先 Socket.IO `im:send` 带 ACK，失败回退 REST `/api/im/messages`）
import Toast from "@/component/base/Toast";
import { apiSendMessage, emitAck, getSocket, type ImMessage } from "@/utils/im";

export type SendPayload = {
  scope?: "dm" | "group" | "public" | "assistant";
  to_id?: number;
  group_id?: number;
  content?: string;
  images?: string[];
  voice?: any;
  extra?: any;
  client_msg_id?: string;
};

export type SendResult = {
  ok: boolean;
  message?: ImMessage;
  msg_id?: number;
  seq?: number;
  conversation_id?: string;
  error?: string;
};

const genClientMsgId = () =>
  `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const useSendMsg = () => {
  /** 发送一条消息：返回服务端落库后的消息体（含 msg_id/seq） */
  const send = async (payload: SendPayload): Promise<SendResult> => {
    const scope = payload.scope || (payload.group_id ? "group" : payload.to_id ? "dm" : "assistant");
    const body: any = {
      ...payload,
      scope,
      content: payload.content ?? "",
      client_msg_id: payload.client_msg_id || genClientMsgId(),
    };
    // 1) Socket.IO ACK（在线）
    if (getSocket()) {
      try {
        const res = await emitAck<any>("im:send", body);
        return {
          ok: true,
          message: res.message,
          msg_id: res.msg_id,
          seq: res.seq,
          conversation_id: res.conversation_id,
        };
      } catch (e: any) {
        // 业务校验失败（禁言/内容为空等）直接返回，不再走 REST 重复尝试
        const msg = String(e?.message || "");
        const isNetwork = e?.status === 0 || /超时|断开/.test(msg);
        if (!isNetwork) return { ok: false, error: msg || "发送失败" };
      }
    }
    // 2) REST 兜底
    try {
      const res = await apiSendMessage(body);
      return { ok: true, message: res.message, msg_id: res.msg_id, seq: res.seq, conversation_id: res.conversation_id };
    } catch (e: any) {
      return { ok: false, error: e?.message || "发送失败" };
    }
  };

  /** 兼容旧调用签名（wechat-clone-v2 页面遗留） */
  const sendMsgHandler = ({
    val,
    userId,
    doneHandler,
  }: {
    val: string;
    type?: string;
    userId: string;
    doneHandler?: (data: any) => void;
    convoId?: string;
  }) => {
    if (!val) return;
    const to = Number(userId);
    if (!to) {
      Toast.fail("缺少接收人");
      return;
    }
    send({ scope: "dm", to_id: to, content: val }).then((res) => {
      if (!res.ok) Toast.fail(res.error || "发送失败");
      doneHandler?.(res);
    });
  };

  return { send, sendMsgHandler };
};
export default useSendMsg;
