"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function PairingPage() {
  const router = useRouter();
  const [pairingCode, setPairingCode] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const cleanCode = pairingCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setError("Kode pairing harus terdiri dari 6 digit angka.");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/v1/admin/clients/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pairing_code: cleanCode,
          device_name: deviceName.trim() || undefined,
        }),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error?.message || "Gagal menyetujui pairing TV.");
      }

      setSuccess(`Perangkat "${json.data.device_name || cleanCode}" berhasil disetujui! Mengalihkan...`);
      setTimeout(() => {
        router.push("/");
      }, 1500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Terjadi kesalahan saat pairing";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-[640px] mx-auto space-y-6 pt-4">
      {/* Tombol Kembali */}
      <div>
        <Link href="/" className="text-xs font-mono text-[#5C5C5C] hover:text-[#111111] hover:underline">
          &larr; Kembali ke Status TV
        </Link>
      </div>

      <div className="nb-box p-6 md:p-8 space-y-6">
        <div>
          <h1 className="text-xl md:text-2xl font-bold">Pairing Perangkat TV</h1>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Masukkan 6 digit angka yang tampil pada layar TV meja piket untuk menghubungkan perangkat ke CMS.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="border-2 border-[#D7263D] bg-[#FFFFFF] p-3 text-sm text-[#D7263D] font-medium shadow-[2px_2px_0px_#D7263D]"
          >
            {error}
          </div>
        )}

        {success && (
          <div
            role="status"
            className="border-2 border-[#1F9D55] bg-[#FFFFFF] p-3 text-sm text-[#1F9D55] font-medium shadow-[2px_2px_0px_#1F9D55]"
          >
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <label htmlFor="pairing_code" className="block text-sm font-bold">
              Kode Pairing 6 Digit <span className="text-[#D7263D]">*</span>
            </label>
            <input
              id="pairing_code"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={pairingCode}
              onChange={(e) => setPairingCode(e.target.value.replace(/\D/g, ""))}
              placeholder="000000"
              required
              className="w-full text-center text-3xl font-mono tracking-widest font-bold py-3 px-4 border-2 border-[#111111] bg-[#F5F0E8] focus:bg-[#FFFFFF] transition-colors"
              autoFocus
            />
            <span className="block text-xs text-[#5C5C5C]">
              Kode berlaku selama 10 menit sejak tampil di layar TV.
            </span>
          </div>

          <div className="space-y-2">
            <label htmlFor="device_name" className="block text-sm font-bold">
              Nama / Lokasi TV (Opsional)
            </label>
            <input
              id="device_name"
              type="text"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="Contoh: TV Meja Piket Lt. 1"
              maxLength={100}
              className="w-full py-2.5 px-3 border-2 border-[#111111] bg-[#FFFFFF] text-sm"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={loading || pairingCode.length !== 6}
              className="nb-button-primary w-full py-3 text-sm flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Memproses..." : "Setujui Pairing TV"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
