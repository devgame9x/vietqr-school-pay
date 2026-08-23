function buildQrDownloadUrl(url: string, filename: string): string {
  const params = new URLSearchParams({
    url,
    filename,
  });

  return `/api/qr-image?${params.toString()}`;
}

function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;

  return /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(navigator.userAgent);
}

export async function downloadImage(url: string, filename: string): Promise<void> {
  const downloadUrl = buildQrDownloadUrl(url, filename);

  if (isMobileBrowser()) {
    const openedWindow = window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    if (!openedWindow) {
      window.location.href = downloadUrl;
    }
    return;
  }

  const response = await fetch(downloadUrl);
  if (!response.ok) {
    const message = await response.text().catch(() => 'Không thể tải ảnh QR.');
    throw new Error(message || 'Không thể tải ảnh QR.');
  }

  const blobUrl = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(blobUrl);
}
