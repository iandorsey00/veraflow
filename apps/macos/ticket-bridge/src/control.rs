use crate::{
    protocol::{read_frame, write_frame, Lookup},
    Broker, Draft, View,
};
use serde::{Deserialize, Serialize};
use std::io::{self, BufReader, BufWriter, Read, Write};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    version: u32,
    seq: u32,
    command: Command,
}

#[derive(Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
enum Command {
    Status,
    Pair,
    Publish { draft: Draft },
    PublishLookup { lookup: Lookup },
    Revoke { request_id: String },
    Unpair,
}

#[derive(Serialize)]
struct Response {
    version: u32,
    seq: u32,
    status: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    view: Option<View>,
    #[serde(skip_serializing_if = "Option::is_none")]
    code: Option<String>,
}

// Desktop control is accepted only on the broker child's private pipes.
// Chrome's relay still uses the paired, document-bound socket protocol.
pub fn control(broker: &Broker, input: impl Read, output: impl Write) -> io::Result<()> {
    let mut input = BufReader::new(input);
    let mut output = BufWriter::new(output);
    while let Some(request) = read_frame::<Request>(&mut input)? {
        let mut response = Response {
            version: 1,
            seq: request.seq,
            status: "ok",
            view: None,
            code: None,
        };
        let result = if request.version != 1 {
            Err("unsupported_version")
        } else {
            match request.command {
                Command::Status => broker.view().map(|view| response.view = Some(view)),
                Command::Pair => broker.pair_code().map(|code| response.code = Some(code)),
                Command::Publish { draft } => broker.publish(draft),
                Command::PublishLookup { lookup } => broker.publish_lookup(lookup),
                Command::Revoke { request_id } if crate::protocol::uuid(&request_id) => {
                    broker.revoke(&request_id)
                }
                Command::Revoke { .. } => Err("invalidTicketExchange"),
                Command::Unpair => broker.unpair(),
            }
        };
        if let Err(status) = result {
            response.status = status;
        }
        write_frame(&mut output, &response)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_commands_are_strictly_separate_from_chromes_envelope() {
        let status: Request =
            serde_json::from_str(r#"{"version":1,"seq":7,"command":{"type":"status"}}"#).unwrap();
        assert_eq!(status.seq, 7);
        assert!(matches!(status.command, Command::Status));
        assert!(serde_json::from_str::<Request>(
            r#"{"version":1,"seq":7,"command":{"type":"claim","credential":"fixture"}}"#,
        )
        .is_err());
        assert!(serde_json::from_str::<crate::protocol::Envelope>(
            r#"{"version":1,"seq":7,"command":{"type":"publish"}}"#,
        )
        .is_err());
    }
}
