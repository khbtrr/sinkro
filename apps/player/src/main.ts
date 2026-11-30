import "./style.css";
import {
  isPlayerOutdated,
  selectCurrentSlot,
  type ManifestV2PlaylistEntry,
  type ManifestV2ResponseData,
  type TimelineSlot,
} from "@sinkro/shared";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";
const CACHE_NAME = "sinkro-media-v1";
const RELOAD_GUARD_MS = 10 * 60 * 1000;

export interface ClientManifestItem {
  media_id: string;
  title: string;
  type: "VIDEO" | "IMAGE" | "HTML" | "TEXT";
  sha256: string;
  size_bytes: number;
  download_url: string;
  duration_seconds: number;
  position: number;
  text_content?: string | null;
}

interface StoredManifestV2 {
  slots: TimelineSlot[];
  playlists: Record<string, ManifestV2PlaylistEntry>;
}

interface ReloadGuardState {
  min: string;
  at: number;
}

/**
 * Menghitung hash SHA-256 hex dari ArrayBuffer menggunakan Web Crypto API.
 */
async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuf = await crypto.subtle.digest("SHA-256", buffer);
  const hashArr = Array.from(new Uint8Array(hashBuf));
  return hashArr.map((b) => b.toString(16).padStart(2, "0")).join("");
}

class SinkroPlayer {
  private appEl: HTMLElement;
  private fingerprint: string;
  private token: string | null = null;
  private clientId: string | null = null;
  private pairingCode: string | null = null;
  private pairingExpiresAt: Date | null = null;

  // Timers
  private pairingTimer: number | null = null;
  private countdownTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private pollTimer: number | null = null;
  private slotTimer: number | null = null;
  private playbackTimer: number | null = null;
  private clockTimer: number | null = null;

  // State Manifest v2, Clock Sync, & Playback
  private lastManifestHash: string | null = null;
  private clockOffsetMs: number = 0;
  private slots: TimelineSlot[] = [];
  private playlists: Record<string, ManifestV2PlaylistEntry> = {};
  private currentSlotKey: string | null = null;
  private currentPlaylistVersion: number = 0;
  private pendingItemsUpdate: { items: ClientManifestItem[]; version: number } | null = null;
  private pendingReloadMinVersion: string | null = null;

  private activeItems: ClientManifestItem[] = [];
  private currentItemIndex: number = 0;
  private isPlaying: boolean = false;
  private activeObjectUrl: string | null = null;

  // Double buffering elements
  private layerA: HTMLElement | null = null;
  private layerB: HTMLElement | null = null;
  private activeLayerName: "A" | "B" = "A";
  private offlineBadgeEl: HTMLElement | null = null;

  constructor() {
    this.appEl = document.getElementById("app")!;
    this.fingerprint = this.getOrCreateFingerprint();
    this.token = localStorage.getItem("sinkro_device_token");
    this.clientId = localStorage.getItem("sinkro_client_id");

    // Bersihkan state manifest V1 satu kali saat migrasi ke Player 2.0
    localStorage.removeItem("sinkro_last_manifest_hash");
    localStorage.removeItem("sinkro_cached_items");

    this.lastManifestHash = localStorage.getItem("sinkro_manifest_v2_hash");

    const savedOffset = localStorage.getItem("sinkro_clock_offset_ms");
    if (savedOffset) {
      const parsed = Number(savedOffset);
      if (Number.isFinite(parsed)) {
        this.clockOffsetMs = parsed;
      }
    }

    const savedManifest = localStorage.getItem("sinkro_manifest_v2");
    if (savedManifest) {
      try {
        const parsed = JSON.parse(savedManifest) as StoredManifestV2;
        if (Array.isArray(parsed.slots) && parsed.playlists && typeof parsed.playlists === "object") {
          this.slots = parsed.slots;
          this.playlists = parsed.playlists;
        }
      } catch {
        this.slots = [];
        this.playlists = {};
      }
    }
  }

  private syncedNow(): Date {
    return new Date(Date.now() + this.clockOffsetMs);
  }

  public async start(): Promise<void> {
    if (navigator.storage?.persist) {
      navigator.storage.persist().catch(() => {});
    }

    if (!this.token) {
      await this.initiatePairing();
    } else {
      this.initPlayerDOM();
      this.startHeartbeatLoop();
      await this.pollManifest();
      this.startManifestPollLoop(60);
      this.evaluateSlotTick();
      this.startSlotLoop();
    }
  }

