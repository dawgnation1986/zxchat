import { atom, useRecoilState } from "recoil";
import { apiMe, loadToken, loadUser, saveUser, setToken } from "@/utils/im";

interface IUser {
  token?: string;
  refreshToken?: string;
  userInfo?: {
    bio?: string;
    gender?: "male" | "female";
    act?: string;
    wechatId?: string;
    mail?: string;
    psw?: string;
    _id: string;
    image?: string;
    nickname?: string;
    username?: string;
    avatar?: string;
    balance?: number;
    coin?: number;
    pay_password_set?: boolean;
    location?: {
      type: string;
      coordinates: number[];
    };
  };
}
export const userState = atom<IUser>({
  key: "userState",
  default: {
    token: "",
    userInfo: undefined,
  },
});

function toUserInfo(me: any) {
  return {
    _id: String(me.id),
    act: me.nickname || me.username || `用户${me.id}`,
    nickname: me.nickname || me.username || `用户${me.id}`,
    username: me.username || "",
    avatar: me.avatar || "",
    image: me.avatar || "",
    bio: "",
    balance: Number(me.balance || 0),
    coin: Number(me.coin || 0),
    pay_password_set: !!me.pay_password_set,
  };
}

export const useUser = () => {
  const [userStore, setUserStore] = useRecoilState(userState);

  /** 用 token 登录（校验通过后持久化到 AsyncStorage） */
  const loginWithToken = async (tk: string) => {
    const next = String(tk || "").trim();
    if (!next) throw new Error("请输入登录 token");
    setToken(next);
    try {
      const me = await apiMe();
      const userInfo = toUserInfo(me.user);
      setUserStore({ token: next, userInfo });
      await saveUser(userInfo);
      return userInfo;
    } catch (e) {
      setToken("");
      throw e;
    }
  };

  /** App 启动恢复登录态：读本地 token → 校验 → 刷新用户信息 */
  const restore = async () => {
    const tk = await loadToken();
    if (!tk) return null;
    try {
      const me = await apiMe();
      const userInfo = toUserInfo(me.user);
      setUserStore({ token: tk, userInfo });
      await saveUser(userInfo);
      return userInfo;
    } catch {
      // token 失效：清掉，让用户重新登录
      setToken("");
      setUserStore({ token: "", userInfo: undefined });
      await saveUser(null);
      return null;
    }
  };

  const refreshMe = async () => {
    try {
      const me = await apiMe();
      const userInfo = toUserInfo(me.user);
      setUserStore((prev) => ({ ...prev, userInfo }));
      await saveUser(userInfo);
      return userInfo;
    } catch {
      // 网络异常时保留本地缓存
      const cached = await loadUser();
      if (cached) setUserStore((prev) => ({ ...prev, userInfo: cached }));
      return null;
    }
  };

  const logout = async () => {
    setToken("");
    setUserStore({ token: "", userInfo: undefined });
    await saveUser(null);
  };

  return {
    setUserStore,
    userStore,
    loginWithToken,
    restore,
    refreshMe,
    logout,
  };
};
