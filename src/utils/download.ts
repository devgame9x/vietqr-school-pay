export async function downloadImage(url: string, filename: string): Promise<void> {
  const response = await fetch(`/api/qr-image?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(filename)}`);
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
