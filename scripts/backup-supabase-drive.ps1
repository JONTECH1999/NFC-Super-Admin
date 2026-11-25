$ErrorActionPreference = 'Stop'

$projectRef = 'jajlgsryidtraxjyfaer'
$driveRoot = 'G:\My Drive\NFC-Supabase-Backups'
$stateRoot = Join-Path $env:LOCALAPPDATA 'NFC-Supabase-Backups'
$supabaseCliPackage = 'supabase@3.1.0'
$storageUrl = "https://$projectRef.supabase.co/storage/v1/object/public/images/"
$utcNow = [DateTime]::UtcNow
$day = Get-Date -Format 'yyyyMMdd'
$snapshotRoot = Join-Path $driveRoot 'sites'
$accountRoot = Join-Path $driveRoot 'accounts'
$imageRoot = Join-Path $driveRoot 'images'
$indexPath = Join-Path $stateRoot 'plain-retention-index.json'
$driveIndexPath = Join-Path (Join-Path $driveRoot 'state') 'plain-retention-index.json'
$stageRoot = Join-Path $stateRoot 'plain-stage'
$logRoot = Join-Path $stateRoot 'logs'
$logPath = Join-Path $logRoot "plain-backup_$day.log"

function Write-BackupLog {
    param([string]$Message)
    Add-Content -LiteralPath $logPath -Value "[$([DateTime]::UtcNow.ToString('o'))] $Message"
}

function Invoke-SupabaseQuery {
    param([Parameter(Mandatory = $true)][string]$Sql)

    $queryPath = Join-Path $stageRoot 'query.sql'
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($queryPath, $Sql, $utf8)

    $previousErrorPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $output = & npx.cmd --yes $supabaseCliPackage --output-format json db query "--remote=$projectRef" --read-only --file $queryPath 2>&1
        $exitCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previousErrorPreference
    }

    if ($exitCode -ne 0) {
        throw "The read-only Supabase export query failed (exit code $exitCode)."
    }

    $text = $output -join "`n"
    $start = $text.IndexOf('{')
    $end = $text.LastIndexOf('}')
    if ($start -lt 0 -or $end -le $start) {
        throw 'Supabase returned an invalid export response.'
    }

    $envelope = $text.Substring($start, $end - $start + 1) | ConvertFrom-Json -ErrorAction Stop
    if ($envelope.rows.Count -ne 1) {
        throw 'Supabase returned an unexpected export result.'
    }
    return $envelope
}

