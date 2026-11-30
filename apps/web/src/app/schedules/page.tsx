"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { ConfirmModal } from "../../components/ConfirmModal";

interface ScheduleTargetGroup {
  id: string;
  name: string;
}

interface ScheduleItem {
  id: string;
  name: string;
  playlist_id: string;
  playlist_name: string;
  start_at: string;
  end_at: string | null;
  priority: number;
  is_active: boolean;
  target_all: boolean;
  targets: ScheduleTargetGroup[];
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

interface GroupOption {
  id: string;
  name: string;
  member_count: number;
}

export default function SchedulesPage() {
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [activeInfo, setActiveInfo] = useState<ActiveBroadcastInfo | null>(null);
  const [playlists, setPlaylists] = useState<PlaylistOption[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Form State
  const [name, setName] = useState("");
  const [playlistId, setPlaylistId] = useState("");
  const [startAtLocal, setStartAtLocal] = useState("");
  const [endAtLocal, setEndAtLocal] = useState("");
  const [priority, setPriority] = useState(10);
  const [isActive, setIsActive] = useState(true);
  const [targetAll, setTargetAll] = useState(true);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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

  const fetchSchedules = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/v1/admin/schedules");
      if (!res.ok) {
        if (res.status === 401) {
          throw new Error("Silakan masuk dengan akun Admin atau Operator untuk melihat jadwal tayang.");
        }
        throw new Error("Gagal memuat daftar jadwal tayang dari server.");
      }
      const json = await res.json();
      setSchedules(json.data || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan saat memuat jadwal.");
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

  const fetchPlaylistsAndGroups = useCallback(async () => {
    try {
      const [plRes, grpRes] = await Promise.all([
        fetch("/api/v1/admin/playlists"),
        fetch("/api/v1/admin/groups"),
      ]);
      if (plRes.ok) {
        const json = await plRes.json();
        const list = json.data || [];
        setPlaylists(list);
        if (list.length > 0 && !playlistId) {
          setPlaylistId(list[0].id);
        }
      }
      if (grpRes.ok) {
        const grpJson = await grpRes.json();
        setGroups(grpJson.data || []);
      }
    } catch (err) {
      console.error("Gagal memuat opsi playlist/grup:", err);
    }
  }, [playlistId]);

  useEffect(() => {
    fetchSchedules();
    fetchActiveBroadcast();
    fetchPlaylistsAndGroups();
  }, [fetchSchedules, fetchActiveBroadcast, fetchPlaylistsAndGroups]);

  const toggleGroupSelection = (groupId: string) => {
    setSelectedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim() || !playlistId || !startAtLocal) {
      setFormError("Nama jadwal, playlist, dan waktu mulai wajib diisi.");
      return;
    }

    if (!targetAll && selectedGroupIds.length === 0) {
      setFormError("Pilih minimal satu grup TV apabila jadwal tidak ditargetkan ke Semua TV.");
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
          target_all: targetAll,
          group_ids: targetAll ? [] : selectedGroupIds,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Gagal membuat jadwal tayang.");
      }

      setName("");
      setStartAtLocal("");
      setEndAtLocal("");
      setTargetAll(true);
      setSelectedGroupIds([]);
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
      setConfirmModal({
        isOpen: true,
        title: "Gagal Mengubah Status Jadwal",
        message: err instanceof Error ? err.message : "Terjadi kesalahan saat mengubah status jadwal.",
        confirmText: "Tutup",
        alertOnly: true,
        isDestructive: true,
        onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
      });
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
            Atur kalender penayangan playlist ke seluruh TV atau ke grup lokasi tertentu (Waktu WIB).
          </p>
        </div>
        {schedules.length > 0 && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="nb-button-primary min-h-[44px] px-4 py-2 text-sm"
          >
            + Buat Jadwal Baru
          </button>
        )}
      </div>

      {/* Banner Siaran Global Saat Ini */}
      <div className="nb-box p-5 bg-[#FFFFFF] border-2 border-[#111111] shadow-[4px_4px_0px_#111111]">
        <h2 className="text-xs font-mono uppercase tracking-wider text-[#5C5C5C] font-bold mb-2">
          STATUS SIARAN GLOBAL SAAT INI
        </h2>
        {activeInfo?.mode === "SCHEDULED" && activeInfo.schedule && activeInfo.playlist && (
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs px-2 py-0.5 border border-[#111111] bg-[#1F9D55] text-[#111111] font-bold">
                  ● SEDANG TAYANG (JADWAL GLOBAL)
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
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs px-2 py-0.5 border border-[#111111] bg-[#FF5C00] text-[#111111] font-bold">
                  ● DEFAULT GLOBAL AKTIF
                </span>
                <span className="font-bold text-base">{activeInfo.playlist.name}</span>
              </div>
              <p className="text-xs text-[#5C5C5C] font-mono mt-1">
                Tidak ada jadwal global pada jam ini. TV yang memiliki jadwal atau default grup tetap mengikuti pengaturan grupnya.
              </p>
            </div>
          </div>
        )}

        {activeInfo?.mode === "NONE" && (
          <div className="text-xs text-[#5C5C5C] font-mono">
            ○ Tidak ada jadwal global aktif dan belum ada playlist default global yang diatur.
          </div>
        )}
      </div>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="border-2 border-[#D7263D] bg-[#FFFFFF] p-4 text-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-[4px_4px_0px_#D7263D]"
        >
          <div className="text-[#B01C2E]">
            <strong className="font-mono uppercase mr-2">GAGAL MEMUAT:</strong>
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              fetchSchedules();
            }}
            className="nb-button-secondary min-h-[44px] px-4 py-2 text-xs shrink-0"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Loading State */}
      {loading && !error && (
        <div className="nb-box p-8 space-y-3" aria-busy="true">
          <p className="text-xs font-mono font-bold text-[#5C5C5C]">Memuat daftar jadwal tayang...</p>
          <div className="h-10 bg-[#E0DCD3] animate-pulse w-full" />
          <div className="h-10 bg-[#E0DCD3] animate-pulse w-full" />
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && schedules.length === 0 && (
        <div className="nb-box p-10 text-center space-y-4">
          <h3 className="text-lg font-bold">Belum ada jadwal tayang</h3>
          <p className="text-sm text-[#5C5C5C] max-w-md mx-auto">
            Buat jadwal siaran dengan menentukan target grup TV, waktu mulai, waktu selesai, dan prioritas penayangan.
          </p>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="nb-button-primary min-h-[44px] px-5 py-2.5 text-sm"
          >
            Buat Jadwal Pertama
          </button>
        </div>
      )}

      {/* Tabel Data Jadwal */}
      {!loading && !error && schedules.length > 0 && (
        <div className="nb-box overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#111111] text-[#FFFFFF] text-xs font-mono uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Nama Jadwal</th>
                  <th className="px-4 py-3">Target TV</th>
                  <th className="px-4 py-3">Playlist Ditayangkan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Waktu Mulai (WIB)</th>
                  <th className="px-4 py-3">Waktu Selesai (WIB)</th>
                  <th className="px-4 py-3 text-center">Prioritas</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-[#111111] bg-[#FFFFFF]">
                {schedules.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F5F0E8] transition-colors">
                    <td className="px-4 py-3 font-semibold">
                      {s.name}
                      <span className="block text-xs font-mono text-[#5C5C5C] font-normal">
                        {s.is_active ? "Status: Aktif" : "Status: Dinonaktifkan"}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      {s.target_all ? (
                        <span className="inline-block font-mono text-xs font-bold px-2 py-0.5 border border-[#111111] bg-[#F5F0E8] text-[#111111]">
                          SEMUA TV
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {(s.targets || []).map((grp) => (
                            <span
                              key={grp.id}
                              className="inline-block font-mono text-xs font-bold px-2 py-0.5 border border-[#111111] bg-[#FFFFFF] text-[#111111]"
                            >
                              {grp.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3 font-medium">
                      {s.playlist_name}
                    </td>

                    <td className="px-4 py-3">
                      <span
                        className={`font-mono text-xs font-bold px-2 py-0.5 border border-[#111111] ${
                          s.status_label === "Sedang Tayang"
                            ? "bg-[#1F9D55] text-[#111111]"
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
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(s.id, s.is_active)}
                          className={`min-h-[44px] px-3 py-1.5 text-xs font-mono font-bold border-2 border-[#111111] ${
                            s.is_active ? "bg-[#F5F0E8] hover:bg-[#E0DCD3]" : "bg-[#FF5C00] text-[#111111]"
                          }`}
                        >
                          {s.is_active ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s.id, s.name)}
                          className="nb-button-danger min-h-[44px] px-3 py-1.5 text-xs"
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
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
          aria-labelledby="create-schedule-title"
          onKeyDown={(e) => e.key === "Escape" && setShowCreateModal(false)}
          className="fixed inset-0 z-50 bg-[#111111]/70 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="nb-box bg-[#FFFFFF] max-w-lg w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b-2 border-[#111111] pb-3">
              <h2 id="create-schedule-title" className="text-lg font-bold">
                Buat Jadwal Tayang Baru
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="min-h-[44px] min-w-[44px] font-mono text-xs font-bold px-2.5 py-1 border-2 border-[#111111] hover:bg-[#F5F0E8]"
              >
                [ESC]
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="border-2 border-[#D7263D] bg-[#FFFFFF] p-3 text-xs text-[#B01C2E] font-bold shadow-[2px_2px_0px_#D7263D]"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateSchedule} className="space-y-4 text-sm">
              <div className="space-y-1">
                <label htmlFor="sched_name" className="block font-bold text-xs uppercase">
                  Nama Jadwal
                </label>
                <input
                  id="sched_name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Jadwal Siaran Pagi Lobi"
                  className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm"
                  autoFocus
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="sched_playlist" className="block font-bold text-xs uppercase">
                  Pilih Playlist
                </label>
                <select
                  id="sched_playlist"
                  required
                  value={playlistId}
                  onChange={(e) => setPlaylistId(e.target.value)}
                  className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm font-mono"
                >
                  {playlists.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Field Target TV (V2.0) */}
              <fieldset className="space-y-2 border-2 border-[#111111] p-3 bg-[#F5F0E8]">
                <legend className="px-1.5 font-bold text-xs uppercase bg-[#FFFFFF] border border-[#111111]">
                  Target Penayangan
                </legend>
                <div className="flex flex-col sm:flex-row gap-2">
                  <label className="min-h-[44px] flex-1 flex items-center gap-2.5 px-3 py-2 border-2 border-[#111111] bg-[#FFFFFF] cursor-pointer">
                    <input
                      type="radio"
                      name="schedule_target_mode"
                      checked={targetAll}
                      onChange={() => setTargetAll(true)}
                      className="w-4 h-4 accent-[#111111]"
                    />
                    <span className="text-xs font-bold">Semua TV (Global)</span>
                  </label>
                  <label className="min-h-[44px] flex-1 flex items-center gap-2.5 px-3 py-2 border-2 border-[#111111] bg-[#FFFFFF] cursor-pointer">
                    <input
                      type="radio"
                      name="schedule_target_mode"
                      checked={!targetAll}
                      onChange={() => setTargetAll(false)}
                      className="w-4 h-4 accent-[#111111]"
                    />
                    <span className="text-xs font-bold">Grup TV Tertentu</span>
                  </label>
                </div>

                {!targetAll && (
                  <div className="pt-2 space-y-1.5">
                    {groups.length === 0 ? (
                      <p className="text-xs text-[#5C5C5C]">
                        Belum ada grup TV terdaftar. Buat grup terlebih dahulu di halaman{" "}
                        <Link href="/groups" className="underline font-bold text-[#111111]">
                          Grup TV
                        </Link>
                        .
                      </p>
                    ) : (
                      <div className="border-2 border-[#111111] bg-[#FFFFFF] divide-y divide-[#111111] max-h-40 overflow-y-auto">
                        {groups.map((grp) => {
                          const checked = selectedGroupIds.includes(grp.id);
                          return (
                            <label
                              key={grp.id}
                              className="min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-[#F5F0E8]"
                            >
                              <span className="flex items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleGroupSelection(grp.id)}
                                  className="w-4 h-4 accent-[#111111]"
                                />
                                <span className="text-xs font-bold">{grp.name}</span>
                              </span>
                              <span className="text-[11px] font-mono text-[#5C5C5C]">
                                {grp.member_count} TV
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </fieldset>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label htmlFor="sched_start" className="block font-bold text-xs uppercase">
                    Waktu Mulai (WIB)
                  </label>
                  <input
                    id="sched_start"
                    type="datetime-local"
                    required
                    value={startAtLocal}
                    onChange={(e) => setStartAtLocal(e.target.value)}
                    className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#F5F0E8] text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="sched_end" className="block font-bold text-xs uppercase">
                    Waktu Selesai (WIB, Opsional)
                  </label>
                  <input
                    id="sched_end"
                    type="datetime-local"
                    value={endAtLocal}
                    onChange={(e) => setEndAtLocal(e.target.value)}
                    className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#F5F0E8] text-xs font-mono"
                  />
                  <span className="block text-[11px] text-[#5C5C5C]">
                    Kosongkan jika tayang tanpa batas akhir.
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label htmlFor="sched_prio" className="block font-bold text-xs uppercase">
                    Prioritas
                  </label>
                  <input
                    id="sched_prio"
                    type="number"
                    value={priority}
                    onChange={(e) => setPriority(parseInt(e.target.value || "0", 10))}
                    className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm font-mono"
                  />
                  <span className="block text-[11px] text-[#5C5C5C]">
                    Angka lebih besar menang; pada prioritas sama, jadwal grup mengalahkan global.
                  </span>
                </div>

                <div className="flex items-center pt-5">
                  <label
                    htmlFor="is_active_check"
                    className="min-h-[44px] inline-flex items-center gap-2.5 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      id="is_active_check"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="w-5 h-5 border-2 border-[#111111] accent-[#111111]"
                    />
                    <span className="text-xs font-bold">Jadwal Langsung Aktif</span>
                  </label>
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-3 border-t-2 border-[#111111]">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="nb-button-secondary min-h-[44px] px-4 py-2 text-xs"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="nb-button-primary min-h-[44px] px-5 py-2 text-xs disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : "Simpan Jadwal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        {...confirmModal}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
