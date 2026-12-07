"use client";

import { useEffect, useState, useCallback } from "react";
import {
  isoUtcToWibDatetimeLocal,
  wibDatetimeLocalToIsoUtc,
  type ClientOption,
  type GroupOption,
  type PreviewResponseData,
} from "./types";

interface ScheduleSimulatorProps {
  groups: GroupOption[];
  clients: ClientOption[];
  refreshKey: number;
}

export function ScheduleSimulator({ groups, clients, refreshKey }: ScheduleSimulatorProps) {
  const [targetValue, setTargetValue] = useState<string>("GLOBAL");
  const [atLocal, setAtLocal] = useState<string>(() =>
    isoUtcToWibDatetimeLocal(new Date().toISOString())
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PreviewResponseData | null>(null);

  const runSimulation = useCallback(async () => {
    try {
      setError(null);
      setLoading(true);

      const params = new URLSearchParams();
      if (atLocal) {
        params.set("at", wibDatetimeLocalToIsoUtc(atLocal));
      }

      if (targetValue.startsWith("CLIENT:")) {
        params.set("client_id", targetValue.slice("CLIENT:".length));
      } else if (targetValue.startsWith("GROUP:")) {
        params.set("group_id", targetValue.slice("GROUP:".length));
      }

      const res = await fetch(`/api/v1/admin/schedules/preview?${params.toString()}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error?.message || "Gagal menjalankan simulasi tayangan.");
      }

      setResult(json.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan saat simulasi.");
    } finally {
      setLoading(false);
    }
  }, [targetValue, atLocal]);

  useEffect(() => {
    runSimulation();
  }, [runSimulation, refreshKey]);

  const setNowPreset = () => {
    setAtLocal(isoUtcToWibDatetimeLocal(new Date().toISOString()));
  };

  const setPlusOneHourPreset = () => {
    const baseMs = atLocal ? Date.parse(wibDatetimeLocalToIsoUtc(atLocal)) : Date.now();
    const nextIso = new Date(baseMs + 3600 * 1000).toISOString();
    setAtLocal(isoUtcToWibDatetimeLocal(nextIso));
  };

  const setTomorrowMorningPreset = () => {
    const nowWib = isoUtcToWibDatetimeLocal(new Date().toISOString()).slice(0, 10);
    const [y, m, d] = nowWib.split("-").map(Number);
    const tomorrowStr = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    setAtLocal(`${tomorrowStr}T08:00`);
  };

  const approvedClients = clients.filter((c) => c.status === "APPROVED");

  return (
    <section
      aria-label="Simulator Tayangan TV"
      className="nb-box p-5 bg-[#FFFFFF] border-2 border-[#111111] shadow-[4px_4px_0px_#111111] space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b-2 border-[#111111] pb-4">
        <div>
          <h2 className="text-xs font-mono uppercase tracking-wider text-[#5C5C5C] font-bold">
            SIMULATOR TAYANGAN TV (PREVIEW EVALUATOR)
          </h2>
          <p className="text-xs text-[#5C5C5C] mt-1">
            Uji playlist apa yang akan diputar oleh TV, Grup, atau Global pada waktu WIB tertentu.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:items-end gap-3">
          <div className="space-y-1">
            <label htmlFor="sim_target" className="block text-[11px] font-mono font-bold uppercase">
              Target Evaluasi
            </label>
            <select
              id="sim_target"
              value={targetValue}
              onChange={(e) => setTargetValue(e.target.value)}
              className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-xs font-mono font-bold"
            >
              <option value="GLOBAL">Semua TV (Global)</option>
              {groups.length > 0 && (
                <optgroup label="Grup TV">
                  {groups.map((g) => (
                    <option key={g.id} value={`GROUP:${g.id}`}>
                      Grup: {g.name} ({g.member_count} TV)
                    </option>
                  ))}
                </optgroup>
              )}
              {approvedClients.length > 0 && (
                <optgroup label="Perangkat TV">
                  {approvedClients.map((c) => (
                    <option key={c.id} value={`CLIENT:${c.id}`}>
                      TV: {c.device_name || "Tanpa Nama"}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="sim_at" className="block text-[11px] font-mono font-bold uppercase">
              Waktu Simulasi (WIB)
            </label>
            <input
              id="sim_at"
              type="datetime-local"
              value={atLocal}
              onChange={(e) => setAtLocal(e.target.value)}
              className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#F5F0E8] text-xs font-mono"
            />
          </div>

          <div className="sm:col-span-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={setNowPreset}
              className="min-h-[44px] px-3 py-2 border-2 border-[#111111] bg-[#F5F0E8] hover:bg-[#E0DCD3] text-xs font-mono font-bold"
            >
              Sekarang
            </button>
            <button
              type="button"
              onClick={setPlusOneHourPreset}
              className="min-h-[44px] px-3 py-2 border-2 border-[#111111] bg-[#F5F0E8] hover:bg-[#E0DCD3] text-xs font-mono font-bold"
            >
              +1 Jam
            </button>
            <button
              type="button"
              onClick={setTomorrowMorningPreset}
              className="min-h-[44px] px-3 py-2 border-2 border-[#111111] bg-[#F5F0E8] hover:bg-[#E0DCD3] text-xs font-mono font-bold"
            >
              Besok 08:00
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="border-2 border-[#D7263D] p-3 text-xs text-[#B01C2E] font-bold">
          {error}
        </div>
      )}

      {loading && !error && (
        <div className="space-y-2" aria-busy="true">
          <div className="h-6 bg-[#E0DCD3] animate-pulse w-1/3" />
          <div className="h-4 bg-[#E0DCD3] animate-pulse w-2/3" />
        </div>
      )}

      {!loading && !error && result && (
        <div className="space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {result.source === "SCHEDULE" && (
                  <span className="font-mono text-xs px-2 py-0.5 border border-[#111111] bg-[#1F9D55] text-[#111111] font-bold">
                    ● JADWAL AKTIF ({result.winner_schedule?.schedule_type})
                  </span>
                )}
                {result.source === "GROUP_DEFAULT" && (
                  <span className="font-mono text-xs px-2 py-0.5 border border-[#111111] bg-[#E0A800] text-[#111111] font-bold">
                    ● DEFAULT GRUP ({result.winning_group?.name})
                  </span>
                )}
                {result.source === "GLOBAL_DEFAULT" && (
                  <span className="font-mono text-xs px-2 py-0.5 border border-[#111111] bg-[#F5F0E8] text-[#111111] font-bold">
                    ● DEFAULT GLOBAL
                  </span>
                )}
                {result.source === "STANDBY" && (
                  <span className="font-mono text-xs px-2 py-0.5 border border-[#111111] bg-[#E0DCD3] text-[#111111] font-bold">
                    ○ LAYAR STANDBY
                  </span>
                )}

                {result.winner_schedule && (
                  <span className="font-bold text-base">{result.winner_schedule.name}</span>
                )}
              </div>

              {result.target.type === "CLIENT" && result.target.groups.length > 0 && (
                <p className="text-xs font-mono text-[#5C5C5C]">
                  Grup TV: {result.target.groups.map((g) => g.name).join(", ")}
                </p>
              )}

              {result.playlist ? (
                <p className="text-xs font-mono text-[#111111]">
                  Playlist: <strong>{result.playlist.name}</strong> (v{result.playlist.version},{" "}
                  {result.playlist.items.length} item)
                  {result.winner_schedule ? ` | Prioritas: ${result.winner_schedule.priority}` : ""}
                </p>
              ) : (
                <p className="text-xs font-mono text-[#5C5C5C]">
                  Tidak ada jadwal aktif maupun playlist default yang berlaku pada waktu ini.
                </p>
              )}
            </div>

            {result.playlist && result.playlist.items.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {result.playlist.items.slice(0, 5).map((item) => (
                  <span
                    key={`${item.position}-${item.media_id}`}
                    className="px-2 py-0.5 border border-[#111111] bg-[#F5F0E8] text-[11px] font-mono"
                  >
                    #{item.position} {item.title} ({item.duration_sec}d)
                  </span>
                ))}
                {result.playlist.items.length > 5 && (
                  <span className="px-2 py-0.5 border border-[#111111] bg-[#FFFFFF] text-[11px] font-mono">
                    +{result.playlist.items.length - 5} lainnya
                  </span>
                )}
              </div>
            )}
          </div>

          {result.overridden_schedules.length > 0 && (
            <div className="border-t border-[#111111] pt-3 space-y-1.5">
              <div className="text-xs font-mono font-bold text-[#111111]">
                Kandidat Jadwal yang Tertimpa ({result.overridden_schedules.length}):
              </div>
              <div className="divide-y divide-[#111111] border border-[#111111] bg-[#F5F0E8]">
                {result.overridden_schedules.map((loser) => (
                  <div
                    key={loser.schedule_id}
                    className="px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                  >
                    <span className="font-semibold">
                      {loser.name}{" "}
                      <span className="font-mono text-[#5C5C5C] font-normal">
                        ({loser.playlist_name}, Prio {loser.priority},{" "}
                        {loser.target_all ? "Global" : "Grup"})
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-[#B01C2E] font-bold">
                      {loser.reason}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
