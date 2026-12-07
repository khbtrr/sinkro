"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  isoUtcToWibDatetimeLocal,
  wibDatetimeLocalToIsoUtc,
  type GroupOption,
  type PlaylistOption,
  type ScheduleItem,
  type ScheduleType,
} from "./types";

interface ScheduleFormModalProps {
  isOpen: boolean;
  editingSchedule: ScheduleItem | null;
  playlists: PlaylistOption[];
  groups: GroupOption[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const DAY_BUTTONS = [
  { day: 1, label: "Sen" },
  { day: 2, label: "Sel" },
  { day: 3, label: "Rab" },
  { day: 4, label: "Kam" },
  { day: 5, label: "Jum" },
  { day: 6, label: "Sab" },
  { day: 7, label: "Min" },
] as const;

export function ScheduleFormModal({
  isOpen,
  editingSchedule,
  playlists,
  groups,
  onClose,
  onSaved,
}: ScheduleFormModalProps) {
  const [name, setName] = useState("");
  const [playlistId, setPlaylistId] = useState("");
  const [scheduleType, setScheduleType] = useState<ScheduleType>("ONCE");

  // ONCE fields
  const [startAtLocal, setStartAtLocal] = useState("");
  const [endAtLocal, setEndAtLocal] = useState("");

  // WEEKLY fields
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]);
  const [dailyStartTime, setDailyStartTime] = useState("08:00");
  const [dailyEndTime, setDailyEndTime] = useState("17:00");
  const [endOfDay, setEndOfDay] = useState(false);
  const [validFrom, setValidFrom] = useState("");
  const [validUntil, setValidUntil] = useState("");

