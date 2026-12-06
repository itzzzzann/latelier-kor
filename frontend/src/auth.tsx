import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { get, post, refreshSession, setAccessToken } from "./api/client";
import type { Me } from "./api/types";

interface AuthState {
  me: Me | null;
  ready: boolean;
  signIn: (token: string) => Promise<Me>;
  signOut: () => Promise<void>;
  reload: () => Promise<Me | null>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);

  const reload = useCallback(async () => {
    try {
      const m = await get<Me>("/me");
      setMe(m);
      return m;
    } catch {
      setMe(null);
      return null;
    }
  }, []);

  useEffect(() => {
    refreshSession()
      .then((ok) => (ok ? reload() : null))
      .finally(() => setReady(true));
  }, [reload]);

  const signIn = useCallback(
    async (token: string) => {
      setAccessToken(token);
      const m = await get<Me>("/me");
      setMe(m);
      return m;
    },
    [],
  );

  const signOut = useCallback(async () => {
    await post("/auth/logout").catch(() => undefined);
    setAccessToken(null);
    setMe(null);
  }, []);

  return <Ctx.Provider value={{ me, ready, signIn, signOut, reload }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const c = useContext(Ctx);
  if (!c) throw new Error("AuthProvider missing");
  return c;
}
