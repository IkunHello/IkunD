//! Managed local workspace vault under `$APP_DATA_DIR/vault/`.
//!
//! Each document lives in its own folder (`vault/<docId>/document.fig`, `meta.json`, `cover.png`),
//! completely isolated from the application binary and WebView cache so updates or reinstalls
//! never touch user designs. Writes use temp-file + `sync_all()` + SHA-256 read-back verification
//! + atomic rename.

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_with::SerializeDisplay;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, Runtime, State};

const VAULT_DIR: &str = "vault";
const DOC_FILE: &str = "document.fig";
const META_FILE: &str = "meta.json";
const COVER_FILE: &str = "cover.png";
const MAX_ID_LENGTH: usize = 128;

#[derive(Default)]
pub struct VaultLock(Mutex<()>);

impl VaultLock {
    pub(crate) fn lock(&self) -> parking_lot::MutexGuard<'_, ()> {
        self.0.lock()
    }
}

#[derive(Debug, thiserror::Error, SerializeDisplay)]
pub enum VaultError {
    #[error("App data directory is unavailable")]
    Unavailable,
    #[error("Invalid vault document identifier")]
    InvalidId,
    #[error("Vault storage I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Vault metadata serialization error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("Vault document failed SHA-256 integrity verification")]
    ChecksumMismatch,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VaultDocumentMeta {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub created_at: String,
    pub updated_at: String,
    pub byte_length: usize,
    pub sha256: String,
    #[serde(default = "default_sync_status")]
    pub sync_status: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub remote_version_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub remote_version_file: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub remote_sha256: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub remote_updated_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conflict_of: Option<String>,
}

fn default_sync_status() -> String {
    "local".to_owned()
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultDocumentData {
    #[serde(flatten)]
    pub meta: VaultDocumentMeta,
    pub fig_bytes: Vec<u8>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultWriteInput {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub updated_at: String,
    pub fig_bytes: Vec<u8>,
    pub cover: Option<Vec<u8>>,
    pub sync_status: Option<String>,
    pub remote_version_id: Option<String>,
    pub remote_version_file: Option<String>,
    pub remote_sha256: Option<String>,
    pub remote_updated_at: Option<String>,
    pub conflict_of: Option<String>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultMetaPatch {
    pub id: String,
    pub name: Option<String>,
    pub sync_status: Option<String>,
    pub remote_version_id: Option<String>,
    pub remote_version_file: Option<String>,
    pub remote_sha256: Option<String>,
    pub remote_updated_at: Option<String>,
    pub conflict_of: Option<String>,
}

pub fn validate_doc_id(id: &str) -> Result<(), VaultError> {
    if id.is_empty()
        || id.len() > MAX_ID_LENGTH
        || !id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
    {
        return Err(VaultError::InvalidId);
    }
    Ok(())
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}

pub(crate) fn atomic_write_bytes(path: &Path, bytes: &[u8]) -> Result<(), VaultError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension(format!(
        "{}.tmp",
        path.extension().and_then(|e| e.to_str()).unwrap_or("dat")
    ));
    let mut file = File::create(&tmp)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    #[cfg(windows)]
    if path.exists() {
        let _ = fs::remove_file(path);
    }
    fs::rename(&tmp, path)?;
    Ok(())
}

pub fn vault_root<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, VaultError> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| VaultError::Unavailable)?;
    Ok(dir.join(VAULT_DIR))
}

pub fn doc_fig_path(root: &Path, id: &str) -> PathBuf {
    root.join(id).join(DOC_FILE)
}

pub fn doc_cover_path(root: &Path, id: &str) -> PathBuf {
    root.join(id).join(COVER_FILE)
}

fn list_in(root: &Path) -> Result<Vec<VaultDocumentMeta>, VaultError> {
    let Ok(entries) = fs::read_dir(root) else {
        return Ok(Vec::new());
    };
    let mut list = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let meta_path = path.join(META_FILE);
        let Ok(bytes) = fs::read(&meta_path) else {
            continue;
        };
        if let Ok(meta) = serde_json::from_slice::<VaultDocumentMeta>(&bytes) {
            list.push(meta);
        }
    }
    list.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(list)
}

