use serde::{Deserialize, Serialize};
use std::{
    io::{Read, Write},
    net::TcpStream,
    path::Path,
    process::{Child, Command, Stdio},
    sync::{Mutex, OnceLock},
    thread,
    time::Duration,
};

static VOICE_CHILD: OnceLock<Mutex<Option<Child>>> = OnceLock::new();
const HOST: &str = "127.0.0.1:9880";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceRuntimeConfig {
    pub root_dir: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceServiceStatus {
    pub running: bool,
    pub managed: bool,
    pub message: String,
}

fn healthy() -> bool {
    let Ok(mut stream) =
        TcpStream::connect_timeout(&HOST.parse().unwrap(), Duration::from_millis(800))
    else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(800)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(800)));
    if stream
        .write_all(b"GET /docs HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n")
        .is_err()
    {
        return false;
    }
    let mut response = [0_u8; 32];
    stream
        .read(&mut response)
        .map(|count| String::from_utf8_lossy(&response[..count]).starts_with("HTTP/1.1 200"))
        .unwrap_or(false)
}

pub fn status() -> VoiceServiceStatus {
    let managed = VOICE_CHILD
        .get()
        .and_then(|lock| lock.lock().ok())
        .and_then(|mut child| {
            child
                .as_mut()
                .map(|process| process.try_wait().ok().flatten().is_none())
        })
        .unwrap_or(false);
    let running = healthy();
    VoiceServiceStatus {
        running,
        managed,
        message: if running {
            "本地语音服务可用".into()
        } else {
            "本地语音服务未启动".into()
        },
    }
}

pub fn ensure(config: VoiceRuntimeConfig) -> Result<VoiceServiceStatus, String> {
    if healthy() {
        return Ok(status());
    }

    let root = Path::new(&config.root_dir);
    let python = root.join(".venv\\Scripts\\python.exe");
    let api = root.join("api_v2.py");
    let tts_config = root.join("GPT_SoVITS\\configs\\baoxin_trained_tts_api.yaml");
    if !python.exists() || !api.exists() || !tts_config.exists() {
        return Err("GPT-SoVITS 运行目录不完整：需要 .venv、api_v2.py 和训练配置文件。".into());
    }

    let lock = VOICE_CHILD.get_or_init(|| Mutex::new(None));
    let mut guard = lock.lock().map_err(|_| "语音服务进程锁不可用")?;
    if guard
        .as_mut()
        .is_some_and(|child| child.try_wait().ok().flatten().is_none())
    {
        drop(guard);
        for _ in 0..40 {
            if healthy() {
                return Ok(status());
            }
            thread::sleep(Duration::from_millis(500));
        }
        return Err("语音服务已存在，但 20 秒内未通过健康检查。".into());
    }

    let path = format!(
        "D:\\Program Files\\msys2\\ucrt64\\bin;{}",
        std::env::var("PATH").unwrap_or_default()
    );
    let child = Command::new(python)
        .current_dir(root)
        .args([
            "-u",
            "-s",
            "api_v2.py",
            "-a",
            "127.0.0.1",
            "-p",
            "9880",
            "-c",
            "GPT_SoVITS\\configs\\baoxin_trained_tts_api.yaml",
        ])
        .env("PATH", path)
        .env("PYTHONUTF8", "1")
        .env("NO_PROXY", "localhost,127.0.0.1,::1")
        .env("no_proxy", "localhost,127.0.0.1,::1")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| format!("无法启动 GPT-SoVITS：{error}"))?;
    *guard = Some(child);
    drop(guard);

    for _ in 0..60 {
        if healthy() {
            return Ok(status());
        }
        thread::sleep(Duration::from_millis(500));
    }
    Err("GPT-SoVITS API 在 30 秒内未通过健康检查，请检查模型和 CUDA 环境。".into())
}

fn request_exit() {
    if let Ok(mut stream) =
        TcpStream::connect_timeout(&HOST.parse().unwrap(), Duration::from_millis(800))
    {
        let _ = stream.write_all(
            b"GET /control?command=exit HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n",
        );
    }
}

pub fn shutdown() {
    request_exit();
    if let Some(lock) = VOICE_CHILD.get() {
        if let Ok(mut child) = lock.lock() {
            if let Some(mut process) = child.take() {
                let _ = process.kill();
                let _ = process.wait();
            }
        }
    }
}
