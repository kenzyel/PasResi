$ErrorActionPreference='Stop'
$root=$PSScriptRoot
Set-Location -LiteralPath $root
$sdk="$env:LOCALAPPDATA\Android\Sdk"
$bt=Join-Path $sdk 'build-tools\35.0.0'
$jar=Join-Path $sdk 'platforms\android-34\android.jar'
$java=Join-Path $env:JAVA_HOME 'bin\javac.exe'
$keytool=Join-Path $env:JAVA_HOME 'bin\keytool.exe'
$out=Join-Path $root 'out'
$classes=Join-Path $out 'classes'
New-Item -ItemType Directory -Force -Path $classes | Out-Null
function Checked { if($LASTEXITCODE -ne 0){ throw "Build failed ($LASTEXITCODE)" } }
& $java -encoding UTF-8 -source 8 -target 8 -classpath $jar -d $classes "$root\src\id\pasresi\lite\MainActivity.java"; Checked
$classfiles=@(Get-ChildItem -LiteralPath $classes -Recurse -Filter '*.class' | ForEach-Object FullName)
& "$bt\d8.bat" --min-api 23 --lib $jar --output $out $classfiles; Checked
& "$bt\aapt.exe" package -f -M "$root\AndroidManifest.xml" -S "$root\res" -I $jar -F "$out\base.apk"; Checked
Push-Location -LiteralPath $out
& "$bt\aapt.exe" add base.apk classes.dex; Checked
& "$bt\zipalign.exe" -f 4 base.apk aligned.apk; Checked
Pop-Location
$sign=Join-Path $root 'signing'
New-Item -ItemType Directory -Force -Path $sign | Out-Null
$keystore=Join-Path $sign 'pasresi-test.p12'
$pw=Join-Path $sign 'password.txt'
if(!(Test-Path -LiteralPath $keystore)){
 $secret=[Guid]::NewGuid().ToString('N')+[Guid]::NewGuid().ToString('N')
 [IO.File]::WriteAllText($pw,$secret)
 & $keytool -genkeypair -keystore $keystore -storetype PKCS12 -storepass $secret -keypass $secret -alias pasresi -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=PasResi Android, O=PasResi'; Checked
}
& "$bt\apksigner.bat" sign --ks $keystore --ks-key-alias pasresi --ks-pass "file:$pw" --out "$out\PasResi.apk" "$out\aligned.apk"; Checked
& "$bt\apksigner.bat" verify --verbose "$out\PasResi.apk"; Checked
& "$bt\aapt.exe" dump badging "$out\PasResi.apk" | Select-String "package:|application-label:|sdkVersion:|targetSdkVersion:|launchable-activity:"
Get-Item "$out\PasResi.apk" | Select-Object FullName,Length