pub(crate) fn read_in(root: &Path, id: &str) -> Result<Option<VaultDocumentData>, VaultError> {
    validate_doc_id(id)?;
    let dir = root.join(id);
    let Ok(meta_bytes) = fs::read(dir.join(META_FILE)) else {
        return Ok(None);
    };
    let meta: VaultDocumentMeta = serde_json::from_slice(&meta_bytes)?;
    let Ok(fig_bytes) = fs::read(dir.join(DOC_FILE)) else {
        return Ok(None);
    };
    if !meta.sha256.is_empty() && sha256_hex(&fig_bytes) != meta.sha256 {
        return Err(VaultError::ChecksumMismatch);
    }
    Ok(Some(VaultDocumentData { meta, fig_bytes }))
}

pub(crate) fn read_cover_in(root: &Path, id: &str) -> Result<Option<Vec<u8>>, VaultError> {
    validate_doc_id(id)?;
    match fs::read(root.join(id).join(COVER_FILE)) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.into()),
    }
}

pub(crate) fn write_in(root: &Path, input: VaultWriteInput) -> Result<VaultDocumentMeta, VaultError> {
    validate_doc_id(&input.id)?;
    let dir = root.join(&input.id);
    fs::create_dir_all(&dir)?;

    let existing_meta = fs::read(dir.join(META_FILE))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<VaultDocumentMeta>(&bytes).ok());

    let digest = sha256_hex(&input.fig_bytes);
    let fig_path = dir.join(DOC_FILE);
    atomic_write_bytes(&fig_path, &input.fig_bytes)?;

    let verified = fs::read(&fig_path)?;
    if verified.len() != input.fig_bytes.len() || sha256_hex(&verified) != digest {
        return Err(VaultError::ChecksumMismatch);
    }

    if let Some(cover_bytes) = input.cover {
        atomic_write_bytes(&dir.join(COVER_FILE), &cover_bytes)?;
    }

    let created_at = existing_meta
        .as_ref()
        .map(|m| m.created_at.clone())
        .unwrap_or_else(|| input.updated_at.clone());

    let name = if input.name.trim().is_empty() {
        "Untitled".to_owned()
    } else {
        input.name
    };

    let meta = VaultDocumentMeta {
        id: input.id,
        name,
        kind: input.kind,
        created_at,
        updated_at: input.updated_at,
        byte_length: input.fig_bytes.len(),
        sha256: digest,
        sync_status: input.sync_status.unwrap_or_else(|| {
            existing_meta
                .as_ref()
                .map(|m| {
                    if m.sync_status == "synced" {
                        "pending".to_owned()
                    } else {
                        m.sync_status.clone()
                    }
                })
                .unwrap_or_else(default_sync_status)
        }),
        remote_version_id: input
            .remote_version_id
            .or_else(|| existing_meta.as_ref().and_then(|m| m.remote_version_id.clone())),
        remote_version_file: input.remote_version_file.or_else(|| {
            existing_meta
                .as_ref()
                .and_then(|m| m.remote_version_file.clone())
        }),
        remote_sha256: input
            .remote_sha256
            .or_else(|| existing_meta.as_ref().and_then(|m| m.remote_sha256.clone())),
        remote_updated_at: input
            .remote_updated_at
            .or_else(|| existing_meta.as_ref().and_then(|m| m.remote_updated_at.clone())),
        conflict_of: input
            .conflict_of
            .or_else(|| existing_meta.as_ref().and_then(|m| m.conflict_of.clone())),
    };

    let meta_json = serde_json::to_vec_pretty(&meta)?;
    atomic_write_bytes(&dir.join(META_FILE), &meta_json)?;
    Ok(meta)
}

pub(crate) fn patch_meta_in(
    root: &Path,
    patch: VaultMetaPatch,
) -> Result<Option<VaultDocumentMeta>, VaultError> {
    validate_doc_id(&patch.id)?;
    let dir = root.join(&patch.id);
    let meta_path = dir.join(META_FILE);
    let Ok(bytes) = fs::read(&meta_path) else {
        return Ok(None);
    };
    let mut meta: VaultDocumentMeta = serde_json::from_slice(&bytes)?;
    if let Some(name) = patch.name.filter(|n| !n.trim().is_empty()) {
        meta.name = name;
    }
    if let Some(status) = patch.sync_status {
        meta.sync_status = status;
    }
    if let Some(v) = patch.remote_version_id {
        meta.remote_version_id = Some(v);
    }
    if let Some(f) = patch.remote_version_file {
        meta.remote_version_file = Some(f);
    }
    if let Some(s) = patch.remote_sha256 {
        meta.remote_sha256 = Some(s);
    }
    if let Some(u) = patch.remote_updated_at {
        meta.remote_updated_at = Some(u);
    }
    if let Some(c) = patch.conflict_of {
        meta.conflict_of = Some(c);
    }
    let meta_json = serde_json::to_vec_pretty(&meta)?;
    atomic_write_bytes(&meta_path, &meta_json)?;
    Ok(Some(meta))
}

