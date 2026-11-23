import "./env.js";
import { app } from "./app.js";
import { cleanupAuditLogs } from "./routes/admin/audit.js";

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`[Sinkro API] Server berjalan di port ${PORT}`);

  // Scheduled task harian membersihkan entri audit log yang berusia lebih dari 180 hari (DEC-018, TASK-07)
  const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
  setInterval(() => {
    cleanupAuditLogs(180).then((count) => {
      if (count > 0) {
        console.log(`[Sinkro API] Pembersihan audit log harian: ${count} rekaman lama (>180 hari) dihapus.`);
      }
    }).catch((err) => {
      console.error("[Sinkro API] Gagal menjalankan pembersihan log audit harian:", err);
    });
  }, TWENTY_FOUR_HOURS_MS);
});
