export async function storeQrPng(link: string) {
  const { default: qr } = await import('qrcode');
  return qr.toDataURL(link, { width: 512, margin: 4 });
}
