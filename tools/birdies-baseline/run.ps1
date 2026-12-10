# Stage 0 baseline: compiles the UNCHANGED Birdies engine with Exporter.cs and writes the
# fixtures to tools/birdies-baseline/data. Uses Unity's own compiler and .NET runtime, so it
# runs without opening Unity. Nothing in the Birdies project is changed.
param(
    [string]$BirdiesRoot = 'C:\dev\birdies-unity',
    [string]$UnityEditorRoot = 'C:\Program Files\Unity\Hub\Editor\6000.6.7f1\Editor',
    [int]$Seeds = 12
)
$ErrorActionPreference = 'Stop'
$outDir = Join-Path $PSScriptRoot 'data'
$scratch = Join-Path $env:TEMP ('sas-birdies-baseline-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch | Out-Null
$mono = Join-Path $UnityEditorRoot 'Data\MonoBleedingEdge\bin\mono.exe'
$csc = Join-Path $UnityEditorRoot 'Data\MonoBleedingEdge\lib\mono\4.5\csc.exe'
$exe = Join-Path $scratch 'BirdiesBaseline.exe'
$sources = @(Get-ChildItem -LiteralPath (Join-Path $BirdiesRoot 'Assets\Scripts\Engine') -Filter '*.cs' -Recurse -File | ForEach-Object FullName)
$sources += (Join-Path $PSScriptRoot 'Exporter.cs')
& $mono $csc -nologo -langversion:8.0 -target:exe -r:System.IO.Compression.dll -r:System.IO.Compression.FileSystem.dll "-out:$exe" @sources
if ($LASTEXITCODE -ne 0) { throw 'Compile failed.' }
[IO.File]::WriteAllText((Join-Path $scratch 'BirdiesBaseline.runtimeconfig.json'), '{"runtimeOptions":{"tfm":"net8.0","framework":{"name":"Microsoft.NETCore.App","version":"8.0.0"}}}')
& (Join-Path $UnityEditorRoot 'Data\DotNetSdk\dotnet.exe') $exe $outDir $BirdiesRoot $Seeds
if ($LASTEXITCODE -ne 0) { throw 'Export failed.' }
