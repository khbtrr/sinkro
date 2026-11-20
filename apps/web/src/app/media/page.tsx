"use client";

import { useState } from "react";

export default function MediaPage() {
  const [activeTab] = useState<"ALL" | "VIDEO" | "IMAGE" | "TEXT" | "HTML">("ALL");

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
          onClick={() => alert("Form unggah media siap pada TASK-02")}
          className="nb-button-primary px-4 py-2 text-sm"
        >
          + Unggah Media
        </button>
      </div>

      {/* Status Kapasitas Penyimpanan */}
      <div className="nb-box p-4 bg-[#FFFFFF] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold">KAPASITAS PENYIMPANAN:</span>
          <span className="font-mono">Tersedia 80.0% (85.8 GB / 107.3 GB)</span>
        </div>
        <span className="font-mono text-[#1F9D55] font-semibold">● Kondisi Normal</span>
      </div>

      {/* Master-Detail Layout Sesuai DESIGN.md §6 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Kolom Kiri: Daftar Media */}
        <div className="lg:col-span-7 space-y-4">
          <div className="nb-box p-8 text-center space-y-3">
            <h3 className="text-base font-bold">Belum ada media tersimpan</h3>
            <p className="text-sm text-[#5C5C5C] max-w-sm mx-auto">
              Unggah berkas video (MP4), gambar (JPG/PNG), teks pengumuman, atau bundel HTML interaktif pertama Anda.
            </p>
            <button
              onClick={() => alert("Form unggah media siap pada TASK-02")}
              className="nb-button-primary px-4 py-2 text-xs"
            >
              Unggah Media Sekarang
            </button>
          </div>
        </div>

        {/* Kolom Kanan: Preview & Metadata */}
        <div className="lg:col-span-5">
          <div className="nb-box p-6 space-y-4 bg-[#FFFFFF]">
            <h2 className="text-sm font-mono uppercase tracking-wider text-[#5C5C5C] border-b-2 border-[#111111] pb-2 font-bold">
              Detail Media
            </h2>
            <div className="aspect-video bg-[#F5F0E8] border-2 border-[#111111] flex items-center justify-center text-xs text-[#5C5C5C] font-mono">
              [PILIH MEDIA UNTUK PREVIEW]
            </div>
            <p className="text-xs text-[#5C5C5C]">
              Pilih salah satu item media pada daftar di sebelah kiri untuk melihat pratinjau, ukuran berkas, dan hash sha256.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
