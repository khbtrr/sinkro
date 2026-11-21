"use client";

import { useEffect, useState, useCallback } from "react";
import { ConfirmModal } from "../../components/ConfirmModal";

interface ScheduleItem {
  id: string;
  name: string;
  playlist_id: string;
  playlist_name: string;
  start_at: string;
  end_at: string | null;
  priority: number;
  is_active: boolean;
  status_label: "Sedang Tayang" | "Terjadwal" | "Selesai" | "Nonaktif";
  created_at: string;
}

interface ActiveBroadcastInfo {
  mode: "SCHEDULED" | "DEFAULT_FALLBACK" | "NONE";
  schedule?: {
    id: string;
    name: string;
    start_at: string;
    end_at: string | null;
    priority: number;
  } | null;
  playlist?: {
    id: string;
    name: string;
    version: number;
  } | null;
}

interface PlaylistOption {
  id: string;
  name: string;
}

export default function SchedulesPage() {
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [activeInfo, setActiveInfo] = useState<ActiveBroadcastInfo | null>(null);
  const [playlists, setPlaylists] = useState<PlaylistOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Form State
  const [name, setName] = useState("");
  const [playlistId, setPlaylistId] = useState("");
  const [startAtLocal, setStartAtLocal] = useState("");
  const [endAtLocal, setEndAtLocal] = useState("");
  const [priority, setPriority] = useState(10);
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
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
  const [formError, setFormError] = useState<string | null>(null);

  const fetchSchedules = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/schedules");
      if (res.ok) {
        const json = await res.json();
        setSchedules(json.data || []);
      }
    } catch (err) {
      console.error("Gagal memuat jadwal:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchActiveBroadcast = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/schedules/active");
      if (res.ok) {
        const json = await res.json();
        setActiveInfo(json.data);
      }
    } catch (err) {
      console.error("Gagal memuat siaran aktif:", err);
    }
  }, []);

  const fetchPlaylists = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/playlists");
      if (res.ok) {
        const json = await res.json();
        setPlaylists(json.data || []);
        if (json.data?.length > 0 && !playlistId) {
          setPlaylistId(json.data[0].id);
        }
      }
    } catch (err) {
      console.error("Gagal memuat opsi playlist:", err);
    }
  }, [playlistId]);

  useEffect(() => {
    fetchSchedules();
    fetchActiveBroadcast();
    fetchPlaylists();
  }, [fetchSchedules, fetchActiveBroadcast, fetchPlaylists]);

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim() || !playlistId || !startAtLocal) {
      setFormError("Nama jadwal, playlist, dan waktu mulai wajib diisi.");
      return;
    }

    const startDate = new Date(startAtLocal);
    let endDate: Date | null = null;
    if (endAtLocal) {
      endDate = new Date(endAtLocal);
      if (endDate <= startDate) {
        setFormError("Waktu selesai harus lebih akhir dari waktu mulai.");
        return;
      }
    }

    setSubmitting(true);

    try {
      const res = await fetch("/api/v1/admin/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          playlist_id: playlistId,
          start_at: startDate.toISOString(),
          end_at: endDate ? endDate.toISOString() : null,
          priority: Number(priority) || 0,
          is_active: isActive,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Gagal membuat jadwal tayang.");
      }

      setName("");
      setStartAtLocal("");
      setEndAtLocal("");
      setShowCreateModal(false);
      await fetchSchedules();
      await fetchActiveBroadcast();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Terjadi kesalahan saat membuat jadwal");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (id: string, currentVal: boolean) => {
    try {
      const res = await fetch(`/api/v1/admin/schedules/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !currentVal }),
      });

      if (!res.ok) throw new Error("Gagal mengubah status aktif jadwal");

      await fetchSchedules();
      await fetchActiveBroadcast();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Terjadi kesalahan");
    }
  };

  const handleDelete = (id: string, scheduleName: string) => {
    setConfirmModal({
      isOpen: true,
      title: "Hapus Jadwal Tayang",
      message: `Apakah Anda yakin ingin menghapus jadwal "${scheduleName}"? Penayangan otomatis berdasarkan jadwal ini akan dihentikan.`,
      confirmText: "Hapus Jadwal",
      isDestructive: true,
      alertOnly: false,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        await executeDelete(id);
      },
    });
  };

  const executeDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/v1/admin/schedules/${id}`, {
        method: "DELETE",
      });

      if (!res.ok) throw new Error("Gagal menghapus jadwal");

      await fetchSchedules();
      await fetchActiveBroadcast();
    } catch (err: unknown) {
      setConfirmModal({
        isOpen: true,
        title: "Gagal Menghapus Jadwal",
        message: err instanceof Error ? err.message : "Terjadi kesalahan saat menghapus jadwal",
        confirmText: "Tutup",
        alertOnly: true,
        isDestructive: true,
        onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
      });
    }
  };

  const formatDateTime = (isoString: string | null) => {
    if (!isoString) return "Tayang Terus (Tanpa Batas)";
    return new Date(isoString).toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  return (
    <div className="space-y-6">
      {/* Header Halaman */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Jadwal Tayang Otomatis</h1>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Atur kalender penayangan playlist pada seluruh TV piket secara terprogram (Waktu WIB).
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="nb-button-primary px-4 py-2 text-sm"
        >
          + Buat Jadwal Baru
        </button>
      </div>

      {/* Banner Tayangan TV Saat Ini (Active Broadcast) */}
      <div className="nb-box p-5 bg-[#FFFFFF] border-2 border-[#111111] shadow-[4px_4px_0px_#111111]">
        <h2 className="text-xs font-mono uppercase tracking-wider text-[#5C5C5C] font-bold mb-2">
          STATUS SIARAN TV MEJA PIKET SAAT INI
        </h2>
        {activeInfo?.mode === "SCHEDULED" && activeInfo.schedule && activeInfo.playlist && (
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs px-2 py-0.5 border border-[#111111] bg-[#1F9D55] text-[#FFFFFF] font-bold">
                  ● SEDANG TAYANG (JADWAL OTOMATIS)
                </span>
                <span className="font-bold text-base">{activeInfo.schedule.name}</span>
              </div>
              <p className="text-xs text-[#5C5C5C] font-mono mt-1">
                Playlist: <strong>{activeInfo.playlist.name}</strong> (v{activeInfo.playlist.version}) | Prioritas: {activeInfo.schedule.priority}
              </p>
            </div>
            <span className="font-mono text-xs text-[#5C5C5C]">
              Rentang: {formatDateTime(activeInfo.schedule.start_at)} s/d {formatDateTime(activeInfo.schedule.end_at)}
            </span>
          </div>
        )}

        {activeInfo?.mode === "DEFAULT_FALLBACK" && activeInfo.playlist && (
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs px-2 py-0.5 border border-[#111111] bg-[#FF5C00] font-bold">
                  ● SEDANG TAYANG (PLAYLIST DEFAULT)
                </span>
                <span className="font-bold text-base">{activeInfo.playlist.name}</span>
              </div>
              <p className="text-xs text-[#5C5C5C] font-mono mt-1">
                Tidak ada jadwal aktif pada jam ini. TV otomatis memutar konten playlist cadangan default (DEC-016).
              </p>
            </div>
          </div>
        )}

        {activeInfo?.mode === "NONE" && (
          <div className="text-xs text-[#5C5C5C] font-mono">
            ○ Tidak ada jadwal aktif dan belum ada playlist default yang diatur. TV menampilkan layar standby.
          </div>
        )}
      </div>

      {/* Tabel Data Jadwal Sesuai DESIGN.md §6 */}
      {loading && (
        <div className="nb-box p-8 space-y-3">
          <div className="h-6 bg-[#E0DCD3] animate-pulse w-1/4"></div>
          <div className="h-10 bg-[#E0DCD3] animate-pulse w-full"></div>
          <div className="h-10 bg-[#E0DCD3] animate-pulse w-full"></div>
        </div>
      )}

      {!loading && schedules.length === 0 && (
        <div className="nb-box p-10 text-center space-y-4">
          <h3 className="text-lg font-bold">Belum ada jadwal tayang</h3>
          <p className="text-sm text-[#5C5C5C] max-w-md mx-auto">
            Buat jadwal siaran dengan menentukan waktu mulai, waktu selesai, dan prioritas penayangan konten di layar TV.
          </p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="nb-button-primary px-5 py-2.5 text-sm"
          >
            Buat Jadwal Pertama
          </button>
        </div>
      )}

      {!loading && schedules.length > 0 && (
        <div className="nb-box overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#111111] text-[#FFFFFF] text-xs font-mono uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Nama Jadwal</th>
                  <th className="px-4 py-3">Playlist Ditayangkan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Waktu Mulai (WIB)</th>
                  <th className="px-4 py-3">Waktu Selesai (WIB)</th>
                  <th className="px-4 py-3 text-center">Prioritas</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-[#111111] bg-[#FFFFFF]">
                {schedules.map((s) => {
                  return (
                    <tr key={s.id} className="hover:bg-[#F5F0E8] transition-colors">
                      <td className="px-4 py-3 font-semibold">
                        {s.name}
                        <span className="block text-xs font-mono text-[#5C5C5C] font-normal">
                          {s.is_active ? "Status: Aktif" : "Status: Dinonaktifkan"}
                        </span>
                      </td>

                      <td className="px-4 py-3 font-medium">
                        {s.playlist_name}
                      </td>

                      <td className="px-4 py-3">
                        <span
                          className={`font-mono text-xs font-bold px-2 py-0.5 border border-[#111111] ${
                            s.status_label === "Sedang Tayang"
                              ? "bg-[#1F9D55] text-[#FFFFFF]"
                              : s.status_label === "Terjadwal"
                              ? "bg-[#FF5C00] text-[#111111]"
                              : s.status_label === "Selesai"
                              ? "bg-[#E0DCD3] text-[#5C5C5C]"
                              : "bg-[#FFFFFF] text-[#5C5C5C]"
                          }`}
                        >
                          {s.status_label.toUpperCase()}
                        </span>
                      </td>

                      <td className="px-4 py-3 font-mono text-xs">
                        {formatDateTime(s.start_at)}
                      </td>

                      <td className="px-4 py-3 font-mono text-xs">
                        {formatDateTime(s.end_at)}
                      </td>

                      <td className="px-4 py-3 font-mono text-center font-bold">
                        {s.priority}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleToggleActive(s.id, s.is_active)}
                            className={`px-2.5 py-1 text-xs font-mono font-bold border border-[#111111] ${
                              s.is_active ? "bg-[#F5F0E8] hover:bg-[#E0DCD3]" : "bg-[#FF5C00]"
                            }`}
                          >
                            {s.is_active ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                          <button
                            onClick={() => handleDelete(s.id, s.name)}
                            className="nb-button-danger px-2.5 py-1 text-xs"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Buat Jadwal Baru */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          onKeyDown={(e) => e.key === "Escape" && setShowCreateModal(false)}
          className="fixed inset-0 z-50 bg-[#111111]/70 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="nb-box bg-[#FFFFFF] max-w-lg w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b-2 border-[#111111] pb-3">
              <h2 className="text-lg font-bold">Buat Jadwal Tayang Baru</h2>
              <button
                onClick={() => setShowCreateModal(false)}
                className="font-mono text-sm font-bold px-2 py-0.5 border border-[#111111] hover:bg-[#F5F0E8]"
              >
                [ESC]
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="border-2 border-[#D7263D] bg-[#FFFFFF] p-3 text-xs text-[#D7263D] font-medium shadow-[2px_2px_0px_#D7263D]"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateSchedule} className="space-y-4 text-sm">
              <div className="space-y-1">
                <label className="block font-bold text-xs uppercase">Nama Jadwal</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Jadwal Siaran Pagi Piket"
                  className="w-full py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm"
                  autoFocus
                />
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-xs uppercase">Pilih Playlist</label>
                <select
                  required
                  value={playlistId}
                  onChange={(e) => setPlaylistId(e.target.value)}
                  className="w-full py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm font-mono"
                >
                  {playlists.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block font-bold text-xs uppercase">Waktu Mulai (WIB)</label>
                  <input
                    type="datetime-local"
                    required
                    value={startAtLocal}
                    onChange={(e) => setStartAtLocal(e.target.value)}
                    className="w-full py-2 px-3 border-2 border-[#111111] bg-[#F5F0E8] text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-xs uppercase">Waktu Selesai (WIB, Opsional)</label>
                  <input
                    type="datetime-local"
                    value={endAtLocal}
                    onChange={(e) => setEndAtLocal(e.target.value)}
                    className="w-full py-2 px-3 border-2 border-[#111111] bg-[#F5F0E8] text-xs font-mono"
                  />
                  <span className="block text-[10px] text-[#5C5C5C]">
                    Kosongkan jika tayang tanpa batas akhir (DEC-015).
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block font-bold text-xs uppercase">Prioritas</label>
                  <input
                    type="number"
                    value={priority}
                    onChange={(e) => setPriority(parseInt(e.target.value, 10))}
                    className="w-full py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm font-mono"
                  />
                  <span className="block text-[10px] text-[#5C5C5C]">
                    Angka lebih besar menang saat jadwal bertumpukan.
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-6">
                  <input
                    type="checkbox"
                    id="is_active_check"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="w-4 h-4 border-2 border-[#111111]"
                  />
                  <label htmlFor="is_active_check" className="text-xs font-bold cursor-pointer">
                    Jadwal Langsung Aktif
                  </label>
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-[#111111]">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="nb-button-secondary px-4 py-2 text-xs"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="nb-button-primary px-5 py-2 text-xs disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : "Simpan Jadwal"}
                </button>
              </div>
            </form>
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
