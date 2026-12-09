; 仅定制 NSIS 视图、高分屏 DPI 感知与文案，沿用 electron-builder 的安装、升级与卸载逻辑。
ManifestDPIAware true
!include "LogicLib.nsh"
!define ZFE_STM_GETIMAGE 0x0173
!define ZFE_STM_SETIMAGE 0x0172
!define ZFE_IMAGE_BITMAP 0
!define MUI_BGCOLOR "FFFFFF"
!define MUI_TEXTCOLOR "1D2432"
!ifndef BUILD_UNINSTALLER
  Var /GLOBAL ZfeHeaderResampled
  !define MUI_UI "${__FILEDIR__}\..\..\out\installer-ui\modern.exe"
  !define MUI_UI_HEADERIMAGE_RIGHT "${__FILEDIR__}\..\..\out\installer-ui\modern_headerbmpr.exe"
  !define MUI_HEADERIMAGE_BITMAP_STRETCH AspectFitHeight
  !define MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH AspectFitHeight
!endif

; 使用 GDI HALFTONE 将 3× 源位图抗锯齿重采样至当前 DPI 控件的 1:1 物理像素尺寸，消除锯齿与发虚。
!macro ZfeResampleImage HWND
  System::Store "S"
  StrCpy $0 ${HWND}
  System::Call 'user32::GetClientRect(p r0, @r1)'
  System::Call '*$1(i, i, i.r2, i.r3)'
  ${If} $2 > 0
  ${AndIf} $3 > 0
    SendMessage $0 ${ZFE_STM_GETIMAGE} ${ZFE_IMAGE_BITMAP} 0 $4
    ${If} $4 != 0
      System::Call '*(i 0, i 0, i 0, i 0, i 0, i 0) p.r5'
      System::Call 'gdi32::GetObject(p r4, i 24, p r5) i.r6'
      ${If} $6 >= 12
        System::Call '*$5(i, i.r6, i.r7)'
        ${If} $6 > 0
        ${AndIf} $7 > 0
          ${If} $6 != $2
          ${OrIf} $7 != $3
            System::Call 'user32::GetDC(p r0) p.r8'
            System::Call 'gdi32::CreateCompatibleDC(p r8) p.r9'
            System::Call 'gdi32::CreateCompatibleDC(p r8) p.R0'
            System::Call 'gdi32::CreateCompatibleBitmap(p r8, i r2, i r3) p.R1'
            System::Call 'gdi32::SelectObject(p r9, p r4) p.R2'
            System::Call 'gdi32::SelectObject(p R0, p R1) p.R3'
            System::Call 'gdi32::SetStretchBltMode(p R0, i 4)'
            System::Call 'gdi32::SetBrushOrgEx(p R0, i 0, i 0, p 0)'
            System::Call 'gdi32::StretchBlt(p R0, i 0, i 0, i r2, i r3, p r9, i 0, i 0, i r6, i r7, i 0x00CC0020)'
            System::Call 'gdi32::SelectObject(p r9, p R2)'
            System::Call 'gdi32::SelectObject(p R0, p R3)'
            System::Call 'gdi32::DeleteDC(p r9)'
            System::Call 'gdi32::DeleteDC(p R0)'
            System::Call 'user32::ReleaseDC(p r0, p r8)'
            SendMessage $0 ${ZFE_STM_SETIMAGE} ${ZFE_IMAGE_BITMAP} $R1 $R4
            ${If} $R4 != 0
            ${AndIf} $R4 != $R1
              System::Call 'gdi32::DeleteObject(p R4)'
            ${EndIf}
          ${EndIf}
        ${EndIf}
      ${EndIf}
      System::Free $5
    ${EndIf}
  ${EndIf}
  System::Store "L"
!macroend

; 图片按原始宽高比显示后，以 HALFTONE 重采样至 1:1 物理像素，正文从图片右侧开始使用加宽后的可用空间。
!macro ZfeBrandLayout PAGE
  !insertmacro ZfeResampleImage $mui.${PAGE}.Image
  System::Store "S"
  System::Call 'user32::GetClientRect(p $mui.${PAGE}, @r0)'
  System::Call '*$0(i, i, i.r1, i.r2)'
  System::Call 'user32::GetClientRect(p $mui.${PAGE}.Image, @r0)'
  System::Call '*$0(i, i, i.r3, i)'
  ; 保留与字体/DPI 一致的 11u 图文间距和右边距。
  System::Call '*(i 0, i 0, i 11, i 0) p.r0'
  System::Call 'user32::MapDialogRect(p $mui.${PAGE}, p r0)'
  System::Call '*$0(i, i, i.r4, i)'
  System::Free $0
  IntOp $3 $3 + $4
  IntOp $1 $1 - $3
  IntOp $1 $1 - $4
  !insertmacro ZfeBrandText ${PAGE} Title
  !insertmacro ZfeBrandText ${PAGE} Text
  System::Store "L"
!macroend

