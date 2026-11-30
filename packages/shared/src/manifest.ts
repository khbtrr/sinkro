import type { TimelineSlot } from "./timeline.js";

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

export interface ManifestV2PlaylistEntry {
  name: string;
  version: number;
  items: ManifestItem[];
}

export interface ManifestV2ResponseData {
  unchanged: boolean;
  manifest_version: string;
  poll_interval_seconds: number;
  server_time: string;
  min_player_version: string | null;
  window?: { from: string; to: string };
  slots?: TimelineSlot[];
  playlists?: Record<string, ManifestV2PlaylistEntry>;
}

async function sha256Hex(payload: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(payload);

  if (globalThis.crypto?.subtle) {
    const hashBuffer = await globalThis.crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  throw new Error("Web Crypto API (globalThis.crypto.subtle) tidak tersedia.");
}

/**
 * Menghitung hash versi manifest V1 deterministik sesuai DEC-016.
 * Formula: SHA-256("${scheduleId}:${playlistVersion}:${sortedItemHashes.join(',')}")
 */
export async function calculateManifestHash(
  scheduleId: string,
  playlistVersion: number,
  mediaSha256List: string[]
): Promise<string> {
  const payload = `${scheduleId}:${playlistVersion}:${mediaSha256List.join(",")}`;
  return sha256Hex(payload);
}

/**
 * Menghitung hash versi manifest V2 deterministik dari JSON kanonik slots dan
 * ringkasan id:version:sha256[] tiap playlist yang diurutkan berdasarkan ID (DEC-025).
 */
export async function calculateManifestV2Hash(
  slots: TimelineSlot[],
  playlists: Record<string, { version: number; items: Array<{ sha256: string }> }>
): Promise<string> {
  const canonicalSlots = slots.map((s) => ({
    from: s.from,
    to: s.to,
    source: s.source,
    schedule_id: s.schedule_id ?? null,
    playlist_id: s.playlist_id ?? null,
  }));

  const canonicalPlaylists = Object.keys(playlists)
    .sort()
    .map((id) => {
      const pl = playlists[id];
      const itemHashes = pl.items.map((it) => it.sha256).join(",");
      return `${id}:${pl.version}:${itemHashes}`;
    });

  return sha256Hex(JSON.stringify({ slots: canonicalSlots, playlists: canonicalPlaylists }));
}
