Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"

Name "Cut36"
OutFile "dist/Cut36-Windows-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\Cut36"
InstallDirRegKey HKCU "Software\Cut36\Install" "Path"
RequestExecutionLevel user
SetCompressor zlib
Icon "Cut36.ico"
UninstallIcon "Cut36.ico"
BrandingText "Cut36 Film Studio"
VIProductVersion "0.3.0.0"
VIAddVersionKey "ProductName" "Cut36"
VIAddVersionKey "FileDescription" "Cut36 Film Studio Installer"
VIAddVersionKey "FileVersion" "0.3.0"
VIAddVersionKey "LegalCopyright" "Cut36"

!define MUI_FINISHPAGE_RUN "$INSTDIR\Cut36.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Cut36 requires a 64-bit version of Windows."
    Abort
  ${EndIf}
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "Cut36 requires Windows 10 or newer."
    Abort
  ${EndIf}
FunctionEnd

Section "Studio"
  SetOutPath "$INSTDIR"
  File /r "stage\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Cut36"
  CreateShortcut "$SMPROGRAMS\Cut36\Cut36.lnk" "$INSTDIR\Cut36.exe"
  CreateShortcut "$SMPROGRAMS\Cut36\Cut36 settings.lnk" "$INSTDIR\Cut36.exe" "--settings"
  WriteRegStr HKCU "Software\Cut36\Install" "Path" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Cut36" "DisplayName" "Cut36"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Cut36" "DisplayVersion" "0.3.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Cut36" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\Cut36\Cut36.lnk"
  Delete "$SMPROGRAMS\Cut36\Cut36 settings.lnk"
  RMDir "$SMPROGRAMS\Cut36"
  DeleteRegKey HKCU "Software\Cut36\Install"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Cut36"
  Delete "$INSTDIR\Cut36.exe"
  Delete "$INSTDIR\host.py"
  Delete "$INSTDIR\third-party.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\media"
  RMDir /r "$INSTDIR\studio"
  RMDir "$INSTDIR"
SectionEnd
