export function storeLink(storeId: string, origin = window.location.origin) {
  return new URL('/stores/' + encodeURIComponent(storeId), origin).href;
}

export async function copyStoreLink(storeId: string, origin = window.location.origin, clipboard = navigator.clipboard) {
  if (!storeId || !clipboard) return false;
  try {
    await clipboard.writeText(storeLink(storeId, origin));
    return true;
  } catch {
    return false;
  }
}
