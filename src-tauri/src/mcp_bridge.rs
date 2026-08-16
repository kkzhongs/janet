use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::time::Duration;

const MCP_TIMEOUT: Duration = Duration::from_secs(15);

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServerLaunch {
    pub id: String,
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpToolDescriptor {
    pub name: String,
    pub description: String,
    pub input_schema: Value,
}

fn receive_response(receiver: &Receiver<String>, request_id: u64) -> Result<Value, String> {
    loop {
        let line = receiver
            .recv_timeout(MCP_TIMEOUT)
            .map_err(|_| "MCP server timed out".to_string())?;
        let message: Value = serde_json::from_str(&line)
            .map_err(|error| format!("invalid MCP JSON response: {error}"))?;
        if message.get("id").and_then(Value::as_u64) != Some(request_id) {
            continue; // notifications and unrelated messages are not a response to this request
        }
        if let Some(error) = message.get("error") {
            return Err(format!("MCP server error: {error}"));
        }
        return message
            .get("result")
            .cloned()
            .ok_or_else(|| "MCP response has no result".to_string());
    }
}

fn send_request(
    stdin: &mut impl Write,
    receiver: &Receiver<String>,
    id: u64,
    method: &str,
    params: Value,
) -> Result<Value, String> {
    let request = json!({"jsonrpc":"2.0", "id":id, "method":method, "params":params});
    serde_json::to_writer(&mut *stdin, &request).map_err(|error| error.to_string())?;
    stdin.write_all(b"\n").map_err(|error| error.to_string())?;
    stdin.flush().map_err(|error| error.to_string())?;
    receive_response(receiver, id)
}

fn initialize_server(
    config: &McpServerLaunch,
) -> Result<
    (
        std::process::Child,
        std::process::ChildStdin,
        Receiver<String>,
    ),
    String,
> {
    if config.id.trim().is_empty() || config.command.trim().is_empty() {
        return Err("MCP server id and command are required".to_string());
    }
    let mut child = Command::new(&config.command)
        .args(&config.args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| format!("failed to start MCP server {}: {error}", config.id))?;
    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| "MCP server stdin is unavailable".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "MCP server stdout is unavailable".to_string())?;
    let (sender, receiver) = mpsc::channel();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if sender.send(line).is_err() {
                break;
            }
        }
    });
    Ok((child, stdin, receiver))
}

fn with_server<T>(
    config: McpServerLaunch,
    operation: impl FnOnce(&mut std::process::ChildStdin, &Receiver<String>) -> Result<T, String>,
) -> Result<T, String> {
    let (mut child, mut stdin, receiver) = initialize_server(&config)?;
    let result = (|| {
        send_request(
            &mut stdin,
            &receiver,
            1,
            "initialize",
            json!({
                "protocolVersion":"2024-11-05",
                "capabilities":{},
                "clientInfo":{"name":"Janet","version":"0.4.5"}
            }),
        )?;
        let notification =
            json!({"jsonrpc":"2.0", "method":"notifications/initialized", "params":{}});
        serde_json::to_writer(&mut stdin, &notification).map_err(|error| error.to_string())?;
        stdin.write_all(b"\n").map_err(|error| error.to_string())?;
        stdin.flush().map_err(|error| error.to_string())?;
        operation(&mut stdin, &receiver)
    })();
    let _ = child.kill();
    let _ = child.wait();
    result
}

pub fn list_tools(config: McpServerLaunch) -> Result<Vec<McpToolDescriptor>, String> {
    with_server(config, |stdin, receiver| {
        let result = send_request(stdin, receiver, 2, "tools/list", json!({}))?;
        let tools = result
            .get("tools")
            .and_then(Value::as_array)
            .ok_or_else(|| "MCP tools/list response is missing tools".to_string())?;
        tools
            .iter()
            .map(|tool| {
                Ok(McpToolDescriptor {
                    name: tool
                        .get("name")
                        .and_then(Value::as_str)
                        .ok_or_else(|| "MCP tool has no name".to_string())?
                        .to_string(),
                    description: tool
                        .get("description")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string(),
                    input_schema: tool
                        .get("inputSchema")
                        .cloned()
                        .unwrap_or_else(|| json!({"type":"object","properties":{}})),
                })
            })
            .collect()
    })
}

pub fn call_tool(
    config: McpServerLaunch,
    tool_name: String,
    arguments: Value,
) -> Result<Value, String> {
    if tool_name.trim().is_empty() {
        return Err("MCP tool name is required".to_string());
    }
    with_server(config, |stdin, receiver| {
        send_request(
            stdin,
            receiver,
            2,
            "tools/call",
            json!({"name":tool_name,"arguments":arguments}),
        )
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn plugin_echo_fixture_completes_mcp_handshake() {
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .expect("project root")
            .to_path_buf();
        let script = root
            .join("examples")
            .join("janet-plugin-mcp-sample")
            .join("scripts")
            .join("echo-server.mjs");
        let tools = list_tools(McpServerLaunch {
            id: "plugin-echo-test".to_string(),
            command: "node".to_string(),
            args: vec![script.to_string_lossy().to_string()],
        })
        .expect("Plugin MCP fixture should respond to the handshake");
        assert_eq!(tools.len(), 1);
        assert_eq!(tools[0].name, "echo");
    }
}
