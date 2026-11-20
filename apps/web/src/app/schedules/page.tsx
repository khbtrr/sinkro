"use client";

export default function SchedulesPage() {
  return (
    <div className="space-y-6">
      {/* Header Halaman */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Jadwal Tayang Otomatis</h1>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Tentukan kapan playlist mulai dan berhenti tayang pada seluruh TV piket secara otomatis.
          </p>
        </div>
        <button
          onClick={() => alert("Form buat jadwal baru siap pada TASK-04")}
          className="nb-button-primary px-4 py-2 text-sm"
        >
          + Buat Jadwal Baru
        </button>
      </div>

      {/* Tabel Data Jadwal Sesuai DESIGN.md §6 */}
      <div className="nb-box p-10 text-center space-y-4">
        <h3 className="text-lg font-bold">Belum ada jadwal tayang aktif</h3>
        <p className="text-sm text-[#5C5C5C] max-w-md mx-auto">
          Jika tidak ada jadwal yang aktif pada rentang waktu sekarang, seluruh TV akan otomatis memutar playlist default (DEC-016).
        </p>
        <button
          onClick={() => alert("Form buat jadwal baru siap pada TASK-04")}
          className="nb-button-primary px-5 py-2.5 text-sm"
        >
          Buat Jadwal Baru
        </button>
      </div>
    </div>
  );
}
