; 只读 UI 验收夹具：同一套品牌页与文案，不安装文件、不写注册表/快捷方式。
Unicode true
RequestExecutionLevel user
Name "Zotero File Explorer · UI Preview"
Caption "Zotero File Explorer · UI Preview"
OutFile "${PREVIEW_OUTPUT}"
InstallDir "C:\Apps\Zotero File Explorer"
!include "MUI2.nsh"
!include "LogicLib.nsh"
!define VERSION "${PREVIEW_VERSION}"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "${BRAND_DIR}\header.bmp"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${BRAND_DIR}\sidebar.bmp"
!define MUI_ICON "${BRAND_DIR}\..\icons\app.ico"
!include "${BRAND_DIR}\wizard.nsh"
!insertmacro customWelcomePage
!undef MUI_PAGE_CUSTOMFUNCTION_SHOW
Page custom PreviewMode
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro customPageAfterChangeDir
!insertmacro MUI_PAGE_INSTFILES
!insertmacro customFinishPage
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"
!insertmacro customHeader

Function .onInit
  StrCpy $LANGUAGE ${PREVIEW_LANGUAGE}
FunctionEnd

Function PreviewMode
  nsDialogs::Create 1018
  Pop $0
  Call ZfeModeShow
  ${If} $LANGUAGE == 2052
    ${NSD_CreateLabel} 0u 0u 300u 20u "请选择为当前用户还是所有用户安装该软件"
    Pop $0
    ${NSD_CreateRadioButton} 10u 30u 280u 20u "为所有用户安装"
    Pop $0
    ${NSD_CreateRadioButton} 10u 50u 280u 20u "仅为我安装"
  ${Else}
    ${NSD_CreateLabel} 0u 0u 300u 20u "Choose who can use the app on this computer."
    Pop $0
    ${NSD_CreateRadioButton} 10u 30u 280u 20u "Anyone who uses this computer"
    Pop $0
    ${NSD_CreateRadioButton} 10u 50u 280u 20u "Only for me"
  ${EndIf}
  Pop $0
  ${NSD_Check} $0
  nsDialogs::Show
FunctionEnd

Section
  DetailPrint "UI preview only - no installation performed."
  Sleep 1200
SectionEnd