fn remove_in(root: &Path, id: &str) -> Result<(), VaultError> {
    validate_doc_id(id)?;
    let dir = root.join(id);
    if dir.exists() {
        fs::remove_dir_all(dir)?;
    }
    Ok(())
}

#[tauri::command]
pub fn vault_dir<R: Runtime>(app: AppHandle<R>) -> Result<String, VaultError> {
    let dir = vault_root(&app)?;
    fs::create_dir_all(&dir)?;
    Ok(dir.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn vault_list<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, VaultLock>,
) -> Result<Vec<VaultDocumentMeta>, VaultError> {
    let _guard = lock.0.lock();
    list_in(&vault_root(&app)?)
}

#[tauri::command]
pub fn vault_read<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, VaultLock>,
    id: String,
) -> Result<Option<VaultDocumentData>, VaultError> {
    let _guard = lock.0.lock();
    read_in(&vault_root(&app)?, &id)
}

#[tauri::command]
pub fn vault_read_cover<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, VaultLock>,
    id: String,
) -> Result<Option<Vec<u8>>, VaultError> {
    let _guard = lock.0.lock();
    read_cover_in(&vault_root(&app)?, &id)
}

#[tauri::command]
pub fn vault_write<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, VaultLock>,
    input: VaultWriteInput,
) -> Result<VaultDocumentMeta, VaultError> {
    let _guard = lock.0.lock();
    write_in(&vault_root(&app)?, input)
}

#[tauri::command]
pub fn vault_patch_meta<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, VaultLock>,
    patch: VaultMetaPatch,
) -> Result<Option<VaultDocumentMeta>, VaultError> {
    let _guard = lock.0.lock();
    patch_meta_in(&vault_root(&app)?, patch)
}

#[tauri::command]
pub fn vault_remove<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, VaultLock>,
    id: String,
) -> Result<(), VaultError> {
    let _guard = lock.0.lock();
    remove_in(&vault_root(&app)?, &id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn sample(id: &str, bytes: &[u8]) -> VaultWriteInput {
        VaultWriteInput {
            id: id.to_owned(),
            name: "首页设计".to_owned(),
            kind: "design".to_owned(),
            updated_at: "2026-12-19T15:00:00Z".to_owned(),
            fig_bytes: bytes.to_vec(),
            cover: Some(vec![137, 80, 78, 71]),
            sync_status: None,
            remote_version_id: None,
            remote_version_file: None,
            remote_sha256: None,
            remote_updated_at: None,
            conflict_of: None,
        }
    }

    #[test]
    fn writes_verifies_reads_and_patches_vault_document() {
        let dir = TempDir::new().unwrap();
        let meta = write_in(dir.path(), sample("doc-101", b"fig-bytes-v1")).unwrap();
        assert_eq!(meta.name, "首页设计");
        assert_eq!(meta.sync_status, "local");

        let read = read_in(dir.path(), "doc-101").unwrap().unwrap();
        assert_eq!(read.fig_bytes, b"fig-bytes-v1");
        assert_eq!(read_cover_in(dir.path(), "doc-101").unwrap().unwrap(), vec![137, 80, 78, 71]);

        let patched = patch_meta_in(
            dir.path(),
            VaultMetaPatch {
                id: "doc-101".to_owned(),
                name: Some("首页设计 v2".to_owned()),
                sync_status: Some("synced".to_owned()),
                remote_version_id: Some("ver-1".to_owned()),
                remote_version_file: Some("20261219-ver-1.fig".to_owned()),
                remote_sha256: Some(meta.sha256.clone()),
                remote_updated_at: Some("2026-12-19T15:01:00Z".to_owned()),
                conflict_of: None,
            },
        )
        .unwrap()
        .unwrap();
        assert_eq!(patched.name, "首页设计 v2");
        assert_eq!(patched.sync_status, "synced");
    }

    #[test]
    fn detects_corrupted_fig_bytes_and_rejects_traversal() {
        let dir = TempDir::new().unwrap();
        write_in(dir.path(), sample("doc-202", b"original")).unwrap();
        fs::write(dir.path().join("doc-202").join(DOC_FILE), b"tampered").unwrap();
        assert!(matches!(
            read_in(dir.path(), "doc-202"),
            Err(VaultError::ChecksumMismatch)
        ));
        assert!(write_in(dir.path(), sample("../escape", b"x")).is_err());
    }
}
