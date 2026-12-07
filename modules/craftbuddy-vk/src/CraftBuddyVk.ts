import { NativeModule, requireNativeModule } from "expo";

/** Данные, которые VK ID SDK возвращает для обмена кода на бэкенде. */
export type NativeVkCode = {
  code: string;
  codeVerifier: string;
  deviceId: string;
  state: string;
};

declare class CraftBuddyVkModule extends NativeModule {
  startAuth(): Promise<NativeVkCode>;
}

export default requireNativeModule<CraftBuddyVkModule>("CraftBuddyVk");
