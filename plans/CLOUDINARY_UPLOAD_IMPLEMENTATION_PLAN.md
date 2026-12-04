# Cloudinary Upload Implementation Plan

**Status:** Approved for implementation planning; no Cloudinary code or database migration has been applied  
**Scope:** Backend upload service and the existing frontend upload callers  
**Database:** Preserve the existing PostgreSQL database and all current rows. Use the migration tooling already added; never enable TypeORM synchronization.

## Current verified baseline

- The API currently exposes `POST /files/uploadImages` and `DELETE /files/DeleteFile/:id`.
- Uploads use Multer disk storage under `./uploads`, accept up to five files at 3 MB each, and currently filter by filename extension.
- Upload callers include restaurant and menu create/edit screens. Preserve their current routes, query parameters, form field name, and response envelope.
- Restaurant/menu resource ownership is enforced in `FilesService`. The controller permits `owner` and `admin` roles, but service checks prevent an admin from uploading to a resource they do not own. Keep this effective behavior; do not introduce an admin override.
- `DeleteFile` checks `UploadedByUserId`. Preserve that check.
- Existing clients read `file.Path`; keep it as the secure HTTPS URL for newly uploaded Cloudinary assets. Legacy rows may still point to local files.
- The `files` table uses the explicit table name `files`; its existing `Path`, `FileName`, `OriginalName`, and related columns must remain compatible.
- TypeORM synchronization is now disabled. `migrationsRun` is disabled at app startup. The existing database has not been connected to or modified by this implementation planning.
- `.env` is ignored. Never inspect, print, copy, or commit any credential values. The user will add newly rotated Cloudinary credentials locally.

## Approved decisions

1. Keep `POST /files/uploadImages` image-only: JPEG, PNG, or WebP input, with canonical WebP output.
2. Verify Cloudinary's returned asset `format` is `webp`; a WebP delivery transformation alone does not satisfy the requirement.
3. Keep the existing effective resource ownership and file-uploader authorization checks. No admin bypass.
4. Add nullable Cloudinary metadata to `Files`: `publicId`, `resourceType`, `format`, `width`, `height`, and `storageProvider`. Preserve legacy rows by leaving these fields null.
5. Use additive reversible migrations. Do not rely on `synchronize`, auto-run migrations during app startup, or apply schema changes to production as part of implementation.
6. Store Cloudinary secrets only in the backend process environment. Keep `.env.example` values empty.
7. Store assets under server-generated module/entity paths, validated from actual ownership:
   - `dinespace/restaurants/{restaurantId}/{logo|cover|gallery}`
   - `dinespace/menu-items/{menuId}`
   - `dinespace/users/{userId}` only if an existing supported upload flow requires an unassociated image.

## Implementation sequence

### Phase 0 — Verify the existing contracts

- Re-read the current files controller/service/entity/module and all frontend callers.
- Record each request method, URL, query parameters, multipart field name, response envelope, and `Path` usage.
- Confirm resource authorization and identify the current logo, cover, gallery, and menu replacement behavior.
- Confirm installed TypeORM, Cloudinary SDK, Multer, and test versions. Read the official Cloudinary Node SDK documentation for streaming uploads and incoming transformations.
- Do not read or print `.env`. If credential presence must be checked, check only whether required names are configured, never their values.

**Gate:** No API, entity, authorization, or caller behavior is guessed.

### Phase 1 — Additive entity and migration

- Add six nullable metadata columns to `Files` using project naming/type conventions. Do not rename or change existing columns.
- Add one reversible `MigrationInterface` for the six nullable columns on the existing `files` table.
- `down()` removes only these newly added columns. Do not drop or rewrite tables or rows.
- Use the current migration infrastructure: `src/database/data-source.ts`, `synchronize: false`, and the `migration:*` scripts. Do not add a competing TypeORM configuration.
- Inspect the generated/hand-authored SQL carefully. The migration must be additive, nullable, and preserve legacy file rows.
- Do not run `migration:run` against production. Apply first to a verified development/staging database after backup and explicit approval. The first migration also establishes the TypeORM migration history table; it is not a schema baseline migration.

