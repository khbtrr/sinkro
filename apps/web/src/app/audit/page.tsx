"use client";

import { useEffect, useState, useCallback } from "react";
import { formatWibTime } from "@sinkro/shared";
import { ConfirmModal } from "../../components/ConfirmModal";

interface AuditLogItem {
  id: string;
  action: string;
  actor_type: string;
  actor_id: string | null;
  target_type: string | null;
  target_id: string | null;
  details: Record<string, any>;
  created_at: string;
}

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedAction, setSelectedAction] = useState<string>("");
  const [page, setPage] = useState(0);
  const limit = 20;

  // State modal detail
  const [activeDetail, setActiveDetail] = useState<AuditLogItem | null>(null);

  // State cleanup
  const [isCleaning, setIsCleaning] = useState(false);
  const [cleanupMessage, setCleanupMessage] = useState<string | null>(null);

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    isDestructive?: boolean;
    alertOnly?: boolean;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  const fetchLogs = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        limit: limit.toString(),
        offset: (page * limit).toString(),
      });
      if (selectedAction) {
        params.set("action", selectedAction);
      }

      const res = await fetch(`/api/v1/admin/audit?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setLogs(json.data.logs || []);
        setTotal(json.data.total || 0);
      }
    } catch (err) {
      console.error("Gagal mengambil log audit:", err);
    } finally {
      setLoading(false);
    }
  }, [page, selectedAction]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleCleanup = () => {
    setConfirmModal({
      isOpen: true,
      title: "Pembersihan Retensi Audit Log",
      message: "Jalankan pembersihan rekaman log audit yang berusia lebih dari 180 hari sesuai kebijakan sistem? Data log lama yang terhapus tidak dapat dipulihkan.",
      confirmText: "Jalankan Pembersihan",
      isDestructive: true,
      alertOnly: false,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        await executeCleanup();
      },
    });
  };

  const executeCleanup = async () => {
    try {
      setIsCleaning(true);
      const res = await fetch("/api/v1/admin/audit/cleanup", {
        method: "POST",
      });

      if (res.ok) {
        const json = await res.json();
        setCleanupMessage(`Berhasil menghapus ${json.data.deleted_count} rekaman audit lama (> 180 hari).`);
        await fetchLogs();
        setTimeout(() => setCleanupMessage(null), 5000);
      } else {
        setConfirmModal({
          isOpen: true,
          title: "Pembersihan Gagal",
          message: "Gagal menjalankan pembersihan log audit dari server.",
          confirmText: "Tutup",
          alertOnly: true,
          isDestructive: true,
          onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
        });
      }
    } catch (err) {
      console.error(err);
      setConfirmModal({
        isOpen: true,
        title: "Kesalahan Jaringan",
        message: "Terjadi kesalahan jaringan saat menghubungi server.",
        confirmText: "Tutup",
        alertOnly: true,
        isDestructive: true,
        onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
      });
    } finally {
      setIsCleaning(false);
    }
  };

  const getActionBadge = (action: string) => {
    if (action.includes("REVOKED") || action.includes("FAILURE") || action.includes("DELETE")) {
      return "bg-[#FADBD8] text-[#900C3F] border-[#111111]";
    }
    if (action.includes("PAIRED") || action.includes("APPROVED") || action.includes("CREATE")) {
      return "bg-[#D1F2D9] text-[#196F3D] border-[#111111]";
    }
    if (action.includes("UPDATE") || action.includes("DEFAULT")) {
      return "bg-[#FCF3CF] text-[#7D6608] border-[#111111]";
    }
    return "bg-[#EAECEE] text-[#2C3E50] border-[#111111]";
  };

  return (
    <div className="space-y-6">
      {/* Header Halaman */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Riwayat Audit Sistem</h1>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Pencatatan aktivitas administrator dan sinkronisasi TV client (retensi 180 hari, DEC-018).
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleCleanup}
            disabled={isCleaning}
            className="nb-btn text-xs bg-[#F5F0E8] hover:bg-[#EBE5DC]"
          >
            {isCleaning ? "Membersihkan..." : "Bersihkan Log > 180 Hari"}
          </button>
          <button
            onClick={() => fetchLogs()}
            className="nb-btn nb-btn-primary text-xs"
          >
            Segarkan
          </button>
        </div>
      </div>

      {cleanupMessage && (
        <div className="nb-box p-3 bg-[#D1F2D9] text-xs font-bold text-[#196F3D]">
          {cleanupMessage}
        </div>
      )}

      {/* Filter Bar */}
      <div className="nb-box p-4 flex flex-wrap items-center gap-4">
        <label className="text-xs font-bold uppercase tracking-wider text-[#5C5C5C]">
          Filter Aksi:
        </label>
        <select
          value={selectedAction}
          onChange={(e) => {
            setSelectedAction(e.target.value);
            setPage(0);
          }}
          className="nb-input py-1.5 px-3 text-xs font-mono font-bold max-w-xs"
        >
          <option value="">Semua Aksi ({total})</option>
          <option value="CLIENT_PAIRED">CLIENT_PAIRED (TV Terhubung)</option>
          <option value="CLIENT_REVOKED">CLIENT_REVOKED (TV Dicabut)</option>
          <option value="MEDIA_UPLOAD">MEDIA_UPLOAD (Unggah Media)</option>
          <option value="MEDIA_DELETE">MEDIA_DELETE (Hapus Media)</option>
          <option value="PLAYLIST_CREATE">PLAYLIST_CREATE (Buat Playlist)</option>
          <option value="SCHEDULE_CREATE">SCHEDULE_CREATE (Jadwal Tayang)</option>
          <option value="SYNC_FAILURE">SYNC_FAILURE (Gagal Sync TV)</option>
        </select>

        <span className="text-xs text-[#777] ml-auto font-mono">
          Menampilkan {logs.length} dari {total} aktivitas
        </span>
      </div>

      {/* Tabel Log Padat */}
      <div className="nb-box overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#111111] text-[#F5F0E8] font-mono uppercase text-[11px] tracking-wider">
                <th className="py-3 px-4 border-b-2 border-[#111111]">Waktu Kejadian (WIB)</th>
                <th className="py-3 px-4 border-b-2 border-[#111111]">Aksi</th>
                <th className="py-3 px-4 border-b-2 border-[#111111]">Aktor</th>
                <th className="py-3 px-4 border-b-2 border-[#111111]">Target</th>
                <th className="py-3 px-4 border-b-2 border-[#111111]">Rincian Singkat</th>
                <th className="py-3 px-4 border-b-2 border-[#111111] text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-[#111111]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[#777] font-mono">
                    Memuat data audit log...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[#777]">
                    Tidak ada aktivitas audit yang sesuai kriteria.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const detailsStr = JSON.stringify(log.details || {});
                  return (
                    <tr key={log.id} className="hover:bg-[#FFFDF9] transition-colors">
                      <td className="py-3 px-4 font-mono font-medium text-[#111111] whitespace-nowrap">
                        {formatWibTime(log.created_at)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 border text-[11px] font-mono font-bold ${getActionBadge(
                            log.action
                          )}`}
                        >
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[#444]">
                        <span className="font-bold text-[#111111]">{log.actor_type}:</span>{" "}
                        {log.actor_id || "System"}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#444]">
                        {log.target_type ? `${log.target_type} (${log.target_id?.slice(0, 8)}...)` : "-"}
                      </td>
                      <td className="py-3 px-4 text-[#555] max-w-xs truncate font-mono">
                        {detailsStr}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => setActiveDetail(log)}
                          className="nb-btn text-[11px] py-1 px-2.5 bg-white hover:bg-[#F5F0E8]"
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {total > limit && (
          <div className="p-4 border-t-2 border-[#111111] flex items-center justify-between bg-[#F5F0E8]">
            <span className="text-xs font-mono text-[#5C5C5C]">
              Halaman {page + 1} dari {Math.ceil(total / limit)}
            </span>
            <div className="flex gap-2">
              <button
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="nb-btn text-xs py-1 px-3 disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <button
                disabled={(page + 1) * limit >= total}
                onClick={() => setPage((p) => p + 1)}
                className="nb-btn text-xs py-1 px-3 disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Detail JSON */}
      {activeDetail && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="nb-box bg-white max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-start justify-between border-b-2 border-[#111111] pb-3">
              <div>
                <span
                  className={`inline-block px-2 py-0.5 border text-[11px] font-mono font-bold mb-1 ${getActionBadge(
                    activeDetail.action
                  )}`}
                >
                  {activeDetail.action}
                </span>
                <h3 className="text-lg font-bold font-mono">ID: {activeDetail.id}</h3>
              </div>
              <button
                onClick={() => setActiveDetail(null)}
                className="nb-btn text-xs py-1 px-2.5"
              >
                Tutup
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs font-mono">
              <div className="p-2 border border-[#111111] bg-[#F5F0E8]">
                <strong className="block text-[#777]">WAKTU KEJADIAN</strong>
                <span>{formatWibTime(activeDetail.created_at)}</span>
              </div>
              <div className="p-2 border border-[#111111] bg-[#F5F0E8]">
                <strong className="block text-[#777]">AKTOR</strong>
                <span>{activeDetail.actor_type}: {activeDetail.actor_id || "System"}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold font-mono uppercase text-[#777] mb-1">
                Data Rincian (JSON Payload):
              </label>
              <pre className="p-3 bg-[#111111] text-[#A6E22E] font-mono text-xs overflow-x-auto border-2 border-[#111111] max-h-64">
                {JSON.stringify(activeDetail.details, null, 2)}
              </pre>
            </div>

            <div className="text-right pt-2">
              <button
                onClick={() => setActiveDetail(null)}
                className="nb-btn nb-btn-primary text-xs py-1.5 px-4"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Dialog Konfirmasi Neo-Brutalist */}
      <ConfirmModal
        {...confirmModal}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
