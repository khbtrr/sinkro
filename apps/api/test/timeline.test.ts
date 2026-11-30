import { describe, it, expect } from "vitest";
import {
  buildTimeline,
  calculateManifestV2Hash,
  compareSchedules,
  compareSemver,
  isPlayerOutdated,
  isScheduleApplicable,
  resolveActiveSchedule,
  resolveDefault,
  selectCurrentSlot,
  type ScheduleEntity,
  type TimelineGroup,
  type TimelineSchedule,
} from "@sinkro/shared";

describe("TASK-09 & TASK-12: Unit Test Timeline Resolver & Semver (@sinkro/shared)", () => {
  const gLobby: TimelineGroup = {
    id: "grp-lobby",
    name: "Lobi",
    priority: 10,
    defaultPlaylistId: "pl-default-lobby",
  };

  const gGuru: TimelineGroup = {
    id: "grp-guru",
    name: "Ruang Guru",
    priority: 20,
    defaultPlaylistId: "pl-default-guru",
  };

  const gKantinNoDefault: TimelineGroup = {
    id: "grp-kantin",
    name: "Kantin",
    priority: 50,
    defaultPlaylistId: null,
  };

  function makeSchedule(overrides: Partial<TimelineSchedule> & { id: string; playlistId: string }): TimelineSchedule {
    return {
      name: overrides.id,
      startAt: "2026-11-30T08:00:00Z",
      endAt: "2026-11-30T10:00:00Z",
      priority: 10,
      isActive: true,
      targetAll: true,
      targetGroupIds: [],
      createdAt: "2026-11-29T08:00:00Z",
      ...overrides,
    };
  }

  describe("Penargetan & Resolusi Overlap (DEC-021, DEC-022)", () => {
    it("Jadwal grup dengan prioritas sama mengalahkan jadwal global", () => {
      const sGlobal = makeSchedule({ id: "s-global", playlistId: "pl-global", priority: 10, targetAll: true });
      const sGroup = makeSchedule({
        id: "s-group",
        playlistId: "pl-group",
        priority: 10,
        targetAll: false,
        targetGroupIds: ["grp-lobby"],
      });

      const slots = buildTimeline({
        schedules: [sGlobal, sGroup],
        clientGroups: [gLobby],
        globalDefaultPlaylistId: "pl-global-def",
        from: new Date("2026-11-30T07:00:00Z"),
        to: new Date("2026-11-30T12:00:00Z"),
      });

      const activeSlot = selectCurrentSlot(slots, new Date("2026-11-30T09:00:00Z"));
      expect(activeSlot?.schedule_id).toBe("s-group");
      expect(activeSlot?.playlist_id).toBe("pl-group");
    });

    it("Jadwal global dengan prioritas lebih tinggi mengalahkan jadwal grup berprioritas rendah", () => {
      const sGlobalHigh = makeSchedule({
        id: "s-global-high",
        playlistId: "pl-global-high",
        priority: 50,
        targetAll: true,
      });
      const sGroupLow = makeSchedule({
        id: "s-group-low",
        playlistId: "pl-group-low",
        priority: 10,
        targetAll: false,
        targetGroupIds: ["grp-lobby"],
      });

      const sorted = [sGroupLow, sGlobalHigh].sort(compareSchedules);
      expect(sorted[0].id).toBe("s-global-high");
    });

    it("TV di dua grup memilih jadwal dari grup mana pun yang menang aturan tie-break", () => {
      const sLobby = makeSchedule({
        id: "s-lobby",
        playlistId: "pl-lobby",
        priority: 15,
        targetAll: false,
        targetGroupIds: ["grp-lobby"],
        startAt: "2026-11-30T08:00:00Z",
      });
      const sGuru = makeSchedule({
        id: "s-guru",
        playlistId: "pl-guru",
        priority: 15,
        targetAll: false,
        targetGroupIds: ["grp-guru"],
        startAt: "2026-11-30T08:30:00Z", // mulai lebih baru
      });

      const slots = buildTimeline({
        schedules: [sLobby, sGuru],
        clientGroups: [gLobby, gGuru],
        globalDefaultPlaylistId: null,
        from: new Date("2026-11-30T08:00:00Z"),
        to: new Date("2026-11-30T10:00:00Z"),
      });

      expect(selectCurrentSlot(slots, new Date("2026-11-30T08:15:00Z"))?.schedule_id).toBe("s-lobby");
      expect(selectCurrentSlot(slots, new Date("2026-11-30T08:45:00Z"))?.schedule_id).toBe("s-guru");
    });

    it("Jadwal grup lain diabaikan oleh TV yang bukan anggota grup tersebut", () => {
      const sOther = makeSchedule({
        id: "s-other",
        playlistId: "pl-other",
        targetAll: false,
        targetGroupIds: ["grp-guru"],
      });

      expect(isScheduleApplicable(sOther, ["grp-lobby"])).toBe(false);

      const slots = buildTimeline({
        schedules: [sOther],
        clientGroups: [gLobby],
        globalDefaultPlaylistId: "pl-global-def",
        from: new Date("2026-11-30T07:00:00Z"),
        to: new Date("2026-11-30T12:00:00Z"),
      });

      expect(slots).toHaveLength(1);
      expect(slots[0].source).toBe("GROUP_DEFAULT");
      expect(slots[0].playlist_id).toBe("pl-default-lobby");
    });
  });

  describe("Rantai Fallback Default (DEC-023)", () => {
    it("Memilih default grup dengan priority grup tertinggi (abaikan grup tanpa default)", () => {
      const res = resolveDefault([gLobby, gGuru, gKantinNoDefault], "pl-global-def");
      expect(res).toEqual({
        source: "GROUP_DEFAULT",
        playlist_id: "pl-default-guru",
      });
    });

    it("Tie-break default grup dengan priority sama memakai urutan abjad nama grup ASC", () => {
      const gAlpha: TimelineGroup = { id: "g1", name: "Aula", priority: 10, defaultPlaylistId: "pl-aula" };
      const gBeta: TimelineGroup = { id: "g2", name: "Biro", priority: 10, defaultPlaylistId: "pl-biro" };
      expect(resolveDefault([gBeta, gAlpha], "pl-global")).toEqual({
        source: "GROUP_DEFAULT",
        playlist_id: "pl-aula",
      });
    });

    it("Fallback ke GLOBAL_DEFAULT lalu STANDBY jika grup tidak punya default", () => {
      expect(resolveDefault([gKantinNoDefault], "pl-global-def")).toEqual({
        source: "GLOBAL_DEFAULT",
        playlist_id: "pl-global-def",
      });
      expect(resolveDefault([gKantinNoDefault], null)).toEqual({
        source: "STANDBY",
      });
    });
  });

  describe("Penggabungan Segmen, Batas Slot, & Stabilitas Hash (DEC-025)", () => {
    it("Menggabungkan segmen bersebelahan yang identik dan menguji batas tepat from/to", () => {
      const s1 = makeSchedule({
        id: "s1",
        playlistId: "pl-1",
        startAt: "2026-11-30T08:00:00.000Z",
        endAt: "2026-11-30T09:00:00.000Z",
      });

      const slots = buildTimeline({
        schedules: [s1],
        clientGroups: [],
        globalDefaultPlaylistId: "pl-def",
        from: new Date("2026-11-30T07:00:00.000Z"),
        to: new Date("2026-11-30T11:00:00.000Z"),
      });

      expect(slots).toEqual([
        {
          from: null,
          to: "2026-11-30T08:00:00.000Z",
          source: "GLOBAL_DEFAULT",
          playlist_id: "pl-def",
        },
        {
          from: "2026-11-30T08:00:00.000Z",
          to: "2026-11-30T09:00:00.000Z",
          source: "SCHEDULE",
          schedule_id: "s1",
          playlist_id: "pl-1",
        },
        {
          from: "2026-11-30T09:00:00.000Z",
          to: null,
          source: "GLOBAL_DEFAULT",
          playlist_id: "pl-def",
        },
      ]);

      // Tepat 1ms sebelum 08:00 -> GLOBAL_DEFAULT
      expect(selectCurrentSlot(slots, new Date("2026-11-30T07:59:59.999Z"))?.source).toBe("GLOBAL_DEFAULT");
      // Tepat pada 08:00 -> SCHEDULE
      expect(selectCurrentSlot(slots, new Date("2026-11-30T08:00:00.000Z"))?.source).toBe("SCHEDULE");
      // Tepat pada 09:00 -> kembali ke GLOBAL_DEFAULT
      expect(selectCurrentSlot(slots, new Date("2026-11-30T09:00:00.000Z"))?.source).toBe("GLOBAL_DEFAULT");
    });

    it("Hash manifest v2 tetap identik saat now bergeser tanpa melewati batas jadwal", async () => {
      const s1 = makeSchedule({
        id: "s1",
        playlistId: "pl-1",
        startAt: "2026-11-30T10:00:00.000Z",
        endAt: "2026-11-30T12:00:00.000Z",
      });
      const playlistsMap = {
        "pl-1": { version: 2, items: [{ sha256: "aaa" }] },
        "pl-def": { version: 1, items: [{ sha256: "bbb" }] },
      };

      const slotsPoll1 = buildTimeline({
        schedules: [s1],
        clientGroups: [],
        globalDefaultPlaylistId: "pl-def",
        from: new Date("2026-11-30T08:00:00.000Z"),
        to: new Date("2026-12-02T08:00:00.000Z"),
      });

      const slotsPoll2 = buildTimeline({
        schedules: [s1],
        clientGroups: [],
        globalDefaultPlaylistId: "pl-def",
        from: new Date("2026-11-30T08:01:00.000Z"),
        to: new Date("2026-12-02T08:01:00.000Z"),
      });

      const h1 = await calculateManifestV2Hash(slotsPoll1, playlistsMap);
      const h2 = await calculateManifestV2Hash(slotsPoll2, playlistsMap);
      expect(h1).toBe(h2);

      // Jika versi playlist naik, hash wajib berubah
      const h3 = await calculateManifestV2Hash(slotsPoll2, {
        ...playlistsMap,
        "pl-1": { version: 3, items: [{ sha256: "aaa" }] },
      });
      expect(h3).not.toBe(h1);
    });
  });

  describe("Regresi V1: resolveActiveSchedule & Semver (DEC-015, DEC-034)", () => {
    it("resolveActiveSchedule mempertahankan urutan pemenang V1", () => {
      const now = new Date("2026-11-20T08:00:00Z");
      const a: ScheduleEntity = {
        id: "a",
        name: "A",
        playlistId: "p1",
        startAt: "2026-11-20T06:00:00Z",
        endAt: "2026-11-20T12:00:00Z",
        priority: 10,
        isActive: true,
        createdAt: "2026-11-19T10:00:00Z",
      };
      const b: ScheduleEntity = {
        id: "b",
        name: "B",
        playlistId: "p2",
        startAt: "2026-11-20T07:00:00Z",
        endAt: "2026-11-20T12:00:00Z",
        priority: 10,
        isActive: true,
        createdAt: "2026-11-19T09:00:00Z",
      };

      expect(resolveActiveSchedule([a, b], now)?.id).toBe("b");
    });

    it("compareSemver dan isPlayerOutdated menangani semver valid dan input rusak", () => {
      expect(compareSemver("1.0.0", "2.0.0")).toBe(-1);
      expect(compareSemver("2.0.0", "2.0.0")).toBe(0);
      expect(compareSemver("2.1.0", "2.0.9")).toBe(1);
      expect(compareSemver("v2.0.1", "2.0.0")).toBe(1);
      expect(compareSemver("invalid", "2.0.0")).toBeNull();

      expect(isPlayerOutdated("1.0.0", "2.0.0")).toBe(true);
      expect(isPlayerOutdated("2.0.0", "2.0.0")).toBe(false);
      expect(isPlayerOutdated("2.0.1", "2.0.0")).toBe(false);
      expect(isPlayerOutdated(null, "2.0.0")).toBe(false);
      expect(isPlayerOutdated("2.0.0", null)).toBe(false);
      expect(isPlayerOutdated("rusak", "2.0.0")).toBe(false);
    });
  });
});
