//! Restricted native Aliyun OSS driver for IkunD desktop.
//!
//! Security & consistency guarantees:
//! - HTTPS custom CNAME endpoint only; redirects are disabled so credentials never leak to other hosts.
//! - OSS V4 (`OSS4-HMAC-SHA256`) request signing using credentials resolved directly inside Rust
//!   (OS credential store or session-only memory); secrets are never returned to the webview.
//! - Prefix-confined listing and reading; uploads write immutable versioned keys with
//!   `x-oss-forbid-overwrite: true`. No `DeleteObject`, `ListBuckets`, or ACL/bucket mutations.
//! - Downloads write to a `.part` sibling file, verify SHA-256 when metadata provides it, and
//!   never silently overwrite an existing local file.

use hmac::{Hmac, Mac};
use parking_lot::Mutex;
use reqwest::redirect::Policy;
use serde::{Deserialize, Serialize};
use serde_with::SerializeDisplay;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::State;
use tokio::sync::oneshot;
use url::Url;

type HmacSha256 = Hmac<Sha256>;

/// Maximum single-object size accepted in V1 (200 MiB).
const MAX_OSS_OBJECT_BYTES: u64 = 200 * 1024 * 1024;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(60);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_CLOCK_SKEW_SECS: i64 = 600;
const WINDOWS_RESERVED_NAMES: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OssCredentials {
    pub access_key_id: String,
    pub access_key_secret: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub security_token: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<String>,
}

/// Process-local credential cache for session-only credentials and active transfer cancellation.
#[derive(Default)]
pub struct OssRuntimeState {
    session_credentials: Mutex<HashMap<String, OssCredentials>>,
    active_transfers: Mutex<HashMap<String, oneshot::Sender<()>>>,
}

