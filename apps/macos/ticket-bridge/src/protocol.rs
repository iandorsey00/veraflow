use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    io::{self, ErrorKind, Read, Write},
    time::{SystemTime, UNIX_EPOCH},
};

const FRAME_LIMIT: usize = 192 * 1024;
const LIFETIME_MS: u64 = 24 * 60 * 60 * 1000;

pub fn read_frame<T: DeserializeOwned>(input: &mut impl Read) -> io::Result<Option<T>> {
    let mut size = [0_u8; 4];
    loop {
        match input.read(&mut size[..1]) {
            Ok(0) => return Ok(None),
            Ok(_) => break,
            Err(error) if error.kind() == ErrorKind::Interrupted => continue,
            Err(error) => return Err(error),
        }
    }
    input.read_exact(&mut size[1..])?;
    let size = u32::from_ne_bytes(size) as usize;
    if size == 0 || size > FRAME_LIMIT {
        return Err(io::Error::new(ErrorKind::InvalidData, "frame_size"));
    }
    let mut body = vec![0_u8; size];
    input.read_exact(&mut body)?;
    serde_json::from_slice(&body)
        .map(Some)
        .map_err(|_| io::Error::new(ErrorKind::InvalidData, "frame_json"))
}

pub fn write_frame(output: &mut impl Write, value: &impl Serialize) -> io::Result<()> {
    let body = serde_json::to_vec(value)?;
    if body.len() > FRAME_LIMIT {
        return Err(io::Error::new(ErrorKind::InvalidData, "frame_size"));
    }
    output.write_all(&(body.len() as u32).to_ne_bytes())?;
    output.write_all(&body)?;
    output.flush()
}

#[derive(Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Binding {
    pub case_id: String,
    pub detail_id: String,
    pub request_id: String,
    pub target_id: String,
    pub serial: String,
    pub issued_at: u64,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Draft {
    format: String,
    version: u32,
    pub binding: Binding,
    fields: BTreeMap<String, String>,
}

#[derive(Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Observation {
    format: String,
    version: u32,
    pub binding: Binding,
    pub operation_id: String,
    observed_at: u64,
    source: String,
    sales_model: String,
}

#[derive(Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Lookup {
    pub request_id: String,
    case_id: String,
    target_id: String,
    issued_at: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ticket_number: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reuse_tab: Option<bool>,
}

impl Lookup {
    pub fn valid(&self) -> bool {
        uuid(&self.request_id)
            && uuid(&self.case_id)
            && self.target_id == crate::FIXTURE_TARGET
            && self.issued_at <= now_ms()
            && now_ms().saturating_sub(self.issued_at) < 600_000
            && self.ticket_number.as_deref().is_none_or(access_number)
            && (self.reuse_tab != Some(true) || self.ticket_number.is_some())
            && self
                .path_id
                .as_deref()
                .is_none_or(|path| self.ticket_number.is_some() && path_id(path))
    }

    pub fn matches(&self, readback: &serde_json::Value) -> bool {
        let Some(number) = readback["ticketNumber"]
            .as_str()
            .filter(|number| access_number(number))
        else {
            return false;
        };
        let Some(path) = readback["pathId"].as_str().filter(|path| path_id(path)) else {
            return false;
        };
        let Some(observed) = readback["observedAt"].as_u64() else {
            return false;
        };
        if readback["targetId"] != self.target_id
            || observed < self.issued_at
            || observed > now_ms()
            || self
                .ticket_number
                .as_deref()
                .is_some_and(|expected| expected != number)
            || self
                .path_id
                .as_deref()
                .is_some_and(|expected| expected != path)
            || serde_json::from_value::<Self>(readback["lookup"]["request"].clone())
                .ok()
                .as_ref()
                != Some(self)
        {
            return false;
        }
        let list = &readback["lookup"]["list"];
        if self.ticket_number.is_some() && self.path_id.is_none() {
            list["ticketNumber"] == number
                && list["pathId"] == path
                && list["observedAt"]
                    .as_u64()
                    .is_some_and(|seen| (self.issued_at..=observed).contains(&seen))
        } else {
            list.is_null()
        }
    }
}

fn access_number(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value.split('-').all(|part| {
            !part.is_empty()
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_uppercase() || byte.is_ascii_digit())
        })
}