**Gate:** Migration SQL only adds nullable columns and has a safe, scoped rollback. Existing application startup still does not run schema changes.

### Phase 2 — Server-side Cloudinary configuration and service

- Add the Cloudinary SDK dependency only after confirming it is absent.
- Configure the SDK on the backend using the existing Nest configuration conventions. Validate missing configuration without logging values.
- Add a focused Cloudinary service that wraps `upload_stream` and asset destruction. Keep provider details out of API responses.
- Use Cloudinary's supported **incoming transformation** option to convert the stored asset to WebP before storage. Verify `result.format === 'webp'` and `result.secure_url` is HTTPS. If the SDK/API cannot guarantee stored WebP for an input, fail safely rather than reporting success.
- Use `resource_type: 'image'`; do not accept PDFs or arbitrary raw files in this image endpoint.
- Use stable server-generated public IDs and entity-specific folders. Never let a user provide an arbitrary Cloudinary folder or public ID.

**Gate:** Cloudinary SDK is server-only; secrets are never serialized to client code, logs, or responses; conversion is verified against the provider response.

### Phase 3 — Validate and upload memory-backed files

- Replace disk storage with Multer `memoryStorage`; do not leave temporary upload files behind.
- Preserve the existing field name `file`, maximum of five files, and 3 MB per-file limit.
- Validate the declared MIME type against file signatures in the buffer:
  - JPEG: `image/jpeg` and JPEG signature.
  - PNG: `image/png` and PNG signature.
  - WebP: `image/webp` and RIFF/WEBP signature.
- Reject unsupported, mismatched, empty, or malformed uploads before Cloudinary.
- Keep original filenames safe and bounded for metadata only. Never use them to build provider folders or IDs.
- For a Cloudinary upload failure, return the existing project-standard failure envelope and do not save a successful file row.

**Gate:** Invalid bytes/MIME, empty content, oversized files, too many files, and unsupported formats are rejected; tests use mocked Cloudinary and no real uploads.

### Phase 4 — Database records, replacement, and deletion

- Map Cloudinary `secure_url` to the existing `Path` field. Map a safe display filename to `FileName`; populate `OriginalName`, `Size`, uploader/entity relations, and the new Cloudinary metadata.
- Continue serving legacy records that have null `publicId`/provider metadata.
- For replacement: upload new assets first; commit file rows, entity references, and soft-deletes in a database transaction; only after DB commit destroy old Cloudinary assets that are no longer referenced.
- On transaction failure, attempt to destroy newly uploaded Cloudinary assets. Preserve the prior DB state and old assets.
- On cleanup failure after a successful DB commit, keep the new upload successful, log a sanitized warning with safe identifiers, and report cleanup as pending without exposing provider messages or secrets. Do not return a failure that would encourage duplicate retries after commit.
- On `DeleteFile`, preserve the uploader authorization. Inspect all active entity references before provider deletion. Do not destroy an asset still referenced by an active row/entity. Handle legacy local rows using the existing behavior.
- Never silently swallow cleanup errors; log/report them safely. Avoid logging request bodies, tokens, file contents, or provider credentials.

**Gate:** Failure/retry behavior cannot delete the prior valid image or leave active references pointing at destroyed assets; response shape and `Path` consumers remain compatible.

### Phase 5 — Frontend compatibility and tests

- Preserve all current upload callers, API routes, multipart name, query values, and `Result` handling.
- Add Cloudinary host to `next.config.ts` remote image patterns only if current components use Next Image and require it. Do not change unrelated image rendering.
- Keep optional metadata in frontend interfaces only if needed; existing reads of `Path` must continue to work for both legacy and Cloudinary rows.
- Add focused backend tests for signature/MIME validation, limits, authorization, upload success/failure, verified WebP response, rollback after DB failure, cleanup failure after commit, replacement, and deletion of legacy/provider-backed files. Mock Cloudinary and repositories; do not upload real files.
- Run focused tests, targeted ESLint without `--fix`, and backend build.
- Do not run real Cloudinary uploads or real payment/business operations during validation.

