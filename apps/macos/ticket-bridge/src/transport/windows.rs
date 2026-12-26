use crate::protocol::{read_frame, write_frame, Envelope, Reply};
use std::{
    ffi::{c_void, OsStr},
    fs::{File, OpenOptions},
    io::{self, Read, Write},
    os::windows::{
        ffi::OsStrExt,
        fs::OpenOptionsExt,
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
    ptr::{null, null_mut},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::{
        LocalFree, ERROR_ACCESS_DENIED, ERROR_NO_DATA, ERROR_PIPE_BUSY, ERROR_PIPE_CONNECTED,
        ERROR_PIPE_LISTENING, HANDLE, INVALID_HANDLE_VALUE,
    },
    Security::{
        Authorization::{
            ConvertSidToStringSidW, ConvertStringSecurityDescriptorToSecurityDescriptorW,
        },
        GetTokenInformation, TokenLogonSid, SECURITY_ATTRIBUTES, TOKEN_GROUPS, TOKEN_QUERY,
    },
    Storage::FileSystem::{
        FILE_FLAG_FIRST_PIPE_INSTANCE, FILE_READ_ATTRIBUTES, FILE_READ_DATA, FILE_WRITE_ATTRIBUTES,
        FILE_WRITE_DATA, PIPE_ACCESS_DUPLEX, SECURITY_IDENTIFICATION, SECURITY_SQOS_PRESENT,
        SYNCHRONIZE,
    },
    System::{
        Pipes::{
            ConnectNamedPipe, CreateNamedPipeW, DisconnectNamedPipe, GetNamedPipeClientSessionId,
            GetNamedPipeServerSessionId, SetNamedPipeHandleState, PIPE_NOWAIT,
            PIPE_REJECT_REMOTE_CLIENTS, PIPE_TYPE_BYTE,
        },
        RemoteDesktop::ProcessIdToSessionId,
        Threading::{GetCurrentProcess, GetCurrentProcessId, OpenProcessToken},
    },
};

fn wide(value: impl AsRef<OsStr>) -> Vec<u16> {
    value.as_ref().encode_wide().chain([0]).collect()
}

struct LocalAllocation(*mut c_void);
impl Drop for LocalAllocation {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                LocalFree(self.0);
            }
        }
    }
}

fn logon_sid() -> io::Result<String> {
    let mut token: HANDLE = null_mut();
    if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) } == 0 {
        return Err(io::Error::last_os_error());
    }
    let token = unsafe { OwnedHandle::from_raw_handle(token) };
    let mut size = 0;
    unsafe {
        GetTokenInformation(
            token.as_raw_handle(),
            TokenLogonSid,
            null_mut(),
            0,
            &mut size,
        );
    }
    if size as usize > 4096 || (size as usize) < std::mem::size_of::<TOKEN_GROUPS>() {
        return Err(io::Error::other("logon_sid_size"));
    }
    let mut storage = vec![0usize; (size as usize).div_ceil(std::mem::size_of::<usize>())];
    if unsafe {
        GetTokenInformation(
            token.as_raw_handle(),
            TokenLogonSid,
            storage.as_mut_ptr().cast(),
            size,
            &mut size,
        )
    } == 0
    {
        return Err(io::Error::last_os_error());
    }
    let groups = unsafe { &*storage.as_ptr().cast::<TOKEN_GROUPS>() };
    if groups.GroupCount != 1 {
        return Err(io::Error::other("logon_sid_count"));
    }
    let mut sid = null_mut();
    if unsafe { ConvertSidToStringSidW(groups.Groups[0].Sid, &mut sid) } == 0 {
        return Err(io::Error::last_os_error());
    }
    let _cleanup = LocalAllocation(sid.cast());
    let size = (0..128)
        .find(|offset| unsafe { *sid.add(*offset) } == 0)
        .ok_or_else(|| io::Error::other("logon_sid_format"))?;
    let sid = String::from_utf16(unsafe { std::slice::from_raw_parts(sid, size) })
        .map_err(|_| io::Error::other("logon_sid_format"))?;
    if !sid.starts_with("S-1-5-5-")
        || !sid[8..]
            .bytes()
            .all(|byte| byte.is_ascii_digit() || byte == b'-')
    {
        return Err(io::Error::other("logon_sid_format"));
    }
    Ok(sid)
}

fn pipe_name(sid: &str) -> String {
    format!(r"\\.\pipe\VeraFlow.Ticket.NativeDev.{sid}")
}

fn own_session() -> io::Result<u32> {
    let mut session = 0;
    if unsafe { ProcessIdToSessionId(GetCurrentProcessId(), &mut session) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(session)
}

struct TimedPipe<'a> {
    file: &'a File,
    deadline: Instant,
}

impl TimedPipe<'_> {
    fn new(file: &File) -> TimedPipe<'_> {
        TimedPipe {
            file,
            deadline: Instant::now() + Duration::from_millis(900),
        }
    }

    fn retry(&self, error: &io::Error) -> bool {
        error.raw_os_error() == Some(ERROR_NO_DATA as i32) && Instant::now() < self.deadline
    }
}

