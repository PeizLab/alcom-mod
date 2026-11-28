use super::{Result, common::RELEASES_URL};
use std::ffi::OsStr;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::{Duration, Instant};

const APPLY_UPDATE: &str = "--peiz-apply-portable-update";
const CLEANUP_UPDATE: &str = "--peiz-cleanup-portable-update";
const HELPER_PREFIX: &str = "alcom-portable-update-";

pub(super) fn install(target: &Path, bytes: &[u8]) -> Result<()> {
    let mut helper = tempfile::Builder::new()
        .prefix(HELPER_PREFIX)
        .suffix(".exe")
        .tempfile()?;
    helper.write_all(bytes)?;
    helper.as_file().sync_all()?;
    let helper = helper.into_temp_path();
    Command::new(&helper)
        .arg(APPLY_UPDATE)
        .arg(target)
        .spawn()?;
    // The new process keeps the helper on disk until it restarts the updated program.
    let _ = helper.keep();
    std::process::exit(0);
}

pub(crate) fn handle_startup_arguments() {
    let mut args = std::env::args_os().skip(1);
    let flag = args.next();
    let path = args.next().map(PathBuf::from);
    if flag.as_deref() == Some(OsStr::new(CLEANUP_UPDATE)) {
        if let Some(path) = path.filter(|path| is_helper(path)) {
            thread::spawn(move || {
                let _ = retry_while_locked(|| fs::remove_file(&path));
            });
        }
    } else if flag.as_deref() == Some(OsStr::new(APPLY_UPDATE)) {
        let result = path
            .ok_or_else(|| {
                io::Error::new(io::ErrorKind::InvalidInput, "Missing update destination")
            })
            .and_then(|target| {
                let source = std::env::current_exe()?;
                apply(&source, &target)
            });
        if let Err(error) = result {
            show_failure(&error);
            std::process::exit(1);
        }
        std::process::exit(0);
    }
}

fn is_helper(path: &Path) -> bool {
    path.parent()
        .and_then(|parent| fs::canonicalize(parent).ok())
        .zip(fs::canonicalize(std::env::temp_dir()).ok())
        .is_some_and(|(parent, temp)| parent == temp)
        && path
            .file_name()
            .and_then(OsStr::to_str)
            .is_some_and(|name| name.starts_with(HELPER_PREFIX) && name.ends_with(".exe"))
}

fn apply(source: &Path, target: &Path) -> io::Result<()> {
    if !is_helper(source)
        || !target.is_absolute()
        || !target.is_file()
        || !target
            .extension()
            .and_then(OsStr::to_str)
            .is_some_and(|extension| extension.eq_ignore_ascii_case("exe"))
        || source == target
    {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Invalid ALCOM update path",
        ));
    }
    let directory = target.parent().unwrap();
    let replacement = tempfile::NamedTempFile::new_in(directory)?;
    fs::copy(source, replacement.path())?;
    let previous = tempfile::NamedTempFile::new_in(directory)?;
    fs::copy(target, previous.path())?;

    let mut replacement = Some(replacement.into_temp_path());
    retry_while_locked(|| match replacement.take().unwrap().persist(target) {
        Ok(()) => Ok(()),
        Err(error) => {
            replacement = Some(error.path);
            Err(error.error)
        }
    })?;

    if let Err(error) = Command::new(target).arg(CLEANUP_UPDATE).arg(source).spawn() {
        previous
            .into_temp_path()
            .persist(target)
            .map_err(|restore| restore.error)?;
        return Err(error);
    }
    Ok(())
}

fn retry_while_locked(mut action: impl FnMut() -> io::Result<()>) -> io::Result<()> {
    let deadline = Instant::now() + Duration::from_secs(15);
    loop {
        match action() {
            Err(error)
                if matches!(error.raw_os_error(), Some(5 | 32 | 33))
                    && Instant::now() < deadline =>
            {
                thread::sleep(Duration::from_millis(200));
            }
            result => return result,
        }
    }
}

fn show_failure(error: &io::Error) {
    use windows::Win32::UI::WindowsAndMessaging::{IDYES, MB_ICONWARNING, MB_YESNO, MessageBoxW};
    use windows::core::{PCWSTR, w};
    let text =
        format!("无法自动更新 ALCOM Unofficial。\n{error}\n\n要打开 PeizLab 的下载页手动更新吗？");
    let text: Vec<u16> = text.encode_utf16().chain([0]).collect();
    let answer = unsafe {
        MessageBoxW(
            None,
            PCWSTR(text.as_ptr()),
            w!("ALCOM Unofficial 更新"),
            MB_YESNO | MB_ICONWARNING,
        )
    };
    if answer == IDYES {
        let _ = open::that(RELEASES_URL);
    }
}
