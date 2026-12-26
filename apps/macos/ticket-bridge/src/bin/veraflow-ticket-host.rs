use std::io;
use veraflow_ticket_bridge::{relay, CHROME_ORIGIN};

fn main() -> io::Result<()> {
    let origin = std::env::args().nth(1);
    #[cfg(windows)]
    match origin.as_deref() {
        Some("--register-native-dev") => {
            return veraflow_ticket_bridge::registration::configure(true)
        }
        Some("--unregister-native-dev") => {
            return veraflow_ticket_bridge::registration::configure(false)
        }
        _ => {}
    }
    if origin.as_deref() != Some(CHROME_ORIGIN.trim()) {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "extension_origin",
        ));
    }
    relay(io::stdin().lock(), io::stdout().lock())
}
