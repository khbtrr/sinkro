"use client";

import React, { useEffect, useRef } from "react";

export interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  isDestructive?: boolean;
  alertOnly?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  isOpen,
  title,
  message,
  confirmText = "Ya, Lanjutkan",
  cancelText = "Batal",
  isDestructive = false,
  alertOnly = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isOpen) {
      confirmBtnRef.current?.focus();
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          onCancel();
        }
      };
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby="confirm-modal-desc"
      className="fixed inset-0 z-50 bg-[#111111]/70 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        className={`nb-box bg-[#FFFFFF] max-w-md w-full p-6 space-y-4 my-8 transition-transform ${
          isDestructive
            ? "border-[#D7263D] shadow-[6px_6px_0px_#D7263D]"
            : "border-[#111111] shadow-[6px_6px_0px_#111111]"
        }`}
      >
        <div className="flex items-center justify-between border-b-2 border-[#111111] pb-3">
          <div className="flex items-center gap-2">
            <span
              className={`font-mono text-[10px] font-bold uppercase px-2 py-0.5 border border-[#111111] ${
                isDestructive ? "bg-[#D7263D] text-[#FFFFFF]" : "bg-[#FF5C00] text-[#111111]"
              }`}
            >
              {isDestructive ? "PERINGATAN" : "KONFIRMASI"}
            </span>
            <h2 id="confirm-modal-title" className="text-base font-bold text-[#111111]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup dialog"
            className="font-mono text-xs font-bold px-2 py-0.5 border border-[#111111] hover:bg-[#F5F0E8]"
          >
            [ESC]
          </button>
        </div>

        <p id="confirm-modal-desc" className="text-sm text-[#111111] leading-relaxed">
          {message}
        </p>

        <div className="flex items-center justify-end gap-3 pt-2">
          {!alertOnly && (
            <button
              type="button"
              onClick={onCancel}
              className="nb-button-secondary px-4 py-2 text-xs font-bold"
            >
              {cancelText}
            </button>
          )}
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 text-xs font-bold ${
              isDestructive ? "nb-button-danger" : "nb-button-primary"
            }`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
