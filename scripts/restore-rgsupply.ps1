param(
    [Parameter(Mandatory = $true)]
    [string]$Snapshot,

    [switch]$Apply,

    [string]$ConfirmSiteId
)

$ErrorActionPreference = 'Stop'
$projectRef = 'jajlgsryidtraxjyfaer'
$supabaseCliPackage = 'supabase@3.1.0'
$expectedSiteId = 'rgsupply'
$stateRoot = Join-Path $env:LOCALAPPDATA 'NFC-Supabase-Backups'
$queryRoot = Join-Path $stateRoot 'restore-stage'
$allowedTables = @(
    'calling_card_rgsupply_profiles',
    'calling_card_rgsupply_products',
    'site_profiles',
    'site_products',
    'site_content_drafts',
    'site_edit_requests'
)

if ([IO.Path]::GetFullPath($Snapshot) -match '^\s*$' -or -not (Test-Path -LiteralPath $Snapshot -PathType Leaf)) {
    throw 'The specified snapshot file does not exist.'
}

$backup = Get-Content -LiteralPath $Snapshot -Raw | ConvertFrom-Json -ErrorAction Stop
if ($backup.format -ne 'nfc-client-site-backup-v1' -or $backup.project_ref -ne $projectRef) {
    throw 'The snapshot format or Supabase project does not match this restore tool.'
}
if ($backup.site_id -cne $expectedSiteId -or $backup.managed_site.site_id -cne $expectedSiteId) {
    throw 'This restore tool only restores the RG Supply site snapshot.'
}

$plan = [System.Collections.Generic.List[object]]::new()
$plan.Add([PSCustomObject]@{
    Table = 'managed_sites'
    Rows = 1
    RestoreBehavior = 'Insert only if missing; link to the current auth user when available'
})

foreach ($tableName in $allowedTables) {
    $rows = @()
    $property = $backup.tables.PSObject.Properties[$tableName]
    if ($property) {
        $rows = @($property.Value | Where-Object { [string]$_.site_id -ceq $expectedSiteId })
    }

    if ($rows.Count -gt 0) {
        $plan.Add([PSCustomObject]@{
            Table = $tableName
            Rows = $rows.Count
            RestoreBehavior = if ($tableName -eq 'site_edit_requests') {
                'Insert only missing rows when the original client account still exists'
            }
            else {
                'Insert only missing rows; never update or delete existing rows'
            }
        })
    }
}

Write-Output 'RG Supply restore preview. Existing rows will not be overwritten or deleted.'
$plan | Format-Table -AutoSize

if (-not $Apply) {
    Write-Output 'Preview only. To insert missing rows, rerun with -Apply -ConfirmSiteId rgsupply.'
    exit 0
}

if ($ConfirmSiteId -cne $expectedSiteId) {
    throw 'Production restore requires the exact confirmation -ConfirmSiteId rgsupply.'
}

New-Item -ItemType Directory -Path $queryRoot -Force | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding($false)

function ConvertTo-SqlLiteral {
    param([Parameter(Mandatory = $true)][string]$Value)
    return "'" + $Value.Replace("'", "''") + "'"
}

function Invoke-RestoreSql {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$Sql
    )

    $queryPath = Join-Path $queryRoot "$Name.sql"
    [System.IO.File]::WriteAllText($queryPath, $Sql, $utf8)

    $previousErrorPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $output = & npx.cmd --yes $supabaseCliPackage --yes --output-format json db query "--remote=$projectRef" --file $queryPath 2>&1
        $exitCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previousErrorPreference
    }

    if ($exitCode -ne 0) {
        throw "The RG Supply restore stopped while inserting $Name. Rows already present were not overwritten."
    }
}

$siteJson = ConvertTo-Json -InputObject $backup.managed_site -Depth 50 -Compress
$siteLiteral = ConvertTo-SqlLiteral -Value $siteJson
$siteSql = @"
WITH source AS (
    SELECT value AS row_data
    FROM jsonb_array_elements(jsonb_build_array($siteLiteral::jsonb))
)
INSERT INTO public.managed_sites
SELECT (jsonb_populate_record(
    NULL::public.managed_sites,
    CASE
        WHEN row_data->>'client_user_id' IS NOT NULL
         AND NOT EXISTS (
             SELECT 1
             FROM auth.users
             WHERE id = (row_data->>'client_user_id')::uuid
         )
        THEN row_data - 'client_user_id'
        ELSE row_data
    END
)).*
FROM source
WHERE row_data->>'site_id' = '$expectedSiteId'
ON CONFLICT DO NOTHING;
"@
Invoke-RestoreSql -Name 'managed-site' -Sql $siteSql

foreach ($tableName in $allowedTables) {
    $property = $backup.tables.PSObject.Properties[$tableName]
    if (-not $property) {
        continue
    }

    $rows = @($property.Value | Where-Object { [string]$_.site_id -ceq $expectedSiteId })
    if ($rows.Count -eq 0) {
        continue
    }

    $rowsJson = ConvertTo-Json -InputObject @($rows) -Depth 50 -Compress
    $rowsLiteral = ConvertTo-SqlLiteral -Value $rowsJson
    $qualifiedTable = "public.$tableName"
    if ($tableName -eq 'site_content_drafts') {
        $restoreExpression = @"
CASE
    WHEN row_data->>'updated_by' IS NOT NULL
     AND NOT EXISTS (
         SELECT 1
         FROM auth.users
         WHERE id = (row_data->>'updated_by')::uuid
     )
    THEN row_data - 'updated_by'
    ELSE row_data
END
"@
    }
    else {
        $restoreExpression = 'row_data'
    }

    $accountGuard = ''
    if ($tableName -eq 'site_edit_requests') {
        $accountGuard = @"
AND EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = (row_data->>'user_id')::uuid
)
"@
    }

    $tableSql = @"
WITH source AS (
    SELECT value AS row_data
    FROM jsonb_array_elements($rowsLiteral::jsonb)
)
INSERT INTO $qualifiedTable
SELECT (jsonb_populate_record(NULL::$qualifiedTable, $restoreExpression)).*
FROM source
WHERE row_data->>'site_id' = '$expectedSiteId'
$accountGuard
ON CONFLICT DO NOTHING;
"@
    Invoke-RestoreSql -Name $tableName -Sql $tableSql
}

Write-Output 'RG Supply content restore completed. Existing rows were preserved.'
Write-Output 'Client login accounts and image files are separate; this tool does not recreate accounts or upload Storage images.'
Write-Output 'Edit requests are restored only when their original client auth account still exists. Admin access assignments are not restored.'
