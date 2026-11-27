import { useSyncExternalStore } from "react";
import { isUpdateAvailable, subscribeUpdateAvailable } from "./update";

/** Reactive "is an update available" hook; SSR-safe (false on server). */
export function useUpdateAvailable(): boolean {
  return useSyncExternalStore((cb) => subscribeUpdateAvailable(cb), () => isUpdateAvailable(), () => false);
}
