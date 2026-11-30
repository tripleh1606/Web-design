export function readSession(key: string): string {
  try {
    return sessionStorage.getItem('flowchat:' + key) ?? '';
  } catch {
    return '';
  }
}

export function writeSession(key: string, value: string) {
  try {
    if (value) sessionStorage.setItem('flowchat:' + key, value);
    else sessionStorage.removeItem('flowchat:' + key);
  } catch {
    // The current tab still works if the browser blocks storage.
  }
}
