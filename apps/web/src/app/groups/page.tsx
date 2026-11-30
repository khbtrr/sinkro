"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { ConfirmModal } from "../../components/ConfirmModal";

interface GroupItem {
  id: string;
  name: string;
  priority: number;
  default_playlist_id: string | null;
  default_playlist_name: string | null;
  member_count: number;
  member_ids: string[];
  created_at: string;
}

interface PlaylistOption {
  id: string;
  name: string;
}

interface ApprovedClientOption {
  id: string;
  device_name: string | null;
  app_version: string | null;
  status: "PENDING" | "APPROVED" | "REVOKED";
  connection_status: "ONLINE" | "OFFLINE";
}

export default function GroupsPage() {
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistOption[]>([]);
  const [approvedClients, setApprovedClients] = useState<ApprovedClientOption[]>([]);
  const [viewerRole, setViewerRole] = useState<"ADMIN" | "OPERATOR">("ADMIN");
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [mobileTab, setMobileTab] = useState<"LIST" | "DETAIL">("LIST");

  // State form detail grup terpilih
  const [editName, setEditName] = useState("");
  const [editPriority, setEditPriority] = useState(0);
  const [editDefaultPlaylistId, setEditDefaultPlaylistId] = useState<string>("");
  const [editMemberIds, setEditMemberIds] = useState<string[]>([]);

  // State modal buat grup baru
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPriority, setNewPriority] = useState(10);
  const [newDefaultPlaylistId, setNewDefaultPlaylistId] = useState<string>("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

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

  const isReadOnly = viewerRole === "OPERATOR";

  const showNotice = (type: "success" | "error", text: string) => {
    setNotification({ type, text });
    setTimeout(() => setNotification(null), 4500);
  };

  const applyGroupToEditor = useCallback((grp: GroupItem) => {
    setSelectedGroupId(grp.id);
    setEditName(grp.name);
    setEditPriority(grp.priority);
    setEditDefaultPlaylistId(grp.default_playlist_id || "");
    setEditMemberIds(grp.member_ids || []);
  }, []);

  const fetchAllData = useCallback(async (preferredGroupId?: string | null) => {
    try {
      setError(null);
      const [groupsRes, playlistsRes, clientsRes] = await Promise.all([
        fetch("/api/v1/admin/groups"),
        fetch("/api/v1/admin/playlists"),
        fetch("/api/v1/admin/clients"),
      ]);

      if (!groupsRes.ok) {
        if (groupsRes.status === 401) {
          throw new Error("Silakan masuk dengan akun Admin atau Operator untuk mengakses Grup TV.");
        }
        const errJson = await groupsRes.json().catch(() => ({}));
        throw new Error(errJson.error?.message || "Gagal memuat daftar grup TV dari server.");
      }

      const groupsJson = await groupsRes.json();
      const loadedGroups: GroupItem[] = groupsJson.data || [];
      if (groupsJson.meta?.viewer_role === "OPERATOR" || groupsJson.meta?.viewer_role === "ADMIN") {
        setViewerRole(groupsJson.meta.viewer_role);
      }
      setGroups(loadedGroups);

      if (playlistsRes.ok) {
        const plJson = await playlistsRes.json();
        setPlaylists(plJson.data || []);
      }

      if (clientsRes.ok) {
        const clJson = await clientsRes.json();
        const allClients: ApprovedClientOption[] = clJson.data || [];
        setApprovedClients(allClients.filter((c) => c.status === "APPROVED"));
      }

      if (loadedGroups.length > 0) {
        const targetId = preferredGroupId ?? selectedGroupId;
        const matched = loadedGroups.find((g) => g.id === targetId) || loadedGroups[0];
        applyGroupToEditor(matched);
      } else {
        setSelectedGroupId(null);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan saat memuat data grup TV.");
    } finally {
      setLoading(false);
    }
  }, [applyGroupToEditor, selectedGroupId]);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) || null;

  const handleSelectGroup = (grp: GroupItem) => {
    applyGroupToEditor(grp);
    setMobileTab("DETAIL");
  };

  const toggleMember = (clientId: string) => {
    if (isReadOnly) return;
    setEditMemberIds((prev) =>
      prev.includes(clientId) ? prev.filter((id) => id !== clientId) : [...prev, clientId]
    );
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const trimmed = newName.trim();
    if (!trimmed) {
      setCreateError("Nama grup wajib diisi.");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/v1/admin/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          priority: Number.isFinite(newPriority) ? newPriority : 0,
          default_playlist_id: newDefaultPlaylistId || null,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error?.message || "Gagal membuat grup TV baru.");
      }

      setNewName("");
      setNewPriority(10);
      setNewDefaultPlaylistId("");
      setShowCreateModal(false);
      setMobileTab("DETAIL");
      await fetchAllData(json.data.id);
      showNotice("success", `Grup "${json.data.name}" berhasil dibuat.`);
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : "Terjadi kesalahan saat membuat grup.");
    } finally {
      setCreating(false);
    }
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || isReadOnly) return;

    const trimmed = editName.trim();
    if (!trimmed) {
      showNotice("error", "Nama grup tidak boleh kosong.");
      return;
    }

    setSaving(true);
    try {
      const patchRes = await fetch(`/api/v1/admin/groups/${selectedGroup.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          priority: Number.isFinite(editPriority) ? editPriority : 0,
          default_playlist_id: editDefaultPlaylistId || null,
        }),
      });
      const patchJson = await patchRes.json().catch(() => ({}));
      if (!patchRes.ok) {
        throw new Error(patchJson.error?.message || "Gagal menyimpan pengaturan grup.");
      }

      const membersRes = await fetch(`/api/v1/admin/groups/${selectedGroup.id}/members`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_ids: editMemberIds,
        }),
      });
      const membersJson = await membersRes.json().catch(() => ({}));
      if (!membersRes.ok) {
        throw new Error(membersJson.error?.message || "Gagal memperbarui anggota grup TV.");
      }

      await fetchAllData(selectedGroup.id);
      showNotice("success", `Perubahan pada grup "${trimmed}" berhasil disimpan.`);
    } catch (err: unknown) {
      showNotice("error", err instanceof Error ? err.message : "Gagal menyimpan perubahan grup.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGroup = (grp: GroupItem) => {
    if (isReadOnly) return;
    setConfirmModal({
      isOpen: true,
      title: "Hapus Grup TV",
      message: `Hapus grup "${grp.name}"? Perangkat TV di dalamnya tidak akan terhapus dari sistem, namun penargetan grup ini akan dilepas.`,
      confirmText: "Hapus Grup",
      isDestructive: true,
      alertOnly: false,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        await executeDeleteGroup(grp.id);
      },
    });
  };

  const executeDeleteGroup = async (groupId: string) => {
    try {
      const res = await fetch(`/api/v1/admin/groups/${groupId}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        const blockingList: Array<{ id: string; name: string }> =
          json.error?.details?.schedules || [];
        const detailMsg =
          blockingList.length > 0
            ? `Ubah atau hapus jadwal berikut terlebih dahulu karena grup ini merupakan satu-satunya target: ${blockingList
                .map((s) => s.name)
                .join(", ")}.`
            : json.error?.message || "Gagal menghapus grup TV.";

        setConfirmModal({
          isOpen: true,
          title: "Penghapusan Grup Ditolak",
          message: detailMsg,
          confirmText: "Mengerti",
          alertOnly: true,
          isDestructive: true,
          onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
        });
        return;
      }

      setMobileTab("LIST");
      await fetchAllData(null);
      showNotice("success", "Grup TV berhasil dihapus.");
    } catch (err: unknown) {
      setConfirmModal({
        isOpen: true,
        title: "Kesalahan Jaringan",
        message: err instanceof Error ? err.message : "Gagal menghubungi server saat menghapus grup.",
        confirmText: "Tutup",
        alertOnly: true,
        isDestructive: true,
        onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Halaman */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Grup Perangkat TV</h1>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Kelompokkan TV berdasarkan lokasi atau fungsi untuk penargetan jadwal dan default playlist terpisah.
          </p>
        </div>

        {!isReadOnly && groups.length > 0 && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="nb-button-secondary min-h-[44px] px-4 py-2 text-sm"
          >
            + Buat Grup Baru
          </button>
        )}
      </div>

      {isReadOnly && (
        <div
          role="status"
          className="border-2 border-[#111111] bg-[#FFFFFF] p-3 text-xs font-mono text-[#111111] shadow-[2px_2px_0px_#111111]"
        >
          <strong>MODE BACA OPERATOR:</strong> Anda dapat melihat susunan grup dan anggotanya. Perubahan grup dan keanggotaan hanya dapat dilakukan oleh Admin.
        </div>
      )}

      {notification && (
        <div
          role="alert"
          className={`border-2 bg-[#FFFFFF] p-3 text-sm font-bold shadow-[2px_2px_0px_#111111] ${
            notification.type === "success"
              ? "border-[#196F3D] text-[#196F3D]"
              : "border-[#D7263D] text-[#B01C2E]"
          }`}
        >
          {notification.text}
        </div>
      )}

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
              fetchAllData();
            }}
            className="nb-button-secondary min-h-[44px] px-4 py-2 text-xs shrink-0"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Loading State */}
      {loading && !error && (
        <div className="nb-box p-6 space-y-4" aria-busy="true">
          <p className="text-xs font-mono font-bold text-[#5C5C5C]">Memuat daftar grup TV...</p>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 space-y-2">
              <div className="h-12 bg-[#E0DCD3] animate-pulse w-full" />
              <div className="h-12 bg-[#E0DCD3] animate-pulse w-full" />
              <div className="h-12 bg-[#E0DCD3] animate-pulse w-full" />
            </div>
            <div className="lg:col-span-8 space-y-3">
              <div className="h-10 bg-[#E0DCD3] animate-pulse w-1/2" />
              <div className="h-24 bg-[#E0DCD3] animate-pulse w-full" />
              <div className="h-32 bg-[#E0DCD3] animate-pulse w-full" />
            </div>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && groups.length === 0 && (
        <div className="nb-box p-10 text-center space-y-4">
          <h2 className="text-lg font-bold">Belum ada grup TV dibuat</h2>
          <p className="text-sm text-[#5C5C5C] max-w-md mx-auto">
            {isReadOnly
              ? "Admin belum membuat pengelompokan lokasi TV. Saat ini seluruh jadwal tayang berlaku secara global."
              : "Buat grup lokasi seperti Lobi, Ruang Guru, atau Kantin agar jadwal siaran dan playlist cadangan dapat ditargetkan secara spesifik."}
          </p>
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="nb-button-primary min-h-[44px] px-5 py-2.5 text-sm"
            >
              Buat Grup Pertama
            </button>
          )}
        </div>
      )}

      {/* Master-Detail Workspace (DESIGN.md §6 & §10) */}
      {!loading && !error && groups.length > 0 && (
        <div className="space-y-4">
          {/* Tab Switcher Mobile (<768px) */}
          <div className="flex md:hidden border-2 border-[#111111] bg-[#FFFFFF] font-mono text-xs font-bold">
            <button
              type="button"
              onClick={() => setMobileTab("LIST")}
              className={`min-h-[44px] flex-1 px-3 py-2 ${
                mobileTab === "LIST" ? "bg-[#111111] text-[#FFFFFF]" : "bg-[#FFFFFF] text-[#111111]"
              }`}
            >
              DAFTAR GRUP ({groups.length})
            </button>
            <button
              type="button"
              onClick={() => setMobileTab("DETAIL")}
              className={`min-h-[44px] flex-1 px-3 py-2 border-l-2 border-[#111111] ${
                mobileTab === "DETAIL" ? "bg-[#111111] text-[#FFFFFF]" : "bg-[#FFFFFF] text-[#111111]"
              }`}
            >
              DETAIL & ANGGOTA
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Panel Kiri: Daftar Grup (Tanpa nested card, pemisah garis tegas) */}
            <div
              className={`lg:col-span-4 nb-box overflow-hidden ${
                mobileTab === "DETAIL" ? "hidden md:block" : "block"
              }`}
            >
              <div className="bg-[#111111] text-[#FFFFFF] px-4 py-3 text-xs font-mono uppercase tracking-wider font-bold flex items-center justify-between">
                <span>Daftar Grup TV</span>
                <span>{groups.length} Grup</span>
              </div>

              <div className="divide-y-2 divide-[#111111] bg-[#FFFFFF]">
                {groups.map((grp) => {
                  const isSelected = grp.id === selectedGroupId;
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => handleSelectGroup(grp)}
                      className={`w-full text-left px-4 py-3.5 min-h-[56px] transition-colors flex items-start justify-between gap-3 ${
                        isSelected
                          ? "bg-[#F5F0E8] font-bold"
                          : "bg-[#FFFFFF] hover:bg-[#F5F0E8]"
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          {isSelected && (
                            <span className="inline-block px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#FF5C00] text-[#111111] border border-[#111111]">
                              AKTIF
                            </span>
                          )}
                          <span className="text-sm font-bold truncate">{grp.name}</span>
                        </div>
                        <p className="text-xs font-mono text-[#5C5C5C] truncate">
                          Default: {grp.default_playlist_name || "Ikut Global"}
                        </p>
                      </div>

                      <div className="text-right shrink-0 font-mono text-xs space-y-1">
                        <span className="inline-block px-2 py-0.5 border border-[#111111] bg-[#FFFFFF] font-bold">
                          {grp.member_count} TV
                        </span>
                        <span className="block text-[11px] text-[#5C5C5C]">
                          Prio: {grp.priority}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Panel Kanan: Form Detail & Checklist Anggota */}
            {selectedGroup && (
              <form
                onSubmit={handleSaveGroup}
                className={`lg:col-span-8 nb-box p-5 md:p-6 space-y-6 bg-[#FFFFFF] ${
                  mobileTab === "LIST" ? "hidden md:block" : "block"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-2 border-[#111111] pb-4">
                  <div>
                    <h2 className="text-xl font-bold">{selectedGroup.name}</h2>
                    <p className="text-xs font-mono text-[#5C5C5C] mt-0.5">
                      {editMemberIds.length} perangkat terpilih dalam grup ini
                    </p>
                  </div>

                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => handleDeleteGroup(selectedGroup)}
                      className="nb-button-danger min-h-[44px] px-3.5 py-2 text-xs font-mono"
                    >
                      Hapus Grup
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="group_name_input" className="block text-xs font-bold uppercase">
                      Nama Grup Lokasi / Fungsi
                    </label>
                    <input
                      id="group_name_input"
                      type="text"
                      required
                      maxLength={100}
                      disabled={isReadOnly}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Contoh: Lobi Gedung Utama"
                      className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm disabled:bg-[#F5F0E8] disabled:text-[#5C5C5C]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="group_priority_input" className="block text-xs font-bold uppercase">
                      Prioritas Default Grup
                    </label>
                    <input
                      id="group_priority_input"
                      type="number"
                      disabled={isReadOnly}
                      value={editPriority}
                      onChange={(e) => setEditPriority(parseInt(e.target.value || "0", 10))}
                      className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm font-mono disabled:bg-[#F5F0E8] disabled:text-[#5C5C5C]"
                    />
                    <span className="block text-xs text-[#5C5C5C]">
                      Jika TV masuk di beberapa grup, default playlist dari grup berprioritas tertinggi yang dipakai.
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="group_default_pl" className="block text-xs font-bold uppercase">
                    Default Playlist Grup (Opsional)
                  </label>
                  <select
                    id="group_default_pl"
                    disabled={isReadOnly}
                    value={editDefaultPlaylistId}
                    onChange={(e) => setEditDefaultPlaylistId(e.target.value)}
                    className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm font-mono disabled:bg-[#F5F0E8] disabled:text-[#5C5C5C]"
                  >
                    <option value="">Tidak diatur (gunakan Default Global)</option>
                    {playlists.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name}
                      </option>
                    ))}
                  </select>
                  <span className="block text-xs text-[#5C5C5C]">
                    Diputar otomatis pada TV grup ini saat tidak ada jadwal aktif yang sedang berjalan.
                  </span>
                </div>

                {/* Checklist Anggota TV APPROVED */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase">
                      Anggota Perangkat TV (Status APPROVED)
                    </span>
                    <span className="text-xs font-mono text-[#5C5C5C]">
                      {approvedClients.length} TV tersedia
                    </span>
                  </div>

                  {approvedClients.length === 0 ? (
                    <div className="border-2 border-[#111111] bg-[#F5F0E8] p-4 text-sm space-y-2">
                      <p className="font-bold">Belum ada perangkat TV berstatus APPROVED.</p>
                      <p className="text-xs text-[#5C5C5C]">
                        Setujui kode pairing TV terlebih dahulu melalui menu{" "}
                        <Link href="/pairing" className="underline font-bold text-[#111111]">
                          Pairing TV
                        </Link>
                        .
                      </p>
                    </div>
                  ) : (
                    <div className="border-2 border-[#111111] divide-y divide-[#111111] max-h-72 overflow-y-auto bg-[#FFFFFF]">
                      {approvedClients.map((client) => {
                        const checked = editMemberIds.includes(client.id);
                        const isOnline = client.connection_status === "ONLINE";
                        return (
                          <label
                            key={client.id}
                            className={`min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                              isReadOnly ? "cursor-default" : "cursor-pointer hover:bg-[#F5F0E8]"
                            } ${checked ? "bg-[#F5F0E8]" : ""}`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <input
                                type="checkbox"
                                disabled={isReadOnly}
                                checked={checked}
                                onChange={() => toggleMember(client.id)}
                                className="w-5 h-5 border-2 border-[#111111] shrink-0 accent-[#111111]"
                              />
                              <div className="min-w-0">
                                <span className="block text-sm font-semibold truncate">
                                  {client.device_name || "TV Tanpa Nama"}
                                </span>
                                <span className="block text-xs font-mono text-[#5C5C5C]">
                                  Player v{client.app_version || "1.0.0"}
                                </span>
                              </div>
                            </div>

                            <span
                              className={`shrink-0 px-2 py-0.5 border border-[#111111] text-xs font-mono font-bold ${
                                isOnline
                                  ? "bg-[#1F9D55] text-[#111111]"
                                  : "bg-[#E0DCD3] text-[#5C5C5C]"
                              }`}
                            >
                              {isOnline ? "● ONLINE" : "○ OFFLINE"}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                {!isReadOnly && (
                  <div className="pt-3 border-t-2 border-[#111111] flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="nb-button-primary min-h-[44px] px-6 py-2.5 text-sm font-mono disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {saving ? "Menyimpan..." : "Simpan Perubahan Grup"}
                    </button>
                  </div>
                )}
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Buat Grup Baru */}
      {showCreateModal && !isReadOnly && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-group-title"
          onKeyDown={(e) => e.key === "Escape" && setShowCreateModal(false)}
          className="fixed inset-0 z-50 bg-[#111111]/70 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="nb-box bg-[#FFFFFF] max-w-md w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b-2 border-[#111111] pb-3">
              <h2 id="create-group-title" className="text-lg font-bold">
                Buat Grup TV Baru
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="min-h-[44px] min-w-[44px] font-mono text-xs font-bold px-2.5 py-1 border-2 border-[#111111] hover:bg-[#F5F0E8]"
              >
                [ESC]
              </button>
            </div>

            {createError && (
              <div
                role="alert"
                className="border-2 border-[#D7263D] bg-[#FFFFFF] p-3 text-xs text-[#B01C2E] font-bold shadow-[2px_2px_0px_#D7263D]"
              >
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateGroup} className="space-y-4 text-sm">
              <div className="space-y-1.5">
                <label htmlFor="new_group_name" className="block text-xs font-bold uppercase">
                  Nama Grup
                </label>
                <input
                  id="new_group_name"
                  type="text"
                  required
                  maxLength={100}
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Contoh: Ruang Guru Lt. 2"
                  className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="new_group_priority" className="block text-xs font-bold uppercase">
                  Prioritas Default Grup
                </label>
                <input
                  id="new_group_priority"
                  type="number"
                  value={newPriority}
                  onChange={(e) => setNewPriority(parseInt(e.target.value || "0", 10))}
                  className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="new_group_default_pl" className="block text-xs font-bold uppercase">
                  Default Playlist (Opsional)
                </label>
                <select
                  id="new_group_default_pl"
                  value={newDefaultPlaylistId}
                  onChange={(e) => setNewDefaultPlaylistId(e.target.value)}
                  className="w-full min-h-[44px] py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm font-mono"
                >
                  <option value="">Tidak diatur (ikut Default Global)</option>
                  {playlists.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name}
                    </option>
                  ))}
                </select>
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
                  disabled={creating}
                  className="nb-button-primary min-h-[44px] px-5 py-2 text-xs disabled:opacity-50"
                >
                  {creating ? "Menyimpan..." : "Simpan Grup"}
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
