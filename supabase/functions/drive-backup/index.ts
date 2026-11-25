import { createClient } from "https://esm.sh/@supabase/supabase-js@2.118.0";
import { Zip, ZipPassThrough } from "https://esm.sh/fflate@0.8.2";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const allowedOrigin = Deno.env.get("SUPER_ADMIN_ORIGIN") || "https://superadmin-callingcard.web.app";
const driveFileScope = "https://www.googleapis.com/auth/drive.file";
const driveFolderMimeType = "application/vnd.google-apps.folder";
const imageUploadConcurrency = 3;
const pageSize = 1000;
type BackupServiceClient = ReturnType<typeof createClient<any>>;
const sharedSiteTables = [
  "client_legal_acceptances",
  "site_admins",
  "site_content_drafts",
  "site_edit_requests",
  "site_products",
  "site_profiles",
  "super_admin_activity",
];

const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function isAllowedOrigin(origin: string | null) {
  if (!origin) return true;
  if (origin === allowedOrigin || origin.startsWith("http://localhost:")) return true;
  try {
    return new URL(origin).protocol === "https:";
  } catch {
    return false;
  }
}

function jsonResponse(body: unknown, status: number, origin: string | null) {
  const headers = new Headers(corsHeaders);
  headers.set("Content-Type", "application/json");
  if (origin && isAllowedOrigin(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(JSON.stringify(body), { status, headers });
}

async function mapWithConcurrency<T, Result>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<Result>,
): Promise<Result[]> {
  const results = new Array<Result>(items.length);
  const workerCount = Math.min(items.length, Math.max(1, concurrency));
  let nextIndex = 0;
  let hasError = false;
  let firstError: unknown;

  const workers = Array.from({ length: workerCount }, async () => {
    while (!hasError) {
      const index = nextIndex++;
      if (index >= items.length) return;
      try {
        results[index] = await mapper(items[index], index);
      } catch (error) {
        hasError = true;
        firstError = error;
      }
    }
  });

  await Promise.all(workers);
  if (hasError) throw firstError;
  return results;
}

function safeFolderName(value: string) {
  const safe = value.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim().replace(/[. ]+$/g, "");
  return safe.slice(0, 100) || "Unnamed account";
}

function getBackupDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}${values.month}${values.day}`;
}

function getTableCategory(
  tableName: string,
  profileTable: string,
  productsTable: string,
) {
  if (tableName === profileTable || /profile|setting|social|action|payment|theme|legal/i.test(tableName)) {
    return "profile-and-website-settings";
  }
  if (tableName === productsTable || /product|shop|catalog/i.test(tableName)) return "products";
  if (/request/i.test(tableName)) return "requests";
  if (/draft/i.test(tableName)) return "drafts";
  if (/admin|activity|audit|access/i.test(tableName)) return "access-and-activity";
  return "other-account-data";
}

function collectImageReferences(value: unknown, references: Set<string>) {
  if (typeof value === "string") {
    for (const match of value.matchAll(/storage\/v1\/object\/public\/images\/([^\s"'<>]+)/gi)) {
      const encodedPath = (match[1] || "").split(/[?#]/, 1)[0];
      try {
        const path = encodedPath.split("/").map((part) => decodeURIComponent(part)).join("/");
        if (path) references.add(path);
      } catch {
        continue;
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectImageReferences(item, references);
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const item of Object.values(value)) collectImageReferences(item, references);
  }
}

async function loadSiteSnapshot(serviceClient: BackupServiceClient, siteId: string) {
  const { data: siteData, error: siteError } = await serviceClient
    .from("managed_sites")
    .select("*")
    .eq("site_id", siteId)
    .maybeSingle();
  if (siteError) throw siteError;
  const site = siteData as Record<string, unknown> | null;
  if (!site) throw new Error(`Managed site "${siteId}" was not found.`);

  const profileTable = typeof site.profile_table === "string" ? site.profile_table : "";
  const productsTable = typeof site.products_table === "string" ? site.products_table : "";
  if (
    (profileTable !== "site_profiles" && !/^calling_card_[a-z0-9_]+_profiles$/.test(profileTable))
    || (productsTable !== "site_products" && !/^calling_card_[a-z0-9_]+_products$/.test(productsTable))
  ) {
    throw new Error(`Managed site "${siteId}" has invalid profile or product table configuration.`);
  }
  const siteTables = [...new Set([...sharedSiteTables, profileTable, productsTable])];
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const tableName of siteTables) {
    const rows: Record<string, unknown>[] = [];
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await serviceClient
        .from(tableName)
        .select("*")
        .eq("site_id", siteId)
        .range(offset, offset + pageSize - 1);
      if (error) throw new Error(`Unable to back up site data from "${tableName}".`);
      rows.push(...(data || []) as Record<string, unknown>[]);
      if (!data || data.length < pageSize) break;
    }
    if (rows.length) tables[tableName] = rows;
  }

  const categories: Record<string, Record<string, Record<string, unknown>[]>> = {
    "profile-and-website-settings": {},
    products: {},
    requests: {},
    drafts: {},
    "access-and-activity": {},
    "other-account-data": {},
  };
  for (const [tableName, rows] of Object.entries(tables)) {
    categories[getTableCategory(tableName, profileTable, productsTable)][tableName] = rows;
  }

  return {
    site,
    tables,
    categories,
    profileTable,
    productsTable,
    rowCount: Object.values(tables).reduce((count, rows) => count + rows.length, 0),
  };
}

async function listImageObjects(
  serviceClient: BackupServiceClient,
  startFolder = "",
) {
  const pendingFolders = [startFolder];
  const paths: string[] = [];
  while (pendingFolders.length) {
    const folder = pendingFolders.pop()!;
    let offset = 0;
    while (true) {
      const { data, error } = await serviceClient.storage
        .from("images")
        .list(folder, { limit: 100, offset });
      if (error) throw new Error("Unable to list Supabase Storage images.");
      for (const item of data || []) {
        const path = folder ? `${folder}/${item.name}` : item.name;
        if (item.id === null) pendingFolders.push(path);
        else paths.push(path);
      }
      if (!data || data.length < 100) break;
      offset += data.length;
    }
  }
  return paths;
}

async function getDriveAccessToken() {
  const clientId = Deno.env.get("GOOGLE_DRIVE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_DRIVE_CLIENT_SECRET");
  const refreshToken = Deno.env.get("GOOGLE_DRIVE_REFRESH_TOKEN");
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Google Drive backup is not configured. Add the Drive OAuth secrets to Supabase first.");
  }

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const result = await response.json();
  if (!response.ok || typeof result.access_token !== "string") {
    throw new Error("Google Drive authorization failed. Reconnect the Drive backup account.");
  }
  if (typeof result.scope === "string" && !result.scope.split(" ").includes(driveFileScope)) {
    throw new Error("The Google Drive authorization is missing the drive.file permission.");
  }
  return result.access_token as string;
}

async function driveRequest(
  accessToken: string,
  path: string,
  init: RequestInit = {},
) {
  const response = await fetch(`https://www.googleapis.com/drive/v3${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...init.headers,
    },
  });
  if (!response.ok) {
    const error = await response.text();
    console.error("Google Drive API request failed:", response.status, error.slice(0, 300));
    throw new Error("Google Drive could not complete a backup file operation.");
  }
  return response;
}

