export interface ManifestItem {
  media_id: string;
  title: string;
  type: string;
  sha256: string;
  size_bytes: number;
  download_url: string;
  duration_seconds: number;
  position: number;
  text_content?: string | null;
}

export interface ManifestResponseData {
  unchanged: boolean;
  manifest_version: string;
  poll_interval_seconds: number;
  schedule_id?: string;
  playlist_id?: string;
  playlist_name?: string;
  items?: ManifestItem[];
}

/**
 * Menghitung hash versi manifest deterministik sesuai DEC-016.
 * Formula: SHA-256("${scheduleId}:${playlistVersion}:${sortedItemHashes.join(',')}")
 */
export async function calculateManifestHash(
  scheduleId: string,
  playlistVersion: number,
  mediaSha256List: string[]
): Promise<string> {
  const payload = `${scheduleId}:${playlistVersion}:${mediaSha256List.join(",")}`;
  const encoder = new TextEncoder();
  const data = encoder.encode(payload);

  if (globalThis.crypto?.subtle) {
    const hashBuffer = await globalThis.crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  // Fallback for environments where crypto is required synchronously
  throw new Error("Web Crypto API (globalThis.crypto.subtle) tidak tersedia.");
}
