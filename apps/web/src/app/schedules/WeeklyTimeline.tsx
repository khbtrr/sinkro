"use client";

import { useEffect, useState, useCallback } from "react";
import { addDaysToDateStr, getMondayOfWibWeek, getWibParts } from "@sinkro/shared";
import {
  formatShortWibDate,
  minutesToHm,
  type DayTimelineBlock,
  type GroupOption,
  type WeekTimelineResponseData,
} from "./types";

interface WeeklyTimelineProps {
  groups: GroupOption[];
  refreshKey: number;
  onEditScheduleId: (scheduleId: string) => void;
}

const DAY_LABELS = [
  { iso: 1, short: "Sen", full: "Senin" },
  { iso: 2, short: "Sel", full: "Selasa" },
  { iso: 3, short: "Rab", full: "Rabu" },
  { iso: 4, short: "Kam", full: "Kamis" },
  { iso: 5, short: "Jum", full: "Jumat" },
  { iso: 6, short: "Sab", full: "Sabtu" },
  { iso: 7, short: "Min", full: "Minggu" },
] as const;

const HOUR_MARKS = [0, 3, 6, 9, 12, 15, 18, 21, 24] as const;
const TIMELINE_HEIGHT_PX = 720; // 0.5px per menit

export function WeeklyTimeline({
  groups,
  refreshKey,
  onEditScheduleId,
}: WeeklyTimelineProps) {
  const [weekAnchorDate, setWeekAnchorDate] = useState<string>(() =>
    getMondayOfWibWeek(getWibParts(new Date()).dateStr)
  );
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [mobileDayIso, setMobileDayIso] = useState<number>(() => getWibParts(new Date()).isoDay);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<WeekTimelineResponseData | null>(null);
  const [activeBlock, setActiveBlock] = useState<DayTimelineBlock | null>(null);

  const fetchTimeline = useCallback(async () => {
    try {
      setError(null);
      setLoading(true);
      const params = new URLSearchParams({ week: weekAnchorDate });
      if (selectedGroupId) {
        params.set("group_id", selectedGroupId);
      }

      const res = await fetch(`/api/v1/admin/schedules/timeline?${params.toString()}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error?.message || "Gagal memuat timeline mingguan.");
      }
      setTimeline(json.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan saat memuat timeline.");
    } finally {
      setLoading(false);
    }
  }, [weekAnchorDate, selectedGroupId]);

  useEffect(() => {
    fetchTimeline();
  }, [fetchTimeline, refreshKey]);

  const handlePrevWeek = () => setWeekAnchorDate((w) => addDaysToDateStr(w, -7));
  const handleNextWeek = () => setWeekAnchorDate((w) => addDaysToDateStr(w, 7));
  const handleThisWeek = () => setWeekAnchorDate(getMondayOfWibWeek(getWibParts(new Date()).dateStr));

  const mobileSelectedDay =
    timeline?.days.find((d) => d.iso_day === mobileDayIso) || timeline?.days[0] || null;

  return (
    <div className="space-y-4">
      {/* Toolbar Perspektif & Navigasi Minggu */}
      <div className="nb-box p-4 bg-[#FFFFFF] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <label htmlFor="timeline_perspective" className="text-xs font-mono font-bold uppercase">
            Perspektif:
          </label>
          <select
            id="timeline_perspective"
            value={selectedGroupId}
            onChange={(e) => setSelectedGroupId(e.target.value)}
            className="min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-xs font-mono font-bold"
          >
            <option value="">Semua TV (Global)</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                Grup: {g.name} ({g.member_count} TV)
              </option>
            ))}
          </select>

          {timeline && (
            <span className="text-xs font-mono text-[#5C5C5C]">
              Slot kosong:{" "}
              <strong className="text-[#111111]">
                {timeline.fallback.playlist_name || "Layar Standby"}
              </strong>{" "}
              ({timeline.fallback.source})
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrevWeek}
            className="min-h-[44px] px-3 py-2 border-2 border-[#111111] bg-[#FFFFFF] hover:bg-[#F5F0E8] text-xs font-mono font-bold"
          >
            &lt; Minggu Lalu
          </button>
          <button
            type="button"
            onClick={handleThisWeek}
            className="min-h-[44px] px-3 py-2 border-2 border-[#111111] bg-[#F5F0E8] hover:bg-[#E0DCD3] text-xs font-mono font-bold"
          >
            Minggu Ini
          </button>
          <button
            type="button"
            onClick={handleNextWeek}
            className="min-h-[44px] px-3 py-2 border-2 border-[#111111] bg-[#FFFFFF] hover:bg-[#F5F0E8] text-xs font-mono font-bold"
          >
            Minggu Depan &gt;
          </button>
        </div>
      </div>

      {timeline && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#5C5C5C]">
          <span>
            Rentang Kalender WIB:{" "}
            <strong className="text-[#111111]">
              {formatShortWibDate(timeline.week_start)} s/d {formatShortWibDate(timeline.week_end)}
            </strong>
          </span>
          <span>Klik blok jadwal untuk melihat konflik dan mengedit jadwal.</span>
        </div>
      )}

      {error && (
        <div role="alert" className="nb-box p-4 border-[#D7263D] text-xs text-[#B01C2E] font-bold">
          {error}
        </div>
      )}

      {loading && !error && (
        <div className="nb-box p-6 space-y-3" aria-busy="true">
          <p className="text-xs font-mono font-bold text-[#5C5C5C]">Memuat timeline mingguan...</p>
          <div className="h-48 bg-[#E0DCD3] animate-pulse w-full" />
        </div>
      )}

      {/* Desktop 7-Column Grid (>=1024px) */}
      {!loading && !error && timeline && (
        <>
          <div className="hidden lg:block nb-box overflow-hidden bg-[#FFFFFF]">
            <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] bg-[#111111] text-[#FFFFFF] text-xs font-mono uppercase">
              <div className="p-2.5 border-r border-[#333333] text-center">WIB</div>
              {timeline.days.map((day) => {
                const label = DAY_LABELS.find((l) => l.iso === day.iso_day)!;
                return (
                  <div key={day.date} className="p-2.5 border-r border-[#333333] last:border-r-0">
                    <div className="font-bold">{label.full}</div>
                    <div className="text-[11px] text-[#E0DCD3]">{day.date.slice(5)}</div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))]">
              {/* Kolom sumbu jam */}
              <div
                className="relative border-r-2 border-[#111111] bg-[#F5F0E8]"
                style={{ height: `${TIMELINE_HEIGHT_PX}px` }}
              >
                {HOUR_MARKS.map((h) => {
                  const topPx = (h * 60 / 1440) * TIMELINE_HEIGHT_PX;
                  return (
                    <div
                      key={h}
                      className="absolute inset-x-0 px-1.5 text-[10px] font-mono text-[#5C5C5C]"
                      style={{ top: `${Math.min(TIMELINE_HEIGHT_PX - 14, topPx)}px` }}
                    >
                      {String(h).padStart(2, "0")}:00
                    </div>
                  );
                })}
              </div>

              {/* 7 Kolom Hari */}
              {timeline.days.map((day) => (
                <div
                  key={day.date}
                  className="relative border-r border-[#111111] last:border-r-0 bg-[#FFFFFF]"
                  style={{ height: `${TIMELINE_HEIGHT_PX}px` }}
                >
                  {HOUR_MARKS.slice(1, -1).map((h) => (
                    <div
                      key={h}
                      className="absolute inset-x-0 border-t border-dashed border-[#E0DCD3]"
                      style={{ top: `${(h * 60 / 1440) * TIMELINE_HEIGHT_PX}px` }}
                    />
                  ))}

                  {day.blocks.map((blk) => {
                    const topPx = (blk.start_minute / 1440) * TIMELINE_HEIGHT_PX;
                    const rawHeight = ((blk.end_minute - blk.start_minute) / 1440) * TIMELINE_HEIGHT_PX;
                    const heightPx = Math.max(24, rawHeight);
                    const isGroupSpecific = !blk.winner.target_all;

                    return (
                      <button
                        key={`${blk.date}-${blk.start_minute}-${blk.winner.schedule_id}`}
                        type="button"
                        onClick={() => setActiveBlock(blk)}
                        style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                        className={`absolute inset-x-1 p-1.5 text-left border-2 border-[#111111] overflow-hidden transition-colors cursor-pointer ${
                          isGroupSpecific
                            ? "bg-[#FFFFFF] hover:bg-[#F5F0E8]"
                            : "bg-[#F5F0E8] hover:bg-[#E0DCD3]"
                        }`}
                        title={`${blk.winner.name} (${minutesToHm(blk.start_minute)}-${minutesToHm(
                          blk.end_minute
                        )} WIB)`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-[11px] font-bold leading-tight truncate text-[#111111]">
                            {blk.winner.name}
                          </span>
                          {blk.overridden.length > 0 && (
                            <span className="shrink-0 px-1 py-0.2 border border-[#111111] bg-[#E0A800] text-[#111111] text-[10px] font-mono font-bold">
                              +{blk.overridden.length} tertimpa
                            </span>
                          )}
                        </div>
                        {heightPx >= 42 && (
                          <div className="text-[10px] font-mono text-[#5C5C5C] truncate mt-0.5">
                            {minutesToHm(blk.start_minute)}-{minutesToHm(blk.end_minute)} |{" "}
                            {isGroupSpecific ? "GRUP" : "GLOBAL"} | {blk.winner.playlist_name}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Mobile & Tablet One-Day View (<1024px) */}
          <div className="lg:hidden space-y-3">
            <div className="grid grid-cols-7 border-2 border-[#111111] bg-[#FFFFFF]">
              {DAY_LABELS.map((d) => {
                const isSelected = d.iso === mobileDayIso;
                return (
                  <button
                    key={d.iso}
                    type="button"
                    onClick={() => setMobileDayIso(d.iso)}
                    className={`min-h-[44px] py-2 px-1 text-xs font-mono font-bold border-r border-[#111111] last:border-r-0 ${
                      isSelected ? "bg-[#111111] text-[#FFFFFF]" : "bg-[#FFFFFF] text-[#111111]"
                    }`}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>

            {mobileSelectedDay && (
              <div className="nb-box bg-[#FFFFFF] overflow-hidden">
                <div className="bg-[#111111] text-[#FFFFFF] px-4 py-2.5 text-xs font-mono font-bold flex justify-between">
                  <span>{DAY_LABELS.find((l) => l.iso === mobileSelectedDay.iso_day)?.full}</span>
                  <span>{mobileSelectedDay.date}</span>
                </div>

                {mobileSelectedDay.blocks.length === 0 ? (
                  <div className="p-6 text-center text-xs font-mono text-[#5C5C5C]">
                    Tidak ada jadwal aktif pada hari ini. TV memutar{" "}
                    <strong className="text-[#111111]">
                      {timeline.fallback.playlist_name || "Layar Standby"}
                    </strong>
                    .
                  </div>
                ) : (
                  <div className="divide-y-2 divide-[#111111]">
                    {mobileSelectedDay.blocks.map((blk) => (
                      <button
                        key={`${blk.date}-${blk.start_minute}-${blk.winner.schedule_id}`}
                        type="button"
                        onClick={() => setActiveBlock(blk)}
                        className="w-full min-h-[56px] p-4 text-left hover:bg-[#F5F0E8] flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="font-mono text-xs font-bold text-[#111111]">
                            {minutesToHm(blk.start_minute)} - {minutesToHm(blk.end_minute)} WIB
                          </div>
                          <div className="text-sm font-bold truncate">{blk.winner.name}</div>
                          <div className="text-xs font-mono text-[#5C5C5C] truncate">
                            Playlist: {blk.winner.playlist_name} ({blk.winner.target_all ? "Global" : "Grup"})
                          </div>
                        </div>

                        {blk.overridden.length > 0 && (
                          <span className="shrink-0 px-2 py-0.5 border border-[#111111] bg-[#E0A800] text-[#111111] text-xs font-mono font-bold">
                            +{blk.overridden.length} tertimpa
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* Dialog Rincian Segmen & Klik-untuk-Edit */}
      {activeBlock && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="slot-detail-title"
          onKeyDown={(e) => e.key === "Escape" && setActiveBlock(null)}
          className="fixed inset-0 z-50 bg-[#111111]/70 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="nb-box bg-[#FFFFFF] max-w-lg w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b-2 border-[#111111] pb-3">
              <div>
                <h3 id="slot-detail-title" className="text-base font-bold">
                  Rincian Slot ({activeBlock.date})
                </h3>
                <p className="text-xs font-mono text-[#5C5C5C]">
                  {minutesToHm(activeBlock.start_minute)} - {minutesToHm(activeBlock.end_minute)} WIB
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveBlock(null)}
                className="min-h-[44px] min-w-[44px] font-mono text-xs font-bold px-2.5 py-1 border-2 border-[#111111] hover:bg-[#F5F0E8]"
              >
                [ESC]
              </button>
            </div>

            {/* Pemenang */}
            <div className="border-2 border-[#111111] p-4 bg-[#F5F0E8] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2 py-0.5 border border-[#111111] bg-[#1F9D55] text-[#111111] text-xs font-mono font-bold">
                  PEMENANG ({activeBlock.winner.schedule_type})
                </span>
                <span className="text-xs font-mono font-bold">
                  Prio {activeBlock.winner.priority}
                </span>
              </div>
              <div className="text-base font-bold">{activeBlock.winner.name}</div>
              <div className="text-xs font-mono text-[#5C5C5C]">
                Playlist: {activeBlock.winner.playlist_name} | Target:{" "}
                {activeBlock.winner.target_all ? "Semua TV" : "Grup Spesifik"}
              </div>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const targetId = activeBlock.winner.schedule_id;
                    setActiveBlock(null);
                    onEditScheduleId(targetId);
                  }}
                  className="nb-button-primary min-h-[44px] px-4 py-2 text-xs font-mono"
                >
                  Edit Jadwal Pemenang
                </button>
              </div>
            </div>

            {/* Jadwal Tertimpa */}
            {activeBlock.overridden.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-mono font-bold uppercase text-[#111111]">
                  Jadwal yang Tertimpa ({activeBlock.overridden.length})
                </h4>
                <div className="border-2 border-[#111111] divide-y divide-[#111111] bg-[#FFFFFF]">
                  {activeBlock.overridden.map((loser) => (
                    <div key={loser.schedule_id} className="p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold">{loser.name}</div>
                          <div className="text-xs font-mono text-[#5C5C5C]">
                            {loser.playlist_name} | Prio {loser.priority} |{" "}
                            {loser.target_all ? "Global" : "Grup"}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const targetId = loser.schedule_id;
                            setActiveBlock(null);
                            onEditScheduleId(targetId);
                          }}
                          className="nb-button-secondary min-h-[44px] px-3 py-1.5 text-xs font-mono shrink-0"
                        >
                          Edit Jadwal
                        </button>
                      </div>
                      <div className="text-xs font-mono text-[#B01C2E] font-bold">
                        {loser.reason}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
