"use client";

import { useEffect, useState, useCallback } from "react";
import { useAuth } from "@clerk/nextjs";
import { ConfirmModal } from "../../components/ConfirmModal";

interface MediaItem {
  id: string;
  title: string;
  type: "VIDEO" | "IMAGE" | "TEXT" | "HTML";
  filename: string;
  mime_type: string;
  size_bytes: number;
  duration_sec?: number | null;
  sha256: string;
  text_content?: string | null;
  download_url: string;
  created_at: string;
  created_by: string;
}

interface DiskInfo {
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  free_percentage: number;
  is_low_space: boolean;
}

export default function MediaPage() {
  const { getToken } = useAuth();
  const apiBase = process.env.NEXT_PUBLIC_API_URL?.startsWith("http")
    ? process.env.NEXT_PUBLIC_API_URL
    : "http://localhost:4000";

  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [diskInfo, setDiskInfo] = useState<DiskInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<string>("ALL");
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadMode, setUploadMode] = useState<"FILE" | "TEXT">("FILE");

  // Form State
  const [title, setTitle] = useState("");
  const [type, setType] = useState<"VIDEO" | "IMAGE" | "HTML">("IMAGE");
  const [file, setFile] = useState<File | null>(null);
  const [textContent, setTextContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Dialog Konfirmasi & Peringatan Bergaya Neo-Brutalist
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    isDestructive?: boolean;
    alertOnly?: boolean;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  const fetchMedia = useCallback(async () => {
    try {
      const token = await getToken();
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const path = filterType === "ALL" ? "/api/v1/admin/media" : `/api/v1/admin/media?type=${filterType}`;
      const res = await fetch(`${apiBase}${path}`, { headers });
      if (res.ok) {
        const json = await res.json();
        const items = json.data || [];
        setMediaList(items);
        if (items.length > 0 && !selectedMedia) {
          setSelectedMedia(items[0]);
        }
      }
    } catch (err) {
      console.error("Gagal memuat daftar media:", err);
    } finally {
      setLoading(false);
    }
  }, [filterType, selectedMedia, getToken, apiBase]);

  const fetchDisk = useCallback(async () => {
    try {
      const token = await getToken();
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`${apiBase}/api/v1/admin/system/disk`, { headers });
      if (res.ok) {
        const json = await res.json();
        setDiskInfo(json.data);
      }
    } catch (err) {
      console.error("Gagal memuat status disk:", err);
    }
  }, [getToken, apiBase]);

  useEffect(() => {
    fetchMedia();
    fetchDisk();
  }, [fetchMedia, fetchDisk]);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      const token = await getToken();
      const authHeaders: Record<string, string> = {};
      if (token) authHeaders["Authorization"] = `Bearer ${token}`;

      if (uploadMode === "TEXT") {
        if (!title.trim() || !textContent.trim()) {
          throw new Error("Judul dan isi teks wajib diisi.");
        }

        const res = await fetch(`${apiBase}/api/v1/admin/media/text`, {
          method: "POST",
          headers: { ...authHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            content: textContent,
          }),
        });

        const contentType = res.headers.get("content-type") || "";
        let errorDetail = "";
        if (contentType.includes("application/json")) {
          const json = await res.json().catch(() => ({}));
          errorDetail = json.error?.message || json.message || "";
        } else {
          const text = await res.text().catch(() => "");
          if (text) {
            errorDetail = text.length > 200 ? text.slice(0, 200) + "..." : text;
          }
        }
        if (!res.ok) {
          throw new Error(errorDetail || `Gagal membuat media teks (HTTP ${res.status}).`);
        }
      } else {
        if (!title.trim() || !file) {
          throw new Error("Judul dan berkas wajib dipilih.");
        }

        const formData = new FormData();
        formData.append("title", title.trim());
        formData.append("type", type);
        formData.append("file", file);

        if (type === "VIDEO") {
          try {
            const detectedDuration = await new Promise<number>((resolve) => {
              const video = document.createElement("video");
              video.preload = "metadata";
              video.onloadedmetadata = () => {
                window.URL.revokeObjectURL(video.src);
                const s = Math.round(video.duration);
                resolve(isNaN(s) || s <= 0 ? 30 : s);
              };
              video.onerror = () => resolve(30);
              video.src = URL.createObjectURL(file);
            });
            formData.append("duration_sec", String(detectedDuration));
          } catch {
            // Lanjut jika ekstraksi durasi di browser gagal
          }
        }

        const res = await fetch(`${apiBase}/api/v1/admin/media`, {
          method: "POST",
          headers: authHeaders,
          body: formData,
        });

        const contentType = res.headers.get("content-type") || "";
        let errorDetail = "";
        if (contentType.includes("application/json")) {
          const json = await res.json().catch(() => ({}));
          errorDetail = json.error?.message || json.message || "";
        } else {
          const text = await res.text().catch(() => "");
          if (text) {
            errorDetail = text.length > 200 ? text.slice(0, 200) + "..." : text;
          }
        }
        if (!res.ok) {
          throw new Error(errorDetail || `Gagal mengunggah berkas media (HTTP ${res.status}).`);
        }
      }

      // Reset form & reload
      setTitle("");
      setTextContent("");
      setFile(null);
      setShowUploadModal(false);
      await fetchMedia();
      await fetchDisk();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Terjadi kesalahan saat unggah");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (id: string, mediaTitle: string) => {
    setConfirmModal({
      isOpen: true,
      title: "Hapus Media",
      message: `Apakah Anda yakin ingin menghapus media "${mediaTitle}" dari server? Berkas fisik dan rekaman media akan dihapus secara permanen.`,
      confirmText: "Hapus Media",
      cancelText: "Batal",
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
      const token = await getToken();
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`${apiBase}/api/v1/admin/media/${id}`, {
        method: "DELETE",
        headers,
      });

      const contentType = res.headers.get("content-type") || "";
      const json = contentType.includes("application/json") ? await res.json() : {};
      if (!res.ok) {
        if (res.status === 409 && json.error?.details?.playlists) {
          const list = json.error.details.playlists.join(", ");
          setConfirmModal({
            isOpen: true,
            title: "Media Sedang Digunakan",
            message: `Media tidak dapat dihapus karena masih digunakan dalam playlist: ${list}. Hapus media ini dari susunan playlist terlebih dahulu sebelum menghapus berkas fisiknya.`,
            confirmText: "Mengerti",
            alertOnly: true,
            isDestructive: false,
            onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
          });
          return;
        }
        throw new Error(json.error?.message || `Gagal menghapus media (HTTP ${res.status}).`);
      }

      if (selectedMedia?.id === id) {
        setSelectedMedia(null);
      }
      await fetchMedia();
      await fetchDisk();
    } catch (err: unknown) {
      setConfirmModal({
        isOpen: true,
        title: "Gagal Menghapus Media",
        message: err instanceof Error ? err.message : "Terjadi kesalahan saat menghapus media",
        confirmText: "Tutup",
        alertOnly: true,
        isDestructive: true,
        onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
      });
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
  };

  return (
    <div className="space-y-6">
      {/* Header Halaman */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Manajemen Media</h1>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Unggah dan kelola berkas konten video, gambar, teks, dan bundel HTML untuk ditayangkan.
          </p>
        </div>
        <button
          onClick={() => setShowUploadModal(true)}
          className="nb-button-primary px-4 py-2 text-sm"
        >
          + Tambah Media Baru
        </button>
      </div>

      {/* Banner Peringatan Kapasitas Rendah (< 10%, DEC-018) */}
      {diskInfo?.is_low_space && (
        <div
          role="alert"
          className="border-2 border-[#D7263D] bg-[#FFFFFF] p-4 text-sm font-medium shadow-[4px_4px_0px_#D7263D] flex items-center justify-between"
        >
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#D7263D]">PERINGATAN SISA DISK:</span>
            <span>
              Kapasitas penyimpanan media tersisa kurang dari 10% ({diskInfo.free_percentage}% tersedia). Segera bersihkan media lama yang tidak terpakai.
            </span>
          </div>
        </div>
      )}

      {/* Bar Status Kapasitas Penyimpanan */}
      {diskInfo && (
        <div className="nb-box p-4 bg-[#FFFFFF] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold">STATUS PENYIMPANAN SERVER:</span>
            <span className="font-mono">
              Tersedia {diskInfo.free_percentage}% ({formatBytes(diskInfo.free_bytes)} / {formatBytes(diskInfo.total_bytes)})
            </span>
          </div>
          <span
            className={`font-mono font-semibold ${
              diskInfo.is_low_space ? "text-[#D7263D]" : "text-[#1F9D55]"
            }`}
          >
            ● {diskInfo.is_low_space ? "Kapasitas Kritis" : "Kondisi Normal"}
          </span>
        </div>
      )}

      {/* Filter Tipe Media */}
      <div className="flex flex-wrap gap-2 text-xs font-mono">
        {["ALL", "VIDEO", "IMAGE", "TEXT", "HTML"].map((t) => (
          <button
            key={t}
            onClick={() => setFilterType(t)}
            className={`px-3 py-1.5 border-2 border-[#111111] transition-all font-bold ${
              filterType === t
                ? "bg-[#111111] text-[#FFFFFF] shadow-[2px_2px_0px_#FF5C00]"
                : "bg-[#FFFFFF] text-[#111111] hover:bg-[#F5F0E8]"
            }`}
          >
            {t === "ALL" ? "SEMUA TIPE" : t}
          </button>
        ))}
      </div>

      {/* Master-Detail Layout Sesuai DESIGN.md §6 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Kolom Kiri (Master List) */}
        <div className="lg:col-span-7 space-y-3">
          {loading && (
            <div className="nb-box p-8 space-y-3">
              <div className="h-6 bg-[#E0DCD3] animate-pulse w-1/3"></div>
              <div className="h-12 bg-[#E0DCD3] animate-pulse w-full"></div>
              <div className="h-12 bg-[#E0DCD3] animate-pulse w-full"></div>
            </div>
          )}

          {!loading && mediaList.length === 0 && (
            <div className="nb-box p-10 text-center space-y-3">
              <h3 className="text-base font-bold">Belum ada media tersimpan</h3>
              <p className="text-sm text-[#5C5C5C] max-w-sm mx-auto">
                Unggah berkas video (MP4), gambar (JPG/PNG), teks pengumuman, atau bundel HTML interaktif pertama Anda.
              </p>
              <button
                onClick={() => setShowUploadModal(true)}
                className="nb-button-primary px-4 py-2 text-xs"
              >
                + Tambah Media Sekarang
              </button>
            </div>
          )}

          {!loading && mediaList.length > 0 && (
            <div className="space-y-2">
              {mediaList.map((item) => {
                const isSelected = selectedMedia?.id === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedMedia(item)}
                    className={`nb-box p-4 cursor-pointer transition-all flex items-center justify-between gap-4 ${
                      isSelected
                        ? "border-[#111111] bg-[#FFF9F2] shadow-[4px_4px_0px_#FF5C00]"
                        : "hover:bg-[#FFFFFF]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs uppercase px-1.5 py-0.5 border border-[#111111] bg-[#F5F0E8] font-bold">
                          {item.type}
                        </span>
                        <h3 className="font-bold text-sm truncate">{item.title}</h3>
                      </div>
                      <div className="font-mono text-xs text-[#5C5C5C] mt-1 flex items-center gap-3">
                        <span>{formatBytes(item.size_bytes)}</span>
                        {item.type === "VIDEO" && item.duration_sec && (
                          <span className="text-[#FF5C00] font-bold">Durasi: {item.duration_sec}s</span>
                        )}
                        <span>SHA: {item.sha256.substring(0, 10)}...</span>
                      </div>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(item.id, item.title);
                      }}
                      className="nb-button-danger px-2.5 py-1 text-xs"
                    >
                      Hapus
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Kolom Kanan (Detail & Preview Pane) */}
        <div className="lg:col-span-5">
          <div className="nb-box p-6 bg-[#FFFFFF] space-y-5 sticky top-24">
            <h2 className="text-sm font-mono uppercase tracking-wider text-[#5C5C5C] border-b-2 border-[#111111] pb-2 font-bold">
              Pratinjau Media
            </h2>

            {selectedMedia ? (
              <div className="space-y-4">
                {/* Visual Preview Container */}
                <div className="aspect-video bg-[#0B0B0B] border-2 border-[#111111] overflow-hidden flex items-center justify-center">
                  {selectedMedia.type === "IMAGE" && (
                    <img
                      src={selectedMedia.download_url}
                      alt={selectedMedia.title}
                      className="w-full h-full object-contain"
                    />
                  )}

                  {selectedMedia.type === "VIDEO" && (
                    <video
                      src={selectedMedia.download_url}
                      controls
                      className="w-full h-full object-contain"
                    />
                  )}

                  {selectedMedia.type === "TEXT" && (
                    <div className="p-4 bg-[#F5F0E8] text-[#111111] w-full h-full overflow-y-auto text-left">
                      <h4 className="font-bold text-base mb-2 font-sans">{selectedMedia.title}</h4>
                      <p className="text-xs font-mono whitespace-pre-wrap">{selectedMedia.text_content}</p>
                    </div>
                  )}

                  {selectedMedia.type === "HTML" && (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-[#F5F0E8] p-4 text-center">
                      <span className="font-mono text-xs font-bold uppercase mb-2">Bundel HTML Interaktif</span>
                      <p className="text-xs text-[#5C5C5C]">
                        Arsip ZIP telah diekstrak ke sandbox iframe. Ditayangkan pada layar TV player.
                      </p>
                    </div>
                  )}
                </div>

                {/* Metadata Lengkap */}
                <div className="space-y-2 text-xs font-mono">
                  <div>
                    <span className="text-[#5C5C5C]">Judul:</span>{" "}
                    <strong className="text-[#111111] font-sans text-sm">{selectedMedia.title}</strong>
                  </div>
                  <div>
                    <span className="text-[#5C5C5C]">Nama Berkas:</span> {selectedMedia.filename}
                  </div>
                  <div>
                    <span className="text-[#5C5C5C]">MIME Type:</span> {selectedMedia.mime_type}
                  </div>
                  <div>
                    <span className="text-[#5C5C5C]">Ukuran:</span> {formatBytes(selectedMedia.size_bytes)}
                  </div>
                  {selectedMedia.type === "VIDEO" && selectedMedia.duration_sec && (
                    <div>
                      <span className="text-[#5C5C5C]">Durasi Asli:</span>{" "}
                      <strong className="text-[#FF5C00]">{selectedMedia.duration_sec} detik</strong>
                    </div>
                  )}
                  <div className="break-all">
                    <span className="text-[#5C5C5C]">SHA-256:</span> {selectedMedia.sha256}
                  </div>
                  <div>
                    <span className="text-[#5C5C5C]">Dibuat:</span>{" "}
                    {new Date(selectedMedia.created_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    onClick={() => handleDelete(selectedMedia.id, selectedMedia.title)}
                    className="nb-button-danger w-full py-2 text-xs"
                  >
                    Hapus Media Ini
                  </button>
                </div>
              </div>
            ) : (
              <div className="aspect-video bg-[#F5F0E8] border-2 border-[#111111] flex items-center justify-center text-xs text-[#5C5C5C] font-mono p-4 text-center">
                Pilih media dari daftar di sebelah kiri untuk melihat pratinjau.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal Upload Media (Neo-Brutalist Dialog, Closable with Escape, R-32) */}
      {showUploadModal && (
        <div
          role="dialog"
          aria-modal="true"
          onKeyDown={(e) => e.key === "Escape" && setShowUploadModal(false)}
          className="fixed inset-0 z-50 bg-[#111111]/70 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="nb-box bg-[#FFFFFF] max-w-lg w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b-2 border-[#111111] pb-3">
              <h2 className="text-lg font-bold">Tambah Konten Media</h2>
              <button
                onClick={() => setShowUploadModal(false)}
                className="font-mono text-sm font-bold px-2 py-0.5 border border-[#111111] hover:bg-[#F5F0E8]"
              >
                TUTUP [ESC]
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

            {/* Toggle Mode: Berkas vs Teks Langsung */}
            <div className="grid grid-cols-2 gap-2 text-xs font-mono">
              <button
                type="button"
                onClick={() => setUploadMode("FILE")}
                className={`py-2 border-2 border-[#111111] font-bold ${
                  uploadMode === "FILE"
                    ? "bg-[#111111] text-[#FFFFFF]"
                    : "bg-[#FFFFFF] text-[#111111] hover:bg-[#F5F0E8]"
                }`}
              >
                UNGGAH BERKAS
              </button>
              <button
                type="button"
                onClick={() => setUploadMode("TEXT")}
                className={`py-2 border-2 border-[#111111] font-bold ${
                  uploadMode === "TEXT"
                    ? "bg-[#111111] text-[#FFFFFF]"
                    : "bg-[#FFFFFF] text-[#111111] hover:bg-[#F5F0E8]"
                }`}
              >
                BUAT TEKS LANGSUNG
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="space-y-4 text-sm">
              <div className="space-y-1">
                <label className="block font-bold text-xs uppercase">Judul Media</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Pengumuman Jadwal Shift Siang"
                  className="w-full py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm"
                />
              </div>

              {uploadMode === "FILE" ? (
                <>
                  <div className="space-y-1">
                    <label className="block font-bold text-xs uppercase">Tipe Berkas</label>
                    <select
                      value={type}
                      onChange={(e) => setType(e.target.value as any)}
                      className="w-full py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm font-mono"
                    >
                      <option value="IMAGE">GAMBAR (JPG / PNG, Maks 20 MB)</option>
                      <option value="VIDEO">VIDEO (MP4, Maks 500 MB)</option>
                      <option value="HTML">BUNDEL HTML (ZIP berisi index.html, Maks 50 MB)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-bold text-xs uppercase">Pilih Berkas</label>
                    <input
                      type="file"
                      required
                      accept={
                        type === "IMAGE"
                          ? "image/png,image/jpeg"
                          : type === "VIDEO"
                          ? "video/mp4"
                          : ".zip,application/zip"
                      }
                      onChange={(e) => setFile(e.target.files?.[0] || null)}
                      className="w-full py-2 px-3 border-2 border-[#111111] bg-[#F5F0E8] text-xs font-mono"
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-1">
                  <div className="flex justify-between items-center text-xs">
                    <label className="font-bold uppercase">Isi Pesan Teks</label>
                    <span className="font-mono text-[#5C5C5C]">{textContent.length} / 65536 byte</span>
                  </div>
                  <textarea
                    required
                    rows={6}
                    value={textContent}
                    onChange={(e) => setTextContent(e.target.value)}
                    placeholder="Tuliskan teks pengumuman yang akan dirender dengan tipografi besar pada layar TV..."
                    className="w-full py-2 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm font-mono"
                  ></textarea>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  className="nb-button-secondary px-4 py-2 text-xs"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="nb-button-primary px-5 py-2 text-xs disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : "Simpan Media"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Dialog Konfirmasi Aksi */}
      <ConfirmModal
        {...confirmModal}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
