import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeFitPayload {
  fileName: string;
  fileUri: string;
  fileSize: number;
  sha256: string;
  base64Data: string;
  source: 'share_intent' | 'local_picker' | 'folder_scan';
}

export interface NativeFolderScanResult {
  folderLabel: string;
  folderUri: string;
  files: NativeFitPayload[];
}

export interface StravaWebUploadResult {
  outcome: 'user_confirmed_upload' | 'result_pending_confirmation' | 'cancelled' | 'incompatible';
  message?: string;
}

export interface RideSyncNativePlugin {
  checkPendingShareIntent(): Promise<{ hasFile: boolean; file?: NativeFitPayload }>;
  pickAndCopyFitFile(): Promise<{ cancelled: boolean; file?: NativeFitPayload }>;
  authorizeAndScanFolder(): Promise<{ cancelled: boolean; result?: NativeFolderScanResult }>;
  scanAuthorizedFolder(options: { folderUri: string }): Promise<{ files: NativeFitPayload[] }>;
  openStravaUpload(options: {
    fileUri: string;
    fileName: string;
    mimeType: string;
    base64Data?: string;
  }): Promise<StravaWebUploadResult>;
  saveImageToGallery(options: {
    base64Data: string;
    fileName: string;
  }): Promise<{ saved: boolean; cancelled?: boolean; uri?: string; fileName?: string }>;
  shareImage(options: {
    base64Data: string;
    fileName: string;
    title?: string;
  }): Promise<{ shared: boolean }>;
  setStatusBarHidden(options: { hidden: boolean }): Promise<{ hidden: boolean }>;
}

export const RideSyncNative = registerPlugin<RideSyncNativePlugin>('RideSyncNative');

export const STRAVA_UPLOAD_URL = 'https://www.strava.com/upload/select';

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(chunks.join(''));
}