  private getOrCreateFingerprint(): string {
    let fp = localStorage.getItem("sinkro_device_fingerprint");
    if (!fp) {
      fp = "tv_" + crypto.randomUUID();
      localStorage.setItem("sinkro_device_fingerprint", fp);
    }
    return fp;
  }

  private async initiatePairing(): Promise<void> {
    this.clearAllTimers();

    try {
      const res = await fetch(`${API_BASE}/api/v1/client/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_fingerprint: this.fingerprint,
          device_name: "TV Meja Piket",
          app_version: __PLAYER_VERSION__,
        }),
      });

      if (!res.ok) {
        throw new Error("Gagal melakukan registrasi perangkat");
      }

      const json = await res.json();
      this.clientId = json.data.client_id;
      this.pairingCode = json.data.pairing_code;
      this.pairingExpiresAt = new Date(json.data.pairing_expires_at);

      localStorage.setItem("sinkro_client_id", this.clientId!);

      this.renderPairingScreen();
      this.startPairingStatusPolling();
      this.startCountdownTimer();
    } catch {
      this.renderErrorScreen("Gagal menghubungkan TV ke server CMS. Mencoba kembali dalam 10 detik...");
      setTimeout(() => this.initiatePairing(), 10000);
    }
  }

  private startCountdownTimer(): void {
    if (this.countdownTimer) clearInterval(this.countdownTimer);

    this.countdownTimer = window.setInterval(() => {
      const timerEl = document.getElementById("timer-countdown");
      if (!timerEl || !this.pairingExpiresAt) return;

      const remaining = Math.max(0, Math.floor((this.pairingExpiresAt.getTime() - Date.now()) / 1000));
      const mins = Math.floor(remaining / 60);
      const secs = remaining % 60;
      timerEl.textContent = `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;

      if (remaining <= 0) {
        clearInterval(this.countdownTimer!);
        this.initiatePairing();
      }
    }, 1000);
  }

  private startPairingStatusPolling(): void {
    if (this.pairingTimer) clearInterval(this.pairingTimer);

    this.pairingTimer = window.setInterval(async () => {
      if (!this.clientId) return;

      try {
        const res = await fetch(`${API_BASE}/api/v1/client/pairing-status`, {
          headers: {
            "X-Client-Id": this.clientId,
            "X-Pairing-Code": this.pairingCode || "",
          },
        });

        if (res.status === 410) {
          clearInterval(this.pairingTimer!);
          this.initiatePairing();
          return;
        }

        if (res.ok) {
          const json = await res.json();
          if (json.data?.status === "APPROVED" && json.data?.device_token) {
            clearInterval(this.pairingTimer!);
            if (this.countdownTimer) clearInterval(this.countdownTimer);

            this.token = json.data.device_token;
            localStorage.setItem("sinkro_device_token", this.token!);
            this.start();
          }
        }
      } catch (err) {
        console.warn("Polling status pairing tertunda:", err);
      }
    }, 4000);
  }

  private renderPairingScreen(): void {
    this.appEl.innerHTML = `
      <div class="pairing-screen">
        <div class="wordmark">SINKRO</div>
        <h1 class="pairing-title">Hubungkan TV Ini</h1>
        <p class="pairing-subtitle">Buka Dashboard Admin Sinkro, pilih menu Pairing TV, dan masukkan kode di bawah:</p>
        
        <div class="code-box">
          <div class="pairing-code">${this.pairingCode}</div>
        </div>

        <div class="pairing-meta">
          <span>Sisa Waktu: <strong id="timer-countdown">10:00</strong></span>
          <span>Perangkat: TV Meja Piket (v${this.escapeHtml(__PLAYER_VERSION__)})</span>
        </div>
      </div>
    `;
  }

  private renderErrorScreen(msg: string): void {
    this.appEl.innerHTML = `
      <div class="pairing-screen" style="border-color: #D7263D; box-shadow: 12px 12px 0px #D7263D;">
        <div class="wordmark" style="background-color: #D7263D; color: #FFF;">SINKRO</div>
        <h1 class="pairing-title" style="color: #D7263D;">Koneksi Terputus</h1>
        <p class="pairing-subtitle">${msg}</p>
      </div>
    `;
  }

  private startHeartbeatLoop(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);