function escapeDriveQuery(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

async function findDriveFile(
  accessToken: string,
  name: string,
  parentId: string,
  mimeType?: string,
) {
  const predicates = [
    `name = '${escapeDriveQuery(name)}'`,
    `'${escapeDriveQuery(parentId)}' in parents`,
    "trashed = false",
  ];
  if (mimeType) predicates.push(`mimeType = '${escapeDriveQuery(mimeType)}'`);
  const query = encodeURIComponent(predicates.join(" and "));
  const response = await driveRequest(
    accessToken,
    `/files?q=${query}&pageSize=100&fields=files(id,name,mimeType,webViewLink)`,
  );
  const result = await response.json();
  return Array.isArray(result.files) ? result.files[0] || null : null;
}

async function ensureDriveFolder(accessToken: string, name: string, parentId?: string) {
  let existing = null;
  if (parentId) existing = await findDriveFile(accessToken, name, parentId, driveFolderMimeType);
  else {
    const response = await driveRequest(
      accessToken,
      `/files?q=${encodeURIComponent(`name = '${escapeDriveQuery(name)}' and 'root' in parents and trashed = false and mimeType = '${driveFolderMimeType}'`)}&pageSize=100&fields=files(id,name,webViewLink)`,
    );
    const result = await response.json();
    existing = Array.isArray(result.files) ? result.files[0] || null : null;
  }
  if (existing) return existing as { id: string; name: string; webViewLink?: string };

  const response = await driveRequest(accessToken, "/files?fields=id,name,webViewLink", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      mimeType: driveFolderMimeType,
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  return await response.json();
}

async function uploadDriveFile(
  accessToken: string,
  parentId: string,
  name: string,
  mimeType: string,
  content: Uint8Array,
) {
  const existing = await findDriveFile(accessToken, name, parentId);
  const endpoint = existing
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=resumable&fields=id,name,webViewLink`
    : "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink";
  const sessionResponse = await fetch(endpoint, {
    method: existing ? "PATCH" : "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": mimeType,
      "X-Upload-Content-Length": String(content.byteLength),
    },
    body: JSON.stringify({
      name,
      ...(existing ? {} : { parents: [parentId] }),
    }),
  });
  if (!sessionResponse.ok) {
    const error = await sessionResponse.text();
    console.error("Google Drive upload session failed:", sessionResponse.status, error.slice(0, 300));
    throw new Error("Google Drive could not start a backup file upload.");
  }
  const uploadUrl = sessionResponse.headers.get("Location");
  if (!uploadUrl) throw new Error("Google Drive did not return an upload session.");

  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": mimeType,
    },
    body: (() => {
      const uploadContent = new Uint8Array(content.byteLength);
      uploadContent.set(content);
      return uploadContent.buffer;
    })(),
  });
  if (!response.ok) {
    const error = await response.text();
    console.error("Google Drive file upload failed:", response.status, error.slice(0, 300));
    throw new Error("Google Drive could not save a backup file.");
  }
  return await response.json();
}

function toBytes(text: string) {
  return new TextEncoder().encode(text);
}

function jsonBytes(value: unknown) {
  return toBytes(JSON.stringify(value, null, 2));
}

function addZipFile(zip: Zip, name: string, content: Uint8Array) {
  const file = new ZipPassThrough(name);
  zip.add(file);
  file.push(content, true);
}

function zipImagePath(path: string) {
  return `storage/images/${path.split("/").map(encodeURIComponent).join("/")}`;
}

async function createDownloadBackup(
  serviceClient: BackupServiceClient,
  origin: string | null,
) {
  const { data: sites, error: sitesError } = await serviceClient
    .from("managed_sites")
    .select("site_id, client_user_id")
    .order("created_at", { ascending: false });
  if (sitesError) throw sitesError;

  const backupSites = ((sites || []) as { site_id: string; client_user_id: string | null }[]).filter((site) => (
    !(/^calling-card-d(?:[1-9]|10)$/i.test(String(site.site_id)) && !site.client_user_id)
  ));
  const snapshots = await mapWithConcurrency(
    backupSites,
    imageUploadConcurrency,
    async (site) => await loadSiteSnapshot(serviceClient, String(site.site_id)),
  );
  const imagePaths = await listImageObjects(serviceClient);
  const referencedPathsBySite = snapshots.map((snapshot) => {
    const references = new Set<string>();
    collectImageReferences(snapshot.tables, references);
    collectImageReferences(snapshot.site, references);
    return references;
  });
  const imageSites = new Map<string, string[]>();
  for (const path of imagePaths) {
    const assignedTo = snapshots.flatMap((snapshot, index) => {
      const siteId = String(snapshot.site.site_id);
      return referencedPathsBySite[index].has(path)
        || path.toLowerCase().startsWith(`${siteId.toLowerCase()}/`)
        ? [siteId]
        : [];
    });
    imageSites.set(path, assignedTo);
  }

  let zip: Zip;
  const zipStream = new ReadableStream<Uint8Array>({
    start(controller) {
      zip = new Zip();
      zip.ondata = (error, data, final) => {
        if (error) {
          controller.error(error);
          return;
        }
        if (data.length) controller.enqueue(data);
        if (final) controller.close();
      };

      void (async () => {
        const createdAt = new Date().toISOString();
        const backupDate = getBackupDate();
        const imageObjects = await mapWithConcurrency(
          imagePaths,
          imageUploadConcurrency,
          async (path) => {
            const { data, error } = await serviceClient.storage.from("images").download(path);
            if (error) throw new Error("Unable to download a Storage image for the ZIP backup.");
            const imageBytes = new Uint8Array(await data.arrayBuffer());
            const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", imageBytes))]
              .map((value) => value.toString(16).padStart(2, "0"))
              .join("");
            addZipFile(zip, zipImagePath(path), imageBytes);
            return {
              path,
              file: zipImagePath(path),
              sha256: hash,
              bytes: imageBytes.length,
              assigned_to: imageSites.get(path) || [],
            };
          },
        );

        addZipFile(zip, "README.txt", toBytes(
          `NFC SUPER ADMIN BACKUP\n\nCreated: ${createdAt}\nAccounts: ${snapshots.length}\nStorage images: ${imageObjects.length}\n\nThe accounts folder contains database JSON files for each managed client account. The storage/images folder contains the image files. backup-manifest.json and each account's storage/image-manifest.json map original Supabase Storage paths to files in this ZIP.\n\nSupabase Auth passwords are not included. Keep this backup in a private location.\n`,
        ));
        addZipFile(zip, "backup-manifest.json", jsonBytes({
          format: "nfc-super-admin-backup-v1",
          created_at_utc: createdAt,
          backup_date: backupDate,
          project_ref: new URL(supabaseUrl).hostname.split(".")[0],
          account_count: snapshots.length,
          image_count: imageObjects.length,
          accounts: snapshots.map((snapshot) => ({
            site_id: snapshot.site.site_id,
            account_name: snapshot.site.name,
            row_count: snapshot.rowCount,
          })),
          storage_manifest: "storage/image-manifest.json",
        }));
        addZipFile(zip, "storage/image-manifest.json", jsonBytes({
          format: "nfc-super-admin-storage-v1",
          created_at_utc: createdAt,
          project_ref: new URL(supabaseUrl).hostname.split(".")[0],
          bucket_id: "images",
          objects: imageObjects,
        }));

        for (const snapshot of snapshots) {
          const siteId = String(snapshot.site.site_id);
          const accountPath = `accounts/${siteId}`;
          const accountImages = imageObjects.filter((image) => image.assigned_to.includes(siteId));
          const accountInfo = {
            format: "nfc-client-account-folder-v1",
            created_at_utc: createdAt,
            site_id: siteId,
            account_name: snapshot.site.name,
            client_email: snapshot.site.client_email,
            public_url: snapshot.site.public_url,
            is_active: snapshot.site.is_active,
            client_enabled: snapshot.site.client_enabled,
            profile_table: snapshot.profileTable,
            products_table: snapshot.productsTable,
            ui_template: snapshot.site.ui_template,
            database_backup: "database/full-backup.json",
            storage_manifest: "storage/image-manifest.json",
          };
          const imageManifest = accountImages.map(({ assigned_to: _assignedTo, ...image }) => image);
          const fullBackup = {
            format: "nfc-client-site-backup-v1",
            created_at_utc: createdAt,
            project_ref: new URL(supabaseUrl).hostname.split(".")[0],
            site_id: siteId,
            managed_site: snapshot.site,
            tables: snapshot.tables,
            image_manifest: imageManifest,
          };
          addZipFile(zip, `${accountPath}/account-info.json`, jsonBytes(accountInfo));
          addZipFile(zip, `${accountPath}/database/full-backup.json`, jsonBytes(fullBackup));
          for (const [category, tables] of Object.entries(snapshot.categories)) {
            const categoryFile = category === "profile-and-website-settings"
              ? "profile-and-website-settings.json"
              : category === "access-and-activity"
                ? "access-and-activity.json"
                : category === "other-account-data"
                  ? "other-account-data.json"
                  : `${category}.json`;
            addZipFile(zip, `${accountPath}/database/${categoryFile}`, jsonBytes({
              format: "nfc-client-account-category-v1",
              created_at_utc: createdAt,
              site_id: siteId,
              category,
              tables,
            }));
          }
          addZipFile(zip, `${accountPath}/storage/image-manifest.json`, jsonBytes({
            format: "nfc-client-account-storage-v1",
            created_at_utc: createdAt,
            project_ref: new URL(supabaseUrl).hostname.split(".")[0],
            bucket_id: "images",
            site_id: siteId,
            objects: imageManifest,
          }));
        }
        zip.end();
      })().catch((error) => controller.error(error));
    },
  });

  const headers = new Headers(corsHeaders);
  headers.set("Content-Type", "application/octet-stream");
  headers.set("Content-Disposition", `attachment; filename="nfc-super-admin-backup-${getBackupDate()}.zip"`);
  headers.set("Access-Control-Expose-Headers", "Content-Disposition");
  if (origin && isAllowedOrigin(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(zipStream, { status: 200, headers });
}

async function saveJsonFile(accessToken: string, folderId: string, name: string, value: unknown) {
  return await uploadDriveFile(accessToken, folderId, name, "application/json", jsonBytes(value));
}

async function backupSiteToDrive(
  serviceClient: BackupServiceClient,
  accessToken: string,
  siteId: string,
) {
  if (!/^[a-z0-9][a-z0-9_-]{1,39}$/i.test(siteId)) {
    throw new Error("A valid site ID is required.");
  }
  const snapshot = await loadSiteSnapshot(serviceClient, siteId);
  const references = new Set<string>();
  collectImageReferences(snapshot.tables, references);
  collectImageReferences(snapshot.site, references);
  const imagePaths = await listImageObjects(serviceClient);
  const selectedPaths = imagePaths.filter((path) => (
    references.has(path) || path.toLowerCase().startsWith(`${siteId.toLowerCase()}/`)
  ));

  const backupDate = getBackupDate();
  const rootFolder = await ensureDriveFolder(accessToken, "NFC-Supabase-Admin-Backups");
  const accountsFolder = await ensureDriveFolder(accessToken, "accounts", rootFolder.id);
  const accountFolder = await ensureDriveFolder(
    accessToken,
    `${siteId} - ${safeFolderName(String(snapshot.site.name || siteId))}`,
    accountsFolder.id,
  );
  const backupFolder = await ensureDriveFolder(accessToken, `backup_${backupDate}`, accountFolder.id);
  const databaseFolder = await ensureDriveFolder(accessToken, "database", backupFolder.id);
  const storageFolder = await ensureDriveFolder(accessToken, "storage", backupFolder.id);
  const imagesFolder = await ensureDriveFolder(accessToken, "images", storageFolder.id);

  const imageManifest = await mapWithConcurrency(
    selectedPaths,
    imageUploadConcurrency,
    async (path) => {
      const { data, error } = await serviceClient.storage.from("images").download(path);
      if (error) throw new Error(`Unable to download a Storage image for site "${siteId}".`);
      const imageBytes = new Uint8Array(await data.arrayBuffer());
      const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", imageBytes))]
        .map((value) => value.toString(16).padStart(2, "0"))
        .join("");
      const extension = path.match(/\.[a-z0-9]{1,10}$/i)?.[0].toLowerCase() || ".bin";
      const imageName = `${hash}${extension}`;
      await uploadDriveFile(accessToken, imagesFolder.id, imageName, data.type || "application/octet-stream", imageBytes);
      return {
        path,
        file: `images/${imageName}`,
        sha256: hash,
        bytes: imageBytes.length,
      };
    },
  );

  const createdAt = new Date().toISOString();
  const fullBackup = {
    format: "nfc-client-site-backup-v1",
    created_at_utc: createdAt,
    project_ref: new URL(supabaseUrl).hostname.split(".")[0],
    site_id: siteId,
    managed_site: snapshot.site,
    tables: snapshot.tables,
    image_manifest: imageManifest,
  };
  const accountInfo = {
    format: "nfc-client-account-folder-v1",
    created_at_utc: createdAt,
    site_id: siteId,
    account_name: snapshot.site.name,
    client_email: snapshot.site.client_email,
    public_url: snapshot.site.public_url,
    is_active: snapshot.site.is_active,
    client_enabled: snapshot.site.client_enabled,
    profile_table: snapshot.profileTable,
    products_table: snapshot.productsTable,
    ui_template: snapshot.site.ui_template,
    database_backup: "database/full-backup.json",
    storage_manifest: "storage/image-manifest.json",
  };
  const categoryFiles: Record<string, string> = {
    "profile-and-website-settings": "profile-and-website-settings.json",
    products: "products.json",
    requests: "requests.json",
    drafts: "drafts.json",
    "access-and-activity": "access-and-activity.json",
    "other-account-data": "other-account-data.json",
  };

  await Promise.all([
    saveJsonFile(accessToken, databaseFolder.id, "full-backup.json", fullBackup),
    saveJsonFile(accessToken, backupFolder.id, "account-info.json", accountInfo),
    ...Object.entries(categoryFiles).map(([category, fileName]) => saveJsonFile(
      accessToken,
      databaseFolder.id,
      fileName,
      {
        format: "nfc-client-account-category-v1",
        created_at_utc: createdAt,
        site_id: siteId,
        category,
        tables: snapshot.categories[category],
      },
    )),
    saveJsonFile(accessToken, storageFolder.id, "image-manifest.json", {
      format: "nfc-client-account-storage-v1",
      created_at_utc: createdAt,
      project_ref: new URL(supabaseUrl).hostname.split(".")[0],
      bucket_id: "images",
      site_id: siteId,
      objects: imageManifest,
    }),
    uploadDriveFile(
      accessToken,
      backupFolder.id,
      "RESTORE-GUIDE.txt",
      "text/plain",
      toBytes(
        `CLIENT ACCOUNT BACKUP\n\nSite ID: ${siteId}\nAccount: ${String(snapshot.site.name || siteId)}\nBackup date: ${backupDate}\n\nDATABASE\n- database/full-backup.json contains this site's database records.\n- Other database JSON files separate records by category.\n\nIMAGES\n- storage/images contains the matched image files.\n- storage/image-manifest.json maps original Storage paths to files and includes SHA-256 hashes.\n\nACCESS\n- Supabase Auth passwords are not included.\n- Restore client logins and site access separately.\n- Do not overwrite production records without reviewing the recovery plan.\n`,
      ),
    ),
  ]);

  return {
    site_id: siteId,
    account_name: snapshot.site.name,
    row_count: snapshot.rowCount,
    image_count: imageManifest.length,
    folder_url: `https://drive.google.com/drive/folders/${backupFolder.id}`,
  };
}

async function backupUnassignedImages(
  serviceClient: BackupServiceClient,
  accessToken: string,
) {
  const { data: sites, error: sitesError } = await serviceClient
    .from("managed_sites")
    .select("site_id");
  if (sitesError) throw sitesError;
  const managedSites = (sites || []) as { site_id: string }[];

  const referencedPaths = new Set<string>();
  for (const site of managedSites) {
    const snapshot = await loadSiteSnapshot(serviceClient, String(site.site_id));
    collectImageReferences(snapshot.tables, referencedPaths);
    collectImageReferences(snapshot.site, referencedPaths);
  }

  const allPaths = await listImageObjects(serviceClient);
  const assignedPaths = new Set(referencedPaths);
  for (const site of managedSites) {
    const prefix = `${String(site.site_id).toLowerCase()}/`;
    for (const path of allPaths) {
      if (path.toLowerCase().startsWith(prefix)) assignedPaths.add(path);
    }
  }
  const unassignedPaths = allPaths.filter((path) => !assignedPaths.has(path));

  const rootFolder = await ensureDriveFolder(accessToken, "NFC-Supabase-Admin-Backups");
  const accountsFolder = await ensureDriveFolder(accessToken, "accounts", rootFolder.id);
  const accountFolder = await ensureDriveFolder(accessToken, "_Unassigned Storage Images", accountsFolder.id);
  const backupFolder = await ensureDriveFolder(accessToken, `backup_${getBackupDate()}`, accountFolder.id);
  const storageFolder = await ensureDriveFolder(accessToken, "storage", backupFolder.id);
  const imagesFolder = await ensureDriveFolder(accessToken, "images", storageFolder.id);
  const objects = await mapWithConcurrency(
    unassignedPaths,
    imageUploadConcurrency,
    async (path) => {
      const { data, error } = await serviceClient.storage.from("images").download(path);
      if (error) throw new Error("Unable to download an unassigned Storage image.");
      const imageBytes = new Uint8Array(await data.arrayBuffer());
      const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", imageBytes))]
        .map((value) => value.toString(16).padStart(2, "0"))
        .join("");
      const extension = path.match(/\.[a-z0-9]{1,10}$/i)?.[0].toLowerCase() || ".bin";
      const imageName = `${hash}${extension}`;
      await uploadDriveFile(accessToken, imagesFolder.id, imageName, data.type || "application/octet-stream", imageBytes);
      return { path, file: `images/${imageName}`, sha256: hash, bytes: imageBytes.length };
    },
  );

  await saveJsonFile(accessToken, storageFolder.id, "image-manifest.json", {
    format: "nfc-unassigned-storage-images-v1",
    created_at_utc: new Date().toISOString(),
    project_ref: new URL(supabaseUrl).hostname.split(".")[0],
    bucket_id: "images",
    objects,
  });
  return { image_count: objects.length, folder_url: `https://drive.google.com/drive/folders/${backupFolder.id}` };
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") {
    if (!isAllowedOrigin(origin)) return new Response(null, { status: 403 });
    const headers = new Headers(corsHeaders);
    if (origin) headers.set("Access-Control-Allow-Origin", origin);
    return new Response("ok", { headers });
  }
  if (!isAllowedOrigin(origin)) return jsonResponse({ error: "Origin not allowed." }, 403, null);
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405, origin);

  const authorization = request.headers.get("authorization") || "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return jsonResponse({ error: "Sign in as a super administrator." }, 401, origin);

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userResult, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userResult.user) {
    return jsonResponse({ error: "Your session is invalid or expired." }, 401, origin);
  }

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: admin, error: adminError } = await serviceClient
    .from("super_admins")
    .select("user_id")
    .eq("user_id", userResult.user.id)
    .maybeSingle();
  if (adminError) return jsonResponse({ error: "Unable to verify super-admin access." }, 500, origin);
  if (!admin) return jsonResponse({ error: "Super-admin access is required." }, 403, origin);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400, origin);
  }
  if (!["backup_site", "backup_unassigned_images", "download_backup"].includes(String(body.action))) {
    return jsonResponse({ error: "Unsupported backup action." }, 400, origin);
  }

  try {
    if (body.action === "download_backup") {
      return await createDownloadBackup(serviceClient, origin);
    }
    const accessToken = await getDriveAccessToken();
    if (body.action === "backup_site") {
      const siteId = typeof body.site_id === "string" ? body.site_id.trim() : "";
      const result = await backupSiteToDrive(serviceClient, accessToken, siteId);
      return jsonResponse({ ok: true, ...result }, 200, origin);
    }
    const result = await backupUnassignedImages(serviceClient, accessToken);
    return jsonResponse({ ok: true, ...result }, 200, origin);
  } catch (backupError) {
    const message = backupError instanceof Error ? backupError.message : "An unexpected backup error occurred.";
    console.error("Google Drive backup failed:", message);
    return jsonResponse({ error: message }, 500, origin);
  }
});
