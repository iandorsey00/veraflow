use super::override_root;
use crate::protocol::{read_frame, write_frame, Envelope, Reply};
use std::{
    fs::{self, DirBuilder, File, OpenOptions},
    io,
    os::{
        fd::AsRawFd,
        unix::{
            fs::{DirBuilderExt, FileTypeExt, MetadataExt, OpenOptionsExt},
            net::{UnixListener, UnixStream},
        },
    },
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    thread::{self, JoinHandle},
    time::Duration,
};

fn runtime(create: bool) -> io::Result<PathBuf> {
    let uid = unsafe { libc::geteuid() };
    let folder = override_root()?
        .unwrap_or_else(|| PathBuf::from(format!("/tmp/vf-ticket-native-dev-{uid}")));
    if create {
        match DirBuilder::new().mode(0o700).create(&folder) {
            Ok(()) => {}
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
            Err(error) => return Err(error),
        }
    }
    let metadata = fs::symlink_metadata(&folder)?;
    if !metadata.is_dir() || metadata.uid() != uid || metadata.mode() & 0o077 != 0 {
        return Err(io::Error::other("runtime_permissions"));
    }
    Ok(folder)
}

fn check_peer(peer: &UnixStream) -> io::Result<()> {
    let (mut uid, mut gid) = (0, 0);
    if unsafe { libc::getpeereid(peer.as_raw_fd(), &mut uid, &mut gid) } != 0 {
        return Err(io::Error::last_os_error());
    }
    if uid != unsafe { libc::geteuid() } {
        return Err(io::Error::other("peer_identity"));
    }
    peer.set_read_timeout(Some(Duration::from_secs(1)))?;
    peer.set_write_timeout(Some(Duration::from_secs(1)))
}

struct SocketPath(PathBuf);

impl Drop for SocketPath {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

pub struct Prepared {
    listener: UnixListener,
    path: SocketPath,
    lock: File,
}

pub struct Listener {
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Drop for Listener {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

fn obtain_lock(path: &Path) -> io::Result<File> {
    let file = OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(false)
        .mode(0o600)
        .custom_flags(libc::O_NOFOLLOW)
        .open(path)?;
    let metadata = file.metadata()?;
    if !metadata.is_file()
        || metadata.uid() != unsafe { libc::geteuid() }
        || metadata.mode() & 0o077 != 0
    {
        return Err(io::Error::other("runtime_lock_permissions"));
    }
    if unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) } != 0 {
        return Err(io::Error::other("broker_already_running"));
    }
    Ok(file)
}

pub fn listen() -> io::Result<Prepared> {
    let folder = runtime(true)?;
    let lock = obtain_lock(&folder.join("broker.lock"))?;
    let path = folder.join("bridge.sock");
    match fs::symlink_metadata(&path) {
        Ok(metadata)
            if metadata.file_type().is_socket() && metadata.uid() == unsafe { libc::geteuid() } =>
        {
            fs::remove_file(&path)?;
        }
        Ok(_) => return Err(io::Error::other("runtime_socket")),
        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
        Err(error) => return Err(error),
    }
    let listener = UnixListener::bind(&path)?;
    let path = SocketPath(path);
    listener.set_nonblocking(true)?;
    Ok(Prepared {
        listener,
        path,
        lock,
    })
}

impl Prepared {
    pub fn run(self, handle: impl Fn(Envelope) -> Reply + Send + 'static) -> io::Result<Listener> {
        let stop = Arc::new(AtomicBool::new(false));
        let shutdown = stop.clone();
        let thread = thread::Builder::new()
            .name("veraflow-ticket-ipc".into())
            .spawn(move || {
                let Self {
                    listener,
                    path: _path,
                    lock: _lock,
                } = self;
                while !shutdown.load(Ordering::Acquire) {
                    match listener.accept() {
                        Ok((mut peer, _)) => {
                            if check_peer(&peer).is_ok() {
                                if let Ok(Some(request)) = read_frame::<Envelope>(&mut peer) {
                                    let _ = write_frame(&mut peer, &handle(request));
                                }
                            }
                        }
                        Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
                            thread::sleep(Duration::from_millis(15))
                        }
                        Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                        Err(_) => break,
                    }
                }
            })?;
        Ok(Listener {
            stop,
            thread: Some(thread),
        })
    }
}

pub fn transact(request: &Envelope) -> io::Result<Reply> {
    let mut peer = UnixStream::connect(runtime(false)?.join("bridge.sock"))?;
    check_peer(&peer)?;
    write_frame(&mut peer, request)?;
    read_frame(&mut peer)?
        .ok_or_else(|| io::Error::new(io::ErrorKind::UnexpectedEof, "broker_closed"))
}
