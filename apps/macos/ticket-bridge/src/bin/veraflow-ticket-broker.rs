use std::{io, path::Path};
use veraflow_ticket_bridge::{control, Broker};

fn main() -> io::Result<()> {
    let mut args = std::env::args_os().skip(1);
    let folder = args.next().ok_or_else(|| io::Error::other("credential_path"))?;
    let folder = Path::new(&folder);
    if !folder.is_absolute() || args.next().is_some() {
        return Err(io::Error::other("credential_path"));
    }
    let broker = Broker::start(folder)?;
    control(&broker, io::stdin().lock(), io::stdout().lock())
}
