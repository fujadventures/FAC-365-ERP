'use client';

import { useState, useEffect } from 'react';
import { generateQRDataURL, getAssetQRUrl } from '@/lib/qr';

interface Props {
  assetId: string;
  size?: number;
  style?: React.CSSProperties;
}

export default function QRCodeImage({ assetId, size = 80, style }: Props) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    generateQRDataURL(getAssetQRUrl(assetId), size).then(setSrc);
  }, [assetId, size]);
  return src
    ? <img src={src} alt="QR" style={{ width: size, height: size, ...style }} />
    : <span aria-hidden style={{ display: 'inline-block', width: size, height: size, ...style }} />;
}
