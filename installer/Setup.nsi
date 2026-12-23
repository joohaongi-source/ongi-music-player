Unicode True
RequestExecutionLevel admin
ManifestDPIAware true
!include "MUI2.nsh"
!include "x64.nsh"
!include "LogicLib.nsh"
!include "Sections.nsh"
!include "FileFunc.nsh"

!define APP_NAME "ONGI Music Player"
!define APP_VERSION "1.0.0"
!define MAIN_EXE "ongi-music-player.exe"
!define ARP_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ONGI Music Player"

Name "${APP_NAME}"
Caption "${APP_NAME} ${APP_VERSION} 설치"
UninstallCaption "${APP_NAME} 제거"
BrandingText "ONGI  ·  ${APP_VERSION}"
InstallDir "$PROGRAMFILES64\ONGI\ONGI Music Player"
InstallDirRegKey HKLM "${ARP_KEY}" "InstallLocation"
OutFile "..\dist\ONGI-Music-Player-${APP_VERSION}-Setup.exe"
SetCompressor /SOLID lzma

VIProductVersion "${APP_VERSION}.0"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "FileDescription" "ONGI Music Player 설치 프로그램"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "LegalCopyright" "ONGI"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING

!define MUI_WELCOMEPAGE_TITLE "${APP_NAME} 설치"
!define MUI_WELCOMEPAGE_TEXT "${APP_NAME} ${APP_VERSION}을 설치합니다.$\r$\n$\r$\n기본 설치 위치는 C:\Program Files\ONGI\ONGI Music Player이며, 다음 단계에서 원하는 폴더로 변경할 수 있습니다.$\r$\n$\r$\n실행 중인 음악 플레이어가 있다면 먼저 닫고 진행해 주세요."
!insertmacro MUI_PAGE_WELCOME

!define MUI_DIRECTORYPAGE_TEXT_TOP "설치할 폴더를 확인하거나 [찾아보기] 버튼을 눌러 원하는 폴더로 변경하세요."
!insertmacro MUI_PAGE_DIRECTORY

!define MUI_COMPONENTSPAGE_TEXT_TOP "설치할 구성 요소를 선택하세요."
!insertmacro MUI_PAGE_COMPONENTS

!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "설치를 마쳤습니다"
!define MUI_FINISHPAGE_TEXT "${APP_NAME} 설치가 완료되었습니다."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${MAIN_EXE}"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

!insertmacro MUI_LANGUAGE "Korean"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "64비트 Windows가 필요합니다." /SD IDOK
    Abort
  ${EndIf}
  SetShellVarContext all
FunctionEnd

Section "ONGI Music Player · 시작 메뉴" SecApp
  SectionIn RO
  SetShellVarContext all
  SetOutPath "$INSTDIR"

  File "ongi-music-player.exe"

  CreateDirectory "$SMPROGRAMS\ONGI"
  CreateShortCut "$SMPROGRAMS\ONGI\ONGI Music Player.lnk" "$INSTDIR\${MAIN_EXE}" "" "$INSTDIR\${MAIN_EXE}" 0

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  WriteRegStr HKLM "${ARP_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKLM "${ARP_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM "${ARP_KEY}" "Publisher" "ONGI"
  WriteRegStr HKLM "${ARP_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${ARP_KEY}" "DisplayIcon" "$INSTDIR\${MAIN_EXE}"
  WriteRegStr HKLM "${ARP_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKLM "${ARP_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${ARP_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKLM "${ARP_KEY}" "EstimatedSize" "$0"
SectionEnd

Section "바탕 화면 바로가기" SecDesktop
  SetShellVarContext all
  CreateShortCut "$DESKTOP\ONGI Music Player.lnk" "$INSTDIR\${MAIN_EXE}" "" "$INSTDIR\${MAIN_EXE}" 0
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecApp} "ONGI Music Player 본체를 설치하고 시작 메뉴에 등록합니다."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "바탕 화면에 ONGI Music Player 아이콘을 만듭니다."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  SetShellVarContext all
  Delete "$INSTDIR\${MAIN_EXE}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\ONGI\ONGI Music Player.lnk"
  RMDir "$SMPROGRAMS\ONGI"
  Delete "$DESKTOP\ONGI Music Player.lnk"
  DeleteRegKey HKLM "${ARP_KEY}"
SectionEnd
