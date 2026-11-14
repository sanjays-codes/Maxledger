import { Capacitor, registerPlugin } from "@capacitor/core";

/**
 * Native plugin (native/android/DownloadsPlugin.java) that saves files into the
 * public Downloads folder through Android's MediaStore, and opens or shares them.
 */
interface DownloadsPlugin {
  saveToDownloads(options: {
    fileName: string;
    base64: string;
    mimeType: string;
  }): Promise<{ uri: string }>;
  openFile(options: { uri: string; mimeType: string }): Promise<void>;
  shareFile(options: { uri: string; mimeType: string }): Promise<void>;
}

const Downloads = registerPlugin<DownloadsPlugin>("Downloads");

/** True when the native plugin is present (Android build only). */
export function downloadsAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Downloads");
}

export { Downloads };
