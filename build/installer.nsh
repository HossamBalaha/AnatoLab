; installer.nsh — the Windows assisted installer's custom NSIS logic
; (referenced by electron-builder.yml → nsis.include).
;
; ── WHAT THIS FILE DOES: the upgrade notice ──────────────────────────
; electron-builder already REPLACES an older installation automatically
; (same io.github.anatolab.desktop appId, same default location, the old
; build is uninstalled first) — but it does so SILENTLY. customInit
; detects an existing installation (per-user first, then per-machine) and
; shows an OK/Cancel notice: continuing REPLACES the older version while
; the user's data is preserved (the app data is explicitly KEPT on
; uninstall — deleteAppDataOnUninstall: false in electron-builder.yml).
;
; ── WHY ONLY A MessageBox ────────────────────────────────────────────
; electron-builder splices this file into the generated script and
; expands customInit INSIDE `Function .onInit` — BEFORE the wizard
; window exists. nsDialogs panes are CHILDREN of the wizard window's
; inner 1018 control — which does not exist yet at .onInit — so only
; self-owned windows (MessageBox) are legal here. The portable target
; never runs NSIS code at all.
;
; electron-builder compiles this include in BOTH passes (installer +
; uninstaller). customInit is expanded only in the installer pass, and
; this file defines no vars/functions of its own, so the uninstaller
; pass compiles it warning-free without any BUILD_UNINSTALLER guards.

!include "LogicLib.nsh"

!macro customInit
  ; Detect an existing installation (per-user first, then per-machine)
  ; and announce what continuing does. MessageBox is safe at .onInit —
  ; it owns its own window and needs no wizard controls.
  StrCpy $0 ""
  ClearErrors
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\io.github.anatolab.desktop" "DisplayVersion"
  ${If} ${Errors}
    ClearErrors
    StrCpy $0 ""
    ReadRegStr $0 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\io.github.anatolab.desktop" "DisplayVersion"
  ${EndIf}
  ${If} $0 != ""
    ; A silent install (/S) skips the notice and upgrades directly.
    IfSilent anatolabUpgradeDone
    MessageBox MB_OKCANCEL|MB_ICONINFORMATION "An existing AnatoLab installation (version $0) was detected.$\r$\n$\r$\nContinuing will REPLACE it with this version. Your progress, study decks, notebooks and the grade ledger are preserved." IDOK anatolabUpgradeDone
    Abort
    anatolabUpgradeDone:
  ${EndIf}
!macroend