  // Target & Meta
  const [priority, setPriority] = useState(10);
  const [isActive, setIsActive] = useState(true);
  const [targetAll, setTargetAll] = useState(true);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);

    if (editingSchedule) {
      setName(editingSchedule.name);
      setPlaylistId(editingSchedule.playlist_id);
      setScheduleType(editingSchedule.schedule_type || "ONCE");
      setStartAtLocal(isoUtcToWibDatetimeLocal(editingSchedule.start_at));
      setEndAtLocal(isoUtcToWibDatetimeLocal(editingSchedule.end_at));

      setDaysOfWeek(
        editingSchedule.days_of_week?.length > 0 ? editingSchedule.days_of_week : [1, 2, 3, 4, 5]
      );
      setDailyStartTime(editingSchedule.daily_start_time || "08:00");
      if (editingSchedule.daily_end_time === "24:00") {
        setEndOfDay(true);
        setDailyEndTime("23:59");
      } else {
        setEndOfDay(false);
        setDailyEndTime(editingSchedule.daily_end_time || "17:00");
      }
      setValidFrom(editingSchedule.valid_from || "");
      setValidUntil(editingSchedule.valid_until || "");
      setPriority(editingSchedule.priority);
      setIsActive(editingSchedule.is_active);
      setTargetAll(editingSchedule.target_all);
      setSelectedGroupIds((editingSchedule.targets || []).map((t) => t.id));
    } else {
      setName("");
      setPlaylistId(playlists[0]?.id || "");
      setScheduleType("ONCE");
      setStartAtLocal("");
      setEndAtLocal("");
      setDaysOfWeek([1, 2, 3, 4, 5]);
      setDailyStartTime("08:00");
      setDailyEndTime("17:00");
      setEndOfDay(false);
      setValidFrom("");
      setValidUntil("");
      setPriority(10);
      setIsActive(true);
      setTargetAll(true);
      setSelectedGroupIds([]);
    }
  }, [isOpen, editingSchedule, playlists]);

  if (!isOpen) return null;

  const toggleDay = (day: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  };

  const toggleGroupSelection = (groupId: string) => {
    setSelectedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim() || !playlistId) {
      setFormError("Nama jadwal dan playlist wajib diisi.");
      return;
    }

    if (!targetAll && selectedGroupIds.length === 0) {
      setFormError("Pilih minimal satu grup TV apabila jadwal tidak ditargetkan ke Semua TV.");
      return;
    }

    const payload: Record<string, unknown> = {
      name: name.trim(),
      playlist_id: playlistId,
      schedule_type: scheduleType,
      priority: Number.isFinite(priority) ? priority : 0,
      is_active: isActive,
      target_all: targetAll,
      group_ids: targetAll ? [] : selectedGroupIds,
    };

    if (scheduleType === "ONCE") {
      if (!startAtLocal) {
        setFormError("Waktu mulai (WIB) wajib diisi untuk jadwal sekali-jalan.");
        return;
      }
      const startIso = wibDatetimeLocalToIsoUtc(startAtLocal);
      const endIso = endAtLocal ? wibDatetimeLocalToIsoUtc(endAtLocal) : null;
      if (endIso && new Date(endIso) <= new Date(startIso)) {
        setFormError("Waktu selesai harus lebih akhir dari waktu mulai.");
        return;
      }
      payload.start_at = startIso;
      payload.end_at = endIso;
    } else {
      if (daysOfWeek.length === 0) {
        setFormError("Pilih minimal satu hari tayang (Senin s/d Minggu).");
        return;
      }
      const effectiveEndHm = endOfDay ? "24:00" : dailyEndTime;
      if (!dailyStartTime || !effectiveEndHm) {
        setFormError("Jam mulai dan jam selesai harian wajib diisi.");
        return;
      }
      if (effectiveEndHm <= dailyStartTime) {
        setFormError(
          "Jam selesai harus lebih akhir dari jam mulai pada hari WIB yang sama (jadwal lintas tengah malam dibagi menjadi dua slot)."
        );
        return;
      }
      if (validFrom && validUntil && validUntil < validFrom) {
        setFormError("Tanggal berakhir tidak boleh lebih awal dari tanggal mulai berlaku.");
        return;
      }
      payload.days_of_week = daysOfWeek;
      payload.daily_start_time = dailyStartTime;
      payload.daily_end_time = effectiveEndHm;
      payload.valid_from = validFrom || null;
      payload.valid_until = validUntil || null;
    }

    setSubmitting(true);
    try {
      const url = editingSchedule
        ? `/api/v1/admin/schedules/${editingSchedule.id}`
        : "/api/v1/admin/schedules";
      const method = editingSchedule ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error?.message || "Gagal menyimpan jadwal tayang.");
      }

      await onSaved();
      onClose();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan jadwal.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-form-title"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="fixed inset-0 z-50 bg-[#111111]/70 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="nb-box bg-[#FFFFFF] max-w-xl w-full p-6 space-y-5 my-8 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b-2 border-[#111111] pb-3">
          <h2 id="schedule-form-title" className="text-lg font-bold">
            {editingSchedule ? `Edit Jadwal: ${editingSchedule.name}` : "Buat Jadwal Tayang Baru"}
          </h2>
          <button
            type="button"
            onClick={onClose}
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

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          <div className="space-y-1">
            <label htmlFor="sched_name" className="block font-bold text-xs uppercase">
              Nama Jadwal
            </label>
            <input
              id="sched_name"
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Siaran Rutin Apel Pagi"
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

          {/* Pemilih Jenis Jadwal: ONCE vs WEEKLY */}
          <fieldset className="space-y-2 border-2 border-[#111111] p-3 bg-[#F5F0E8]">
            <legend className="px-1.5 font-bold text-xs uppercase bg-[#FFFFFF] border border-[#111111]">
              Jenis Penjadwalan
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="min-h-[44px] flex items-center gap-2.5 px-3 py-2 border-2 border-[#111111] bg-[#FFFFFF] cursor-pointer">
                <input
                  type="radio"
                  name="schedule_type_mode"
                  checked={scheduleType === "ONCE"}
                  onChange={() => setScheduleType("ONCE")}
                  className="w-4 h-4 accent-[#111111]"
                />
                <span className="text-xs font-bold">Sekali Jalan (Tanggal Spesifik)</span>
              </label>
              <label className="min-h-[44px] flex items-center gap-2.5 px-3 py-2 border-2 border-[#111111] bg-[#FFFFFF] cursor-pointer">
                <input
                  type="radio"
                  name="schedule_type_mode"
                  checked={scheduleType === "WEEKLY"}
                  onChange={() => setScheduleType("WEEKLY")}
                  className="w-4 h-4 accent-[#111111]"
                />
                <span className="text-xs font-bold">Berulang Mingguan (Rutin)</span>
              </label>
            </div>
          </fieldset>

          {scheduleType === "ONCE" ? (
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
          ) : (
            <div className="space-y-4 border-2 border-[#111111] p-4 bg-[#FFFFFF]">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-xs uppercase">Hari Tayang (WIB)</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDaysOfWeek([1, 2, 3, 4, 5])}
                      className="px-2 py-1 border border-[#111111] bg-[#F5F0E8] hover:bg-[#E0DCD3] text-[11px] font-mono font-bold"
                    >
                      Sen-Jum
                    </button>
                    <button
                      type="button"
                      onClick={() => setDaysOfWeek([1, 2, 3, 4, 5, 6, 7])}
                      className="px-2 py-1 border border-[#111111] bg-[#F5F0E8] hover:bg-[#E0DCD3] text-[11px] font-mono font-bold"
                    >
                      Setiap Hari
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {DAY_BUTTONS.map((d) => {
                    const active = daysOfWeek.includes(d.day);
                    return (
                      <button
                        key={d.day}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleDay(d.day)}
                        className={`min-h-[44px] border-2 border-[#111111] text-xs font-mono font-bold transition-colors ${
                          active
                            ? "bg-[#111111] text-[#FFFFFF]"
                            : "bg-[#FFFFFF] text-[#111111] hover:bg-[#F5F0E8]"
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label htmlFor="weekly_start" className="block font-bold text-xs uppercase">
                    Jam Mulai Harian (WIB)
                  </label>
                  <input
                    id="weekly_start"
                    type="time"
                    required
                    value={dailyStartTime}
                    onChange={(e) => setDailyStartTime(e.target.value)}
                    className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#F5F0E8] text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="weekly_end" className="block font-bold text-xs uppercase">
                    Jam Selesai Harian (WIB)
                  </label>
                  <input
                    id="weekly_end"
                    type="time"
                    disabled={endOfDay}
                    value={endOfDay ? "23:59" : dailyEndTime}
                    onChange={(e) => setDailyEndTime(e.target.value)}
                    className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#F5F0E8] text-xs font-mono disabled:opacity-50"
                  />
                  <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={endOfDay}
                      onChange={(e) => setEndOfDay(e.target.checked)}
                      className="w-4 h-4 accent-[#111111]"
                    />
                    <span className="font-mono font-bold">Sampai Akhir Hari (24:00)</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label htmlFor="weekly_valid_from" className="block font-bold text-xs uppercase">
                    Berlaku Mulai Tanggal (Opsional)
                  </label>
                  <input
                    id="weekly_valid_from"
                    type="date"
                    value={validFrom}
                    onChange={(e) => setValidFrom(e.target.value)}
                    className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="weekly_valid_until" className="block font-bold text-xs uppercase">
                    Berlaku Sampai Tanggal (Opsional)
                  </label>
                  <input
                    id="weekly_valid_until"
                    type="date"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-xs font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Field Target TV */}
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
              onClick={onClose}
              className="nb-button-secondary min-h-[44px] px-4 py-2 text-xs"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="nb-button-primary min-h-[44px] px-5 py-2 text-xs disabled:opacity-50"
            >
              {submitting ? "Menyimpan..." : editingSchedule ? "Simpan Perubahan" : "Simpan Jadwal"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
