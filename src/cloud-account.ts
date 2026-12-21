type Listener = () => void;
const listeners = new Set<Listener>();
export function notifyCloudAccountChanged() {
  for (const listener of listeners) listener();
}
export function subscribeCloudAccount(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