function Download-Image {
    param(
        [Parameter(Mandatory = $true)][string]$ObjectName,
        [Parameter(Mandatory = $true)][string]$Destination
    )

    $encodedPath = (($ObjectName -split '/') | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/'
    $uri = $storageUrl + $encodedPath
    for ($attempt = 1; $attempt -le 3; $attempt++) {
        try {
            Invoke-WebRequest -UseBasicParsing -Uri $uri -OutFile $Destination -TimeoutSec 120
            return
        }
        catch {
            if ($attempt -eq 3) {
                throw 'Downloading an image from Supabase Storage failed.'
            }
            Start-Sleep -Seconds 2
        }
    }
}

function ConvertTo-SafeFolderName {
    param([Parameter(Mandatory = $true)][string]$Name)

    $invalidCharacters = [Regex]::Escape((-join [IO.Path]::GetInvalidFileNameChars()))
    $safeName = [Regex]::Replace($Name, "[$invalidCharacters\p{Cc}]", '_').Trim().TrimEnd('.')
    if ([string]::IsNullOrWhiteSpace($safeName)) {
        return 'unnamed-account'
    }
    if ($safeName.Length -gt 80) {
        return $safeName.Substring(0, 80).TrimEnd()
    }
    return $safeName
}

function Add-ImageReferences {
    param(
        $Value,
        [AllowEmptyCollection()]
        [Parameter(Mandatory = $true)][System.Collections.Generic.HashSet[string]]$References
    )

    if ($null -eq $Value) {
        return
    }
    if ($Value -is [string]) {
        foreach ($match in [Regex]::Matches($Value, '(?i)storage/v1/object/public/images/([^\s""''<>]+)')) {
            $encodedPath = ($match.Groups[1].Value -split '[?#]')[0]
            $objectPath = ($encodedPath -split '/' | ForEach-Object { [Uri]::UnescapeDataString($_) }) -join '/'
            if (-not [string]::IsNullOrWhiteSpace($objectPath)) {
                [void]$References.Add($objectPath)
            }
        }
        return
    }
    if ($Value -is [System.Collections.IDictionary]) {
        foreach ($item in $Value.Values) {
            Add-ImageReferences -Value $item -References $References
        }
        return
    }
    if ($Value -is [System.Collections.IEnumerable] -and $Value -isnot [string]) {
        foreach ($item in $Value) {
            Add-ImageReferences -Value $item -References $References
        }
        return
    }
    if ($Value -is [PSCustomObject]) {
        foreach ($property in $Value.PSObject.Properties) {
            Add-ImageReferences -Value $property.Value -References $References
        }
    }
}

function Get-RetentionIndex {
    if (Test-Path -LiteralPath $indexPath) {
        return (Get-Content -LiteralPath $indexPath -Raw | ConvertFrom-Json -ErrorAction Stop)
    }
    if (Test-Path -LiteralPath $driveIndexPath) {
        return (Get-Content -LiteralPath $driveIndexPath -Raw | ConvertFrom-Json -ErrorAction Stop)
    }
    return [PSCustomObject]@{}
}

function ConvertTo-IndexMap {
    param($Index)
    $map = @{}
    foreach ($property in $Index.PSObject.Properties) {
        $map[$property.Name] = [string]$property.Value
    }
    return $map
}

function Remove-ExpiredBackups {
    param([Parameter(Mandatory = $true)][hashtable]$Index)

    $cutoffDate = (Get-Date).Date.AddDays(-365)
    $imageManifestRoot = Join-Path $imageRoot 'manifests'
    foreach ($siteFolder in Get-ChildItem -LiteralPath $snapshotRoot -Directory -ErrorAction SilentlyContinue) {
        foreach ($file in Get-ChildItem -LiteralPath $siteFolder.FullName -Filter '*_????????.json' -File -ErrorAction SilentlyContinue) {
            if ($file.BaseName -match '_(\d{8})$') {
                $date = [DateTime]::ParseExact($Matches[1], 'yyyyMMdd', [Globalization.CultureInfo]::InvariantCulture)
                if ($date.Date -lt $cutoffDate) {
                    Remove-Item -LiteralPath $file.FullName -Force
                }
            }
        }
    }

    foreach ($accountFolder in Get-ChildItem -LiteralPath $accountRoot -Directory -ErrorAction SilentlyContinue) {
        foreach ($backupFolder in Get-ChildItem -LiteralPath $accountFolder.FullName -Directory -Filter 'backup_????????' -ErrorAction SilentlyContinue) {
            if ($backupFolder.Name -match '^backup_(\d{8})$') {
                $date = [DateTime]::ParseExact($Matches[1], 'yyyyMMdd', [Globalization.CultureInfo]::InvariantCulture)
                if ($date.Date -lt $cutoffDate) {
                    Remove-Item -LiteralPath $backupFolder.FullName -Recurse -Force
                }
            }
        }
    }

    foreach ($file in Get-ChildItem -LiteralPath $imageManifestRoot -Filter 'manifest_????????.json' -File -ErrorAction SilentlyContinue) {
        if ($file.BaseName -match '_(\d{8})$') {
            $date = [DateTime]::ParseExact($Matches[1], 'yyyyMMdd', [Globalization.CultureInfo]::InvariantCulture)
            if ($date.Date -lt $cutoffDate) {
                Remove-Item -LiteralPath $file.FullName -Force
            }
        }
    }

    foreach ($key in @($Index.Keys)) {
        $lastSeen = [DateTime]::Parse($Index[$key], [Globalization.CultureInfo]::InvariantCulture).ToLocalTime()
        if ($lastSeen.Date -lt $cutoffDate) {
            $imagePath = Join-Path $imageRoot $key
            if (Test-Path -LiteralPath $imagePath) {
                Remove-Item -LiteralPath $imagePath -Force
            }
            $Index.Remove($key)
        }
    }
}

if (-not (Test-Path -LiteralPath $driveRoot)) {
    throw 'Google Drive is not mounted. The backup was not started.'
}

$imageManifestRoot = Join-Path $imageRoot 'manifests'
New-Item -ItemType Directory -Path $stageRoot, $logRoot, $snapshotRoot, $accountRoot, $imageRoot, $imageManifestRoot, (Join-Path $driveRoot 'state') -Force | Out-Null
if (-not (Test-Path -LiteralPath $logPath)) {
    New-Item -ItemType File -Path $logPath -Force | Out-Null
}

try {
    Write-BackupLog 'Plain-text client backup started.'

    $generatorSql = @'
SELECT 'SELECT jsonb_build_object(' ||
       string_agg(format('%L, COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM %I.%I t), ''[]''::jsonb)', table_name, table_schema, table_name), ',') ||
       ', ''schema_columns'', COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM information_schema.columns c WHERE c.table_schema = ''public''), ''[]''::jsonb)' ||
       ', ''schema_constraints'', COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM information_schema.table_constraints c WHERE c.table_schema = ''public''), ''[]''::jsonb)' ||
       ', ''schema_indexes'', COALESCE((SELECT jsonb_agg(jsonb_build_object(''schema'', n.nspname, ''table'', t.relname, ''index'', i.relname, ''definition'', pg_get_indexdef(i.oid))) FROM pg_class t JOIN pg_namespace n ON n.oid = t.relnamespace JOIN pg_index x ON x.indrelid = t.oid JOIN pg_class i ON i.oid = x.indexrelid WHERE n.nspname = ''public''), ''[]''::jsonb)' ||
       ') AS backup;' AS generated_sql
FROM information_schema.tables
WHERE table_type = 'BASE TABLE'
  AND (table_schema = 'public'
       OR (table_schema = 'storage' AND table_name IN ('objects', 'buckets')));
'@
    $generated = Invoke-SupabaseQuery -Sql $generatorSql
    $exportSql = [string]$generated.rows[0].generated_sql
    if ([string]::IsNullOrWhiteSpace($exportSql)) {
        throw 'The database export query could not be generated.'
    }

    $export = Invoke-SupabaseQuery -Sql $exportSql
    $backupData = $export.rows[0].backup
    if (-not $backupData) {
        throw 'The production database export was empty.'
    }

    $siteRows = @($backupData.managed_sites)
    if ($siteRows.Count -eq 0) {
        throw 'No managed client sites were found; no backup files were written.'
    }

    $imageRows = @($backupData.objects | Where-Object { $_.bucket_id -eq 'images' })
    $stageImages = Join-Path $stageRoot 'images'
    New-Item -ItemType Directory -Path $stageImages -Force | Out-Null
    $index = ConvertTo-IndexMap (Get-RetentionIndex)
    $seenImages = @{}
    $today = [DateTime]::Now.ToString('o')
    $newImages = 0
    $imageManifests = @{}
    $allImageManifest = [System.Collections.Generic.List[object]]::new()
    $ordinal = 0

    foreach ($image in $imageRows) {
        $ordinal++
        $objectName = ([string]$image.name).TrimStart('/')
        if ([string]::IsNullOrWhiteSpace($objectName)) {
            throw 'Storage returned an image without an object path.'
        }
        $plainImage = Join-Path $stageImages "$ordinal.bin"
        Download-Image -ObjectName $objectName -Destination $plainImage
        $plainFile = Get-Item -LiteralPath $plainImage
        if ($image.metadata -and $image.metadata.size -and $plainFile.Length -ne [long]$image.metadata.size) {
            throw 'A downloaded image did not match its stored size.'
        }

        $hash = (Get-FileHash -LiteralPath $plainImage -Algorithm SHA256).Hash.ToLowerInvariant()
        $extension = [IO.Path]::GetExtension($objectName).ToLowerInvariant()
        if ($extension -notmatch '^\.[a-z0-9]{1,10}$') {
            $extension = '.bin'
        }
        $fileName = "$hash$extension"
        $index[$fileName] = $today
        $seenImages[$fileName] = $true

        $driveImage = Join-Path $imageRoot $fileName
        if (-not (Test-Path -LiteralPath $driveImage) -or
            (Get-FileHash -LiteralPath $driveImage -Algorithm SHA256).Hash -ne $hash.ToUpperInvariant()) {
            Copy-Item -LiteralPath $plainImage -Destination $driveImage -Force
            if ((Get-FileHash -LiteralPath $driveImage -Algorithm SHA256).Hash -ne $hash.ToUpperInvariant()) {
                throw 'A plain image backup failed its content hash check.'
            }
            $newImages++
        }

        $manifestEntry = [PSCustomObject]@{
            path = $objectName
            file = "images/$fileName"
            sha256 = $hash
            bytes = $plainFile.Length
        }
        $allImageManifest.Add($manifestEntry)
        $sitePrefix = ($objectName -split '/', 2)[0]
        if (-not $imageManifests.ContainsKey($sitePrefix)) {
            $imageManifests[$sitePrefix] = [System.Collections.Generic.List[object]]::new()
        }
        $imageManifests[$sitePrefix].Add($manifestEntry)
    }

    $siteTables = @(
        $backupData.PSObject.Properties |
            Where-Object { $_.Name -notin @('managed_sites', 'objects', 'buckets', 'schema_columns', 'schema_constraints', 'schema_indexes') }
    )
    $savedSites = 0
    $totalTableRows = 0
    $assignedImagePaths = @{}
    $accountImageCount = 0

    foreach ($site in $siteRows) {
        $siteId = [string]$site.site_id
        if ($siteId -notmatch '^[a-zA-Z0-9][a-zA-Z0-9_-]*$') {
            throw 'A managed site has an unsupported site ID; backup stopped rather than writing to an unsafe path.'
        }

        $tables = [ordered]@{}
        $categoryTables = [ordered]@{
            'profile-and-website-settings' = [ordered]@{}
            products = [ordered]@{}
            requests = [ordered]@{}
            drafts = [ordered]@{}
            'access-and-activity' = [ordered]@{}
            'other-account-data' = [ordered]@{}
        }
        foreach ($table in $siteTables) {
            $rows = @($table.Value | Where-Object { [string]$_.site_id -ceq $siteId })
            if ($rows.Count -gt 0) {
                $tables[$table.Name] = $rows
                $totalTableRows += $rows.Count

                if ($table.Name -ceq [string]$site.profile_table -or $table.Name -match '(?i)profile|setting|social|action|payment|theme|legal') {
                    $categoryName = 'profile-and-website-settings'
                }
                elseif ($table.Name -ceq [string]$site.products_table -or $table.Name -match '(?i)product|shop|catalog') {
                    $categoryName = 'products'
                }
                elseif ($table.Name -match '(?i)request') {
                    $categoryName = 'requests'
                }
                elseif ($table.Name -match '(?i)draft') {
                    $categoryName = 'drafts'
                }
                elseif ($table.Name -match '(?i)admin|activity|audit|access') {
                    $categoryName = 'access-and-activity'
                }
                else {
                    $categoryName = 'other-account-data'
                }
                $categoryTables[$categoryName][$table.Name] = $rows
            }
        }

        $siteImageReferences = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        Add-ImageReferences -Value $tables -References $siteImageReferences
        Add-ImageReferences -Value $site -References $siteImageReferences

        $siteImages = [System.Collections.Generic.List[object]]::new()
        foreach ($entry in $allImageManifest) {
            if ($siteImageReferences.Contains([string]$entry.path) -or
                ([string]$entry.path).StartsWith("$siteId/", [StringComparison]::OrdinalIgnoreCase)) {
                $siteImages.Add($entry)
                $assignedImagePaths[[string]$entry.path] = $true
            }
        }
        $siteImages = @($siteImages)

        $payload = [PSCustomObject]@{
            format = 'nfc-client-site-backup-v1'
            created_at_utc = $utcNow.ToString('o')
            project_ref = $projectRef
            site_id = $siteId
            managed_site = $site
            tables = $tables
            schema_columns = $backupData.schema_columns
            schema_constraints = $backupData.schema_constraints
            schema_indexes = $backupData.schema_indexes
            image_manifest = $siteImages
        }

        $siteFolder = Join-Path $snapshotRoot $siteId
        New-Item -ItemType Directory -Path $siteFolder -Force | Out-Null
        $snapshotPath = Join-Path $siteFolder "${siteId}_$day.json"
        $json = $payload | ConvertTo-Json -Depth 100
        $temporarySnapshot = Join-Path $stageRoot "$siteId.json"
        [System.IO.File]::WriteAllText($temporarySnapshot, $json, [System.Text.UTF8Encoding]::new($false))
        $verification = Get-Content -LiteralPath $temporarySnapshot -Raw | ConvertFrom-Json -ErrorAction Stop
        if ($verification.site_id -cne $siteId -or $verification.format -ne 'nfc-client-site-backup-v1') {
            throw 'A client snapshot failed its JSON verification.'
        }
        Copy-Item -LiteralPath $temporarySnapshot -Destination $snapshotPath -Force

        $businessName = [string]$site.name
        if ([string]::IsNullOrWhiteSpace($businessName)) {
            $businessName = $siteId
        }
        $accountFolderName = "$siteId - $(ConvertTo-SafeFolderName -Name $businessName)"
        $accountBackupRoot = Join-Path (Join-Path $accountRoot $accountFolderName) "backup_$day"
        $accountDatabaseRoot = Join-Path $accountBackupRoot 'database'
        $accountStorageRoot = Join-Path $accountBackupRoot 'storage'
        $accountImagesRoot = Join-Path $accountStorageRoot 'images'
        New-Item -ItemType Directory -Path $accountDatabaseRoot, $accountImagesRoot -Force | Out-Null

        Copy-Item -LiteralPath $temporarySnapshot -Destination (Join-Path $accountDatabaseRoot 'full-backup.json') -Force
        $accountInfo = [PSCustomObject]@{
            format = 'nfc-client-account-folder-v1'
            created_at_utc = $utcNow.ToString('o')
            site_id = $siteId
            account_name = $businessName
            client_email = $site.client_email
            public_url = $site.public_url
            is_active = $site.is_active
            client_enabled = $site.client_enabled
            profile_table = $site.profile_table
            products_table = $site.products_table
            ui_template = $site.ui_template
            database_backup = 'database/full-backup.json'
            storage_manifest = 'storage/image-manifest.json'
        }
        $accountInfoPath = Join-Path $accountBackupRoot 'account-info.json'
        [System.IO.File]::WriteAllText(
            $accountInfoPath,
            ($accountInfo | ConvertTo-Json -Depth 20),
            [System.Text.UTF8Encoding]::new($false)
        )
        $accountGuide = @"
CLIENT ACCOUNT BACKUP

Site ID: $siteId
Account: $businessName
Backup date: $day

DATABASE
- full-backup.json is the complete site-scoped database snapshot.
- The other JSON files separate its records into profile/settings, products, requests, drafts, access/activity, and other data.
- Use the full snapshot as the source for recovery; category files are for easier browsing.

IMAGES
- storage/images contains the image files referenced by this account's saved records.
- storage/image-manifest.json maps each image back to its original Supabase Storage path and includes its SHA-256 hash.
- Restore an image to that exact original path so saved profile/product image links continue to work.

ACCOUNT ACCESS
- Supabase Auth passwords and credentials are not included.
- A restored client login or site-admin assignment may need to be recreated separately.
- Never overwrite current production records unless the selected backup and recovery plan have been checked.
"@
        [System.IO.File]::WriteAllText(
            (Join-Path $accountBackupRoot 'RESTORE-GUIDE.txt'),
            $accountGuide,
            [System.Text.UTF8Encoding]::new($false)
        )

        $categoryFiles = [ordered]@{
            'profile-and-website-settings' = 'profile-and-website-settings.json'
            products = 'products.json'
            requests = 'requests.json'
            drafts = 'drafts.json'
            'access-and-activity' = 'access-and-activity.json'
            'other-account-data' = 'other-account-data.json'
        }
        foreach ($categoryName in $categoryFiles.Keys) {
            $categoryPayload = [PSCustomObject]@{
                format = 'nfc-client-account-category-v1'
                created_at_utc = $utcNow.ToString('o')
                site_id = $siteId
                category = $categoryName
                tables = $categoryTables[$categoryName]
            }
            $categoryPath = Join-Path $accountDatabaseRoot $categoryFiles[$categoryName]
            [System.IO.File]::WriteAllText(
                $categoryPath,
                ($categoryPayload | ConvertTo-Json -Depth 100),
                [System.Text.UTF8Encoding]::new($false)
            )
        }

        $accountImageManifest = [System.Collections.Generic.List[object]]::new()
        foreach ($entry in $siteImages) {
            $imageDestination = Join-Path $accountImagesRoot ([string]$entry.file -replace '^images/', '')
            Copy-Item -LiteralPath (Join-Path $imageRoot ([string]$entry.file -replace '^images/', '')) -Destination $imageDestination -Force
            if ((Get-FileHash -LiteralPath $imageDestination -Algorithm SHA256).Hash -ne ([string]$entry.sha256).ToUpperInvariant()) {
                throw "An account image failed verification for site $siteId."
            }
            $accountImageManifest.Add([PSCustomObject]@{
                path = $entry.path
                file = "images/$([IO.Path]::GetFileName($imageDestination))"
                sha256 = $entry.sha256
                bytes = $entry.bytes
            })
        }
        $accountImageCount += $siteImages.Count
        $storageManifest = [PSCustomObject]@{
            format = 'nfc-client-account-storage-v1'
            created_at_utc = $utcNow.ToString('o')
            project_ref = $projectRef
            bucket_id = 'images'
            site_id = $siteId
            objects = @($accountImageManifest)
        }
        [System.IO.File]::WriteAllText(
            (Join-Path $accountStorageRoot 'image-manifest.json'),
            ($storageManifest | ConvertTo-Json -Depth 20),
            [System.Text.UTF8Encoding]::new($false)
        )
        $savedSites++
    }

    $unassignedImages = [System.Collections.Generic.List[object]]::new()
    foreach ($entry in $allImageManifest) {
        if (-not $assignedImagePaths.ContainsKey([string]$entry.path)) {
            $unassignedImages.Add($entry)
        }
    }
    $unassignedBackupRoot = Join-Path (Join-Path $accountRoot '_Unassigned Storage Images') "backup_$day"
    $unassignedStorageRoot = Join-Path $unassignedBackupRoot 'storage'
    $unassignedImagesRoot = Join-Path $unassignedStorageRoot 'images'
    New-Item -ItemType Directory -Path $unassignedImagesRoot -Force | Out-Null
    $unassignedManifestEntries = [System.Collections.Generic.List[object]]::new()
    foreach ($entry in $unassignedImages) {
        $imageFileName = [IO.Path]::GetFileName([string]$entry.file)
        Copy-Item -LiteralPath (Join-Path $imageRoot $imageFileName) -Destination (Join-Path $unassignedImagesRoot $imageFileName) -Force
        $unassignedManifestEntries.Add([PSCustomObject]@{
            path = $entry.path
            file = "images/$imageFileName"
            sha256 = $entry.sha256
            bytes = $entry.bytes
        })
    }
    $unassignedManifest = [PSCustomObject]@{
        format = 'nfc-unassigned-storage-images-v1'
        created_at_utc = $utcNow.ToString('o')
        project_ref = $projectRef
        bucket_id = 'images'
        objects = @($unassignedManifestEntries)
    }
    [System.IO.File]::WriteAllText(
        (Join-Path $unassignedStorageRoot 'image-manifest.json'),
        ($unassignedManifest | ConvertTo-Json -Depth 20),
        [System.Text.UTF8Encoding]::new($false)
    )

    $imageManifest = [PSCustomObject]@{
        format = 'nfc-storage-image-manifest-v1'
        created_at_utc = $utcNow.ToString('o')
        project_ref = $projectRef
        bucket_id = 'images'
        objects = @($allImageManifest)
    }
    $manifestPath = Join-Path $imageManifestRoot "manifest_$day.json"
    $temporaryManifest = Join-Path $stageRoot "manifest_$day.json"
    $manifestJson = $imageManifest | ConvertTo-Json -Depth 20
    [System.IO.File]::WriteAllText($temporaryManifest, $manifestJson, [System.Text.UTF8Encoding]::new($false))
    $verifiedManifest = Get-Content -LiteralPath $temporaryManifest -Raw | ConvertFrom-Json -ErrorAction Stop
    if ($verifiedManifest.objects.Count -ne $imageRows.Count) {
        throw 'The global image manifest failed its object-count verification.'
    }
    Copy-Item -LiteralPath $temporaryManifest -Destination $manifestPath -Force

    Remove-ExpiredBackups -Index $index
    $indexJson = $index | ConvertTo-Json -Depth 10
    [System.IO.File]::WriteAllText($indexPath, $indexJson, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($driveIndexPath, $indexJson, [System.Text.UTF8Encoding]::new($false))

    Write-BackupLog "Plain-text backup succeeded. Client account folders: $savedSites; categorized database rows: $totalTableRows; images copied into account folders: $accountImageCount; unassigned images: $($unassignedImages.Count); image objects: $($imageRows.Count); new shared image files: $newImages; image manifest: $manifestPath."
}
catch {
    Write-BackupLog 'Plain-text backup failed. Review the Supabase CLI and Windows Task Scheduler status.'
    throw
}
finally {
    if (Test-Path -LiteralPath $stageRoot) {
        Remove-Item -LiteralPath $stageRoot -Recurse -Force
    }
}