    this.heartbeatTimer = window.setInterval(async () => {
      if (!this.token) return;

      try {
        const res = await fetch(`${API_BASE}/api/v1/client/heartbeat`, {
          method: "POST",
          headers: {
            "X-Client-Token": this.token,
            "X-Player-Version": __PLAYER_VERSION__,
          },
        });

        if (res.status === 401) {
          this.handleRevoked();
          return;
        }

        if (res.ok) {
          this.setOfflineState(false);
        }
      } catch {
        this.setOfflineState(true);
      }
    }, 30000);
  }

  private handleRevoked(): void {
    this.clearAllTimers();
    this.token = null;
    this.clientId = null;
    this.lastManifestHash = null;
    this.slots = [];
    this.playlists = {};
    this.currentSlotKey = null;

    localStorage.removeItem("sinkro_device_token");
    localStorage.removeItem("sinkro_client_id");
    localStorage.removeItem("sinkro_manifest_v2_hash");
    localStorage.removeItem("sinkro_manifest_v2");

    this.renderErrorScreen("Akses TV ini telah dicabut oleh Administrator. Menyiapkan registrasi ulang...");
    setTimeout(() => this.initiatePairing(), 5000);
  }

  private startManifestPollLoop(intervalSeconds: number): void {
    if (this.pollTimer) clearInterval(this.pollTimer);

    this.pollTimer = window.setInterval(async () => {
      await this.pollManifest();
    }, intervalSeconds * 1000);
  }

  private startSlotLoop(): void {
    if (this.slotTimer) clearInterval(this.slotTimer);

    this.slotTimer = window.setInterval(() => {
      this.evaluateSlotTick();
    }, 1000);
  }

  private buildSlotKey(slot: TimelineSlot | null): string {
    if (!slot || slot.source === "STANDBY" || !slot.playlist_id) {
      return "STANDBY";
    }
    return `${slot.source}:${slot.schedule_id || ""}:${slot.playlist_id}`;
  }

  private evaluateSlotTick(): void {
    const slot = selectCurrentSlot(this.slots, this.syncedNow());
    const nextKey = this.buildSlotKey(slot);

    if (nextKey === this.currentSlotKey) {
      return;
    }

    this.currentSlotKey = nextKey;
    this.pendingItemsUpdate = null;

    if (nextKey === "STANDBY" || !slot?.playlist_id) {
      this.activeItems = [];
      this.currentPlaylistVersion = 0;
      this.stopPlayback();
      this.renderStandbyClock();
      return;
    }

    const pl = this.playlists[slot.playlist_id];
    const items = (pl?.items || []) as ClientManifestItem[];
    this.currentPlaylistVersion = pl?.version || 0;

    if (items.length === 0) {
      this.activeItems = [];
      this.stopPlayback();
      this.renderStandbyClock();
      return;
    }

    // Hard cut ke playlist dari slot baru mulai dari indeks 0
    this.activeItems = items;
    this.currentItemIndex = 0;
    this.startPlayback();
  }

  private updateClockOffset(serverTimeIso: string, t0: number, t1: number): void {
    const serverMs = Date.parse(serverTimeIso);
    if (!Number.isNaN(serverMs)) {
      const midpoint = (t0 + t1) / 2;
      this.clockOffsetMs = Math.round(serverMs - midpoint);
      localStorage.setItem("sinkro_clock_offset_ms", String(this.clockOffsetMs));
    }
  }

  private checkAutoUpdate(minPlayerVersion: string | null): void {
    if (!isPlayerOutdated(__PLAYER_VERSION__, minPlayerVersion)) {
      this.pendingReloadMinVersion = null;
      return;
    }

    const rawGuard = localStorage.getItem("sinkro_reload_guard");
    if (rawGuard) {
      try {
        const guard = JSON.parse(rawGuard) as ReloadGuardState;
        if (guard.min === minPlayerVersion && Date.now() - guard.at < RELOAD_GUARD_MS) {
          this.pendingReloadMinVersion = null;
          return;
        }
      } catch {
        // Abaikan guard yang rusak
      }
    }

    this.pendingReloadMinVersion = minPlayerVersion;

    // Jika sedang tidak memutar item (misal layar standby), reload langsung tanpa mengganggu tayangan
    if (!this.isPlaying) {
      this.triggerSafeReload();
    }
  }

  private triggerSafeReload(): void {
    if (!this.pendingReloadMinVersion) return;
    const guard: ReloadGuardState = {
      min: this.pendingReloadMinVersion,
      at: Date.now(),
    };
    localStorage.setItem("sinkro_reload_guard", JSON.stringify(guard));
    window.location.reload();
  }

  private async pollManifest(): Promise<void> {
    if (!this.token) return;

    try {
      const url = new URL(`${API_BASE}/api/v2/client/manifest`, window.location.origin);
      if (this.lastManifestHash) {
        url.searchParams.set("since", this.lastManifestHash);
      }

      const t0 = Date.now();
      const res = await fetch(url.toString(), {
        headers: {
          "X-Client-Token": this.token,
          "X-Player-Version": __PLAYER_VERSION__,
        },
      });
      const t1 = Date.now();

      if (res.status === 401) {
        this.handleRevoked();
        return;
      }

      if (!res.ok) {
        throw new Error(`Manifest v2 fetch gagal dengan status ${res.status}`);
      }

      const json: { data: ManifestV2ResponseData } = await res.json();
      this.setOfflineState(false);

      if (json.data.server_time) {
        this.updateClockOffset(json.data.server_time, t0, t1);
      }

      if (json.data.poll_interval_seconds) {
        this.startManifestPollLoop(json.data.poll_interval_seconds);
      }

      this.checkAutoUpdate(json.data.min_player_version);

      if (json.data.unchanged) {
        return;
      }

      const nextSlots = json.data.slots || [];
      const nextPlaylists = json.data.playlists || {};

      // Prefetch seluruh berkas media unik di jendela waktu manifest
      const allWindowItems = this.collectUniqueWindowItems(nextPlaylists);
      await this.syncMediaCache(allWindowItems);

      this.slots = nextSlots;
      this.playlists = nextPlaylists;
      this.lastManifestHash = json.data.manifest_version;

      localStorage.setItem("sinkro_manifest_v2_hash", this.lastManifestHash);
      localStorage.setItem(
        "sinkro_manifest_v2",
        JSON.stringify({ slots: this.slots, playlists: this.playlists } satisfies StoredManifestV2)
      );

      // Cek apakah slot aktif berubah atau versi playlist pada slot yang sama diperbarui
      const currentSlot = selectCurrentSlot(this.slots, this.syncedNow());
      const nextKey = this.buildSlotKey(currentSlot);

      if (nextKey !== this.currentSlotKey) {
        this.evaluateSlotTick();
      } else if (nextKey !== "STANDBY" && currentSlot?.playlist_id) {
        const updatedPl = this.playlists[currentSlot.playlist_id];
        if (updatedPl && updatedPl.version !== this.currentPlaylistVersion) {
          const updatedItems = (updatedPl.items || []) as ClientManifestItem[];
          if (updatedItems.length === 0) {
            this.activeItems = [];
            this.currentPlaylistVersion = updatedPl.version;
            this.stopPlayback();
            this.renderStandbyClock();
          } else if (!this.isPlaying) {
            this.activeItems = updatedItems;
            this.currentPlaylistVersion = updatedPl.version;
            this.currentItemIndex = 0;
            this.startPlayback();
          } else {
            // Terapkan susunan baru pada batas pergantian item berikutnya
            this.pendingItemsUpdate = {
              items: updatedItems,
              version: updatedPl.version,
            };
          }
        }
      }
    } catch (err) {
      console.warn("Gagal polling manifest v2, melanjutkan evaluasi dari cache lokal:", err);
      this.setOfflineState(true);
    }
  }

  private collectUniqueWindowItems(
    playlistsMap: Record<string, ManifestV2PlaylistEntry>
  ): ClientManifestItem[] {
    const byMediaId = new Map<string, ClientManifestItem>();
    for (const pl of Object.values(playlistsMap)) {
      for (const item of pl.items) {
        if (!byMediaId.has(item.media_id)) {
          byMediaId.set(item.media_id, item as ClientManifestItem);
        }
      }
    }
    return Array.from(byMediaId.values());
  }

  private async syncMediaCache(items: ClientManifestItem[]): Promise<void> {
    if (!("caches" in window)) {
      return;
    }

    const cache = await caches.open(CACHE_NAME);

    for (const item of items) {
      if (item.type === "TEXT") continue;

      const cacheKey = new Request(item.download_url);
      const existing = await cache.match(cacheKey);
      if (!existing) {
        await this.downloadWithRetry(item, cache, cacheKey);
      }
    }

    // Hapus berkas di luar jendela manifest aktif
    try {
      const activePaths = new Set(items.map((it) => it.download_url));
      const cachedRequests = await cache.keys();
      for (const req of cachedRequests) {
        const pathname = new URL(req.url).pathname;
        if (!activePaths.has(pathname)) {
          await cache.delete(req);
        }
      }
    } catch (gcErr) {
      console.warn("Garbage collection cache gagal:", gcErr);
    }
  }

  private async downloadWithRetry(
    item: ClientManifestItem,
    cache: Cache,
    cacheKey: Request
  ): Promise<void> {
    const delays = [5000, 15000, 60000];
    let attempt = 0;

    while (attempt < 3) {
      try {
        const res = await fetch(item.download_url, {
          headers: { "X-Client-Token": this.token! },
        });

        if (!res.ok) {
          throw new Error(`Unduh berkas gagal: HTTP ${res.status}`);
        }

        const buffer = await res.arrayBuffer();
        const calculatedSha256 = await computeSha256Hex(buffer);

        if (calculatedSha256.toLowerCase() !== item.sha256.toLowerCase()) {
          throw new Error(
            `Integritas SHA-256 gagal: diharapkan ${item.sha256}, diterima ${calculatedSha256}`
          );
        }

        const responseToCache = new Response(buffer, {
          headers: res.headers,
        });
        await cache.put(cacheKey, responseToCache);
        return;
      } catch (err: any) {
        attempt++;
        console.error(`Percobaan ke-${attempt} unduh media ${item.title} gagal:`, err.message);

        if (attempt >= 3) {
          await this.reportSyncFailure(item.media_id, err.message, attempt);
          break;
        }

        await new Promise((resolve) => setTimeout(resolve, delays[attempt - 1]));
      }
    }
  }

  private async reportSyncFailure(mediaId: string, errorMsg: string, attemptCount: number): Promise<void> {
    try {
      await fetch(`${API_BASE}/api/v1/client/sync-failure`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Token": this.token!,
        },
        body: JSON.stringify({
          media_id: mediaId,
          error_message: errorMsg,
          attempt_count: attemptCount,
        }),
      });
    } catch {
      // Abaikan jika jaringan mati total
    }
  }

  private initPlayerDOM(): void {
    this.appEl.innerHTML = `
      <div class="player-viewport">
        <div id="layer-a" class="player-layer active"></div>
        <div id="layer-b" class="player-layer"></div>
        <div id="offline-badge" class="status-badge-offline" style="display: none;">
          <div class="pulse-dot"></div>
          <span>OFFLINE - MEMUTAR KONTEN TERSIMPAN</span>
        </div>
      </div>
    `;

    this.layerA = document.getElementById("layer-a");
    this.layerB = document.getElementById("layer-b");
    this.offlineBadgeEl = document.getElementById("offline-badge");
  }

  private setOfflineState(offline: boolean): void {
    if (this.offlineBadgeEl) {
      this.offlineBadgeEl.style.display = offline ? "flex" : "none";
    }
  }

  private startPlayback(): void {
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (this.playbackTimer) {
      clearTimeout(this.playbackTimer);
      this.playbackTimer = null;
    }
    this.isPlaying = true;
    this.playNextItem();
  }

  private stopPlayback(): void {
    this.isPlaying = false;
    if (this.playbackTimer) {
      clearTimeout(this.playbackTimer);
      this.playbackTimer = null;
    }
  }

  private async playNextItem(): Promise<void> {
    if (this.pendingReloadMinVersion) {
      this.triggerSafeReload();
      return;
    }

    if (this.pendingItemsUpdate) {
      this.activeItems = this.pendingItemsUpdate.items;
      this.currentPlaylistVersion = this.pendingItemsUpdate.version;
      this.pendingItemsUpdate = null;
      this.currentItemIndex = 0;
    }

    if (!this.isPlaying || this.activeItems.length === 0) return;

    if (this.currentItemIndex >= this.activeItems.length) {
      this.currentItemIndex = 0;
    }

    const item = this.activeItems[this.currentItemIndex];
    const incomingLayer = this.activeLayerName === "A" ? this.layerB! : this.layerA!;
    const outgoingLayer = this.activeLayerName === "A" ? this.layerA! : this.layerB!;
    const previousObjectUrl = this.activeObjectUrl;

    try {
      await this.renderItemToLayer(item, incomingLayer);

      incomingLayer.classList.add("active");
      outgoingLayer.classList.remove("active");
      this.activeLayerName = this.activeLayerName === "A" ? "B" : "A";

      setTimeout(() => {
        const oldVideos = outgoingLayer.querySelectorAll("video");
        oldVideos.forEach((v) => {
          v.onended = null;
          v.pause();
          v.src = "";
          v.load();
        });
        outgoingLayer.innerHTML = "";
        if (previousObjectUrl && previousObjectUrl !== this.activeObjectUrl) {
          URL.revokeObjectURL(previousObjectUrl);
        }
      }, 300);

      const durationMs = Math.max(3, item.duration_seconds) * 1000;
      this.currentItemIndex++;

      if (this.playbackTimer) clearTimeout(this.playbackTimer);
      this.playbackTimer = window.setTimeout(() => {
        this.playNextItem();
      }, durationMs);
    } catch (err) {
      console.error("Gagal merender item siaran:", err);
      this.currentItemIndex++;
      setTimeout(() => this.playNextItem(), 2000);
    }
  }

  private async renderItemToLayer(item: ClientManifestItem, container: HTMLElement): Promise<void> {
    container.innerHTML = "";

    if (item.type === "IMAGE") {
      const src = await this.resolveMediaBlobUrl(item.download_url);
      const img = document.createElement("img");
      img.className = "media-image";
      img.src = src;
      img.alt = item.title;
      container.appendChild(img);
    } else if (item.type === "VIDEO") {
      const src = await this.resolveMediaBlobUrl(item.download_url);
      const video = document.createElement("video");
      video.className = "media-video";
      video.src = src;
      video.autoplay = true;
      video.muted = true;
      video.playsInline = true;
      video.loop = false;
      video.onended = () => {
        if (this.playbackTimer) {
          clearTimeout(this.playbackTimer);
          this.playbackTimer = null;
        }
        this.playNextItem();
      };
      container.appendChild(video);
      video.play().catch((err) => console.warn("Autoplay video dicegah:", err));
    } else if (item.type === "TEXT") {
      this.activeObjectUrl = null;
      const div = document.createElement("div");
      div.className = "media-text";
      div.innerHTML = `
        <div class="wordmark">PENGUMUMAN</div>
        <h1>${this.escapeHtml(item.title)}</h1>
        <p>${this.escapeHtml(item.text_content || "")}</p>
      `;
      container.appendChild(div);
    } else if (item.type === "HTML") {
      this.activeObjectUrl = null;
      const iframe = document.createElement("iframe");
      iframe.className = "media-iframe";
      iframe.setAttribute("sandbox", "allow-scripts");
      iframe.src = item.download_url;
      container.appendChild(iframe);
    }
  }

  private async resolveMediaBlobUrl(downloadUrl: string): Promise<string> {
    if ("caches" in window) {
      try {
        const cache = await caches.open(CACHE_NAME);
        const match = await cache.match(new Request(downloadUrl));
        if (match) {
          const blob = await match.blob();
          const objUrl = URL.createObjectURL(blob);
          this.activeObjectUrl = objUrl;
          return objUrl;
        }
      } catch (err) {
        console.warn("Gagal membaca blob dari Cache API, memakai URL langsung:", err);
      }
    }
    this.activeObjectUrl = null;
    return downloadUrl;
  }

  private renderStandbyClock(): void {
    const layer = this.layerA!;
    this.layerB!.innerHTML = "";
    this.layerA!.classList.add("active");
    this.layerB!.classList.remove("active");

    const updateClock = () => {
      const now = this.syncedNow();
      const timeStr = now.toLocaleTimeString("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      const dateStr = now.toLocaleDateString("id-ID", {
        timeZone: "Asia/Jakarta",
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      });

      layer.innerHTML = `
        <div class="standby-screen">
          <div class="wordmark">SINKRO TV</div>
          <div class="standby-clock">${timeStr} WIB</div>
          <div class="standby-date">${dateStr}</div>
          <p style="margin-top: 32px; font-size: 16px; color: #777;">
            TV Standby. Menunggu jadwal siaran aktif berikutnya.
          </p>
        </div>
      `;
    };

    updateClock();
    if (this.clockTimer) clearInterval(this.clockTimer);
    this.clockTimer = window.setInterval(updateClock, 1000);
  }

  private escapeHtml(str: string): string {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  private clearAllTimers(): void {
    if (this.pairingTimer) clearInterval(this.pairingTimer);
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.slotTimer) clearInterval(this.slotTimer);
    if (this.playbackTimer) clearTimeout(this.playbackTimer);
    if (this.clockTimer) clearInterval(this.clockTimer);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  const player = new SinkroPlayer();
  player.start();
});
