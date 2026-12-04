import { isNativeAndroid, RideSyncNative } from '@/src/services/sync/rideSyncBridge';

export type SavePosterResult = 'saved_gallery' | 'downloaded' | 'cancelled' | 'failed';
export type SharePosterResult = 'shared_native' | 'shared_web' | 'downloaded' | 'cancelled' | 'failed';

function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  const header = commaIdx >= 0 ? dataUrl.slice(0, commaIdx) : '';
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function triggerBlobDownload(blob: Blob, fileName: string): boolean {
  try {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => {
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    }, 1500);
    return true;
  } catch {
    return false;
  }
}

export async function savePosterImage(
  dataUrl: string,
  fileName: string
): Promise<SavePosterResult> {
  if (isNativeAndroid()) {
    try {
      const res = await RideSyncNative.saveImageToGallery({
        base64Data: dataUrl,
        fileName,
      });
      if (res.cancelled) return 'cancelled';
      return res.saved ? 'saved_gallery' : 'failed';
    } catch {
      return 'failed';
    }
  }

  try {
    const blob = dataUrlToBlob(dataUrl);
    if (triggerBlobDownload(blob, fileName)) {
      return 'downloaded';
    }
  } catch {
    // Fallback below
  }

  try {
    const anchor = document.createElement('a');
    anchor.href = dataUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => anchor.remove(), 1500);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}

export async function sharePosterImage(
  dataUrl: string,
  fileName: string,
  title: string
): Promise<SharePosterResult> {
  if (isNativeAndroid()) {
    try {
      const res = await RideSyncNative.shareImage({
        base64Data: dataUrl,
        fileName,
        title,
      });
      return res.shared ? 'shared_native' : 'failed';
    } catch {
      return 'failed';
    }
  }

  try {
    const blob = dataUrlToBlob(dataUrl);
    const file = new File([blob], fileName, { type: blob.type || 'image/png' });
    const canShareFiles =
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      (!navigator.canShare || navigator.canShare({ files: [file] }));
    if (canShareFiles) {
      await navigator.share({
        files: [file],
        title,
      });
      return 'shared_web';
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
  }

  const saved = await savePosterImage(dataUrl, fileName);
  if (saved === 'downloaded' || saved === 'saved_gallery') return 'downloaded';
  if (saved === 'cancelled') return 'cancelled';
  return 'failed';
}