fn path_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 80
        && !value.starts_with('-')
        && value
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub fn hex(value: &str, size: usize) -> bool {
    value.len() == size
        && value
            .bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

pub fn uuid(value: &str) -> bool {
    let bytes = value.as_bytes();
    bytes.len() == 36
        && bytes.iter().enumerate().all(|(i, c)| {
            if [8, 13, 18, 23].contains(&i) {
                *c == b'-'
            } else {
                c.is_ascii_hexdigit()
            }
        })
}

pub fn document_id(value: &str) -> bool {
    (16..=128).contains(&value.len())
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

fn text(value: &str, limit: usize, multiline: bool) -> bool {
    !value.trim().is_empty()
        && value.encode_utf16().count() <= limit
        && value.chars().all(|c| {
            if multiline && matches!(c, '\n' | '\r' | '\t') {
                return true;
            }
            !c.is_control() && !matches!(c, '\u{2028}' | '\u{2029}')
        })
}

impl Binding {
    fn valid(&self) -> bool {
        uuid(&self.case_id)
            && uuid(&self.detail_id)
            && uuid(&self.request_id)
            && self.target_id == crate::FIXTURE_TARGET
            && text(&self.serial, 128, false)
            && self.serial == self.serial.trim()
            && self.issued_at <= now_ms()
            && now_ms().saturating_sub(self.issued_at) <= LIFETIME_MS
    }
}

impl Draft {
    pub fn valid(&self) -> bool {
        self.format == "veraflow-ticket-draft"
            && self.version == 1
            && self.binding.valid()
            && self.fields.contains_key("serviceType") == self.fields.contains_key("serviceMode")
            && self.fields.iter().all(|(key, value)| match key.as_str() {
                "customerAddress" | "remark" | "shippingAddress" | "problemDescription" => {
                    text(value, 8000, true)
                }
                "customerName" | "customerPhone" | "customerEmail" | "companyName"
                | "shippingName" | "shippingCompany" | "shippingPhone" | "shippingEmail"
                | "zipCode" | "ticketSource" | "brand" | "serviceType" | "serviceMode"
                | "region" | "country" | "customerState" | "assignee" => text(value, 500, false),
                _ => false,
            })
    }
}

impl Observation {
    pub fn valid(&self) -> bool {
        self.format == "veraflow-ticket-observation"
            && self.version == 1
            && self.binding.valid()
            && uuid(&self.operation_id)
            && self.observed_at >= self.binding.issued_at
            && self.observed_at <= now_ms()
            && self.source == "visible-ticket-field"
            && text(&self.sales_model, 500, false)
            && self.sales_model == self.sales_model.trim()
    }
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Envelope {
    pub version: u32,
    pub seq: u32,
    pub command: Command,
}

#[derive(Deserialize, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Command {
    Pair {
        code: String,
    },
    Poll {
        credential: String,
        target_id: String,
        document: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        lookup_document: Option<String>,
    },
    Claim {
        credential: String,
        request_id: String,
        document: String,
        operation_id: String,
        read_only: bool,
    },
    Check {
        credential: String,
        request_id: String,
        document: String,
        operation_id: String,
    },
    Return {
        credential: String,
        document: String,
        observation: Observation,
    },
    ReturnLookup {
        credential: String,
        document: String,
        readback: Box<serde_json::Value>,
    },
    AcknowledgeLookupTab {
        credential: String,
        document: String,
        request_id: String,
    },
    Stop {
        credential: String,
        request_id: String,
        document: String,
        operation_id: String,
    },
}

impl Command {
    pub fn credential(&self) -> Option<&str> {
        match self {
            Self::Pair { .. } => None,
            Self::Poll { credential, .. }
            | Self::Claim { credential, .. }
            | Self::Check { credential, .. }
            | Self::Return { credential, .. }
            | Self::ReturnLookup { credential, .. }
            | Self::AcknowledgeLookupTab { credential, .. }
            | Self::Stop { credential, .. } => Some(credential),
        }
    }
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Reply {
    pub version: u32,
    pub seq: u32,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub credential: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub draft: Option<Draft>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub can_apply: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lookup: Option<Lookup>,
}

impl Reply {
    pub fn status(seq: u32, status: &str) -> Self {
        Self {
            version: 1,
            seq,
            status: status.into(),
            credential: None,
            draft: None,
            can_apply: None,
            lookup: None,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    pub paired: bool,
    pub connected: bool,
    pub request_id: Option<String>,
    pub observation: Option<Observation>,
    pub lookup: Option<Lookup>,
    pub linked_readback: Option<serde_json::Value>,
    pub lookup_tab_ready: bool,
    pub status: &'static str,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enforces_bounded_frames_and_strict_envelope() {
        let mut reply = Vec::new();
        write_frame(&mut reply, &Reply::status(12, "connected")).unwrap();
        assert_eq!(
            read_frame::<Reply>(&mut reply.as_slice())
                .unwrap()
                .unwrap()
                .seq,
            12
        );
        assert!(read_frame::<Envelope>(&mut u32::MAX.to_ne_bytes().as_slice()).is_err());
        assert!(read_frame::<Envelope>(&mut [2_u8, 0].as_slice()).is_err());
        let json = br#"{"version":1,"version":1,"seq":1,"command":{"type":"pair","code":"x"}}"#;
        let frame = [(json.len() as u32).to_ne_bytes().as_slice(), json].concat();
        assert!(read_frame::<Envelope>(&mut frame.as_slice()).is_err());
    }
}
