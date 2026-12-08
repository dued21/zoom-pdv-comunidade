#define ProductName "Zoom PDV Comunidade"
#define ProductVersion "1.1.0"

[Setup]
AppId={{02534751-0C24-49D1-A09F-11E4AA4E2B20}
AppName={#ProductName}
AppVersion={#ProductVersion}
AppPublisher=Projeto Zoom PDV
DefaultDirName={localappdata}\Programs\Zoom PDV Comunidade
DefaultGroupName=Zoom PDV Comunidade
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes
AppMutex=Local\ZoomPDV.Comunidade
UninstallDisplayIcon={app}\Zoom PDV Comunidade.exe
CloseApplications=no
RestartApplications=no
SetupIconFile={#Stage}\zoom-pdv\icone.ico
Compression=zip/6
OutputDir={#OutputPath}
OutputBaseFilename=Zoom-PDV-Comunidade-{#ProductVersion}-Windows-x64
WizardStyle=modern

[Languages]
Name: "ptbr"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "Criar atalho na área de trabalho"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Excludes: "empacotar.iss"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Zoom PDV Comunidade"; Filename: "{app}\Zoom PDV Comunidade.exe"; WorkingDir: "{app}"
Name: "{group}\Microscópio em rede"; Filename: "{app}\Zoom PDV Comunidade.exe"; Parameters: "--lan"; WorkingDir: "{app}"
Name: "{group}\Fechar servidor"; Filename: "{app}\Zoom PDV Comunidade.exe"; Parameters: "--stop"; WorkingDir: "{app}"
Name: "{autodesktop}\Zoom PDV Comunidade"; Filename: "{app}\Zoom PDV Comunidade.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\Zoom PDV Comunidade.exe"; Description: "Abrir o Zoom PDV Comunidade"; Flags: nowait postinstall skipifsilent unchecked
