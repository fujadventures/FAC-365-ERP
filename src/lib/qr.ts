import QRCode from 'qrcode';

export const QR_BASE_URL = 'https://erp.fujairah.gov.ae/assets/view';

export function getAssetQRUrl(assetId: string): string {
  return `${QR_BASE_URL}/${assetId}`;
}

export async function generateQRDataURL(text: string, size = 200): Promise<string> {
  return QRCode.toDataURL(text, {
    width: size,
    margin: 1,
    color: { dark: '#221c0c', light: '#ffffff' },
  });
}
