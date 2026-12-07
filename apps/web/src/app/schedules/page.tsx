"use client";

import { useEffect, useState, useCallback } from "react";
import { formatDaysOfWeekLabel } from "@sinkro/shared";
import { ConfirmModal } from "../../components/ConfirmModal";
import { ScheduleFormModal } from "./ScheduleFormModal";
import { ScheduleSimulator } from "./ScheduleSimulator";
import { WeeklyTimeline } from "./WeeklyTimeline";
import type { ClientOption, GroupOption, PlaylistOption, ScheduleItem } from "./types";

export default function SchedulesPage() {
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistOption[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"TABLE" | "TIMELINE">("TABLE");
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ScheduleItem | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);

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

  const fetchReferences = useCallback(async () => {
    try {
      const [plRes, grpRes, clRes] = await Promise.all([
        fetch("/api/v1/admin/playlists"),
        fetch("/api/v1/admin/groups"),
        fetch("/api/v1/admin/clients"),
      ]);
      if (plRes.ok) {
        const json = await plRes.json();
        setPlaylists(json.data || []);
      }
      if (grpRes.ok) {
        const grpJson = await grpRes.json();
        setGroups(grpJson.data || []);
      }
      if (clRes.ok) {
        const clJson = await clRes.json();
        setClients(clJson.data || []);
      }
    } catch (err) {
      console.error("Gagal memuat referensi playlist/grup/client:", err);
    }
  }, []);

  useEffect(() => {
    fetchSchedules();
    fetchReferences();
  }, [fetchSchedules, fetchReferences]);

  const handleAfterMutation = async () => {
    await fetchSchedules();
    setRefreshCounter((c) => c + 1);
  };

  const handleOpenCreate = () => {
    setEditingSchedule(null);
    setFormModalOpen(true);
  };

  const handleOpenEdit = (sched: ScheduleItem) => {
    setEditingSchedule(sched);
    setFormModalOpen(true);
  };

  const handleEditById = (scheduleId: string) => {
    const found = schedules.find((s) => s.id === scheduleId);
    if (found) {
      handleOpenEdit(found);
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

      await handleAfterMutation();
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

      await handleAfterMutation();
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
            Atur jadwal sekali-jalan atau rutin mingguan ke seluruh TV maupun grup lokasi tertentu (WIB).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex border-2 border-[#111111] bg-[#FFFFFF]">
            <button
              type="button"
              onClick={() => setViewMode("TABLE")}
              className={`min-h-[44px] px-3.5 py-2 text-xs font-mono font-bold ${
                viewMode === "TABLE" ? "bg-[#111111] text-[#FFFFFF]" : "bg-[#FFFFFF] text-[#111111]"
              }`}
            >
              Tabel Jadwal
            </button>
            <button
              type="button"
              onClick={() => setViewMode("TIMELINE")}
              className={`min-h-[44px] px-3.5 py-2 text-xs font-mono font-bold border-l-2 border-[#111111] ${
                viewMode === "TIMELINE"
                  ? "bg-[#111111] text-[#FFFFFF]"
                  : "bg-[#FFFFFF] text-[#111111]"
              }`}
            >
              Timeline Mingguan
            </button>
          </div>

          {schedules.length > 0 && (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="nb-button-primary min-h-[44px] px-4 py-2 text-sm"
            >
              + Buat Jadwal Baru
            </button>
          )}
        </div>
      </div>

      {/* Simulator Preview Tayangan (V2.1) */}
      <ScheduleSimulator groups={groups} clients={clients} refreshKey={refreshCounter} />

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
            Buat jadwal sekali-jalan atau jadwal rutin mingguan dengan memilih target grup TV, waktu tayang, dan prioritas.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="nb-button-primary min-h-[44px] px-5 py-2.5 text-sm"
          >
            Buat Jadwal Pertama
          </button>
        </div>
      )}

      {/* Mode Tabel Jadwal */}
      {!loading && !error && schedules.length > 0 && viewMode === "TABLE" && (
        <div className="nb-box overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#111111] text-[#FFFFFF] text-xs font-mono uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Nama Jadwal</th>
                  <th className="px-4 py-3">Target TV</th>
                  <th className="px-4 py-3">Playlist</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Waktu / Pola Tayang (WIB)</th>
                  <th className="px-4 py-3 text-center">Prioritas</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-[#111111] bg-[#FFFFFF]">
                {schedules.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F5F0E8] transition-colors">
                    <td className="px-4 py-3 font-semibold space-y-1">
                      <div>{s.name}</div>
                      <div className="flex items-center gap-1.5">
                        <span className="inline-block px-1.5 py-0.2 border border-[#111111] bg-[#F5F0E8] text-[10px] font-mono font-bold">
                          {s.schedule_type === "WEEKLY" ? "MINGGUAN" : "SEKALI"}
                        </span>
                        <span className="text-xs font-mono text-[#5C5C5C] font-normal">
                          {s.is_active ? "Aktif" : "Nonaktif"}
                        </span>
                      </div>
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

                    <td className="px-4 py-3 font-medium">{s.playlist_name}</td>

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
                      {s.schedule_type === "WEEKLY" ? (
                        <div className="space-y-0.5">
                          <div className="font-bold text-[#111111]">
                            {formatDaysOfWeekLabel(s.days_of_week)} | {s.daily_start_time} -{" "}
                            {s.daily_end_time} WIB
                          </div>
                          <div className="text-[11px] text-[#5C5C5C]">
                            Berlaku:{" "}
                            {s.valid_from || s.valid_until
                              ? `${s.valid_from || "..."} s/d ${s.valid_until || "..."}`
                              : "Tanpa batas tanggal"}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <div>Mulai: {formatDateTime(s.start_at)}</div>
                          <div className="text-[#5C5C5C]">Selesai: {formatDateTime(s.end_at)}</div>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3 font-mono text-center font-bold">{s.priority}</td>

                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(s)}
                          className="nb-button-secondary min-h-[44px] px-3 py-1.5 text-xs font-mono"
                        >
                          Edit
                        </button>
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

      {/* Mode Timeline Mingguan */}
      {!loading && !error && viewMode === "TIMELINE" && (
        <WeeklyTimeline
          groups={groups}
          refreshKey={refreshCounter}
          onEditScheduleId={handleEditById}
        />
      )}

      {/* Modal Buat & Edit Jadwal */}
      <ScheduleFormModal
        isOpen={formModalOpen}
        editingSchedule={editingSchedule}
        playlists={playlists}
        groups={groups}
        onClose={() => setFormModalOpen(false)}
        onSaved={handleAfterMutation}
      />

      <ConfirmModal
        {...confirmModal}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
