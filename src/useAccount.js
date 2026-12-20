import { useState, useEffect, useRef } from "react";
import {
  configuration,
  createLogin,
  authenticate,
  defaults,
} from "./accountAuth.js";

const config = configuration();
function callbackUrl() {
  const url = new URL(location.href);
  if (!url.searchParams.has("code") && !url.searchParams.has("error"))
    return null;
  history.replaceState(null, "", url.pathname);
  return config && url.href.split("?")[0] === config.callback
    ? url.href
    : "invalid";
}
let callback = callbackUrl();

export function useAccount() {
  const [user, setUser] = useState(null),
    [notice, setNotice] = useState(""),
    [revision, reset] = useState(0),
    [connected, setConnected] = useState(
      navigator.onLine !== false && location.protocol !== "file:",
    ),
    [loading, setLoading] = useState(Boolean(callback));
  const generation = useRef(0);
  const [deleting, setDeleting] = useState("");
  function clear(message = "") {
    generation.current++;
    setDeleting("");
    setUser(null);
    reset((n) => n + 1);
    setNotice(message);
  }
  useEffect(() => {
    const update = () =>
      setConnected(navigator.onLine !== false && location.protocol !== "file:");
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    if (callback) {
      const url = callback;
      callback = null;
      (async () => {
        try {
          if (!config || url === "invalid") throw Error();
          const login = await createLogin(config);
          const active = await authenticate(login, config, url, fetch, () =>
            clear("Session expired. Please sign in again."),
          );
          setUser(active);
          reset((n) => n + 1);
        } catch {
          clear("Unable to verify sign-in. Guest mode is available.");
        } finally {
          setLoading(false);
        }
      })();
    }
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  useEffect(() => {
    if (!user) return;
    function expire() {
      user.close();
      clear("Session expired. Please sign in again.");
    }
    function check(e) {
      if (e.persisted || Date.now() >= user.expires) expire();
    }
    const timer = setTimeout(expire, Math.max(0, user.expires - Date.now()));
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [user]);
  async function login() {
    if (!config || !connected) return "Account service unavailable.";
    const manager = await createLogin(config);
    await manager.signinRedirect({
      prompt: "login",
      nonce: crypto.randomUUID(),
    });
    return "Opening sign-in…";
  }
  function leave(hosted) {
    if (hosted && connected)
      void user
        .logout()
        .catch(() =>
          setNotice("Local session cleared. Hosted logout unconfirmed."),
        );
    else user?.close();
    clear(
      hosted
        ? "Local session cleared. Hosted logout requires connectivity."
        : "Local session cleared.",
    );
  }
  function updateConsent(consent) {
    setUser((old) => (old ? { ...old, consent } : null));
  }
  async function erase() {
    if (!user || deleting === "pending") return;
    const epoch = generation.current;
    setDeleting("pending");
    reset((n) => n + 1);
    try {
      const result = await user.api("/account/data", "DELETE");
      if (result?.deleted !== true) throw Error();
      if (epoch !== generation.current) return;
      updateConsent({ ...defaults });
      setNotice(
        "Application data deletion confirmed. Your sign-in remains active.",
      );
      setDeleting("");
    } catch {
      if (epoch === generation.current) setDeleting("failed");
    }
  }
  return {
    user,
    loading,
    revision,
    deleting,
    configured: !!config,
    connected,
    notice,
    login,
    leave,
    erase,
    updateConsent,
    reset: () => reset((n) => n + 1),
  };
}