!macro ZfeBrandText PAGE CONTROL
  System::Call 'user32::GetWindowRect(p $mui.${PAGE}.${CONTROL}, @r0)'
  System::Call 'user32::MapWindowPoints(p 0, p $mui.${PAGE}, p r0, i 2)'
  System::Call '*$0(i, i.r6, i, i.r7)'
  IntOp $7 $7 - $6
  System::Call 'user32::SetWindowPos(p $mui.${PAGE}.${CONTROL}, p 0, i r3, i r6, i r1, i r7, i 0x14)'
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "$(ZfeWelcomeTitle)"
  !define MUI_WELCOMEPAGE_TITLE_3LINES
  !define MUI_WELCOMEPAGE_TEXT "$(ZfeWelcomeBody)"
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW ZfeWelcomeShow
  !insertmacro MUI_PAGE_WELCOME
  !define MUI_DIRECTORYPAGE_TEXT_TOP "$(ZfeDirectoryBody)"
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW ZfeModeShow
!macroend

!macro customPageAfterChangeDir
  !define MUI_PAGE_HEADER_TEXT "$(ZfeInstallingTitle)"
  !define MUI_PAGE_HEADER_SUBTEXT "$(ZfeInstallingSubtitle)"
!macroend

!macro customFinishPage
  !define MUI_FINISHPAGE_TITLE "$(ZfeFinishTitle)"
  !define MUI_FINISHPAGE_TITLE_3LINES
  !define MUI_FINISHPAGE_TEXT "$(ZfeFinishBody)"
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW ZfeFinishShow
  !insertmacro MUI_PAGE_FINISH
!macroend

!macro customHeader
  SetFont /LANG=2052 "Microsoft YaHei UI" 9
  SetFont /LANG=1033 "Segoe UI" 9
  BrandingText "Zotero File Explorer ${VERSION}"

  LangString ZfeWelcomeTitle 2052 "欢迎使用$\r$\nZotero File Explorer"
  LangString ZfeWelcomeTitle 1033 "Welcome to$\r$\nZotero File Explorer"
  LangString ZfeWelcomeBody 2052 "快速找到原件，连接阅读与笔记。$\r$\n$\r$\n完整运行环境已包含，可离线安装。$\r$\n$\r$\n接下来选择安装用户和安装位置。应用不会移动、删除或改写 Zotero 原始附件。$\r$\n$\r$\n版本 ${VERSION}  ·  Windows x64$\r$\n开源软件 · MIT 许可"
  LangString ZfeWelcomeBody 1033 "Find original papers. Keep reading notes.$\r$\n$\r$\nEverything is included for offline installation.$\r$\n$\r$\nChoose who can use the app and where to install it. Your Zotero attachments stay where they are.$\r$\n$\r$\nVersion ${VERSION}  ·  Windows x64$\r$\nOpen source · MIT license"
  LangString ZfeModeTitle 2052 "选择安装范围"
  LangString ZfeModeTitle 1033 "Choose who can use the app"
  LangString ZfeModeSubtitle 2052 "个人使用建议选择「仅为我安装」。"
  LangString ZfeModeSubtitle 1033 "For personal use, choose the current user."
  LangString ZfeDirectoryBody 2052 "选择应用的安装位置。完整运行环境将一并安装，无需额外下载。$\r$\n$\r$\nZotero 文献和附件保留在原位置；安装目录用于存放本应用。"
  LangString ZfeDirectoryBody 1033 "Choose where to install the app and its bundled runtime. No extra downloads are needed.$\r$\n$\r$\nYour Zotero library and attachments stay in their original locations."
  LangString ZfeInstallingTitle 2052 "正在准备你的文献工作区"
  LangString ZfeInstallingTitle 1033 "Preparing your paper workspace"
  LangString ZfeInstallingSubtitle 2052 "正在安装应用与离线运行环境，请稍候。"
  LangString ZfeInstallingSubtitle 1033 "Installing the app and offline runtime. Please wait."
  LangString ZfeFinishTitle 2052 "安装完成$\r$\n开始整理你的文献"
  LangString ZfeFinishTitle 1033 "You're ready.$\r$\nYour papers, within reach."
  LangString ZfeFinishBody 2052 "Zotero File Explorer ${VERSION} 已安装。$\r$\n$\r$\n从桌面或开始菜单打开应用。$\r$\n启动 Zotero，允许本机应用通信，然后点击「立即同步」。$\r$\n$\r$\nCtrl+Alt+Z 可唤出快捷搜索。$\r$\n关闭主窗口后，应用默认保留在托盘。"
  LangString ZfeFinishBody 1033 "Zotero File Explorer ${VERSION} is installed.$\r$\n$\r$\nOpen the app from the desktop or Start menu.$\r$\nStart Zotero, allow local communication, then select Sync now.$\r$\n$\r$\nCtrl+Alt+Z opens quick search.$\r$\nClosing the main window keeps the app in the tray by default."

  !ifndef BUILD_UNINSTALLER
    Function ZfeWelcomeShow
      !insertmacro ZfeBrandLayout WelcomePage
    FunctionEnd
    Function ZfeFinishShow
      !insertmacro ZfeBrandLayout FinishPage
    FunctionEnd
    Function ZfeModeShow
      !insertmacro MUI_HEADER_TEXT "$(ZfeModeTitle)" "$(ZfeModeSubtitle)"
      ${If} $ZfeHeaderResampled != "1"
        StrCpy $ZfeHeaderResampled "1"
        GetDlgItem $0 $HWNDPARENT 1046
        ${If} $0 != 0
          !insertmacro ZfeResampleImage $0
        ${EndIf}
      ${EndIf}
    FunctionEnd
  !endif
!macroend
