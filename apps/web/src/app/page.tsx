"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { ConfirmModal } from "../components/ConfirmModal";

interface ClientDevice {
  id: string;
  device_name: string | null;
  app_version: string | null;
  status: "PENDING" | "APPROVED" | "REVOKED";
  connection_status: "ONLINE" | "OFFLINE";
  last_seen_at: string | null;
  last_sync_at: string | null;
  last_manifest_hash: string | null;
  approved_at: string | null;
}

export default function ClientsPage() {
  const { getToken } = useAuth();
  const [clients, setClients] = useState<ClientDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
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

  const getAuthHeaders = useCallback(async () => {
    const headers: Record<string, string> = {};
    try {
      const token = await getToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
    } catch {
      // Abaikan jika auth tidak aktif
    }
    return headers;
  }, [getToken]);

  const fetchClients = useCallback(async () => {
    try {
      setError(null);
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/clients", { headers });
      if (!res.ok) {
        if (res.status === 401) {
          setError("Silakan masuk dengan akun Admin atau Operator untuk melihat status perangkat.");
          return;
        }
        throw new Error("Gagal mengambil data perangkat client.");
      }
      const json = await res.json();
      setClients(json.data || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Terjadi kesalahan saat memuat status TV";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    fetchClients();
    // Refresh otomatis setiap 15 detik sesuai panduan DESIGN.md
    const timer = setInterval(fetchClients, 15000);
    return () => clearInterval(timer);
  }, [fetchClients]);

  const handleRevoke = (id: string, name: string | null) => {
    setConfirmModal({
      isOpen: true,
      title: "Cabut Izin Perangkat TV",
      message: `Apakah Anda yakin ingin mencabut izin perangkat "${name || id}"? Layar TV akan otomatis reset ke mode pairing dan berhenti menayangkan konten.`,
      confirmText: "Cabut Izin",
      isDestructive: true,
      alertOnly: false,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        await executeRevoke(id);
      },
    });
  };

  const executeRevoke = async (id: string) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/admin/clients/${id}/revoke`, {
        method: "POST",
        headers,
      });
      if (!res.ok) {
        throw new Error("Gagal mencabut izin perangkat.");
      }
      fetchClients();
    } catch (err: unknown) {
      setConfirmModal({
        isOpen: true,
        title: "Gagal Mencabut Izin",
        message: err instanceof Error ? err.message : "Terjadi kesalahan saat mencabut izin perangkat",
        confirmText: "Tutup",
        alertOnly: true,
        isDestructive: true,
        onConfirm: () => setConfirmModal((prev) => ({ ...prev, isOpen: false })),
      });
    }
  };

  const handleDelete = (id: string, name: string | null) => {
    setConfirmModal({
      isOpen: true,
      title: "Hapus Perangkat TV",
      message: `Apakah Anda yakin ingin menghapus data perangkat "${name || id}" dari sistem? Data perangkat akan dihapus secara permanen dari daftar. Jika perangkat dinyalakan kembali, TV harus melakukan pairing ulang.`,
      confirmText: "Hapus Perangkat",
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
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/admin/clients/${id}`, {
        method: "DELETE",
        headers,
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error?.message || "Gagal menghapus perangkat TV.");
      }
      fetchClients();
    } catch (err: unknown) {
      setConfirmModal({
        isOpen: true,
        title: "Gagal Menghapus Perangkat",
        message: err instanceof Error ? err.message : "Terjadi kesalahan saat menghapus perangkat TV",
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
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Status Perangkat TV</h1>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Pantau status koneksi dan tayangan TV piket secara berkala (Auto Refresh 15s)
          </p>
        </div>
        <Link href="/pairing" className="nb-button-primary px-4 py-2 text-sm">
          + Pairing TV Baru
        </Link>
      </div>

      {/* Tampilan Error */}
      {error && (
        <div
          role="alert"
          className="border-2 border-[#D7263D] bg-[#FFFFFF] p-4 text-sm flex items-center justify-between gap-4 shadow-[4px_4px_0px_#D7263D]"
        >
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#D7263D]">PERINGATAN:</span>
            <span>{error}</span>
          </div>
          <button
            onClick={fetchClients}
            className="nb-button-secondary px-3 py-1 text-xs"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Tampilan Loading Skeleton */}
      {loading && !error && (
        <div className="nb-box p-6 space-y-3">
          <div className="h-6 bg-[#E0DCD3] animate-pulse w-1/4"></div>
          <div className="h-10 bg-[#E0DCD3] animate-pulse w-full"></div>
          <div className="h-10 bg-[#E0DCD3] animate-pulse w-full"></div>
          <div className="h-10 bg-[#E0DCD3] animate-pulse w-full"></div>
        </div>
      )}

      {/* Tampilan Kosong (Empty State) */}
      {!loading && !error && clients.length === 0 && (
        <div className="nb-box p-10 text-center space-y-4">
          <h3 className="text-lg font-bold">Belum ada TV terhubung</h3>
          <p className="text-sm text-[#5C5C5C] max-w-md mx-auto">
            Masukkan kode 6 digit dari layar TV untuk melakukan pairing dan mulai menyiarkan konten.
          </p>
          <Link href="/pairing" className="nb-button-primary inline-block px-5 py-2.5 text-sm">
            Pairing TV Sekarang
          </Link>
        </div>
      )}

      {/* Tabel Data TV (Design Neo-Brutalist Utilitarian) */}
      {!loading && !error && clients.length > 0 && (
        <div className="nb-box overflow-hidden" aria-live="polite">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#111111] text-[#FFFFFF] text-xs font-mono uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Nama Perangkat</th>
                  <th className="px-4 py-3">Status Koneksi</th>
                  <th className="px-4 py-3">Status Izin</th>
                  <th className="px-4 py-3">Konten Aktif (Hash)</th>
                  <th className="px-4 py-3">Sinkronisasi Terakhir</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-[#111111] bg-[#FFFFFF]">
                {clients.map((client) => {
                  const isOnline = client.connection_status === "ONLINE";
                  return (
                    <tr key={client.id} className="hover:bg-[#F5F0E8] transition-colors">
                      <td className="px-4 py-3 font-semibold">
                        {client.device_name || "Tanpa Nama"}
                        <span className="block text-xs font-mono text-[#5C5C5C] font-normal">
                          App v{client.app_version || "1.0.0"}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        {isOnline ? (
                          <span
                            role="status"
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 border border-[#111111] bg-[#1F9D55] text-[#FFFFFF] text-xs font-bold font-mono"
                          >
                            ● ONLINE
                          </span>
                        ) : (
                          <span
                            role="status"
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 border border-[#111111] bg-[#E0DCD3] text-[#5C5C5C] text-xs font-bold font-mono"
                          >
                            ○ OFFLINE
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <span className="font-mono text-xs uppercase px-2 py-0.5 border border-[#111111] bg-[#F5F0E8]">
                          {client.status}
                        </span>
                      </td>

                      <td className="px-4 py-3 font-mono text-xs text-[#5C5C5C]">
                        {client.last_manifest_hash ? (
                          <span title={client.last_manifest_hash}>
                            {client.last_manifest_hash.substring(0, 12)}...
                          </span>
                        ) : (
                          <span>Belum ada</span>
                        )}
                      </td>

                      <td className="px-4 py-3 font-mono text-xs">
                        {client.last_sync_at ? (
                          new Date(client.last_sync_at).toLocaleString("id-ID", {
                            timeZone: "Asia/Jakarta",
                          })
                        ) : (
                          <span className="text-[#5C5C5C]">Belum pernah</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {client.status === "APPROVED" && (
                            <button
                              onClick={() => handleRevoke(client.id, client.device_name)}
                              className="nb-button-danger px-2.5 py-1 text-xs"
                              title="Cabut izin penayangan TV (TV kembali ke status pairing)"
                            >
                              Cabut Izin
                            </button>
                          )}
                          <button
                            onClick={() => handleDelete(client.id, client.device_name)}
                            className="border-2 border-[#111111] bg-[#FFFFFF] hover:bg-[#D7263D] hover:text-[#FFFFFF] px-2.5 py-1 text-xs font-bold font-mono transition-all shadow-[2px_2px_0px_#111111] hover:shadow-[1px_1px_0px_#111111] hover:translate-x-[1px] hover:translate-y-[1px]"
                            title="Hapus perangkat dari daftar sistem"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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
