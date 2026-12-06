import { get, post } from "./client";

/** Web Push: підписка цього браузера на сповіщення (потрібен HTTPS або localhost). */
export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function keyBytes(b64: string): Uint8Array {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function enablePush(): Promise<void> {
  if (!pushSupported()) throw new Error("Цей браузер не підтримує сповіщення. На iPhone спершу додай застосунок на головний екран.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Сповіщення заборонено в налаштуваннях браузера");
  const { public_key } = await get<{ public_key: string | null }>("/push/key");
  if (!public_key) throw new Error("Сервер ще не готовий надсилати сповіщення");
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
  await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(public_key) as BufferSource });
  await post("/push/subscribe", sub.toJSON());
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await post("/push/unsubscribe", sub.toJSON()).catch(() => undefined);
  await sub.unsubscribe();
}
