//! Disk-backed recovery snapshots and rolling history under `$APP_DATA_DIR/recovery/`.
//!
//! Each snapshot writes a new generation file (`<id>-g<gen>.fig`), flushes to disk, verifies its
//! SHA-256 digest, and atomically swaps `index.json` (keeping `index.prev.json` as a fallback).
//! At least one previous valid generation is retained per document; capacity pruning trims older
//! history generations and never deletes the sole remaining draft.

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_with::SerializeDisplay;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, Runtime, State};

const RECOVERY_DIR: &str = "recovery";
const INDEX_FILE: &str = "index.json";
const INDEX_PREV_FILE: &str = "index.prev.json";
const MIGRATION_BACKUP_DIR: &str = "migrations";
const CURRENT_SCHEMA_VERSION: u32 = 1;
const MAX_ID_LENGTH: usize = 128;
/// Soft cap for older history generations (256 MiB); never trims the sole remaining draft.
const MAX_HISTORY_BYTES: u64 = 256 * 1024 * 1024;
/// Maximum previous generations kept per document beyond the current one.
const MAX_PREVIOUS_GENERATIONS_PER_DOC: usize = 3;

#[derive(Default)]
pub struct RecoveryLock(Mutex<()>);

#[derive(Debug, thiserror::Error, SerializeDisplay)]
pub enum RecoveryError {
    #[error("App data directory is unavailable")]
    Unavailable,
    #[error("Invalid recovery snapshot identifier")]
    InvalidId,
    #[error("Recovery storage I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Recovery index serialization error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("Recovery snapshot checksum mismatch")]
    ChecksumMismatch,
    #[error("Unsupported recovery index schema version {0}; restore from backup before downgrading")]
    UnsupportedSchema(u32),
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecoverySnapshotScope {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub account_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub server_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workspace_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub document_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_revision: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct GenerationRecord {
    generation: u64,
    file_name: String,
    byte_length: usize,
    sha256: String,
    updated_at: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct StoredEntry {
    id: String,
    session_id: String,
    document_name: String,
    updated_at: String,
    byte_length: usize,
    sha256: String,
    format_version: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    scope: Option<RecoverySnapshotScope>,
    current: GenerationRecord,
    #[serde(default)]
    previous: Vec<GenerationRecord>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cover_file: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct RecoveryIndex {
    schema_version: u32,
    entries: BTreeMap<String, StoredEntry>,
}

impl Default for RecoveryIndex {
    fn default() -> Self {
        Self {
            schema_version: CURRENT_SCHEMA_VERSION,
            entries: BTreeMap::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoverySnapshotMeta {
    pub id: String,
    pub session_id: String,
    pub document_name: String,
    pub updated_at: String,
    pub byte_length: usize,
    pub format_version: u32,
    pub sha256: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scope: Option<RecoverySnapshotScope>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoverySnapshotData {
    #[serde(flatten)]
    pub meta: RecoverySnapshotMeta,
    pub fig_bytes: Vec<u8>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryWriteInput {
    pub id: String,
    pub session_id: String,
    pub document_name: String,
    pub updated_at: String,
    pub fig_bytes: Vec<u8>,
    pub cover: Option<Vec<u8>>,
    pub scope: Option<RecoverySnapshotScope>,
}

impl From<&StoredEntry> for RecoverySnapshotMeta {
    fn from(entry: &StoredEntry) -> Self {
        Self {
            id: entry.id.clone(),
            session_id: entry.session_id.clone(),
            document_name: entry.document_name.clone(),
            updated_at: entry.updated_at.clone(),
            byte_length: entry.byte_length,
            format_version: entry.format_version,
            sha256: entry.sha256.clone(),
            scope: entry.scope.clone(),
        }
    }
}

fn validate_id(id: &str) -> Result<(), RecoveryError> {
    if id.is_empty()
        || id.len() > MAX_ID_LENGTH
        || !id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
    {
        return Err(RecoveryError::InvalidId);
    }
    Ok(())
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}

fn atomic_write_bytes(path: &Path, bytes: &[u8]) -> Result<(), RecoveryError> {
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

fn recovery_root<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, RecoveryError> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| RecoveryError::Unavailable)?;
    Ok(dir.join(RECOVERY_DIR))
}

/// Loads `index.json`, falling back to `index.prev.json` or rebuilding from `.fig` files on disk
/// so an unreadable index never silently drops unsaved drafts.
fn load_or_rebuild_index(root: &Path) -> Result<RecoveryIndex, RecoveryError> {
    let primary = root.join(INDEX_FILE);
    let backup = root.join(INDEX_PREV_FILE);

    for candidate in [&primary, &backup] {
        if let Ok(bytes) = fs::read(candidate) {
            if let Ok(index) = serde_json::from_slice::<RecoveryIndex>(&bytes) {
                if index.schema_version > CURRENT_SCHEMA_VERSION {
                    return Err(RecoveryError::UnsupportedSchema(index.schema_version));
                }
                return Ok(index);
            }
        }
    }

    // Both indexes are missing or damaged: rebuild from any `.fig` files already on disk.
    let mut rebuilt = RecoveryIndex::default();
    if let Ok(read_dir) = fs::read_dir(root) {
        for entry in read_dir.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("fig") {
                continue;
            }
            let Some(file_name) = path.file_name().and_then(|n| n.to_str()).map(str::to_owned)
            else {
                continue;
            };
            let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let (doc_id, generation) = parse_generation_stem(stem);
            if validate_id(&doc_id).is_err() {
                continue;
            }
            let Ok(bytes) = fs::read(&path) else {
                continue;
            };
            let digest = sha256_hex(&bytes);
            let record = GenerationRecord {
                generation,
                file_name,
                byte_length: bytes.len(),
                sha256: digest.clone(),
                updated_at: String::new(),
            };
            rebuilt
                .entries
                .entry(doc_id.clone())
                .and_modify(|existing| {
                    if generation > existing.current.generation {
                        let prev = std::mem::replace(&mut existing.current, record.clone());
                        existing.byte_length = record.byte_length;
                        existing.sha256 = record.sha256.clone();
                        existing.previous.insert(0, prev);
                    } else {
                        existing.previous.push(record.clone());
                    }
                })
                .or_insert_with(|| StoredEntry {
                    id: doc_id.clone(),
                    session_id: "recovered-from-disk".to_owned(),
                    document_name: format!("Recovered {doc_id}"),
                    updated_at: String::new(),
                    byte_length: bytes.len(),
                    sha256: digest,
                    format_version: 1,
                    scope: None,
                    current: record,
                    previous: Vec::new(),
                    cover_file: None,
                });
        }
    }

    if !rebuilt.entries.is_empty() {
        let _ = persist_index(root, &rebuilt);
    }
    Ok(rebuilt)
}

fn parse_generation_stem(stem: &str) -> (String, u64) {
    if let Some((prefix, gen_str)) = stem.rsplit_once("-g") {
        if let Ok(gen_num) = gen_str.parse::<u64>() {
            return (prefix.to_owned(), gen_num);
        }
    }
    (stem.to_owned(), 1)
}

fn persist_index(root: &Path, index: &RecoveryIndex) -> Result<(), RecoveryError> {
    fs::create_dir_all(root)?;
    let primary = root.join(INDEX_FILE);
    let backup = root.join(INDEX_PREV_FILE);
    if let Ok(existing) = fs::read(&primary) {
        let _ = atomic_write_bytes(&backup, &existing);
    }
    let json = serde_json::to_vec_pretty(index)?;
    atomic_write_bytes(&primary, &json)
}

/// Creates a pre-migration consistency backup of `index.json` under `migrations/`.
#[allow(dead_code)]
pub fn backup_index_before_migration(root: &Path, tag: &str) -> Result<Option<PathBuf>, RecoveryError> {
    let primary = root.join(INDEX_FILE);
    let Ok(bytes) = fs::read(&primary) else {
        return Ok(None);
    };
    let backup_dir = root.join(MIGRATION_BACKUP_DIR);
    fs::create_dir_all(&backup_dir)?;
    let dest = backup_dir.join(format!("index-{tag}.json"));
    atomic_write_bytes(&dest, &bytes)?;
    Ok(Some(dest))
}

fn prune_history(root: &Path, index: &mut RecoveryIndex) {
    // 1. Cap per-document previous generations (always keeping at least 1 previous when present).
    for entry in index.entries.values_mut() {
        while entry.previous.len() > MAX_PREVIOUS_GENERATIONS_PER_DOC {
            if let Some(removed) = entry.previous.pop() {
                let _ = fs::remove_file(root.join(&removed.file_name));
            }
        }
    }

    // 2. Enforce soft capacity cap across older history generations only.
    // Never delete `current` (the sole remaining unsaved draft) or the last previous copy if total
    // history is already minimal.
    let mut total_history_bytes: u64 = index
        .entries
        .values()
        .flat_map(|e| e.previous.iter())
        .map(|g| g.byte_length as u64)
        .sum();

    while total_history_bytes > MAX_HISTORY_BYTES {
        let victim = index
            .entries
            .iter()
            .filter(|(_, e)| e.previous.len() > 1)
            .min_by(|(_, a), (_, b)| {
                let a_old = a.previous.last().map(|g| g.updated_at.as_str()).unwrap_or("");
                let b_old = b.previous.last().map(|g| g.updated_at.as_str()).unwrap_or("");
                a_old.cmp(b_old)
            })
            .map(|(id, _)| id.clone());

        let Some(victim_id) = victim else {
            break;
        };
        if let Some(entry) = index.entries.get_mut(&victim_id) {
            if let Some(removed) = entry.previous.pop() {
                total_history_bytes = total_history_bytes.saturating_sub(removed.byte_length as u64);
                let _ = fs::remove_file(root.join(&removed.file_name));
            }
        }
    }
}

fn list_in(root: &Path) -> Result<Vec<RecoverySnapshotMeta>, RecoveryError> {
    let index = load_or_rebuild_index(root)?;
    let mut rows: Vec<RecoverySnapshotMeta> = index.entries.values().map(Into::into).collect();
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(rows)
}

fn read_verified_generation(root: &Path, record: &GenerationRecord) -> Option<Vec<u8>> {
    let bytes = fs::read(root.join(&record.file_name)).ok()?;
    if bytes.len() != record.byte_length {
        return None;
    }
    if sha256_hex(&bytes) != record.sha256 {
        return None;
    }
    Some(bytes)
}

fn read_in(root: &Path, id: &str) -> Result<Option<RecoverySnapshotData>, RecoveryError> {
    validate_id(id)?;
    let index = load_or_rebuild_index(root)?;
    let Some(entry) = index.entries.get(id) else {
        return Ok(None);
    };

    if let Some(bytes) = read_verified_generation(root, &entry.current) {
        return Ok(Some(RecoverySnapshotData {
            meta: entry.into(),
            fig_bytes: bytes,
        }));
    }

    // Current generation is missing or corrupt: fall back to the newest verified previous version.
    for fallback in &entry.previous {
        if let Some(bytes) = read_verified_generation(root, fallback) {
            let mut meta: RecoverySnapshotMeta = entry.into();
            meta.byte_length = fallback.byte_length;
            meta.sha256 = fallback.sha256.clone();
            meta.updated_at = fallback.updated_at.clone();
            return Ok(Some(RecoverySnapshotData {
                meta,
                fig_bytes: bytes,
            }));
        }
    }

    Err(RecoveryError::ChecksumMismatch)
}

fn read_cover_in(root: &Path, id: &str) -> Result<Option<Vec<u8>>, RecoveryError> {
    validate_id(id)?;
    let index = load_or_rebuild_index(root)?;
    let Some(cover_file) = index
        .entries
        .get(id)
        .and_then(|entry| entry.cover_file.as_ref())
    else {
        return Ok(None);
    };
    match fs::read(root.join(cover_file)) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.into()),
    }
}

fn write_in(root: &Path, input: RecoveryWriteInput) -> Result<RecoverySnapshotMeta, RecoveryError> {
    validate_id(&input.id)?;
    fs::create_dir_all(root)?;
    let mut index = load_or_rebuild_index(root)?;

    let next_generation = index
        .entries
        .get(&input.id)
        .map(|entry| entry.current.generation.saturating_add(1))
        .unwrap_or(1);

    let file_name = format!("{}-g{}.fig", input.id, next_generation);
    let digest = sha256_hex(&input.fig_bytes);
    let dest = root.join(&file_name);
    atomic_write_bytes(&dest, &input.fig_bytes)?;

    // Read-back verification ensures the written bytes match the expected digest.
    let written = fs::read(&dest)?;
    if written.len() != input.fig_bytes.len() || sha256_hex(&written) != digest {
        let _ = fs::remove_file(&dest);
        return Err(RecoveryError::ChecksumMismatch);
    }

    let cover_file = if let Some(cover_bytes) = input.cover {
        let name = format!("{}.cover.png", input.id);
        atomic_write_bytes(&root.join(&name), &cover_bytes)?;
        Some(name)
    } else {
        if let Some(old_cover) = index
            .entries
            .get(&input.id)
            .and_then(|entry| entry.cover_file.clone())
        {
            let _ = fs::remove_file(root.join(old_cover));
        }
        None
    };

    let record = GenerationRecord {
        generation: next_generation,
        file_name,
        byte_length: input.fig_bytes.len(),
        sha256: digest.clone(),
        updated_at: input.updated_at.clone(),
    };

    let mut previous = index
        .entries
        .get(&input.id)
        .map(|entry| {
            let mut list = Vec::with_capacity(entry.previous.len() + 1);
            list.push(entry.current.clone());
            list.extend(entry.previous.iter().cloned());
            list
        })
        .unwrap_or_default();
    previous.truncate(MAX_PREVIOUS_GENERATIONS_PER_DOC);

    let name = if input.document_name.trim().is_empty() {
        "Untitled".to_owned()
    } else {
        input.document_name
    };

    let stored = StoredEntry {
        id: input.id.clone(),
        session_id: input.session_id,
        document_name: name,
        updated_at: input.updated_at,
        byte_length: input.fig_bytes.len(),
        sha256: digest,
        format_version: 1,
        scope: input.scope,
        current: record,
        previous,
        cover_file,
    };

    let meta: RecoverySnapshotMeta = (&stored).into();
    index.entries.insert(input.id, stored);
    prune_history(root, &mut index);
    persist_index(root, &index)?;
    Ok(meta)
}

fn remove_in(root: &Path, id: &str) -> Result<(), RecoveryError> {
    validate_id(id)?;
    let mut index = load_or_rebuild_index(root)?;
    let Some(removed) = index.entries.remove(id) else {
        return Ok(());
    };
    let _ = fs::remove_file(root.join(&removed.current.file_name));
    for prev in removed.previous {
        let _ = fs::remove_file(root.join(&prev.file_name));
    }
    if let Some(cover) = removed.cover_file {
        let _ = fs::remove_file(root.join(cover));
    }
    persist_index(root, &index)
}

fn claim_in(root: &Path, id: &str, session_id: String) -> Result<(), RecoveryError> {
    validate_id(id)?;
    let mut index = load_or_rebuild_index(root)?;
    let Some(entry) = index.entries.get_mut(id) else {
        return Ok(());
    };
    entry.session_id = session_id;
    persist_index(root, &index)
}

fn clear_in(root: &Path) -> Result<(), RecoveryError> {
    let mut index = load_or_rebuild_index(root)?;
    for entry in index.entries.values() {
        let _ = fs::remove_file(root.join(&entry.current.file_name));
        for prev in &entry.previous {
            let _ = fs::remove_file(root.join(&prev.file_name));
        }
        if let Some(cover) = &entry.cover_file {
            let _ = fs::remove_file(root.join(cover));
        }
    }
    index.entries.clear();
    persist_index(root, &index)
}

#[tauri::command]
pub fn recovery_list<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, RecoveryLock>,
) -> Result<Vec<RecoverySnapshotMeta>, RecoveryError> {
    let _guard = lock.0.lock();
    list_in(&recovery_root(&app)?)
}

#[tauri::command]
pub fn recovery_read<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, RecoveryLock>,
    id: String,
) -> Result<Option<RecoverySnapshotData>, RecoveryError> {
    let _guard = lock.0.lock();
    read_in(&recovery_root(&app)?, &id)
}

#[tauri::command]
pub fn recovery_read_cover<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, RecoveryLock>,
    id: String,
) -> Result<Option<Vec<u8>>, RecoveryError> {
    let _guard = lock.0.lock();
    read_cover_in(&recovery_root(&app)?, &id)
}

#[tauri::command]
pub fn recovery_write<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, RecoveryLock>,
    input: RecoveryWriteInput,
) -> Result<RecoverySnapshotMeta, RecoveryError> {
    let _guard = lock.0.lock();
    write_in(&recovery_root(&app)?, input)
}

#[tauri::command]
pub fn recovery_remove<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, RecoveryLock>,
    id: String,
) -> Result<(), RecoveryError> {
    let _guard = lock.0.lock();
    remove_in(&recovery_root(&app)?, &id)
}

