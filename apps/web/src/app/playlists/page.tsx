"use client";

export default function PlaylistsPage() {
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
          onClick={() => alert("Form buat playlist baru siap pada TASK-03")}
          className="nb-button-primary px-4 py-2 text-sm"
        >
          + Buat Playlist Baru
        </button>
      </div>

      {/* Split-pane Workspace Sesuai DESIGN.md §6 */}
      <div className="nb-box p-10 text-center space-y-4">
        <h3 className="text-lg font-bold">Belum ada playlist dibuat</h3>
        <p className="text-sm text-[#5C5C5C] max-w-md mx-auto">
          Susun playlist berisi media video, gambar, atau teks yang dapat dijadwalkan tayang otomatis atau dijadikan playlist default.
        </p>
        <button
          onClick={() => alert("Form buat playlist baru siap pada TASK-03")}
          className="nb-button-primary px-5 py-2.5 text-sm"
        >
          Buat Playlist Pertama
        </button>
      </div>
    </div>
  );
}
