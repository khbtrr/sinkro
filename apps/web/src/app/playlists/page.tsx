"use client";

import { useEffect, useState, useCallback } from "react";
import { ConfirmModal } from "../../components/ConfirmModal";

interface MediaItem {
  id: string;
  title: string;
  type: string;
  filename: string;
  size_bytes: number;
  duration_sec?: number | null;
}

interface PlaylistItemDetail {
  id?: string;
  media_id: string;
  position: number;
  duration_sec: number;
  media?: {
    id: string;
    title: string;
    type: string;
    duration_sec?: number | null;
  };
}

interface Playlist {
  id: string;
  name: string;
  version: number;
  is_default: boolean;
  item_count: number;
  total_duration_sec: number;
  updated_at: string;
}

export default function PlaylistsPage() {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);
  const [currentItems, setCurrentItems] = useState<PlaylistItemDetail[]>([]);
  const [availableMedia, setAvailableMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [isDefaultNew, setIsDefaultNew] = useState(false);
  const [mobileTab, setMobileTab] = useState<"MEDIA" | "PLAYLIST">("PLAYLIST");
  const [notification, setNotification] = useState<{ type: "success" | "error"; text: string } | null>(null);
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

  const fetchPlaylists = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/playlists");
      if (res.ok) {
        const json = await res.json();
        const list = json.data || [];
        setPlaylists(list);
        if (list.length > 0 && !selectedPlaylist) {
          loadPlaylistDetail(list[0].id);
        }
      }
    } catch (err) {
      console.error("Gagal memuat playlist:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedPlaylist]);

  const fetchMedia = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/media?limit=100");
      if (res.ok) {
        const json = await res.json();
        setAvailableMedia(json.data || []);
      }
    } catch (err) {
      console.error("Gagal memuat media:", err);
    }
  }, []);

  const loadPlaylistDetail = async (playlistId: string) => {
    try {
      const res = await fetch(`/api/v1/admin/playlists/${playlistId}`);
      if (res.ok) {
        const json = await res.json();
        const loadedItems = (json.data.items || []).map((it: any) => ({
          ...it,
          media_id: it.media_id || it.media?.id,
          media: {
            ...it.media,
            duration_sec: it.media?.duration_sec,
          },
        }));
        setSelectedPlaylist(json.data);
        setCurrentItems(loadedItems);
      }
    } catch (err) {
      console.error("Gagal memuat detail playlist:", err);
    }
  };

  useEffect(() => {
    fetchPlaylists();
    fetchMedia();
  }, [fetchPlaylists, fetchMedia]);

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;

    try {
      const res = await fetch("/api/v1/admin/playlists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newPlaylistName.trim(),
          is_default: isDefaultNew,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Gagal membuat playlist");
      }

      setNewPlaylistName("");
      setIsDefaultNew(false);
      setShowCreateModal(false);
      await fetchPlaylists();
      loadPlaylistDetail(json.data.id);
      showNotice("success", `Playlist "${json.data.name}" berhasil dibuat.`);
    } catch (err: unknown) {
      setConfirmModal({
        isOpen: true,
        title: "Gagal Membuat Playlist",
        message: err instanceof Error ? err.message : "Terjadi kesalahan saat membuat playlist baru",
        confirmText: "Tutup",
        alertOnly: true,
        isDestructive: true,
        onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
      });
    }
  };

  const handleToggleDefault = async (playlistId: string, currentVal: boolean) => {
    try {
      const res = await fetch(`/api/v1/admin/playlists/${playlistId}/default`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_default: !currentVal }),
      });

      if (!res.ok) throw new Error("Gagal mengubah status default playlist");

      await fetchPlaylists();
      if (selectedPlaylist?.id === playlistId) {
        setSelectedPlaylist({ ...selectedPlaylist, is_default: !currentVal });
      }
      showNotice("success", !currentVal ? "Playlist diatur sebagai default." : "Status default dilepas.");
    } catch (err: unknown) {
      setConfirmModal({
        isOpen: true,
        title: "Gagal Mengubah Status",
        message: err instanceof Error ? err.message : "Terjadi kesalahan saat mengubah status default playlist",
        confirmText: "Tutup",
        alertOnly: true,
        isDestructive: true,
        onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
      });
    }
  };

  const handleDeletePlaylist = (playlistId: string, playlistName: string) => {
    setConfirmModal({
      isOpen: true,
      title: "Hapus Playlist",
      message: `Apakah Anda yakin ingin menghapus playlist "${playlistName}"? Seluruh susunan urutan media di dalamnya akan dihapus. Perhatian: Playlist tidak dapat dihapus jika masih digunakan dalam jadwal siaran aktif.`,
      confirmText: "Hapus Playlist",
      isDestructive: true,
      alertOnly: false,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        await executeDeletePlaylist(playlistId);
      },
    });
  };

  const executeDeletePlaylist = async (playlistId: string) => {
    try {
      const res = await fetch(`/api/v1/admin/playlists/${playlistId}`, {
        method: "DELETE",
      });

      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        setConfirmModal({
          isOpen: true,
          title: "Gagal Menghapus Playlist",
          message: json.error?.message || "Terjadi kesalahan saat menghapus playlist.",
          confirmText: "Tutup",
          alertOnly: true,
          isDestructive: true,
          onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
        });
        return;
      }

      showNotice("success", "Playlist berhasil dihapus.");
      setSelectedPlaylist(null);
      setCurrentItems([]);
      await fetchPlaylists();
    } catch (err: unknown) {
      setConfirmModal({
        isOpen: true,
        title: "Kesalahan Jaringan",
        message: err instanceof Error ? err.message : "Terjadi kesalahan jaringan saat menghapus playlist.",
        confirmText: "Tutup",
        alertOnly: true,
        isDestructive: true,
        onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
      });
    }
  };

  const handleAddItem = (media: MediaItem) => {
    const nextPos = currentItems.length + 1;
    // Otomatis gunakan durasi asli berkas video jika tersedia, atau default 30 detik
    const defaultDuration = media.type === "VIDEO"
      ? (media.duration_sec || 30)
      : 15;

    const newItem: PlaylistItemDetail = {
      media_id: media.id,
      position: nextPos,
      duration_sec: defaultDuration,
      media: {
        id: media.id,
        title: media.title,
        type: media.type,
        duration_sec: media.duration_sec,
      },
    };
    setCurrentItems([...currentItems, newItem]);
  };

  const handleRemoveItem = (index: number) => {
    const updated = currentItems.filter((_, idx) => idx !== index);
    const reindexed = updated.map((item, idx) => ({ ...item, position: idx + 1 }));
    setCurrentItems(reindexed);
  };

  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    const items = [...currentItems];
    const temp = items[index - 1];
    items[index - 1] = items[index];
    items[index] = temp;
    const reindexed = items.map((item, idx) => ({ ...item, position: idx + 1 }));
    setCurrentItems(reindexed);
  };

  const handleMoveDown = (index: number) => {
    if (index === currentItems.length - 1) return;
    const items = [...currentItems];
    const temp = items[index + 1];
    items[index + 1] = items[index];
    items[index] = temp;
    const reindexed = items.map((item, idx) => ({ ...item, position: idx + 1 }));
    setCurrentItems(reindexed);
  };

  const handleDurationChange = (index: number, sec: number) => {
    const val = Math.max(1, isNaN(sec) ? 1 : sec);
    const items = [...currentItems];
    items[index].duration_sec = val;
    setCurrentItems(items);
  };

  const handleSaveItems = async () => {
    if (!selectedPlaylist) return;
    setSaving(true);

    try {
      const payload = {
        items: currentItems.map((item) => ({
          media_id: item.media_id || item.media?.id,
          position: item.position,
          duration_sec: item.duration_sec,
        })),
      };

      const res = await fetch(`/api/v1/admin/playlists/${selectedPlaylist.id}/items`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) {
        const errorDetail = json.error?.details
          ? typeof json.error.details === "object"
            ? Object.entries(json.error.details)
                .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
                .join("; ")
            : String(json.error.details)
          : "";
        throw new Error(errorDetail ? `${json.error?.message} (${errorDetail})` : (json.error?.message || "Gagal menyimpan urutan playlist"));
      }

      await fetchPlaylists();
      await loadPlaylistDetail(selectedPlaylist.id);
      showNotice("success", `Urutan playlist berhasil disimpan! Versi baru: v${json.data.version}.`);
    } catch (err: unknown) {
      showNotice("error", err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan");
    } finally {
      setSaving(false);
    }
  };

  const showNotice = (type: "success" | "error", text: string) => {
    setNotification({ type, text });
    setTimeout(() => setNotification(null), 4000);
  };

  const totalDurationSec = currentItems.reduce((acc, curr) => acc + curr.duration_sec, 0);

  return (
    <div className="space-y-6">
      {/* Header Halaman */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Susunan Playlist</h1>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Atur urutan penayangan dan durasi tayang setiap media ke dalam playlist.
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="nb-button-primary px-4 py-2 text-sm"
        >
          + Buat Playlist Baru
        </button>
      </div>

      {notification && (
        <div
          role="alert"
          className={`border-2 p-3 text-sm font-medium shadow-[2px_2px_0px_#111111] ${
            notification.type === "success"
              ? "bg-[#FFFFFF] border-[#1F9D55] text-[#1F9D55]"
              : "bg-[#FFFFFF] border-[#D7263D] text-[#D7263D]"
          }`}
        >
          {notification.text}
        </div>
      )}

      {/* Playlist Selector Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs uppercase font-bold text-[#5C5C5C] mr-2">Pilih Playlist:</span>
        {playlists.map((p) => {
          const isSelected = selectedPlaylist?.id === p.id;
          return (
            <button
              key={p.id}
              onClick={() => loadPlaylistDetail(p.id)}
              className={`px-3 py-1.5 border-2 border-[#111111] text-xs font-mono font-bold flex items-center gap-2 transition-all ${
                isSelected
                  ? "bg-[#111111] text-[#FFFFFF] shadow-[2px_2px_0px_#FF5C00]"
                  : "bg-[#FFFFFF] text-[#111111] hover:bg-[#F5F0E8]"
              }`}
            >
              <span>{p.name}</span>
              {p.is_default && (
                <span className="bg-[#FF5C00] text-[#111111] px-1 py-0.2 text-[10px]">DEFAULT</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tampilan Kosong Jika Belum Ada Playlist */}
      {!loading && playlists.length === 0 && (
        <div className="nb-box p-10 text-center space-y-4">
          <h3 className="text-lg font-bold">Belum ada playlist dibuat</h3>
          <p className="text-sm text-[#5C5C5C] max-w-md mx-auto">
            Susun playlist berisi media video, gambar, atau teks yang dapat dijadwalkan tayang otomatis atau dijadikan playlist default.
          </p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="nb-button-primary px-5 py-2.5 text-sm"
          >
            Buat Playlist Pertama
          </button>
        </div>
      )}

      {/* Split-pane Workspace Sesuai DESIGN.md §6 */}
      {selectedPlaylist && (
        <div className="space-y-4">
          {/* Bar Info Playlist Aktif */}
          <div className="nb-box p-4 bg-[#FFFFFF] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-bold">{selectedPlaylist.name}</h2>
                <span className="font-mono text-xs px-2 py-0.5 border border-[#111111] bg-[#F5F0E8]">
                  Versi: v{selectedPlaylist.version}
                </span>
                {selectedPlaylist.is_default && (
                  <span className="font-mono text-xs px-2 py-0.5 border border-[#111111] bg-[#FF5C00] font-bold">
                    PLAYLIST DEFAULT (FALLBACK)
                  </span>
                )}
              </div>
              <p className="text-xs text-[#5C5C5C] font-mono mt-1">
                {currentItems.length} item tayang | Total durasi: {totalDurationSec} detik (~{Math.ceil(totalDurationSec / 60)} menit)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Aksi destruktif — paling kiri */}
              <button
                type="button"
                onClick={() => handleDeletePlaylist(selectedPlaylist.id, selectedPlaylist.name)}
                className="inline-flex items-center justify-center border-2 border-[#111111] bg-[#FFFFFF] text-[#D7263D] hover:bg-[#D7263D] hover:text-[#FFFFFF] px-3 py-1.5 text-xs font-bold font-mono cursor-pointer transition-all shadow-[2px_2px_0px_#111111] hover:shadow-[1px_1px_0px_#111111] hover:translate-x-[1px] hover:translate-y-[1px] active:shadow-none active:translate-x-[2px] active:translate-y-[2px]"
                title="Hapus playlist ini"
              >
                Hapus Playlist
              </button>
              {/* Aksi sekunder */}
              <button
                type="button"
                onClick={() => handleToggleDefault(selectedPlaylist.id, selectedPlaylist.is_default)}
                className="inline-flex items-center justify-center border-2 border-[#111111] bg-[#FFFFFF] text-[#111111] hover:bg-[#F5F0E8] px-3 py-1.5 text-xs font-bold font-mono cursor-pointer transition-all shadow-[2px_2px_0px_#111111] hover:shadow-[1px_1px_0px_#111111] hover:translate-x-[1px] hover:translate-y-[1px] active:shadow-none active:translate-x-[2px] active:translate-y-[2px]"
              >
                {selectedPlaylist.is_default ? "Lepas Status Default" : "Jadikan Default"}
              </button>
              {/* Aksi primer — paling kanan */}
              <button
                type="button"
                onClick={handleSaveItems}
                disabled={saving}
                className="inline-flex items-center justify-center border-2 border-[#111111] bg-[#FF5C00] text-[#111111] px-4 py-1.5 text-xs font-bold font-mono cursor-pointer transition-all shadow-[2px_2px_0px_#111111] hover:shadow-[1px_1px_0px_#111111] hover:translate-x-[1px] hover:translate-y-[1px] active:shadow-none active:translate-x-[2px] active:translate-y-[2px] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? "Menyimpan..." : "Simpan Susunan (Naik Versi)"}
              </button>
            </div>
          </div>

          {/* Toggle Tab untuk Tampilan Mobile (DESIGN.md §10) */}
          <div className="flex sm:hidden border-2 border-[#111111] font-mono text-xs font-bold">
            <button
              onClick={() => setMobileTab("PLAYLIST")}
              className={`flex-1 py-2 ${
                mobileTab === "PLAYLIST" ? "bg-[#111111] text-[#FFFFFF]" : "bg-[#FFFFFF]"
              }`}
            >
              SUSUNAN TAYANG ({currentItems.length})
            </button>
            <button
              onClick={() => setMobileTab("MEDIA")}
              className={`flex-1 py-2 ${
                mobileTab === "MEDIA" ? "bg-[#111111] text-[#FFFFFF]" : "bg-[#FFFFFF]"
              }`}
            >
              MEDIA TERSEDIA ({availableMedia.length})
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-6">
            {/* Split-pane Kanan (Susunan Playlist / Antrean) */}
            <div
              className={`sm:col-span-7 space-y-3 ${
                mobileTab === "MEDIA" ? "hidden sm:block" : "block"
              }`}
            >
              <h3 className="font-mono text-xs uppercase font-bold text-[#5C5C5C] tracking-wider">
                Urutan Penayangan Media
              </h3>

              {currentItems.length === 0 ? (
                <div className="nb-box p-8 text-center space-y-2 bg-[#FFFFFF]">
                  <p className="text-sm font-bold">Playlist masih kosong</p>
                  <p className="text-xs text-[#5C5C5C]">
                    Pilih dan tambahkan media dari panel &ldquo;Media Tersedia&rdquo; untuk menyusun alur siaran.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {currentItems.map((item, index) => (
                    <div
                      key={`${item.media_id}-${index}`}
                      className="nb-box p-3 bg-[#FFFFFF] flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Posisi */}
                        <div className="w-8 h-8 border-2 border-[#111111] bg-[#F5F0E8] flex items-center justify-center font-mono font-bold text-sm shrink-0">
                          {item.position}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] uppercase px-1 border border-[#111111] bg-[#F5F0E8]">
                              {item.media?.type || "MEDIA"}
                            </span>
                            <span className="font-bold text-sm truncate">
                              {item.media?.title || item.media_id}
                            </span>
                          </div>
                          {/* Pengaturan Durasi */}
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-xs">
                            <span className="text-[#5C5C5C] font-mono">Durasi:</span>
                            <input
                              type="number"
                              min={1}
                              max={3600}
                              value={item.duration_sec}
                              onChange={(e) => handleDurationChange(index, parseInt(e.target.value, 10))}
                              className="w-16 px-1.5 py-0.5 border border-[#111111] font-mono text-center text-xs"
                            />
                            <span className="text-[#5C5C5C] font-mono">detik</span>
                            {item.media?.type === "VIDEO" && item.media?.duration_sec && (
                              <span className="text-[#5C5C5C] font-mono text-[11px] ml-1">
                                (Durasi asli: {item.media.duration_sec}s)
                                {item.duration_sec !== item.media.duration_sec && (
                                  <button
                                    type="button"
                                    onClick={() => handleDurationChange(index, item.media!.duration_sec!)}
                                    className="ml-1.5 underline font-bold text-[#FF5C00] hover:text-[#111111]"
                                  >
                                    Gunakan durasi asli
                                  </button>
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Tombol Reorder Keyboard Accessible (R-32) & Hapus */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMoveUp(index)}
                          disabled={index === 0}
                          aria-label={`Pindahkan item ${item.position} ke atas`}
                          className="w-7 h-7 border border-[#111111] font-mono font-bold text-xs hover:bg-[#F5F0E8] disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          &uarr;
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveDown(index)}
                          disabled={index === currentItems.length - 1}
                          aria-label={`Pindahkan item ${item.position} ke bawah`}
                          className="w-7 h-7 border border-[#111111] font-mono font-bold text-xs hover:bg-[#F5F0E8] disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          &darr;
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(index)}
                          aria-label={`Hapus item ${item.position}`}
                          className="px-2 h-7 border border-[#111111] bg-[#D7263D] text-[#FFFFFF] font-mono text-xs hover:opacity-90 ml-1"
                        >
                          &times;
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Split-pane Kiri (Daftar Media Tersedia) */}
            <div
              className={`sm:col-span-5 space-y-3 ${
                mobileTab === "PLAYLIST" ? "hidden sm:block" : "block"
              }`}
            >
              <h3 className="font-mono text-xs uppercase font-bold text-[#5C5C5C] tracking-wider">
                Media Tersedia
              </h3>

              <div className="nb-box p-3 bg-[#FFFFFF] max-h-[600px] overflow-y-auto space-y-2">
                {availableMedia.length === 0 ? (
                  <p className="text-xs text-[#5C5C5C] p-4 text-center">
                    Belum ada berkas media. Unggah di menu Media terlebih dahulu.
                  </p>
                ) : (
                  availableMedia.map((m) => (
                    <div
                      key={m.id}
                      className="p-2.5 border border-[#111111] hover:bg-[#F5F0E8] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] uppercase px-1 border border-[#111111] bg-[#FFFFFF]">
                            {m.type}
                          </span>
                          <span className="text-xs font-bold truncate">{m.title}</span>
                          {m.type === "VIDEO" && m.duration_sec && (
                            <span className="font-mono text-[11px] text-[#FF5C00] font-bold shrink-0">
                              ({m.duration_sec}s)
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAddItem(m)}
                        className="nb-button-primary px-2.5 py-1 text-xs shrink-0 font-mono"
                      >
                        + Tambah
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Buat Playlist Baru */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          onKeyDown={(e) => e.key === "Escape" && setShowCreateModal(false)}
          className="fixed inset-0 z-50 bg-[#111111]/70 flex items-center justify-center p-4"
        >
          <div className="nb-box bg-[#FFFFFF] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b-2 border-[#111111] pb-2">
              <h2 className="text-lg font-bold">Buat Playlist Baru</h2>
              <button
                onClick={() => setShowCreateModal(false)}
                className="font-mono text-sm font-bold px-2 py-0.5 border border-[#111111] hover:bg-[#F5F0E8]"
              >
                [ESC]
              </button>
            </div>

            <form onSubmit={handleCreatePlaylist} className="space-y-4 text-sm">
              <div className="space-y-1">
                <label className="block font-bold text-xs uppercase">Nama Playlist</label>
                <input
                  type="text"
                  required
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="Contoh: Playlist Pengumuman Pagi"
                  className="w-full py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm"
                  autoFocus
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="is_default_check"
                  checked={isDefaultNew}
                  onChange={(e) => setIsDefaultNew(e.target.checked)}
                  className="w-4 h-4 border-2 border-[#111111]"
                />
                <label htmlFor="is_default_check" className="text-xs font-bold cursor-pointer">
                  Jadikan sebagai Playlist Default (Fallback)
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="nb-button-secondary px-4 py-2 text-xs"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="nb-button-primary px-5 py-2 text-xs"
                >
                  Buat Playlist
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
