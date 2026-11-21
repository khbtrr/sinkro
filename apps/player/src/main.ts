import "./style.css";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";
const CACHE_NAME = "sinkro-media-v1";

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

export interface ManifestData {
  unchanged: boolean;
  manifest_version: string;
  poll_interval_seconds: number;
  schedule_id?: string;
  playlist_id?: string;
  playlist_name?: string;
  items?: ClientManifestItem[];
}

/**
 * Utilitas untuk menghitung hash SHA-256 dari ArrayBuffer (Web Crypto API).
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
  private playbackTimer: number | null = null;
  private clockTimer: number | null = null;

  // State Manifest & Playback
  private lastManifestHash: string | null = null;
  private activeItems: ClientManifestItem[] = [];
  private currentItemIndex: number = 0;
  private isPlaying: boolean = false;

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
    this.lastManifestHash = localStorage.getItem("sinkro_last_manifest_hash");

    // Muat cache manifest terakhir dari localStorage jika offline
    const cachedItems = localStorage.getItem("sinkro_cached_items");
    if (cachedItems) {
      try {
        this.activeItems = JSON.parse(cachedItems);
      } catch {
        this.activeItems = [];
      }
    }
  }

  public async start(): Promise<void> {
    if (!this.token) {
      await this.initiatePairing();
    } else {
      this.initPlayerDOM();
      this.startHeartbeatLoop();
      await this.pollManifest();
      this.startManifestPollLoop(60);

      // Mulai playback jika ada item tersimpan
      if (this.activeItems.length > 0) {
        this.startPlayback();
      } else {
        this.renderStandbyClock();
      }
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

  // =========================================================================
  // ALUR REGISTRASI & PAIRING TV (TASK-05)
  // =========================================================================
  private async initiatePairing(): Promise<void> {
    this.clearAllTimers();

    try {
      const res = await fetch(`${API_BASE}/api/v1/client/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_fingerprint: this.fingerprint,
          device_name: "TV Meja Piket",
          app_version: "1.0.0",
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
        this.initiatePairing(); // Rotasi otomatis saat kedaluwarsa (DEC-011)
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

            // Masuk ke mode player utama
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
        <p class="pairing-subtitle">Buka Dashboard Admin Sinkro, pilih menu TV Klien, dan masukkan kode di bawah:</p>
        
        <div class="code-box">
          <div class="pairing-code">${this.pairingCode}</div>
        </div>

        <div class="pairing-meta">
          <span>Sisa Waktu: <strong id="timer-countdown">10:00</strong></span>
          <span>Perangkat: TV Meja Piket</span>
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

  // =========================================================================
  // HEARTBEAT & REVOCATION HANDLING (TASK-05, DEC-010)
  // =========================================================================
  private startHeartbeatLoop(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);

    this.heartbeatTimer = window.setInterval(async () => {
      if (!this.token) return;

      try {
        const res = await fetch(`${API_BASE}/api/v1/client/heartbeat`, {
          method: "POST",
          headers: { "X-Client-Token": this.token },
        });

        if (res.status === 401) {
          // Token telah dicabut oleh Administrator (REVOKED)
          console.warn("Perangkat telah dicabut izinnya oleh Administrator.");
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
    localStorage.removeItem("sinkro_device_token");
    localStorage.removeItem("sinkro_client_id");
    localStorage.removeItem("sinkro_last_manifest_hash");

    this.renderErrorScreen("Akses TV ini telah dicabut oleh Administrator. Menyiapkan registrasi ulang...");
    setTimeout(() => this.initiatePairing(), 5000);
  }

  // =========================================================================
  // MANIFEST POLLING & CACHE SYNC (TASK-06, DEC-016)
  // =========================================================================
  private startManifestPollLoop(intervalSeconds: number): void {
    if (this.pollTimer) clearInterval(this.pollTimer);

    this.pollTimer = window.setInterval(async () => {
      await this.pollManifest();
    }, intervalSeconds * 1000);
  }

  private async pollManifest(): Promise<void> {
    if (!this.token) return;

    try {
      const url = new URL(`${API_BASE}/api/v1/client/manifest`, window.location.origin);
      if (this.lastManifestHash) {
        url.searchParams.set("since", this.lastManifestHash);
      }

      const res = await fetch(url.toString(), {
        headers: { "X-Client-Token": this.token },
      });

      if (res.status === 401) {
        this.handleRevoked();
        return;
      }

      if (!res.ok) {
        throw new Error(`Manifest fetch gagal dengan status ${res.status}`);
      }

      const json: { data: ManifestData } = await res.json();
      this.setOfflineState(false);

      if (json.data.unchanged) {
        // Konten tidak berubah, tidak ada pekerjaan download
        return;
      }

      // Manifest berubah atau baru!
      this.lastManifestHash = json.data.manifest_version;
      localStorage.setItem("sinkro_last_manifest_hash", this.lastManifestHash);

      const items = json.data.items || [];
      await this.syncMediaCache(items);

      this.activeItems = items;
      localStorage.setItem("sinkro_cached_items", JSON.stringify(items));

      // Sesuaikan interval polling jika server mengubahnya
      if (json.data.poll_interval_seconds) {
        this.startManifestPollLoop(json.data.poll_interval_seconds);
      }

      // Refresh playback loop dengan playlist baru
      this.currentItemIndex = 0;
      if (this.activeItems.length > 0) {
        this.startPlayback();
      } else {
        this.stopPlayback();
        this.renderStandbyClock();
      }
    } catch (err) {
      console.warn("Gagal polling manifest, fallback ke cache offline:", err);
      this.setOfflineState(true);
    }
  }

  /**
   * Mengunduh berkas biner media yang belum ada di Cache Storage dan memverifikasi integritas SHA-256.
   */
  private async syncMediaCache(items: ClientManifestItem[]): Promise<void> {
    if (!("caches" in window)) {
      console.warn("Browser tidak mendukung Cache API. Berkas akan dimuat langsung dari jaringan.");
      return;
    }

    const cache = await caches.open(CACHE_NAME);
    const activeMediaIds = new Set<string>();

    for (const item of items) {
      activeMediaIds.add(item.media_id);

      // Media tipe TEXT tidak memerlukan unduhan file biner
      if (item.type === "TEXT") continue;

      const cacheKey = new Request(item.download_url);
      const existing = await cache.match(cacheKey);

      if (!existing) {
        await this.downloadWithRetry(item, cache, cacheKey);
      }
    }

    // Garbage Collection: Hapus berkas lama yang sudah tidak aktif
    try {
      const cachedRequests = await cache.keys();
      for (const req of cachedRequests) {
        const isStillUsed = items.some((it) => it.download_url === new URL(req.url).pathname);
        if (!isStillUsed) {
          await cache.delete(req);
        }
      }
    } catch (gcErr) {
      console.warn("Garbage collection cache gagal:", gcErr);
    }
  }

  /**
   * Unduh dengan retry berjenjang (5s, 15s, 60s) dan verifikasi hash sha256 (DEC-016).
   */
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
          throw new Error(`Integritas SHA-256 gagal: diharapkan ${item.sha256}, diterima ${calculatedSha256}`);
        }

        // Simpan ke Cache API
        const responseToCache = new Response(buffer, {
          headers: res.headers,
        });
        await cache.put(cacheKey, responseToCache);
        return; // Sukses!
      } catch (err: any) {
        attempt++;
        console.error(`Percobaan ke-${attempt} unduh media ${item.title} gagal:`, err.message);

        if (attempt >= 3) {
          // Lapor kegagalan ke server CMS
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
      // Abaikan kegagalan lapor jika jaringan mati total
    }
  }

  // =========================================================================
  // PLAYBACK ENGINE DENGAN DOUBLE BUFFERING (SEAMLESS)
  // =========================================================================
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
    if (!this.isPlaying || this.activeItems.length === 0) return;

    if (this.currentItemIndex >= this.activeItems.length) {
      this.currentItemIndex = 0;
    }

    const item = this.activeItems[this.currentItemIndex];
    const incomingLayer = this.activeLayerName === "A" ? this.layerB! : this.layerA!;
    const outgoingLayer = this.activeLayerName === "A" ? this.layerA! : this.layerB!;

    try {
      await this.renderItemToLayer(item, incomingLayer);

      // Swap visibility layer (Double-buffer)
      incomingLayer.classList.add("active");
      outgoingLayer.classList.remove("active");
      this.activeLayerName = this.activeLayerName === "A" ? "B" : "A";

      // Bersihkan media di layer lama setelah transisi selesai
      setTimeout(() => {
        const oldVideos = outgoingLayer.querySelectorAll("video");
        oldVideos.forEach((v) => {
          v.onended = null;
          v.pause();
          v.src = "";
          v.load();
        });
        outgoingLayer.innerHTML = "";
      }, 300);

      // Jadwalkan item berikutnya
      const durationMs = Math.max(3, item.duration_seconds) * 1000;
      this.currentItemIndex++;

      if (this.playbackTimer) clearTimeout(this.playbackTimer);
      this.playbackTimer = window.setTimeout(() => {
        this.playNextItem();
      }, durationMs);
    } catch (err) {
      console.error("Gagal merender item siaran:", err);
      // Lewati ke item berikutnya jika item ini gagal render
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
      const div = document.createElement("div");
      div.className = "media-text";
      div.innerHTML = `
        <div class="wordmark">PENGUMUMAN</div>
        <h1>${this.escapeHtml(item.title)}</h1>
        <p>${this.escapeHtml(item.text_content || "")}</p>
      `;
      container.appendChild(div);
    } else if (item.type === "HTML") {
      const iframe = document.createElement("iframe");
      iframe.className = "media-iframe";
      // sandbox allow-scripts tanpa allow-same-origin untuk keamanan (DEC-009)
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
          return URL.createObjectURL(blob);
        }
      } catch (err) {
        console.warn("Gagal membaca blob dari Cache API, memakai URL langsung:", err);
      }
    }
    return downloadUrl;
  }

  private renderStandbyClock(): void {
    const layer = this.layerA!;
    this.layerB!.innerHTML = "";
    this.layerA!.classList.add("active");
    this.layerB!.classList.remove("active");

    const updateClock = () => {
      const now = new Date();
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
    if (this.playbackTimer) clearTimeout(this.playbackTimer);
    if (this.clockTimer) clearInterval(this.clockTimer);
  }
}

// Inisialisasi Sinkro Player
window.addEventListener("DOMContentLoaded", () => {
  const player = new SinkroPlayer();
  player.start();
});