impl Read for TimedPipe<'_> {
    fn read(&mut self, bytes: &mut [u8]) -> io::Result<usize> {
        loop {
            match self.file.read(bytes) {
                Err(error) if self.retry(&error) => thread::sleep(Duration::from_millis(5)),
                other => return other,
            }
        }
    }
}

impl Write for TimedPipe<'_> {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        loop {
            match self.file.write(bytes) {
                Ok(0) if !bytes.is_empty() && Instant::now() < self.deadline => {
                    thread::sleep(Duration::from_millis(5))
                }
                Err(error) if self.retry(&error) => thread::sleep(Duration::from_millis(5)),
                other => return other,
            }
        }
    }

    fn flush(&mut self) -> io::Result<()> {
        // The client's close is the acknowledgement that it drained the frame.
        Ok(())
    }
}

pub struct Prepared {
    pipe: File,
    session: u32,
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

pub fn listen() -> io::Result<Prepared> {
    let sid = logon_sid()?;
    let session = own_session()?;
    // Scope the pipe to the current interactive logon, rather than all logons by this user.
    let sddl = wide(format!("D:P(A;;GA;;;{sid})"));
    let mut descriptor = null_mut();
    if unsafe {
        ConvertStringSecurityDescriptorToSecurityDescriptorW(
            sddl.as_ptr(),
            1,
            &mut descriptor,
            null_mut(),
        )
    } == 0
    {
        return Err(io::Error::last_os_error());
    }
    let _descriptor = LocalAllocation(descriptor);
    let security = SECURITY_ATTRIBUTES {
        nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
        lpSecurityDescriptor: descriptor,
        bInheritHandle: 0,
    };
    let pipe = unsafe {
        CreateNamedPipeW(
            wide(pipe_name(&sid)).as_ptr(),
            PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
            PIPE_TYPE_BYTE | PIPE_NOWAIT | PIPE_REJECT_REMOTE_CLIENTS,
            1,
            192 * 1024,
            192 * 1024,
            900,
            &security,
        )
    };
    if pipe == INVALID_HANDLE_VALUE {
        return Err(io::Error::last_os_error());
    }
    let pipe = unsafe { File::from_raw_handle(pipe) };
    Ok(Prepared { pipe, session })
}

impl Prepared {
    pub fn run(self, handle: impl Fn(Envelope) -> Reply + Send + 'static) -> io::Result<Listener> {
        let stop = Arc::new(AtomicBool::new(false));
        let shutdown = stop.clone();
        let thread = thread::Builder::new()
            .name("veraflow-ticket-pipe".into())
            .spawn(move || {
                let pipe = self.pipe.as_raw_handle();
                while !shutdown.load(Ordering::Acquire) {
                    if unsafe { ConnectNamedPipe(pipe, null_mut()) } == 0 {
                        match io::Error::last_os_error()
                            .raw_os_error()
                            .map(|value| value as u32)
                        {
                            Some(ERROR_PIPE_CONNECTED) => {}
                            Some(ERROR_NO_DATA) => {
                                unsafe {
                                    DisconnectNamedPipe(pipe);
                                }
                                continue;
                            }
                            Some(ERROR_PIPE_LISTENING) => {
                                thread::sleep(Duration::from_millis(15));
                                continue;
                            }
                            _ => break,
                        }
                    }
                    let mut session = 0;
                    if unsafe { GetNamedPipeClientSessionId(pipe, &mut session) } != 0
                        && session == self.session
                    {
                        let mut connection = TimedPipe::new(&self.pipe);
                        if let Ok(Some(request)) = read_frame::<Envelope>(&mut connection) {
                            if write_frame(&mut connection, &handle(request)).is_ok() {
                                let _ = connection.read(&mut [0]);
                            }
                        }
                    }
                    unsafe {
                        DisconnectNamedPipe(pipe);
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
    let name = pipe_name(&logon_sid()?);
    let deadline = Instant::now() + Duration::from_millis(650);
    let file = loop {
        match OpenOptions::new()
            .access_mode(
                FILE_READ_DATA
                    | FILE_WRITE_DATA
                    | FILE_READ_ATTRIBUTES
                    | FILE_WRITE_ATTRIBUTES
                    | SYNCHRONIZE,
            )
            .security_qos_flags(SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION)
            .open(&name)
        {
            Ok(file) => break file,
            Err(error)
                if error.raw_os_error() == Some(ERROR_PIPE_BUSY as i32)
                    && Instant::now() < deadline =>
            {
                thread::sleep(Duration::from_millis(15))
            }
            Err(error) => return Err(error),
        }
    };
    let pipe = file.as_raw_handle();
    let mut session = 0;
    if unsafe { GetNamedPipeServerSessionId(pipe, &mut session) } == 0 || session != own_session()?
    {
        return Err(io::Error::from_raw_os_error(ERROR_ACCESS_DENIED as i32));
    }
    if unsafe { SetNamedPipeHandleState(pipe, &PIPE_NOWAIT, null(), null()) } == 0 {
        return Err(io::Error::last_os_error());
    }
    let mut connection = TimedPipe::new(&file);
    write_frame(&mut connection, request)?;
    read_frame(&mut connection)?
        .ok_or_else(|| io::Error::new(io::ErrorKind::UnexpectedEof, "broker_closed"))
}
