mod control;
mod protocol;
#[cfg(windows)]
pub mod registration;
mod state;
mod transport;

pub use control::control;
pub use protocol::{Draft, Observation, View};
pub use state::Broker;

use protocol::{read_frame, write_frame, Envelope, Reply};
use std::io::{self, Read, Write};

pub const HOST_NAME: &str = "com.veraflow.ticket_exchange_dev";
pub const CHROME_ORIGIN: &str = include_str!("development_origin.txt");
pub const FIXTURE_TARGET: &str = "fixture-native-ticket-v1";

pub fn relay(input: impl Read, output: impl Write) -> io::Result<()> {
    use std::io::{BufReader, BufWriter};
    let mut input = BufReader::new(input);
    let mut output = BufWriter::new(output);
    while let Some(request) = read_frame::<Envelope>(&mut input)? {
        let sequence = request.seq;
        let response = transport::transact(&request)
            .unwrap_or_else(|_| Reply::status(sequence, "desktop_unavailable"));
        write_frame(&mut output, &response)?;
    }
    Ok(())
}
