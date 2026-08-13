import { invoke } from "@tauri-apps/api/core";

const API_KEY_PREFIX = "api-key:";
const VISION_API_KEY = "vision-api-key";
const WANX_API_KEY = "wanx-api-key";

export function saveApiKeyCredential(provider: string, value: string): Promise<void> {
  return invoke("save_credential", { name: `${API_KEY_PREFIX}${provider}`, value });
}

export function loadApiKeyCredential(provider: string): Promise<string | null> {
  return invoke<string | null>("load_credential", { name: `${API_KEY_PREFIX}${provider}` });
}

export function saveVisionApiKeyCredential(value: string): Promise<void> {
  return invoke("save_credential", { name: VISION_API_KEY, value });
}

export function loadVisionApiKeyCredential(): Promise<string | null> {
  return invoke<string | null>("load_credential", { name: VISION_API_KEY });
}

export function saveWanxApiKeyCredential(value: string): Promise<void> {
  return invoke("save_credential", { name: WANX_API_KEY, value });
}

export function loadWanxApiKeyCredential(): Promise<string | null> {
  return invoke<string | null>("load_credential", { name: WANX_API_KEY });
}
