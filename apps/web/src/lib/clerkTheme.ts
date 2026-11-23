/**
 * Konfigurasi Tema Neo-Brutalism untuk Komponen Clerk Auth & User Profile
 * Sesuai panduan desain Sinkro: border 2px #111111, shadow 4px 4px 0px #111111,
 * border-radius 0px, warna dasar #F5F0E8 / #FFFFFF, dan aksen oranye #FF5C00.
 */
export const clerkNeoBrutalismTheme = {
  variables: {
    colorPrimary: "#FF5C00",
    colorText: "#111111",
    colorTextSecondary: "#5C5C5C",
    colorBackground: "#FFFFFF",
    colorInputBackground: "#FFFFFF",
    colorInputText: "#111111",
    colorDanger: "#D7263D",
    colorSuccess: "#1F9D55",
    colorWarning: "#E0A800",
    borderRadius: "0px",
    fontFamily: "Space Grotesk, -apple-system, BlinkMacSystemFont, sans-serif",
    fontFamilyButtons: "Space Grotesk, sans-serif",
  },
  elements: {
    // Card & Modal Shell
    card: "border-2 border-[#111111] shadow-[4px_4px_0px_#111111] rounded-none bg-[#FFFFFF]",
    modalContent: "border-2 border-[#111111] shadow-[6px_6px_0px_#111111] rounded-none bg-[#FFFFFF] p-0 overflow-hidden",
    modalBackdrop: "bg-[#111111]/70 backdrop-blur-none",
    headerTitle: "font-bold text-[#111111] tracking-tight text-xl font-sans",
    headerSubtitle: "text-[#5C5C5C] text-xs font-mono mt-1",

    // Tombol Utama (Primary Button)
    formButtonPrimary:
      "bg-[#FF5C00] text-[#111111] font-bold border-2 border-[#111111] shadow-[2px_2px_0px_#111111] rounded-none hover:bg-[#FF5C00] hover:shadow-[1px_1px_0px_#111111] hover:translate-x-[1px] hover:translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all py-2.5 text-sm",
    formButtonReset:
      "border-2 border-[#111111] shadow-[2px_2px_0px_#111111] rounded-none hover:bg-[#F5F0E8] font-bold text-xs",

    // Input Field
    formFieldInput:
      "border-2 border-[#111111] rounded-none bg-[#FFFFFF] text-[#111111] font-mono shadow-none focus:border-[#FF5C00] focus:ring-0 focus:shadow-[2px_2px_0px_#111111] transition-all px-3 py-2 text-sm",
    formFieldLabel: "font-bold text-xs uppercase text-[#111111] tracking-wider mb-1",
    formFieldLabelRow: "mb-1",
    formFieldSuccessText: "text-[#1F9D55] text-xs font-mono font-bold mt-1",
    formFieldErrorText: "text-[#D7263D] text-xs font-mono font-bold mt-1",

    // Identity Preview (Akun yang sedang dipilih)
    identityPreview: "border-2 border-[#111111] rounded-none bg-[#F5F0E8] p-2",
    identityPreviewText: "font-mono text-xs text-[#111111] font-bold",
    identityPreviewEditButton: "text-[#FF5C00] font-bold underline hover:text-[#111111] text-xs",

    // Footer & Link
    footer: "bg-[#F5F0E8] border-t-2 border-[#111111] rounded-none p-4",
    footerAction: "bg-transparent",
    footerActionText: "text-[#5C5C5C] text-xs font-mono",
    footerActionLink: "text-[#FF5C00] font-bold underline hover:text-[#111111] text-xs",

    // Garis Pemisah & Badge
    dividerLine: "bg-[#111111] h-[2px]",
    dividerText: "text-xs font-mono text-[#5C5C5C] uppercase bg-[#FFFFFF] px-2 font-bold",
    badge: "border border-[#111111] bg-[#F5F0E8] text-[#111111] font-mono rounded-none text-xs px-1.5 py-0.5",

    // Alert & Notifikasi Galat
    alert: "border-2 border-[#D7263D] bg-[#FFF5F5] rounded-none text-xs font-mono text-[#D7263D] p-3 shadow-[2px_2px_0px_#D7263D]",
    alertText: "text-xs font-mono text-[#D7263D] font-bold",

    // Social / SSO Buttons
    socialButtonsBlockButton:
      "border-2 border-[#111111] rounded-none shadow-[2px_2px_0px_#111111] font-bold hover:bg-[#F5F0E8] hover:shadow-[1px_1px_0px_#111111] hover:translate-x-[1px] hover:translate-y-[1px] transition-all bg-[#FFFFFF] text-[#111111]",
    socialButtonsBlockButtonText: "font-bold text-[#111111] text-xs",

    // ==========================================
    // USER BUTTON & PROFIL POPUP (Gambar 1 User)
    // ==========================================
    userButtonTrigger:
      "border-2 border-[#111111] rounded-none shadow-[2px_2px_0px_#111111] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#111111] transition-all bg-[#FFFFFF] p-0.5 focus:outline-none focus:ring-0",
    userButtonAvatarBox: "rounded-none w-7 h-7 overflow-hidden",
    userButtonAvatarImage: "rounded-none",
    userButtonPopoverCard:
      "border-2 border-[#111111] shadow-[4px_4px_0px_#111111] rounded-none bg-[#FFFFFF] p-0 overflow-hidden",
    userButtonPopoverMain: "p-4",
    userButtonPopoverActions: "border-t-2 border-[#111111] p-1 bg-[#FFFFFF]",
    userButtonPopoverActionButton:
      "rounded-none hover:bg-[#F5F0E8] text-[#111111] font-bold text-xs py-2.5 px-3 hover:translate-x-[1px] transition-all border border-transparent hover:border-[#111111]",
    userButtonPopoverActionButtonIcon: "text-[#111111]",
    userButtonPopoverActionButtonText: "font-bold text-xs text-[#111111]",
    userButtonPopoverFooter: "border-t-2 border-[#111111] bg-[#F5F0E8] rounded-none p-2",

    // Preview Profil Pengguna di Popover
    userPreview: "gap-3",
    userPreviewMainIdentifier: "font-bold text-sm text-[#111111] font-sans",
    userPreviewSecondaryIdentifier: "font-mono text-xs text-[#5C5C5C]",
    userPreviewAvatarContainer: "rounded-none border-2 border-[#111111] shadow-[2px_2px_0px_#111111]",
    userPreviewAvatarBox: "rounded-none w-10 h-10",
    userPreviewAvatarImage: "rounded-none",

    // ==========================================
    // USER PROFILE MODAL ("Manage account")
    // ==========================================
    userProfileModalContent:
      "border-2 border-[#111111] shadow-[6px_6px_0px_#111111] rounded-none bg-[#FFFFFF] overflow-hidden",
    userProfileNavbar: "border-r-2 border-[#111111] bg-[#F5F0E8]",
    userProfileNavbarButton: "rounded-none font-bold text-xs hover:bg-[#FFFFFF] py-2 px-3",
    navbar: "border-r-2 border-[#111111] bg-[#F5F0E8]",
    navbarButton: "rounded-none font-bold text-xs hover:bg-[#FFFFFF] py-2 px-3",
    profileSection: "border-b-2 border-[#111111] pb-4 mb-4",
    profileSectionTitle: "font-bold text-sm text-[#111111] font-sans",
    profileSectionContent: "text-xs font-mono",
    accordionTriggerButton: "rounded-none border-b-2 border-[#111111] py-3 hover:bg-[#F5F0E8]",
  },
};
