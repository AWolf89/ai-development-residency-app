# WireShark (tshark) MCP server

A small, self-contained [MCP](https://modelcontextprotocol.io) server that wraps
Wireshark's `tshark` CLI for the Week 6 network-layer penetration test.

## Why this exists

The WireShark MCP named in the Week 6 rubric
([`sarthaksiddha/wireshark-mcp`](https://github.com/sarthaksiddha/wireshark-mcp))
is unmaintained (no commits since May 2025) and targets an obsolete `fastmcp`
API — `from fastmcp import Server, Tools` raises `ImportError` against current
`fastmcp` (4.x), so it no longer runs. This is a clean re-implementation on the
current API that exposes only the capture/analysis tools the PenTest needs.

## Prerequisites

- **Wireshark with TShark** installed and on `PATH`
  (`winget install WiresharkFoundation.Wireshark`). The server also falls back
  to `C:\Program Files\Wireshark\tshark.exe`.
- **Npcap** (installed with Wireshark) for live capture.
- **Python 3.10+**.

## Setup

```powershell
cd security/tools/wireshark-mcp
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

The server is registered for Claude Code in the repo-root `.mcp.json` as the
`wireshark` server. Claude Code loads `.mcp.json` on start, so **restart the
session** (or re-open the project) for the `wireshark` tools to appear.

## Tools

| Tool | Purpose |
|------|---------|
| `list_interfaces()` | List capture interfaces (`tshark -D`). |
| `capture_live_traffic(interface, duration, max_packets, capture_filter)` | Bounded live capture → protocol hierarchy + per-packet summary. |
| `analyze_pcap(file_path, display_filter, max_packets)` | Summarize an existing `.pcap`/`.pcapng`. |
| `check_encryption(file_path)` | Flag cleartext HTTP vs TLS (SNI) in a capture. |

## Safety

- Shells out to `tshark` with a fixed argument list — never `shell=True`.
- Every capture is clamped: ≤60 s, ≤2000 packets.
- TLS payloads are **not** decrypted — captures show metadata (hosts, ports,
  protocols, SNI), not cleartext application data.
- `analyze_pcap` / `check_encryption` read a caller-supplied path; only run them
  on capture files you trust.