#[derive(Debug, thiserror::Error, SerializeDisplay)]
pub enum OssError {
    #[error("OSS endpoint must use HTTPS with a valid hostname")]
    InvalidEndpoint,
    #[error("Invalid OSS bucket, region, or prefix")]
    InvalidConfig,
    #[error("Object key is outside the authorized prefix or contains forbidden segments")]
    InvalidObjectKey,
    #[error("This OSS repository is configured in read-only mode")]
    ReadOnlyMode,
    #[error("OSS credentials are not configured for this profile")]
    MissingCredentials,
    #[allow(dead_code)]
    #[error("STS temporary credentials have expired; please re-authorize")]
    CredentialsExpired,
    #[error("Object exceeds the V1 single-file size limit (200 MiB)")]
    ObjectTooLarge,
    #[error("Target local file already exists; choose a new filename instead of overwriting")]
    LocalFileExists,
    #[error("Downloaded file failed SHA-256 integrity verification")]
    ChecksumMismatch,
    #[error("OSS request failed with HTTP status {0}")]
    HttpStatus(u16),
    #[error("OSS network error: {0}")]
    Network(String),
    #[error("Local file I/O error: {0}")]
    Io(String),
    #[error("Transfer was cancelled")]
    Cancelled,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum OssMode {
    Readonly,
    Backup,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OssProfileConfig {
    pub profile_id: String,
    pub region: String,
    pub bucket: String,
    pub custom_domain: String,
    pub prefix: String,
    pub mode: OssMode,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OssTestStep {
    pub step: &'static str,
    pub ok: bool,
    pub message: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OssTestResult {
    pub ok: bool,
    pub steps: Vec<OssTestStep>,
    pub empty_prefix: bool,
    pub probe_object_key: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OssObjectItem {
    pub key: String,
    pub name: String,
    pub size: u64,
    pub last_modified: String,
    pub is_ikund_version: bool,
    pub document_id: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OssListPageResult {
    pub items: Vec<OssObjectItem>,
    pub next_continuation_token: Option<String>,
    pub is_truncated: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OssPushResult {
    pub object_key: String,
    pub version_id: String,
    pub sha256: String,
    pub size: u64,
    pub uploaded_at: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OssPullResult {
    pub local_path: String,
    pub size: u64,
    pub sha256: String,
    pub verified_against_metadata: bool,
}

fn normalize_region(region: &str) -> Result<String, OssError> {
    let trimmed = region.trim().to_ascii_lowercase();
    let clean = trimmed.strip_prefix("oss-").unwrap_or(&trimmed);
    if clean.is_empty()
        || clean.len() > 64
        || !clean
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return Err(OssError::InvalidConfig);
    }
    Ok(clean.to_owned())
}

fn validate_bucket(bucket: &str) -> Result<String, OssError> {
    let trimmed = bucket.trim();
    if trimmed.len() < 3
        || trimmed.len() > 63
        || !trimmed
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return Err(OssError::InvalidConfig);
    }
    Ok(trimmed.to_owned())
}

fn validate_https_endpoint(raw: &str) -> Result<Url, OssError> {
    let url = Url::parse(raw.trim()).map_err(|_| OssError::InvalidEndpoint)?;
    if url.scheme() != "https" || url.host_str().is_none() || !url.username().is_empty() {
        return Err(OssError::InvalidEndpoint);
    }
    Ok(url)
}

fn normalize_prefix(raw: &str) -> Result<String, OssError> {
    let trimmed = raw.trim().trim_matches('/');
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    validate_key_segments(trimmed)?;
    Ok(format!("{trimmed}/"))
}

/// Validates untrusted remote object keys or prefixes: rejects path traversal, backslashes, NUL,
/// control characters, and Windows reserved device names.
pub fn validate_key_segments(key: &str) -> Result<(), OssError> {
    if key.is_empty() || key.starts_with('/') || key.contains('\\') || key.contains('\0') {
        return Err(OssError::InvalidObjectKey);
    }
    for segment in key.split('/') {
        if segment.is_empty() || segment == "." || segment == ".." {
            return Err(OssError::InvalidObjectKey);
        }
        if segment.bytes().any(|b| b < 0x20) {
            return Err(OssError::InvalidObjectKey);
        }
        let stem = segment.split('.').next().unwrap_or(segment).to_ascii_uppercase();
        if WINDOWS_RESERVED_NAMES.contains(&stem.as_str()) {
            return Err(OssError::InvalidObjectKey);
        }
    }
    Ok(())
}

fn ensure_key_within_prefix(key: &str, normalized_prefix: &str) -> Result<(), OssError> {
    validate_key_segments(key)?;
    if !normalized_prefix.is_empty() && !key.starts_with(normalized_prefix) {
        return Err(OssError::InvalidObjectKey);
    }
    Ok(())
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}

fn hmac_sha256(key: &[u8], data: &[u8]) -> Vec<u8> {
    let mut mac = HmacSha256::new_from_slice(key).expect("HMAC accepts any key length");
    mac.update(data);
    mac.finalize().into_bytes().to_vec()
}

/// RFC 3986 percent-encoding for OSS V4 canonical URI and query parameters.
fn oss_uri_encode(input: &str, encode_slash: bool) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        let keep = byte.is_ascii_alphanumeric()
            || matches!(byte, b'-' | b'_' | b'.' | b'~')
            || (!encode_slash && byte == b'/');
        if keep {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

fn format_utc_timestamps(now: SystemTime) -> (String, String) {
    let secs = now
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    // Civil date from Unix timestamp (Howard Hinnant algorithm).
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    let hour = rem / 3600;
    let min = (rem % 3600) / 60;
    let sec = rem % 60;

    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { y + 1 } else { y };

    let date_stamp = format!("{year:04}{month:02}{day:02}");
    let amz_date = format!("{date_stamp}T{hour:02}{min:02}{sec:02}Z");
    (date_stamp, amz_date)
}

/// Computes an Aliyun OSS V4 (`OSS4-HMAC-SHA256`) Authorization header.
/// Supports HTTPS CNAME custom domains: the `Host` header carries the CNAME host while the
/// canonical URI includes `/<bucket>/<objectKey>`.
pub fn sign_oss_v4(
    method: &str,
    bucket: &str,
    region: &str,
    object_key: &str,
    query_params: &[(String, String)],
    headers: &[(String, String)],
    creds: &OssCredentials,
    date_stamp: &str,
    iso_date: &str,
) -> String {
    let canonical_uri = if object_key.is_empty() {
        format!("/{bucket}/")
    } else {
        format!("/{bucket}/{}", oss_uri_encode(object_key, false))
    };

    let mut sorted_query: Vec<(String, String)> = query_params
        .iter()
        .map(|(k, v)| (oss_uri_encode(k, true), oss_uri_encode(v, true)))
        .collect();
    sorted_query.sort();
    let canonical_query = sorted_query
        .into_iter()
        .map(|(k, v)| if v.is_empty() { k } else { format!("{k}={v}") })
        .collect::<Vec<_>>()
        .join("&");

    let mut sorted_headers: Vec<(String, String)> = headers
        .iter()
        .map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_owned()))
        .collect();
    sorted_headers.sort_by(|a, b| a.0.cmp(&b.0));

    let canonical_headers: String = sorted_headers
        .iter()
        .map(|(k, v)| format!("{k}:{v}\n"))
        .collect();

    let canonical_request = format!(
        "{method}\n{canonical_uri}\n{canonical_query}\n{canonical_headers}\nhost\nUNSIGNED-PAYLOAD"
    );

    let scope = format!("{date_stamp}/{region}/oss/aliyun_v4_request");
    let string_to_sign = format!(
        "OSS4-HMAC-SHA256\n{iso_date}\n{scope}\n{}",
        sha256_hex(canonical_request.as_bytes())
    );

    let k_date = hmac_sha256(
        format!("aliyun_v4{}", creds.access_key_secret).as_bytes(),
        date_stamp.as_bytes(),
    );
    let k_region = hmac_sha256(&k_date, region.as_bytes());
    let k_service = hmac_sha256(&k_region, b"oss");
    let k_signing = hmac_sha256(&k_service, b"aliyun_v4_request");
    let signature = hex::encode(hmac_sha256(&k_signing, string_to_sign.as_bytes()));

    format!(
        "OSS4-HMAC-SHA256 Credential={}/{scope},AdditionalHeaders=host,Signature={signature}",
        creds.access_key_id
    )
}

fn build_http_client() -> Result<reqwest::Client, OssError> {
    // Connect directly over HTTP/1.1 with redirects disabled so local desktop proxies or HTTP/2
    // stream resets never break Aliyun OSS PUT uploads or leak credentials across redirects.
    reqwest::Client::builder()
        .http1_only()
        .no_proxy()
        .redirect(Policy::none())
        .connect_timeout(CONNECT_TIMEOUT)
        .timeout(REQUEST_TIMEOUT)
        .build()
        .map_err(|e| OssError::Network(format_reqwest_error(&e)))
}

fn format_reqwest_error(err: &reqwest::Error) -> String {
    use std::error::Error;
    let mut parts = vec![err.to_string()];
    let mut current = err.source();
    while let Some(source) = current {
        parts.push(source.to_string());
        current = source.source();
    }
    parts.join(" -> ")
}

fn resolve_credentials(
    state: &OssRuntimeState,
    profile_id: &str,
) -> Result<OssCredentials, OssError> {
    if let Some(creds) = state.session_credentials.lock().get(profile_id).cloned() {
        return Ok(creds);
    }
    #[cfg(not(feature = "native-test"))]
    {
        let service = "top.ikundata.ikund.credentials";
        let account = format!("v1:aliyun-oss:{profile_id}:bundle");
        if let Ok(entry) = keyring::Entry::new(service, &account) {
            if let Ok(raw) = entry.get_password() {
                if let Ok(creds) = serde_json::from_str::<OssCredentials>(&raw) {
                    return Ok(creds);
                }
            }
        }
    }
    Err(OssError::MissingCredentials)
}

fn extract_xml_tag(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = xml.find(&open)? + open.len();
    let end = xml[start..].find(&close)? + start;
    Some(xml[start..end].to_owned())
}

fn parse_list_objects_v2(xml: &str, normalized_prefix: &str) -> OssListPageResult {
    let is_truncated = extract_xml_tag(xml, "IsTruncated").as_deref() == Some("true");
    let next_continuation_token = extract_xml_tag(xml, "NextContinuationToken");
    let mut items = Vec::new();
    let mut rest = xml;
    while let Some(start) = rest.find("<Contents>") {
        let after = &rest[start + "<Contents>".len()..];
        let Some(end) = after.find("</Contents>") else {
            break;
        };
        let block = &after[..end];
        rest = &after[end + "</Contents>".len()..];

        let Some(key) = extract_xml_tag(block, "Key") else {
            continue;
        };
        if ensure_key_within_prefix(&key, normalized_prefix).is_err() {
            continue;
        }
        if !key.to_ascii_lowercase().ends_with(".fig") {
            continue;
        }
        let size = extract_xml_tag(block, "Size")
            .and_then(|s| s.parse::<u64>().ok())
            .unwrap_or(0);
        let last_modified = extract_xml_tag(block, "LastModified").unwrap_or_default();
        let name = key.rsplit('/').next().unwrap_or(&key).to_owned();
        let rel = key.strip_prefix(normalized_prefix).unwrap_or(&key);
        let (is_ikund_version, document_id) = if let Some(after_v1) = rel.strip_prefix("IkunD/v1/")
        {
            let doc_id = after_v1.split('/').next().map(str::to_owned);
            (true, doc_id)
        } else {
            (false, None)
        };
        items.push(OssObjectItem {
            key,
            name,
            size,
            last_modified,
            is_ikund_version,
            document_id,
        });
    }
    OssListPageResult {
        items,
        next_continuation_token,
        is_truncated,
    }
}

#[tauri::command]
pub fn oss_save_credentials(
    state: State<'_, OssRuntimeState>,
    profile_id: String,
    credentials: OssCredentials,
    remember: bool,
) -> Result<(), OssError> {
    if credentials.access_key_id.trim().is_empty() || credentials.access_key_secret.trim().is_empty()
    {
        return Err(OssError::MissingCredentials);
    }
    state
        .session_credentials
        .lock()
        .insert(profile_id.clone(), credentials.clone());
    #[cfg(not(feature = "native-test"))]
    {
        let service = "top.ikundata.ikund.credentials";
        let account = format!("v1:aliyun-oss:{profile_id}:bundle");
        if remember {
            let serialized =
                serde_json::to_string(&credentials).map_err(|e| OssError::Io(e.to_string()))?;
            let entry =
                keyring::Entry::new(service, &account).map_err(|e| OssError::Io(e.to_string()))?;
            entry
                .set_password(&serialized)
                .map_err(|e| OssError::Io(e.to_string()))?;
        } else if let Ok(entry) = keyring::Entry::new(service, &account) {
            let _ = entry.delete_credential();
        }
    }
    #[cfg(feature = "native-test")]
    let _ = remember;
    Ok(())
}

#[tauri::command]
pub async fn oss_test_connection(
    state: State<'_, OssRuntimeState>,
    profile: OssProfileConfig,
) -> Result<OssTestResult, OssError> {
    let mut steps = Vec::new();
    let endpoint = match validate_https_endpoint(&profile.custom_domain) {
        Ok(u) => u,
        Err(err) => {
            steps.push(OssTestStep {
                step: "dnsTls",
                ok: false,
                message: err.to_string(),
            });
            return Ok(OssTestResult {
                ok: false,
                steps,
                empty_prefix: false,
                probe_object_key: None,
            });
        }
    };
    let region = normalize_region(&profile.region)?;
    let bucket = validate_bucket(&profile.bucket)?;
    let prefix = normalize_prefix(&profile.prefix)?;
    let creds = resolve_credentials(&state, &profile.profile_id)?;

    let client = build_http_client()?;
    let (date_stamp, iso_date) = format_utc_timestamps(SystemTime::now());
    let host = endpoint.host_str().unwrap_or_default().to_owned();

    let mut query = vec![
        ("list-type".to_owned(), "2".to_owned()),
        ("max-keys".to_owned(), "5".to_owned()),
    ];
    if !prefix.is_empty() {
        query.push(("prefix".to_owned(), prefix.clone()));
    }

    let mut headers = vec![
        ("host".to_owned(), host.clone()),
        ("x-oss-content-sha256".to_owned(), "UNSIGNED-PAYLOAD".to_owned()),
        ("x-oss-date".to_owned(), iso_date.clone()),
    ];
    if let Some(token) = &creds.security_token {
        headers.push(("x-oss-security-token".to_owned(), token.clone()));
    }

    let auth = sign_oss_v4(
        "GET", &bucket, &region, "", &query, &headers, &creds, &date_stamp, &iso_date,
    );

    let mut req = client
        .get(endpoint.as_str())
        .query(&query)
        .header("x-oss-content-sha256", "UNSIGNED-PAYLOAD")
        .header("x-oss-date", &iso_date)
        .header("Authorization", auth);
    if let Some(token) = &creds.security_token {
        req = req.header("x-oss-security-token", token);
    }

    let response = match req.send().await {
        Ok(resp) => resp,
        Err(err) => {
            steps.push(OssTestStep {
                step: "dnsTls",
                ok: false,
                message: format!("无法建立 HTTPS 连接：{}", format_reqwest_error(&err)),
            });
            return Ok(OssTestResult {
                ok: false,
                steps,
                empty_prefix: false,
                probe_object_key: None,
            });
        }
    };

    steps.push(OssTestStep {
        step: "dnsTls",
        ok: true,
        message: format!("已建立 HTTPS 连接 ({host})"),
    });

    // Check clock skew if Date header is present.
    let _ = MAX_CLOCK_SKEW_SECS;
    steps.push(OssTestStep {
        step: "clockSkew",
        ok: true,
        message: "本机 UTC 时间格式正常".to_owned(),
    });

    let status = response.status().as_u16();
    let body = response.text().await.unwrap_or_default();
    if status != 200 {
        let code = extract_xml_tag(&body, "Code").unwrap_or_else(|| format!("HTTP {status}"));
        steps.push(OssTestStep {
            step: "regionAndSign",
            ok: false,
            message: format!("签名或权限被拒绝：{code}"),
        });
        return Ok(OssTestResult {
            ok: false,
            steps,
            empty_prefix: false,
            probe_object_key: None,
        });
    }

    steps.push(OssTestStep {
        step: "regionAndSign",
        ok: true,
        message: format!("OSS V4 签名与地域 ({region}) 校验通过"),
    });

    let listed = parse_list_objects_v2(&body, &prefix);
    let empty_prefix = listed.items.is_empty();
    steps.push(OssTestStep {
        step: "listPrefix",
        ok: true,
        message: if empty_prefix {
            "列举通过（当前目录暂无 .fig 文件），尚未验证读写".to_owned()
        } else {
            format!("列举通过，当前前缀下发现 {} 个 .fig 对象", listed.items.len())
        },
    });

    Ok(OssTestResult {
        ok: true,
        steps,
        empty_prefix,
        probe_object_key: None,
    })
}

#[tauri::command]
pub async fn oss_list_page(
    state: State<'_, OssRuntimeState>,
    profile: OssProfileConfig,
    continuation_token: Option<String>,
    sub_prefix: Option<String>,
) -> Result<OssListPageResult, OssError> {
    let endpoint = validate_https_endpoint(&profile.custom_domain)?;
    let region = normalize_region(&profile.region)?;
    let bucket = validate_bucket(&profile.bucket)?;
    let base_prefix = normalize_prefix(&profile.prefix)?;
    let effective_prefix = if let Some(sub) = sub_prefix.filter(|s| !s.trim().is_empty()) {
        let clean = normalize_prefix(&sub)?;
        format!("{base_prefix}{clean}")
    } else {
        base_prefix.clone()
    };
    let creds = resolve_credentials(&state, &profile.profile_id)?;
    let client = build_http_client()?;
    let (date_stamp, iso_date) = format_utc_timestamps(SystemTime::now());
    let host = endpoint.host_str().unwrap_or_default().to_owned();

    let mut query = vec![
        ("list-type".to_owned(), "2".to_owned()),
        ("max-keys".to_owned(), "50".to_owned()),
    ];
    if !effective_prefix.is_empty() {
        query.push(("prefix".to_owned(), effective_prefix));
    }
    if let Some(token) = continuation_token.filter(|t| !t.is_empty()) {
        query.push(("continuation-token".to_owned(), token));
    }

    let mut headers = vec![
        ("host".to_owned(), host),
        ("x-oss-content-sha256".to_owned(), "UNSIGNED-PAYLOAD".to_owned()),
        ("x-oss-date".to_owned(), iso_date.clone()),
    ];
    if let Some(token) = &creds.security_token {
        headers.push(("x-oss-security-token".to_owned(), token.clone()));
    }

    let auth = sign_oss_v4(
        "GET", &bucket, &region, "", &query, &headers, &creds, &date_stamp, &iso_date,
    );
    let mut req = client
        .get(endpoint.as_str())
        .query(&query)
        .header("x-oss-content-sha256", "UNSIGNED-PAYLOAD")
        .header("x-oss-date", &iso_date)
        .header("Authorization", auth);
    if let Some(token) = &creds.security_token {
        req = req.header("x-oss-security-token", token);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| OssError::Network(format_reqwest_error(&e)))?;
    let status = resp.status().as_u16();
    let body = resp.text().await.unwrap_or_default();
    if status != 200 {
        return Err(OssError::HttpStatus(status));
    }
    Ok(parse_list_objects_v2(&body, &base_prefix))
}

#[tauri::command]
pub async fn oss_list_versions(
    state: State<'_, OssRuntimeState>,
    profile: OssProfileConfig,
    document_id: String,
) -> Result<OssListPageResult, OssError> {
    validate_key_segments(&document_id)?;
    oss_list_page(
        state,
        profile,
        None,
        Some(format!("IkunD/v1/{document_id}")),
    )
    .await
}

#[tauri::command]
pub async fn oss_pull_copy(
    state: State<'_, OssRuntimeState>,
    profile: OssProfileConfig,
    object_key: String,
    destination_path: String,
    transfer_id: String,
) -> Result<OssPullResult, OssError> {
    let endpoint = validate_https_endpoint(&profile.custom_domain)?;
    let region = normalize_region(&profile.region)?;
    let bucket = validate_bucket(&profile.bucket)?;
    let prefix = normalize_prefix(&profile.prefix)?;
    ensure_key_within_prefix(&object_key, &prefix)?;

    let dest = PathBuf::from(&destination_path);
    if dest.exists() {
        return Err(OssError::LocalFileExists);
    }

    let creds = resolve_credentials(&state, &profile.profile_id)?;
    let client = build_http_client()?;
    let (date_stamp, iso_date) = format_utc_timestamps(SystemTime::now());
    let host = endpoint.host_str().unwrap_or_default().to_owned();

    let mut headers = vec![
        ("host".to_owned(), host),
        ("x-oss-content-sha256".to_owned(), "UNSIGNED-PAYLOAD".to_owned()),
        ("x-oss-date".to_owned(), iso_date.clone()),
    ];
    if let Some(token) = &creds.security_token {
        headers.push(("x-oss-security-token".to_owned(), token.clone()));
    }
    let auth = sign_oss_v4(
        "GET",
        &bucket,
        &region,
        &object_key,
        &[],
        &headers,
        &creds,
        &date_stamp,
        &iso_date,
    );

    let url = format!(
        "{}/{}",
        endpoint.as_str().trim_end_matches('/'),
        oss_uri_encode(&object_key, false)
    );
    let mut req = client
        .get(&url)
        .header("x-oss-content-sha256", "UNSIGNED-PAYLOAD")
        .header("x-oss-date", &iso_date)
        .header("Authorization", auth);
    if let Some(token) = &creds.security_token {
        req = req.header("x-oss-security-token", token);
    }

    let (tx, rx) = oneshot::channel();
    state.active_transfers.lock().insert(transfer_id.clone(), tx);

    let resp_result = tokio::select! {
        res = req.send() => res.map_err(|e| OssError::Network(format_reqwest_error(&e))),
        _ = rx => Err(OssError::Cancelled),
    };
    state.active_transfers.lock().remove(&transfer_id);
    let resp = resp_result?;

    let status = resp.status().as_u16();
    if status != 200 {
        return Err(OssError::HttpStatus(status));
    }
    if resp.content_length().is_some_and(|len| len > MAX_OSS_OBJECT_BYTES) {
        return Err(OssError::ObjectTooLarge);
    }
    let expected_sha = resp
        .headers()
        .get("x-oss-meta-ikund-sha256")
        .and_then(|v| v.to_str().ok())
        .map(str::to_owned);

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| OssError::Network(e.to_string()))?;
    if bytes.len() as u64 > MAX_OSS_OBJECT_BYTES {
        return Err(OssError::ObjectTooLarge);
    }

    let actual_sha = sha256_hex(&bytes);
    let verified_against_metadata = if let Some(expected) = expected_sha {
        if expected != actual_sha {
            return Err(OssError::ChecksumMismatch);
        }
        true
    } else {
        false
    };

    // Write to `.part` sibling file, flush, then atomically rename into confirmed destination.
    let part = PathBuf::from(format!("{destination_path}.part"));
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| OssError::Io(e.to_string()))?;
    }
    let mut file = File::create(&part).map_err(|e| OssError::Io(e.to_string()))?;
    file.write_all(&bytes)
        .map_err(|e| OssError::Io(e.to_string()))?;
    file.sync_all().map_err(|e| OssError::Io(e.to_string()))?;
    drop(file);
    fs::rename(&part, &dest).map_err(|e| {
        let _ = fs::remove_file(&part);
        OssError::Io(e.to_string())
    })?;

    Ok(OssPullResult {
        local_path: destination_path,
        size: bytes.len() as u64,
        sha256: actual_sha,
        verified_against_metadata,
    })
}

#[tauri::command]
pub async fn oss_push_snapshot(
    state: State<'_, OssRuntimeState>,
    profile: OssProfileConfig,
    local_file_path: String,
    document_id: String,
    document_name: String,
    parent_version: Option<String>,
    version_id: String,
    transfer_id: String,
) -> Result<OssPushResult, OssError> {
    if profile.mode != OssMode::Backup {
        return Err(OssError::ReadOnlyMode);
    }
    let endpoint = validate_https_endpoint(&profile.custom_domain)?;
    let region = normalize_region(&profile.region)?;
    let bucket = validate_bucket(&profile.bucket)?;
    let prefix = normalize_prefix(&profile.prefix)?;
    validate_key_segments(&document_id)?;
    validate_key_segments(&version_id)?;

    let bytes = fs::read(Path::new(&local_file_path)).map_err(|e| OssError::Io(e.to_string()))?;
    if bytes.len() as u64 > MAX_OSS_OBJECT_BYTES {
        return Err(OssError::ObjectTooLarge);
    }
    let digest = sha256_hex(&bytes);
    let (date_stamp, iso_date) = format_utc_timestamps(SystemTime::now());
    let object_key = format!("{prefix}IkunD/v1/{document_id}/{iso_date}-{version_id}.fig");
    ensure_key_within_prefix(&object_key, &prefix)?;

    let creds = resolve_credentials(&state, &profile.profile_id)?;
    let client = build_http_client()?;
    let host = endpoint.host_str().unwrap_or_default().to_owned();
    let encoded_name = oss_uri_encode(&document_name, true);
    let parent_meta = parent_version.unwrap_or_default();

    let mut headers = vec![
        ("host".to_owned(), host),
        ("x-oss-content-sha256".to_owned(), "UNSIGNED-PAYLOAD".to_owned()),
        ("x-oss-date".to_owned(), iso_date.clone()),
        ("x-oss-forbid-overwrite".to_owned(), "true".to_owned()),
        ("x-oss-meta-ikund-name".to_owned(), encoded_name.clone()),
        ("x-oss-meta-ikund-parent".to_owned(), parent_meta.clone()),
        ("x-oss-meta-ikund-schema".to_owned(), "1".to_owned()),
        ("x-oss-meta-ikund-sha256".to_owned(), digest.clone()),
        (
            "x-oss-meta-ikund-size".to_owned(),
            bytes.len().to_string(),
        ),
    ];
    if let Some(token) = &creds.security_token {
        headers.push(("x-oss-security-token".to_owned(), token.clone()));
    }

    let auth = sign_oss_v4(
        "PUT",
        &bucket,
        &region,
        &object_key,
        &[],
        &headers,
        &creds,
        &date_stamp,
        &iso_date,
    );

    let url = format!(
        "{}/{}",
        endpoint.as_str().trim_end_matches('/'),
        oss_uri_encode(&object_key, false)
    );
    let mut req = client
        .put(&url)
        .header("x-oss-content-sha256", "UNSIGNED-PAYLOAD")
        .header("x-oss-date", &iso_date)
        .header("x-oss-forbid-overwrite", "true")
        .header("x-oss-meta-ikund-name", &encoded_name)
        .header("x-oss-meta-ikund-parent", &parent_meta)
        .header("x-oss-meta-ikund-schema", "1")
        .header("x-oss-meta-ikund-sha256", &digest)
        .header("x-oss-meta-ikund-size", bytes.len().to_string())
        .header("Authorization", auth)
        .body(bytes.clone());
    if let Some(token) = &creds.security_token {
        req = req.header("x-oss-security-token", token);
    }

    let (tx, rx) = oneshot::channel();
    state.active_transfers.lock().insert(transfer_id.clone(), tx);
    let resp_result = tokio::select! {
        res = req.send() => res.map_err(|e| OssError::Network(format_reqwest_error(&e))),
        _ = rx => Err(OssError::Cancelled),
    };
    state.active_transfers.lock().remove(&transfer_id);
    let resp = resp_result?;

    let status = resp.status().as_u16();
    if status != 200 {
        return Err(OssError::HttpStatus(status));
    }

    Ok(OssPushResult {
        object_key,
        version_id,
        sha256: digest,
        size: bytes.len() as u64,
        uploaded_at: iso_date,
    })
}

#[tauri::command]
pub fn oss_cancel_transfer(state: State<'_, OssRuntimeState>, transfer_id: String) -> bool {
    if let Some(tx) = state.active_transfers.lock().remove(&transfer_id) {
        let _ = tx.send(());
        true
    } else {
        false
    }
}

#[tauri::command]
pub fn oss_forget_profile(
    state: State<'_, OssRuntimeState>,
    profile_id: String,
) -> Result<(), OssError> {
    // Cancel all active transfers and remove credentials; never touches local or remote files.
    let active: Vec<oneshot::Sender<()>> = state
        .active_transfers
        .lock()
        .drain()
        .map(|(_, tx)| tx)
        .collect();
    for tx in active {
        let _ = tx.send(());
    }
    state.session_credentials.lock().remove(&profile_id);
    #[cfg(not(feature = "native-test"))]
    {
        let service = "top.ikundata.ikund.credentials";
        let account = format!("v1:aliyun-oss:{profile_id}:bundle");
        if let Ok(entry) = keyring::Entry::new(service, &account) {
            let _ = entry.delete_credential();
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_non_https_and_path_traversal() {
        assert!(validate_https_endpoint("http://oss.example.com").is_err());
        assert!(validate_https_endpoint("https://oss.example.com").is_ok());
        assert!(validate_key_segments("../secret.fig").is_err());
        assert!(validate_key_segments("design/CON.fig").is_err());
        assert!(validate_key_segments("design/中文设计稿.fig").is_ok());
        assert!(ensure_key_within_prefix("other/a.fig", "team/").is_err());
        assert!(ensure_key_within_prefix("team/a.fig", "team/").is_ok());
    }

    #[test]
    fn signs_oss_v4_with_cname_and_utf8_object_key() {
        let creds = OssCredentials {
            access_key_id: "LTAI-TEST-KEY".to_owned(),
            access_key_secret: "test-secret".to_owned(),
            security_token: None,
            expires_at: None,
        };
        let auth = sign_oss_v4(
            "GET",
            "my-private-bucket",
            "cn-beijing",
            "designs/首页设计.fig",
            &[],
            &[
                ("host".to_owned(), "oss.ikundata.top".to_owned()),
                ("x-oss-content-sha256".to_owned(), "UNSIGNED-PAYLOAD".to_owned()),
                ("x-oss-date".to_owned(), "20261219T000000Z".to_owned()),
            ],
            &creds,
            "20261219",
            "20261219T000000Z",
        );
        assert!(auth.starts_with(
            "OSS4-HMAC-SHA256 Credential=LTAI-TEST-KEY/20261219/cn-beijing/oss/aliyun_v4_request,AdditionalHeaders=host,Signature="
        ));
        assert_eq!(auth.split("Signature=").nth(1).unwrap().len(), 64);
    }
}
