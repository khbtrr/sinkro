"use client";

export default function AuditPage() {
  return (
    <div className="space-y-6">
      {/* Header Halaman */}
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Riwayat Audit Sistem</h1>
        <p className="text-sm text-[#5C5C5C] mt-1">
          Catatan riwayat aksi upload, perubahan jadwal, pairing client, dan kegagalan sinkronisasi (retensi 180 hari, DEC-018).
        </p>
      </div>

      <div className="nb-box p-10 text-center space-y-4">
        <h3 className="text-lg font-bold">Belum ada aktivitas tercatat</h3>
        <p className="text-sm text-[#5C5C5C] max-w-md mx-auto">
          Setiap tindakan kritikal admin dan operasional sinkronisasi client akan dicatat secara otomatis pada tabel ini.
        </p>
      </div>
    </div>
  );
}
