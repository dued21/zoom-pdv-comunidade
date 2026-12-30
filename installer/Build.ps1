param(
    [Parameter(Mandatory)][string]$Compiler,
    [string]$Output = (Join-Path $PSScriptRoot '..\dist')
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$compilerPath = (Resolve-Path -LiteralPath $Compiler).Path
$outputPath = [IO.Directory]::CreateDirectory([IO.Path]::GetFullPath($Output)).FullName
$stage = (New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('zoom-comunidade-' + [guid]::NewGuid().ToString('N')))).FullName
$src = Join-Path $root 'zoom-pdv'
$app = (New-Item -ItemType Directory -Path (Join-Path $stage 'zoom-pdv')).FullName
$runtime = (New-Item -ItemType Directory -Path (Join-Path $stage 'runtime')).FullName
$node = (Get-Command node.exe -ErrorAction Stop).Source
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$files = @('app.css','app.js','banco.js','offline-pdv.js','drive-backup.js','peliculas.js','peliculas-ui.js','peliculas-importar.js','peliculas-exportar.js','peliculas-db.js','diagnostico.js','icone.ico','icone.svg','index.html','idioma-en.js','idioma.js',
  'iphone-modelos.json','iphone.js','manifest.webmanifest','microscopio-ao-vivo.html',
  'microscopio-ao-vivo.js','microscopio.js','protecao.js','reparos-busca.js','reparos-dados.json',
  'reparos-iphone.js','reparos-iphone.json','reparos.js','restauro.js','estado-atualizador.js','server.js','operacoes-loja.js','portal-os.js',
  'custo-estoque.js','gestao-estoque.js','gestao-ui.js','pix-integrado.js','mp-cofre.js','permissoes-loja.js','carrinhos-loja.js','balcao-ui.js',
  'series-loja.js','crediario-loja.js','fiscal-loja.js','segredos-os.js','resultado-loja.js','teste.html','whatsapp-ia.js')

& $node -e "if(process.arch!=='x64'||typeof require('node:sqlite').DatabaseSync!=='function')process.exit(1);console.log(process.version)"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
foreach ($file in $files) { Copy-Item -LiteralPath (Join-Path $src $file) -Destination $app }
Copy-Item -LiteralPath $node -Destination (Join-Path $runtime 'node.exe')
Copy-Item -LiteralPath (Join-Path $root 'licenses\Node.txt') -Destination (Join-Path $runtime 'LICENSE.txt')
Copy-Item -LiteralPath (Join-Path $root 'LICENSE') -Destination $stage
Copy-Item -LiteralPath (Join-Path $root 'licenses\DeviceKit.txt') -Destination $stage
Copy-Item -LiteralPath (Join-Path $root 'README.md') -Destination $stage

$exe = Join-Path $stage 'Zoom PDV Comunidade.exe'
$icon = Join-Path $app 'icone.ico'
& $csc /nologo /target:winexe /platform:x64 /codepage:65001 /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "/win32icon:$icon" "/out:$exe" (Join-Path $PSScriptRoot 'Launcher.cs')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Output 'Compilador C# exit 0'
$script = Join-Path $stage 'empacotar.iss'
[IO.File]::WriteAllText($script, [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'ZoomPDV.iss')), [Text.UTF8Encoding]::new($true))
& $compilerPath /Qp "/DStage=$stage" "/DOutputPath=$outputPath" $script
$resultado = $LASTEXITCODE
Write-Output "Inno Setup exit $resultado"
Write-Output "Pasta de compilação $stage"
exit $resultado
