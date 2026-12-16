import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeCardProps {
  value: string;
  label: string;
  size?: number;
}

export function QrCodeCard({ value, label, size = 160 }: QrCodeCardProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#140b24',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white text-xs text-slate-500"
      >
        Generating QR…
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-white p-2.5 shadow-sm">
      <img
        src={dataUrl}
        alt={label}
        width={size}
        height={size}
        className="block rounded-md"
      />
      <span className="max-w-[160px] truncate text-[11px] font-semibold text-slate-700">
        {label}
      </span>
    </div>
  );
}
