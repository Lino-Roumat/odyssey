; The Windows installer. scripts/installer.mjs fills in VERSION, FILES, OUT, ICON and SIZE. QUICK makes a larger file in less time, for tests.
;
;   (nothing)               installs, and opens Odyssey
;   /S                      the same without a window, and Odyssey stays closed
;   --updated               comes from the update button: waits until the running Odyssey is closed
;   --updated --force-run   the same, and opens Odyssey again
Unicode true
!include LogicLib.nsh
!include FileFunc.nsh
!include Win\COM.nsh
!include Win\Propkey.nsh

; Odyssey 0.2 and before used these names too. That is how Windows, pinned icons and old update buttons find this program again.
!define ID "odyssey.browser"
!define GUID "5aa052ba-f6e2-5f56-9f28-dbcb9d600b59"
!define LISTED "Software\Microsoft\Windows\CurrentVersion\Uninstall\${GUID}"
!define TASKBAR "Software\Mozilla\Firefox\TaskBarIDs" ; where the engine looks for the name of its icon in the taskbar

Name "Odyssey"
OutFile "${OUT}"
Icon "${ICON}"
UninstallIcon "${ICON}"
BrandingText " "
RequestExecutionLevel user
!ifdef QUICK
  SetCompressor zlib
!else
  SetCompressor /SOLID lzma
!endif
ShowInstDetails nevershow
ShowUninstDetails nevershow
AutoCloseWindow true
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
Caption "Odyssey"
SubCaption 3 " "
UninstallText "Odyssey will be removed. Your bookmarks, history and settings stay on this computer." " "
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "Odyssey"
VIAddVersionKey ProductVersion "${VERSION}"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey FileDescription "Odyssey"
VIAddVersionKey CompanyName "Odyssey"
VIAddVersionKey LegalCopyright "Made from Mozilla's open source code"

Var Updated
Var OpenIt
Var Try

!macro Closed UN
; Moves the installed program out of the way only after it closes by itself. Never kills it.
Function ${UN}MoveAway
  ; An interrupted attempt may have left only the previous version in .old.
  ${IfNot} ${FileExists} "$INSTDIR\*.*"
    ${If} ${FileExists} "$INSTDIR.old\*.*"
      ClearErrors
      Rename "$INSTDIR.old" "$INSTDIR"
      ${If} ${Errors}
        MessageBox MB_OK|MB_ICONEXCLAMATION "Odyssey could not recover the previous version. Try again." /SD IDOK
        SetErrorLevel 2
        Quit
      ${EndIf}
    ${EndIf}
  ${EndIf}
  ; With a current program, an old backup is stale and can be removed safely.
  ${If} ${FileExists} "$INSTDIR.old"
    ClearErrors
    RMDir /r "$INSTDIR.old"
    ${If} ${Errors}
      MessageBox MB_OK|MB_ICONEXCLAMATION "Odyssey could not clean the old update files. Try again." /SD IDOK
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
  StrCpy $Try 0
  ${DoWhile} ${FileExists} "$INSTDIR\*.*"
    ClearErrors
    Rename "$INSTDIR" "$INSTDIR.old"
    ${IfNot} ${Errors}
      ${ExitDo}
    ${EndIf}
    ; Wait thirty seconds for the application's saved-session shutdown.
    ${If} $Try >= 60
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Odyssey is still open. Close it, then try again." /SD IDCANCEL IDRETRY +3
      SetErrorLevel 2
      Quit
    ${EndIf}
    Sleep 500
    IntOp $Try $Try + 1
  ${Loop}
FunctionEnd
!macroend
!insertmacro Closed ""
!insertmacro Closed "un."

; A shortcut with the program's own id, so that the pinned icon and the open window are one icon in the taskbar.
!macro Shortcut FILE
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
  ${If} $0 P<> 0
    ${IShellLink::SetPath} $0 '("$INSTDIR\Odyssey.exe").r1'
    ${IShellLink::SetWorkingDirectory} $0 '("$INSTDIR").r1'
    ${IShellLink::SetDescription} $0 '("Odyssey").r1'
    ${IUnknown::QueryInterface} $0 '("${IID_IPropertyStore}",.r1)'
    ${If} $1 P<> 0
      System::Call '*${SYSSTRUCT_PROPERTYKEY}(${PKEY_AppUserModel_ID})p.r2'
      System::Call '*(&t64 "${ID}")p.r4'
      System::Call '*${SYSSTRUCT_PROPVARIANT}(${VT_LPWSTR},,p r4)p.r3'
      ${IPropertyStore::SetValue} $1 '($2,$3)'
      System::Free $2
      System::Free $3
      System::Free $4
      ${IPropertyStore::Commit} $1 ""
      ${IUnknown::Release} $1 ""
    ${EndIf}
    ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
    ${If} $1 P<> 0
      ${IPersistFile::Save} $1 '("${FILE}",1)'
      ${IUnknown::Release} $1 ""
    ${EndIf}
    ${IUnknown::Release} $0 ""
  ${EndIf}
!macroend

Function .onInit
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\odyssey" ; always here, because this folder is replaced as a whole
  ${GetParameters} $R0
  StrCpy $Updated 0
  ClearErrors
  ${GetOptions} $R0 "--updated" $R1
  ${IfNot} ${Errors}
    StrCpy $Updated 1
  ${EndIf}
  StrCpy $OpenIt 0
  ClearErrors
  ${GetOptions} $R0 "--force-run" $R1
  ${IfNot} ${Errors}
    StrCpy $OpenIt 1
  ${EndIf}
  ${IfNot} ${Silent}
  ${AndIf} $Updated == 0
    StrCpy $OpenIt 1
  ${EndIf}