**Gate:** Existing callers remain compatible; focused tests, lint, and build pass or have specific documented blockers.

## Migration and deployment runbook

1. Keep TypeORM `synchronize: false` and `migrationsRun: false`.
2. Ensure a verified non-production database has the existing schema before migration generation/testing. Never point migration generation or execution at an uncertain or production target.
3. Review the migration SQL. Confirm only nullable metadata columns are added to `files`; legacy rows remain unchanged.
4. Back up the target database and apply the migration to staging with `npm run migration:run`.
5. Verify the migration history and table columns, then test old and new file records.
6. Production deployment requires a verified backup and a separately approved `npm run migration:run:prod` step before deploying the application version that expects the new columns.
7. User supplies freshly rotated Cloudinary settings manually in the ignored backend `.env` or deployment secret manager. Do not put credential values in chat, plans, prompts, tests, or `.env.example`.

If migration generation requires a database whose identity/schema cannot be confirmed, stop and request a safe staging/local target. Do not use `synchronize`, `migration:run --fake`, or manual production SQL as a shortcut.

## Copy/paste prompt for Gemini 4 Neon

```text
Implement the approved Cloudinary image-upload plan in
`DineSpace/plans/CLOUDINARY_UPLOAD_IMPLEMENTATION_PLAN.md`.
Work in the existing DineSpace backend and only the frontend files required to
preserve current upload behavior. Follow the phases in order and stop at each
gate if a contract, schema, authorization rule, or provider behavior is unclear.

Before editing:
1. Read this plan and current project instructions.
2. Inspect the existing files controller/service/entity/module, current
   TypeORM DataSource and migration scripts, frontend upload callers, and tests.
3. Read Cloudinary's official Node SDK documentation for upload_stream and
   incoming WebP conversion. Confirm the returned resource format is the
   stored asset format, not only a delivery transformation.
4. Do not read, print, copy, or otherwise expose any `.env` credential values.
   The user will manually add freshly rotated credentials locally. Only use
   empty placeholders in `.env.example`.

NON-NEGOTIABLE:
- Keep POST /files/uploadImages, DELETE /files/DeleteFile/:id, query parameters,
  multipart field `file`, response envelope, and existing `Path` consumers.
- Accept only verified JPEG, PNG, and WebP image inputs at the existing 3 MB
  per-file / 5-file limits. Convert the stored asset to WebP and verify the
  Cloudinary result format is `webp`.
- Keep current effective resource ownership checks and the uploader check for
  deletion. Do not add an admin override.
- Add only nullable Cloudinary metadata columns. Preserve existing file rows and
  local-file compatibility. Never enable TypeORM synchronize or automatic
  migrations at application startup.
- Use the existing migration DataSource and scripts. Create one reversible
  additive migration. Do not run migrations against production or an uncertain
  database. Stop for confirmation if the safe local/staging database target
  cannot be established. Never use migration:run --fake.
- Upload replacements before changing DB references. Commit DB changes before
  destroying old assets; ensure no active reference remains. On DB failure,
  preserve old assets and clean up new uploads where possible. After DB commit,
  cleanup failure must not turn a successful upload into a retry-inducing API
  failure; log a sanitized warning and report cleanup pending safely.
- Never expose Cloudinary credentials, provider exception details, file bytes,
  tokens, or secrets in client responses/logs.
- Mock Cloudinary in tests. No real uploads, production database mutations,
  or destructive business operations.

Implement and verify one phase at a time:
1. Contract audit and dependency/config confirmation.
2. Nullable entity fields and additive reversible migration.
3. Server-only Cloudinary service and verified WebP transformation.
4. Memory upload storage and MIME/signature/size/count validation.
5. Transaction-safe database references, replacement, and deletion including
   legacy file rows.
6. Frontend compatibility, focused mocked tests, targeted ESLint, and build.

Before applying any migration, show its SQL and confirm it only adds the
approved nullable fields. Stop without applying it unless the target is
confirmed non-production and the user explicitly approves applying it.
At completion report changed files, migration SQL summary, tests/build/lint,
any migration that remains unapplied, and unresolved cleanup/deployment risks.
```
