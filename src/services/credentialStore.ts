import { invoke } from "@tauri-apps/api/core";

const API_KEY_PREFIX = "api-key:";

export function saveApiKeyCredential(provider: string, value: string): Promise<void> {
  return invoke("save_credential", { name: `${API_KEY_PREFIX}${provider}`, value });
}

export function loadApiKeyCredential(provider: string): Promise<string | null> {
  return invoke<string | null>("load_credential", { name: `${API_KEY_PREFIX}${provider}` });
}