FunctionEnd

Section
  ; Recover an interrupted update before staging anything new.
  ${IfNot} ${FileExists} "$INSTDIR\*.*"
    ${If} ${FileExists} "$INSTDIR.old\*.*"
      ClearErrors
      Rename "$INSTDIR.old" "$INSTDIR"
      ${If} ${Errors}
        MessageBox MB_OK|MB_ICONEXCLAMATION "Odyssey could not recover the previous version. Try again." /SD IDOK
        SetErrorLevel 2
        Quit
      ${EndIf}
    ${EndIf}
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\*.*"
    ClearErrors
    RMDir /r "$INSTDIR.old"
    ${If} ${Errors}
      MessageBox MB_OK|MB_ICONEXCLAMATION "Odyssey could not clean the old update files. Try again." /SD IDOK
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}

  ; Unpack beside the current program. A failure here leaves that program untouched.
  DetailPrint "Preparing the new version"
  ClearErrors
  RMDir /r "$INSTDIR.new"
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONEXCLAMATION "Odyssey could not clean the temporary files. Try again." /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
  SetOutPath "$INSTDIR.new"
  ClearErrors
  File /r "${FILES}/*.*"
  WriteUninstaller "$INSTDIR.new\Uninstall Odyssey.exe"
  ${If} ${Errors}
    RMDir /r "$INSTDIR.new"
    MessageBox MB_OK|MB_ICONEXCLAMATION "Odyssey could not be installed. Make sure there is 1 GB of free space, then try again." /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
  SetOutPath "$TEMP"

  Call MoveAway
  ClearErrors
  Rename "$INSTDIR.new" "$INSTDIR"
  ${If} ${Errors}
    ClearErrors
    Rename "$INSTDIR.old" "$INSTDIR"
    ${If} ${Errors}
      MessageBox MB_OK|MB_ICONEXCLAMATION "Odyssey could not restore the previous version. Try again." /SD IDOK
    ${Else}
      RMDir /r "$INSTDIR.new"
      MessageBox MB_OK|MB_ICONEXCLAMATION "Odyssey could not be installed. The version you had is still there. Try again." /SD IDOK
    ${EndIf}
    SetErrorLevel 2
    Quit
  ${EndIf}

  ClearErrors
  WriteRegStr HKCU "${TASKBAR}" "$INSTDIR" "${ID}"
  IfErrors rollback
  !insertmacro Shortcut "$SMPROGRAMS\Odyssey.lnk"
  ClearErrors
  ReadRegStr $R2 HKCU "${LISTED}" "DisplayVersion"
  ${If} $R2 == "" ; an update does not bring back an icon that was removed from the desktop
  ${OrIf} ${FileExists} "$DESKTOP\Odyssey.lnk"
    !insertmacro Shortcut "$DESKTOP\Odyssey.lnk"
  ${EndIf}

  ClearErrors
  WriteRegStr HKCU "Software\${GUID}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${LISTED}" "DisplayName" "Odyssey"
  WriteRegStr HKCU "${LISTED}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${LISTED}" "DisplayIcon" "$INSTDIR\Odyssey.exe,0"
  WriteRegStr HKCU "${LISTED}" "Publisher" "Odyssey"
  WriteRegStr HKCU "${LISTED}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${LISTED}" "UninstallString" '"$INSTDIR\Uninstall Odyssey.exe"'
  WriteRegStr HKCU "${LISTED}" "QuietUninstallString" '"$INSTDIR\Uninstall Odyssey.exe" /S'
  WriteRegDWORD HKCU "${LISTED}" "EstimatedSize" ${SIZE}
  WriteRegDWORD HKCU "${LISTED}" "NoModify" 1
  WriteRegDWORD HKCU "${LISTED}" "NoRepair" 1
  IfErrors rollback

  ; Windows keeps copies of icons. This tells it to look again, so that an update also shows a new icon.
  ClearErrors
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ClearErrors
  RMDir /r "$INSTDIR.old"
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONINFORMATION "The new version is installed, but the old backup could not be removed."
  ${EndIf}
  Goto installed

rollback:
  ; Put the new files aside and restore the previous version before quitting.
  ClearErrors
  Rename "$INSTDIR" "$INSTDIR.new"
  ${IfNot} ${Errors}
    ClearErrors
    Rename "$INSTDIR.old" "$INSTDIR"
    ${IfNot} ${Errors}
      RMDir /r "$INSTDIR.new"
      MessageBox MB_OK|MB_ICONEXCLAMATION "Odyssey could not be installed. The version you had is still there. Try again." /SD IDOK
    ${Else}
      MessageBox MB_OK|MB_ICONEXCLAMATION "Odyssey could not restore the previous version. Try again." /SD IDOK
    ${EndIf}
  ${Else}
    MessageBox MB_OK|MB_ICONEXCLAMATION "Odyssey could not restore the previous version. Try again." /SD IDOK
  ${EndIf}
  SetErrorLevel 2
  Quit

installed:
  ${If} $OpenIt == 1
    Exec '"$INSTDIR\Odyssey.exe"'
  ${EndIf}
SectionEnd

Function un.onInit
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\odyssey"
  StrCpy $Updated 0
FunctionEnd

Section Uninstall
  Call un.MoveAway
  RMDir /r "$INSTDIR.old"
  Delete "$SMPROGRAMS\Odyssey.lnk"
  Delete "$DESKTOP\Odyssey.lnk"
  DeleteRegKey HKCU "${LISTED}"
  DeleteRegKey HKCU "Software\${GUID}"
  DeleteRegValue HKCU "${TASKBAR}" "$INSTDIR"
SectionEnd
