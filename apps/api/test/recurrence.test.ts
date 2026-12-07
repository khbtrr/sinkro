import { describe, it, expect } from "vitest";
import {
  buildTimeline,
  buildWeekScheduleSlots,
  CreateScheduleSchema,
  expandSchedulesToWindow,
  formatDaysOfWeekLabel,
  getMondayOfWibWeek,
  getScheduleStatusLabel,
  getWibParts,
  selectCurrentSlot,
  simulateBroadcastAt,
  wibDateMinutesToUtc,
  type RecurrenceScheduleInput,
  type TimelineGroup,
} from "@sinkro/shared";

describe("TASK-13: Unit Test Ekspansi Jadwal Berulang WIB, Simulator, & Timeline Mingguan", () => {
  const validPlaylistUuid = "00000000-0000-4000-8000-000000000001";
  const validGroupUuid = "00000000-0000-4000-8000-000000000002";

  const gLobby: TimelineGroup = {
    id: validGroupUuid,
    name: "Lobi",
    priority: 20,
    defaultPlaylistId: "pl-def-lobby",
  };

  describe("Aritmetika WIB & Batas 24:00 (DEC-036)", () => {
    it("wibDateMinutesToUtc mengonversi 00:00 dan 24:00 WIB tanpa celah ke hari berikutnya", () => {
      const startDay1 = wibDateMinutesToUtc("2026-12-03", 0);
      expect(startDay1.toISOString()).toBe("2026-12-02T17:00:00.000Z");

      const endDay1 = wibDateMinutesToUtc("2026-12-03", 1440);
      const startDay2 = wibDateMinutesToUtc("2026-12-04", 0);
      expect(endDay1.toISOString()).toBe("2026-12-03T17:00:00.000Z");
      expect(endDay1.getTime()).toBe(startDay2.getTime());

      // Kamis 2026-12-03 pukul 08:30 WIB -> isoDay = 4 (Kamis), minuteOfDay = 510
      const parts = getWibParts(new Date("2026-12-03T01:30:00.000Z"));
      expect(parts).toEqual({
        dateStr: "2026-12-03",
        isoDay: 4,
        minuteOfDay: 510,
      });

      // Normalisasi ke hari Senin minggu tersebut -> 2026-11-30
      expect(getMondayOfWibWeek("2026-12-03")).toBe("2026-11-30");
    });

    it("formatDaysOfWeekLabel merangkum hari kerja, akhir pekan, dan setiap hari", () => {
      expect(formatDaysOfWeekLabel([1, 2, 3, 4, 5])).toBe("Sen-Jum (Hari Kerja)");
      expect(formatDaysOfWeekLabel([6, 7])).toBe("Sab-Min (Akhir Pekan)");
      expect(formatDaysOfWeekLabel([1, 2, 3, 4, 5, 6, 7])).toBe("Setiap Hari");
      expect(formatDaysOfWeekLabel([5, 1, 3])).toBe("Sen, Rab, Jum");
    });
  });

  describe("Validasi Skema Zod CreateScheduleSchema (DEC-035, DEC-036)", () => {
    it("Menolak jadwal WEEKLY lintas tengah malam (22:00 s/d 02:00) dan menerima 24:00", () => {
      const crossMidnight = CreateScheduleSchema.safeParse({
        name: "Piket Malam Lintas Hari",
        playlist_id: validPlaylistUuid,
        schedule_type: "WEEKLY",
        days_of_week: [1, 2, 3],
        daily_start_time: "22:00",
        daily_end_time: "02:00",
      });
      expect(crossMidnight.success).toBe(false);

      const untilEndOfDay = CreateScheduleSchema.safeParse({
        name: "Piket Malam Sesi 1",
        playlist_id: validPlaylistUuid,
        schedule_type: "WEEKLY",
        days_of_week: [1, 2, 3],
        daily_start_time: "22:00",
        daily_end_time: "24:00",
      });
      expect(untilEndOfDay.success).toBe(true);
    });

    it("Menolak WEEKLY tanpa days_of_week atau valid_until < valid_from", () => {
      const noDays = CreateScheduleSchema.safeParse({
        name: "Tanpa Hari",
        playlist_id: validPlaylistUuid,
        schedule_type: "WEEKLY",
        days_of_week: [],
        daily_start_time: "08:00",
        daily_end_time: "10:00",
      });
      expect(noDays.success).toBe(false);

      const badRange = CreateScheduleSchema.safeParse({
        name: "Rentang Terbalik",
        playlist_id: validPlaylistUuid,
        schedule_type: "WEEKLY",
        days_of_week: [1],
        daily_start_time: "08:00",
        daily_end_time: "10:00",
        valid_from: "2026-12-10",
        valid_until: "2026-12-05",
      });
      expect(badRange.success).toBe(false);
    });
  });

  describe("Ekspansi WEEKLY & Tie-Break occurrence.startAt vs ONCE (DEC-037)", () => {
    it("Mengekspansi sesuai hari ISO dan menghormati batas inklusif valid_from / valid_until", () => {
      const weekly: RecurrenceScheduleInput = {
        id: "w-1",
        name: "Pagi Sen-Jum",
        playlistId: "pl-pagi",
        scheduleType: "WEEKLY",
        daysOfWeek: [1, 2, 3, 4, 5],
        dailyStartTime: "08:00",
        dailyEndTime: "10:00",
        validFrom: "2026-12-02", // Rabu
        validUntil: "2026-12-04", // Jumat
        priority: 10,
        isActive: true,
        targetAll: true,
        targetGroupIds: [],
        createdAt: "2026-11-01T00:00:00Z",
      };

      // Jendela 1 minggu penuh: Senin 2026-11-30 00:00 WIB s/d Senin 2026-12-07 00:00 WIB
      const occs = expandSchedulesToWindow(
        [weekly],
        wibDateMinutesToUtc("2026-11-30", 0),
        wibDateMinutesToUtc("2026-12-07", 0)
      );

      // Hanya Rabu (2 Des), Kamis (3 Des), Jumat (4 Des)
      expect(occs).toHaveLength(3);
      expect(occs[0].startAt).toBe(wibDateMinutesToUtc("2026-12-02", 480).toISOString());
      expect(occs[2].endAt).toBe(wibDateMinutesToUtc("2026-12-04", 600).toISOString());
    });

    it("Kemunculan WEEKLY hari ini (Kamis 08:00) mengalahkan ONCE multi-hari (mulai Rabu 07:00) pada prioritas sama", () => {
      const onceMultiDay: RecurrenceScheduleInput = {
        id: "once-long",
        name: "Event Multi Hari",
        playlistId: "pl-once",
        scheduleType: "ONCE",
        startAt: wibDateMinutesToUtc("2026-12-02", 420), // Rabu 07:00 WIB
        endAt: wibDateMinutesToUtc("2026-12-04", 1020),  // Jumat 17:00 WIB
        priority: 10,
        isActive: true,
        targetAll: true,
        targetGroupIds: [],
        createdAt: "2026-12-01T00:00:00Z",
      };

      const weeklyMorning: RecurrenceScheduleInput = {
        id: "weekly-morning",
        name: "Apel Pagi Rutin",
        playlistId: "pl-apel",
        scheduleType: "WEEKLY",
        daysOfWeek: [4], // Kamis
        dailyStartTime: "08:00",
        dailyEndTime: "10:00",
        priority: 10,
        isActive: true,
        targetAll: true,
        targetGroupIds: [],
        createdAt: "2026-11-01T00:00:00Z", // dibuat jauh lebih lama, tapi occurrence Kamis 08:00 > Rabu 07:00
      };

      const from = wibDateMinutesToUtc("2026-12-03", 360); // Kamis 06:00 WIB
      const to = wibDateMinutesToUtc("2026-12-03", 720);   // Kamis 12:00 WIB
      const expanded = expandSchedulesToWindow([onceMultiDay, weeklyMorning], from, to);
      const slots = buildTimeline({
        schedules: expanded,
        clientGroups: [],
        globalDefaultPlaylistId: null,
        from,
        to,
      });

      // Kamis 07:30 WIB -> Event Multi Hari
      expect(selectCurrentSlot(slots, wibDateMinutesToUtc("2026-12-03", 450))?.schedule_id).toBe("once-long");
      // Kamis 08:30 WIB -> Apel Pagi Rutin menang karena occurrence.startAt Kamis 08:00 > Rabu 07:00
      expect(selectCurrentSlot(slots, wibDateMinutesToUtc("2026-12-03", 510))?.schedule_id).toBe("weekly-morning");
      // Kamis 10:30 WIB -> kembali ke Event Multi Hari
      expect(selectCurrentSlot(slots, wibDateMinutesToUtc("2026-12-03", 630))?.schedule_id).toBe("once-long");
    });
  });

  describe("Status Label, Simulator Alasan Kalah, & Blok Timeline Mingguan (DEC-038, DEC-039)", () => {
    it("getScheduleStatusLabel mengevaluasi WEEKLY: Sedang Tayang, Terjadwal, Selesai, dan Nonaktif", () => {
      const baseWeekly = {
        scheduleType: "WEEKLY" as const,
        daysOfWeek: [4], // Kamis
        dailyStartTime: "08:00",
        dailyEndTime: "10:00",
        validFrom: "2026-12-01",
        validUntil: "2026-12-03",
        isActive: true,
      };

      // Kamis 3 Des 07:00 WIB -> Terjadwal
      expect(getScheduleStatusLabel(baseWeekly, wibDateMinutesToUtc("2026-12-03", 420))).toBe("Terjadwal");
      // Kamis 3 Des 09:00 WIB -> Sedang Tayang
      expect(getScheduleStatusLabel(baseWeekly, wibDateMinutesToUtc("2026-12-03", 540))).toBe("Sedang Tayang");
      // Kamis 3 Des 10:01 WIB (dan validUntil adalah 3 Des) -> Selesai
      expect(getScheduleStatusLabel(baseWeekly, wibDateMinutesToUtc("2026-12-03", 601))).toBe("Selesai");
      // Nonaktif
      expect(getScheduleStatusLabel({ ...baseWeekly, isActive: false }, wibDateMinutesToUtc("2026-12-03", 540))).toBe(
        "Nonaktif"
      );
    });

    it("simulateBroadcastAt dan buildWeekScheduleSlots mencatat kandidat kalah dan alasan kalahnya", () => {
      const sGroup: RecurrenceScheduleInput = {
        id: "s-grp",
        name: "Info Lobi Pagi",
        playlistId: "pl-lobi",
        scheduleType: "WEEKLY",
        daysOfWeek: [1], // Senin
        dailyStartTime: "08:00",
        dailyEndTime: "10:00",
        priority: 10,
        isActive: true,
        targetAll: false,
        targetGroupIds: [validGroupUuid],
        createdAt: "2026-11-20T00:00:00Z",
      };

      const sGlobalSamePrio: RecurrenceScheduleInput = {
        id: "s-glob-same",
        name: "Siaran Global Umum",
        playlistId: "pl-glob",
        scheduleType: "WEEKLY",
        daysOfWeek: [1],
        dailyStartTime: "07:00",
        dailyEndTime: "11:00",
        priority: 10,
        isActive: true,
        targetAll: true,
        targetGroupIds: [],
        createdAt: "2026-11-25T00:00:00Z",
      };

      const sLowPrio: RecurrenceScheduleInput = {
        id: "s-low",
        name: "Cadangan Prioritas Rendah",
        playlistId: "pl-low",
        scheduleType: "WEEKLY",
        daysOfWeek: [1],
        dailyStartTime: "08:00",
        dailyEndTime: "09:00",
        priority: 2,
        isActive: true,
        targetAll: false,
        targetGroupIds: [validGroupUuid],
        createdAt: "2026-11-26T00:00:00Z",
      };

      // Simulasi pada Senin 2026-11-30 08:30 WIB untuk perspektif Grup Lobi
      const sim = simulateBroadcastAt({
        schedules: [sGlobalSamePrio, sLowPrio, sGroup],
        clientGroups: [gLobby],
        globalDefaultPlaylistId: "pl-def-global",
        at: wibDateMinutesToUtc("2026-11-30", 510),
      });

      expect(sim.source).toBe("SCHEDULE");
      expect(sim.winner_schedule?.schedule_id).toBe("s-grp");
      expect(sim.overridden_schedules).toHaveLength(2);
      expect(sim.overridden_schedules[0].schedule_id).toBe("s-glob-same");
      expect(sim.overridden_schedules[0].reason).toContain("spesifik grup");
      expect(sim.overridden_schedules[1].schedule_id).toBe("s-low");
      expect(sim.overridden_schedules[1].reason).toContain("Kalah prioritas");

      // Cek Timeline Mingguan untuk minggu 2026-11-30 pada Grup Lobi
      const week = buildWeekScheduleSlots({
        schedules: [sGlobalSamePrio, sLowPrio, sGroup],
        clientGroups: [gLobby],
        globalDefaultPlaylistId: "pl-def-global",
        weekDateStr: "2026-12-02", // Rabu -> dinormalisasi ke Senin 2026-11-30
      });

      expect(week.week_start).toBe("2026-11-30");
      expect(week.days).toHaveLength(7);
      const monday = week.days[0];
      // Segmen Senin: 07:00-08:00 (s-glob-same), 08:00-09:00 (s-grp + 2 kalah), 09:00-10:00 (s-grp + 1 kalah), 10:00-11:00 (s-glob-same)
      expect(monday.blocks.map((b) => [b.start_minute, b.end_minute, b.winner.schedule_id, b.overridden.length])).toEqual([
        [420, 480, "s-glob-same", 0],
        [480, 540, "s-grp", 2],
        [540, 600, "s-grp", 1],
        [600, 660, "s-glob-same", 0],
      ]);
    });
  });
});
