import { invoke } from "@tauri-apps/api/core";

const API_KEY_PREFIX = "api-key:";
const VISION_API_KEY = "vision-api-key";
const WANX_API_KEY = "wanx-api-key";
// This token is deliberately separate from model API keys.  It is only ever
// attached to requests for GitHub's own hosts by remoteRepository.ts.
const PLUGIN_REMOTE_GITHUB_TOKEN = "plugin-remote:github-token";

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

/**
 * Stores a read-only GitHub token in the operating-system credential vault.
 * Passing an empty value clears the token instead of persisting an empty secret.
 */
export function savePluginRemoteGitHubToken(value: string): Promise<void> {
  return invoke("save_credential", { name: PLUGIN_REMOTE_GITHUB_TOKEN, value: value.trim() });
}

export function loadPluginRemoteGitHubToken(): Promise<string | null> {
  return invoke<string | null>("load_credential", { name: PLUGIN_REMOTE_GITHUB_TOKEN });
}
