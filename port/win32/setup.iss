; SPDX-License-Identifier: AGPL-3.0-or-later
; Thin installer for uxptools on Windows → {autopf}\uxptools
; Large bins live in adjacent packages/ (external). Prefer building setup.msi via WiX
; (setup.wxs); this Inno script produces setup.exe with the same post-install layout.
;
; Build:
;   make -C port/win32 packages setup
; Distribute:
;   setup.exe|setup.msi  +  packages/  +  helpers (*.ps1)  (+ optional uxp-web/ unpacked dir)

#ifndef MyAppName
  #define MyAppName "uxptools"
#endif
#ifndef MyAppVersion
  #define MyAppVersion "1.1.4"
#endif

[Setup]
AppId={{B7E2C1A0-9F4D-4E8A-9C31-0A1B2C3D4E5F}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher=uxptools
DefaultDirName={autopf}\uxptools
DefaultGroupName=uxptools
OutputDir=out
OutputBaseFilename=setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=dialog
UninstallDisplayIcon={app}\runtime\win32\bin\sslocal.exe

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "machinepath"; Description: "Append runtime\win32\bin to Machine PATH (low priority)"; Flags: checkedonce

[Files]
; Thin scripts + shared win32 helpers packed into the installer; PE payload stays external.
Source: "packages\install-payload.ps1"; DestDir: "{app}\install-scripts"; Flags: ignoreversion
Source: "packages\path-append.ps1"; DestDir: "{app}\install-scripts"; Flags: ignoreversion
Source: "supervisor.ps1"; DestDir: "{app}\win32"; Flags: ignoreversion
Source: "install-service.ps1"; DestDir: "{app}\win32"; Flags: ignoreversion
Source: "remove-service.ps1"; DestDir: "{app}\win32"; Flags: ignoreversion
Source: "up.ps1"; DestDir: "{app}\win32"; Flags: ignoreversion
Source: "down.ps1"; DestDir: "{app}\win32"; Flags: ignoreversion
Source: "status.ps1"; DestDir: "{app}\win32"; Flags: ignoreversion

[Icons]
; Prefer post-install shortcut from install-payload (after unpacked uxp-web/ is copied).
; Keep these as fallbacks when the tree is already present (repair / reinstall).
Name: "{group}\uxp-web"; Filename: "{app}\uxp-web\uxp-web.exe"; WorkingDir: "{app}\uxp-web"; Flags: createonlyiffileexists
Name: "{group}\uxp-web (legacy)"; Filename: "{app}\uxp-web.exe"; Flags: createonlyiffileexists
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"

[Run]
Filename: "powershell.exe"; \
  Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\install-scripts\install-payload.ps1"" -InstallRoot ""{app}"" -PathScope Machine -PackageRoot ""{src}\packages"" -HelpersRoot ""{app}\win32"""; \
  StatusMsg: "Installing runtime, System32\make.exe, shared win32 helpers…"; \
  Flags: runhidden waituntilterminated
Filename: "powershell.exe"; \
  Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\install-scripts\path-append.ps1"" -Paths @(""{app}\runtime\win32\bin"") -Scope Machine"; \
  StatusMsg: "Updating Machine PATH…"; \
  Tasks: machinepath; Flags: runhidden waituntilterminated

[Code]
function InitializeSetup(): Boolean;
var
  Pkg: String;
begin
  Pkg := ExpandConstant('{src}\packages\sslocal.exe');
  if not FileExists(Pkg) then
    Pkg := ExpandConstant('{src}\packages\ss-local.exe');
  if not FileExists(Pkg) then
  begin
    MsgBox('Missing external packages next to setup:'#13#10 +
      ExpandConstant('{src}\packages\sslocal.exe') + #13#10#13#10 +
      'Distribute setup.exe/msi together with the packages\ folder.',
      mbError, MB_OK);
    Result := False;
  end
  else
    Result := True;
end;
