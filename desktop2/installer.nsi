Unicode true
Name "P图不求人"
OutFile "../Pitu-2.0.16-Setup-x64.exe"
Icon "icons\icon.ico"
InstallDir "$LOCALAPPDATA\Programs\Pitu2"
RequestExecutionLevel user
VIProductVersion 2.0.16.0
VIAddVersionKey ProductName "P图不求人"
VIAddVersionKey FileDescription "P图不求人"
VIAddVersionKey FileVersion "2.0.16"
VIAddVersionKey LegalCopyright "P图不求人"
Page directory
Page instfiles
Section
SetOutPath "$INSTDIR\bin"
File "..\dist\bin\Pitu.exe"
SetOutPath "$INSTDIR\Resources"
File "..\dist\Resources\*"
CreateShortcut "$SMPROGRAMS\P图不求人.lnk" "$INSTDIR\bin\Pitu.exe"
CreateShortcut "$DESKTOP\P图不求人.lnk" "$INSTDIR\bin\Pitu.exe"
WriteUninstaller "$INSTDIR\Uninstall.exe"
WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Pitu2" "DisplayName" "P图不求人"
WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Pitu2" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
Delete "$DESKTOP\P图不求人.lnk"
Delete "$SMPROGRAMS\P图不求人.lnk"
Delete "$INSTDIR\bin\Pitu.exe"
Delete "$INSTDIR\Resources\editor.html"
Delete "$INSTDIR\Resources\training.json"
Delete "$INSTDIR\Resources\ag-psd-LICENSE.txt"
Delete "$INSTDIR\Uninstall.exe"
RMDir "$INSTDIR\bin"
RMDir "$INSTDIR\Resources"
RMDir "$INSTDIR"
DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Pitu2"
SectionEnd
