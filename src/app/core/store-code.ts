const storeCode = (id: string) => 'poketabla:code:' + id;

export function savedStoreCode(id: string) {
  try { return localStorage.getItem(storeCode(id)); }
  catch { return null; }
}

export function saveStoreCode(id: string, code: string) {
  try { localStorage.setItem(storeCode(id), code); }
  catch { /* Persistent storage is optional. */ }
}

export function clearStoreCode(id: string) {
  try { localStorage.removeItem(storeCode(id)); }
  catch { /* Persistent storage is optional. */ }
}
