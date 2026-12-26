// Settings that this browser remembers (panel sizes, the last project, the chosen microphone).
// Everything about a video itself belongs in its project file.

export function loadSetting<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(`bv.${key}`);
    return saved === null ? fallback : (JSON.parse(saved) as T);
  } catch {
    return fallback; // storage is blocked, or the saved value is damaged
  }
}

export function saveSetting(key: string, value: unknown) {
  try {
    localStorage.setItem(`bv.${key}`, JSON.stringify(value));
  } catch {
    // storage is blocked: the setting lasts until the page is reloaded
  }
}
