# Supabase client-data backups in Google Drive

The scheduled `NFC-Supabase-Drive-Backup` task writes readable, unencrypted backups to:

`G:\My Drive\NFC-Supabase-Backups`

Each client site now has a dated, self-contained folder under `accounts\`, named with its site ID and business name:

```text
accounts\
  rgsupply - RG Upholstery Supply\
    backup_YYYYMMDD\
      account-info.json
      RESTORE-GUIDE.txt
      database\
        full-backup.json
        profile-and-website-settings.json
        products.json
        requests.json
        drafts.json
        access-and-activity.json
        other-account-data.json
      storage\
        image-manifest.json
        images\
```

`full-backup.json` contains the complete site record and all exported public-table rows associated with that `site_id`; the smaller database files separate those rows by category for easier inspection. They include saved profile details, website settings/theme, social/payment data stored in the account's profile records, products, drafts, requests, site-admin associations, activity, and any remaining site-scoped tables.

Referenced images are copied into that account's `storage\images\` folder. Its `image-manifest.json` maps each original Supabase Storage path to the backed-up image file and includes a SHA-256 hash for verification. The shared `images\` folder and global manifest are retained as a complete storage archive. Images not referenced by any current site snapshot are copied to `accounts\_Unassigned Storage Images\backup_YYYYMMDD\`; use that folder's manifest to identify them.

The earlier `sites\<site_id>\` dated JSON snapshots remain available for compatibility. Backups and categorized account folders older than 365 days are removed by the retention routine. The script does not delete or update Supabase records.

## Super Admin backup button

The Super Admin dashboard includes a **Back up all accounts** action that runs the export in a Supabase Edge Function and writes dated per-account folders to Google Drive. It does not depend on this PC's Drive mount. Keep the dashboard open until the progress result appears; failed accounts are reported and can be retried.

The first setup requires a Google OAuth client authorized for the `drive.file` scope and these server-side Supabase secrets:

- `GOOGLE_DRIVE_CLIENT_ID`
- `GOOGLE_DRIVE_CLIENT_SECRET`
- `GOOGLE_DRIVE_REFRESH_TOKEN`

Configure these only in Supabase Edge Function secrets; never add them to frontend code, source control, or chat. The Drive app creates an `NFC-Supabase-Admin-Backups` folder in the authorized account. It is separate from `NFC-Supabase-Backups` created by Drive for Desktop, so the button will not modify the existing local-backup folder. The button stores readable, unencrypted account records and images there.

To authorize Drive, enable the Google Drive API in a Google Cloud project, create an OAuth client, and use the Google OAuth Playground with that client's credentials and scope `https://www.googleapis.com/auth/drive.file` to authorize the same Google account that should own the backups. Copy the resulting refresh token directly into Supabase Edge Function secrets; never paste credentials into chat or put them in the frontend. A Google OAuth app left in Testing can have refresh tokens expire after seven days; configure its publishing status appropriately for continued use.

After setting the secrets, deploy the `drive-backup` Edge Function and Super Admin frontend using the project's normal release process. The button returns an explicit setup error until valid Drive authorization is configured. The button creates dated snapshots but does not restore data, delete older backups, or recreate Auth accounts.

## Important privacy note

These files are unencrypted and may contain client personal information. Keep the Google Drive account and backup folder private, enable strong account security, and do not share the folder or its links. Anyone with access to the files can read them.

## Daily backups

The scheduled task runs daily at 1:00 AM for the signed-in Windows user. This PC must be on, the user must be signed in, `G:` must be available, and the Supabase CLI login must still have access to project `jajlgsryidtraxjyfaer`.

To run a backup manually:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\backup-supabase-drive.ps1"
```

Check that a new `backup_YYYYMMDD` folder appears under each `accounts\<site-id> - <account-name>\` and that the run reports success. The earlier encrypted backups, if present, remain separate and are not converted by this script.

## Preview and restore RG Supply database rows

The restore helper is limited to site ID `rgsupply`. It defaults to a dry-run and never updates or deletes existing records. It restores missing profiles, products, drafts, and edit requests from a selected JSON snapshot. Edit requests are restored only if their original client auth account still exists. It does not recreate login accounts, restore site-admin access assignments, or upload Storage images.

Preview the full snapshot inside that account's dated folder:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\restore-rgsupply.ps1" -Snapshot "G:\My Drive\NFC-Supabase-Backups\accounts\rgsupply - Furniture Hardware & Upholstery Supplies\backup_YYYYMMDD\database\full-backup.json"
```

After checking the preview and confirming the snapshot is the one you need, explicitly apply its missing rows:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\restore-rgsupply.ps1" -Snapshot "G:\My Drive\NFC-Supabase-Backups\accounts\rgsupply - Furniture Hardware & Upholstery Supplies\backup_YYYYMMDD\database\full-backup.json" -Apply -ConfirmSiteId rgsupply
```

The restore uses the Supabase CLI session for project `jajlgsryidtraxjyfaer`. It must be run only when the project is in a state where restoring those rows is intended. `ON CONFLICT DO NOTHING` preserves existing rows, so this is not a way to roll back changed values or restore deleted images. For a full recovery, first make sure the target project's current state and the selected snapshot are correct; test recovery in a separate project when possible.

To restore an image after it was deleted, open the dated manifest in `images\manifests\`, find the exact original `path`, and copy the corresponding hash-named file from `images\`. In the Supabase Dashboard, open Storage → `images` and upload the file using that exact original path and filename. Restore only missing objects; do not overwrite an existing object unless you have confirmed that is intended. Reusing the original path allows the restored database records' image URLs to work again.
