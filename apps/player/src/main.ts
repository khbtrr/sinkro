import "./style.css";

const API_BASE = ""; // Menggunakan path relatif di balik reverse proxy Caddy (/api/v1/...)

export interface ClientManifestItem {
  media_id: string;
  title: string;
  type: string;
  sha256: string;
  download_url: string;
  duration_seconds: number;
  position: number;
  text_content?: string | null;
}

class SinkroPlayer {
  private appEl: HTMLElement;
  private fingerprint: string;
  private token: string | null = null;
  private clientId: string | null = null;
  private pairingCode: string | null = null;
  private pairingExpiresAt: Date | null = null;
  private pairingTimer: number | null = null;
  private countdownTimer: number | null = null;

  constructor() {
    this.appEl = document.getElementById("app")!;
    this.fingerprint = this.getOrCreateFingerprint();
    this.token = localStorage.getItem("sinkro_device_token");
    this.clientId = localStorage.getItem("sinkro_client_id");
  }

  public async start(): Promise<void> {
    if (!this.token) {
      await this.initiatePairing();
    } else {
      this.renderStandbyScreen();
      // Polling manifest (diperluas di TASK-06)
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
    } catch (err) {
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
          // Kode kedaluwarsa, registrasi ulang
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
            this.renderStandbyScreen();
          }
        }
      } catch (err) {
        console.warn("Polling status pairing tertunda:", err);
      }
    }, 5000);
  }

  private renderPairingScreen(): void {
    this.appEl.innerHTML = `
      <div class="pairing-screen">
        <div class="wordmark">SINKRO</div>
        <h1 class="pairing-title">Hubungkan TV Ini</h1>
        <p class="pairing-subtitle">Masukkan kode 6 digit di bawah ini pada Dashboard Admin</p>
        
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

  private renderStandbyScreen(): void {
    this.appEl.innerHTML = `
      <div class="media-container">
        <div class="media-text">
          <div class="wordmark">SINKRO</div>
          <h1>TV Siap Ditayangkan</h1>
          <p>Perangkat TV telah terhubung ke CMS. Menunggu jadwal siaran aktif...</p>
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
}

// Inisialisasi player saat DOM siap
window.addEventListener("DOMContentLoaded", () => {
  const player = new SinkroPlayer();
  player.start();
});