#[tauri::command]
pub fn recovery_claim<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, RecoveryLock>,
    id: String,
    session_id: String,
) -> Result<(), RecoveryError> {
    let _guard = lock.0.lock();
    claim_in(&recovery_root(&app)?, &id, session_id)
}

#[tauri::command]
pub fn recovery_clear<R: Runtime>(
    app: AppHandle<R>,
    lock: State<'_, RecoveryLock>,
) -> Result<(), RecoveryError> {
    let _guard = lock.0.lock();
    clear_in(&recovery_root(&app)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn sample_input(id: &str, bytes: &[u8], updated_at: &str) -> RecoveryWriteInput {
        RecoveryWriteInput {
            id: id.to_owned(),
            session_id: "sess-1".to_owned(),
            document_name: "Draft A".to_owned(),
            updated_at: updated_at.to_owned(),
            fig_bytes: bytes.to_vec(),
            cover: None,
            scope: None,
        }
    }

    #[test]
    fn writes_verifies_and_reads_snapshot() {
        let dir = TempDir::new().unwrap();
        let meta = write_in(dir.path(), sample_input("doc-1", b"fig-v1", "2026-12-19T00:00:00Z"))
            .unwrap();
        assert_eq!(meta.byte_length, 6);
        let read = read_in(dir.path(), "doc-1").unwrap().unwrap();
        assert_eq!(read.fig_bytes, b"fig-v1");
        assert_eq!(read.meta.sha256, meta.sha256);
    }

    #[test]
    fn falls_back_to_previous_valid_generation_when_latest_is_corrupted() {
        let dir = TempDir::new().unwrap();
        write_in(dir.path(), sample_input("doc-1", b"fig-v1", "2026-12-19T00:00:01Z")).unwrap();
        write_in(dir.path(), sample_input("doc-1", b"fig-v2", "2026-12-19T00:00:02Z")).unwrap();

        // Corrupt generation 2 on disk.
        fs::write(dir.path().join("doc-1-g2.fig"), b"corrupt").unwrap();

        let recovered = read_in(dir.path(), "doc-1").unwrap().unwrap();
        assert_eq!(recovered.fig_bytes, b"fig-v1");
    }

    #[test]
    fn rebuilds_index_from_disk_when_index_files_are_corrupted() {
        let dir = TempDir::new().unwrap();
        write_in(dir.path(), sample_input("doc-9", b"hello-fig", "2026-12-19T00:00:01Z")).unwrap();
        fs::write(dir.path().join(INDEX_FILE), b"{not-json").unwrap();
        fs::write(dir.path().join(INDEX_PREV_FILE), b"{also-broken").unwrap();

        let listed = list_in(dir.path()).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].id, "doc-9");
        let read = read_in(dir.path(), "doc-9").unwrap().unwrap();
        assert_eq!(read.fig_bytes, b"hello-fig");
    }

    #[test]
    fn rejects_path_traversal_ids() {
        let dir = TempDir::new().unwrap();
        assert!(write_in(dir.path(), sample_input("../escape", b"x", "2026-12-19T00:00:00Z")).is_err());
        assert!(read_in(dir.path(), "a/b").is_err());
    }

    #[test]
    fn refuses_future_schema_version_instead_of_wiping() {
        let dir = TempDir::new().unwrap();
        fs::write(
            dir.path().join(INDEX_FILE),
            r#"{"schemaVersion":99,"entries":{}}"#,
        )
        .unwrap();
        let err = list_in(dir.path()).unwrap_err();
        assert!(matches!(err, RecoveryError::UnsupportedSchema(99)));
    }
}
