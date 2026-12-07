#!/usr/bin/env python3
"""Minimal WireShark (tshark) MCP server — Week 6 network-layer pentesting.

Wraps Wireshark's ``tshark`` CLI so an MCP client (Claude Code) can drive
packet captures and pcap analysis as part of the Week 6 security PenTest.

Why this exists: the published WireShark MCP (github.com/sarthaksiddha/
wireshark-mcp) targets an obsolete ``fastmcp`` API (``from fastmcp import
Server, Tools``) and no longer imports against current fastmcp (4.x). This is
a clean, self-contained re-implementation on the current API that exposes only
what the PenTest needs. It shells out to tshark with a fixed argument list
(never ``shell=True``) and bounds every capture by duration and packet count.

Tools:
  - list_interfaces()        -> available capture interfaces (tshark -D)
  - capture_live_traffic()   -> bounded live capture, returns a packet summary
  - analyze_pcap()           -> summarize an existing .pcap/.pcapng file
  - check_encryption()       -> flag cleartext HTTP vs TLS in a capture
"""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile

from fastmcp import FastMCP

mcp = FastMCP("wireshark")

# Hard safety bounds so a prompt can never request an unbounded capture.
MAX_DURATION_S = 60
MAX_CAPTURE_PACKETS = 2000
MAX_ANALYZE_PACKETS = 5000

_WINDOWS_DEFAULT = r"C:\Program Files\Wireshark\tshark.exe"


def _tshark() -> str:
    """Locate the tshark executable (PATH, then the Windows default path)."""
    exe = shutil.which("tshark")
    if exe:
        return exe
    if os.path.isfile(_WINDOWS_DEFAULT):
        return _WINDOWS_DEFAULT
    raise RuntimeError(
        "tshark not found. Install Wireshark (with TShark) and ensure it is on "
        "PATH, or that it lives at " + _WINDOWS_DEFAULT
    )


def _run(args: list[str], timeout: int) -> str:
    """Run tshark with a fixed arg list (no shell) and return stdout, or an
    error string. Never raises for a non-zero exit — the model gets the text."""
    cmd = [_tshark(), *args]
    try:
        proc = subprocess.run(
            cmd, capture_output=True, text=True, timeout=timeout, check=False
        )
    except subprocess.TimeoutExpired:
        return f"tshark timed out after {timeout}s running: {' '.join(args)}"
    if proc.returncode != 0:
        return f"tshark exited {proc.returncode}:\n{proc.stderr.strip()}"
    return proc.stdout.strip()


@mcp.tool
def list_interfaces() -> str:
    """List available network capture interfaces (``tshark -D``).

    Use the leading number (e.g. "5") or the interface name as the
    ``interface`` argument to capture_live_traffic.
    """
    return _run(["-D"], timeout=30)


@mcp.tool
def capture_live_traffic(
    interface: str = "1",
    duration: int = 10,
    max_packets: int = 200,
    capture_filter: str = "",
) -> str:
    """Capture live traffic on an interface for a bounded time, then summarize.

    Args:
        interface: interface number or name from list_interfaces (default "1").
        duration: seconds to capture (clamped to 1..60).
        max_packets: stop after N packets (clamped to 1..2000).
        capture_filter: optional BPF capture filter, e.g. "tcp port 443".

    Returns a protocol hierarchy plus one summary line per packet. Payloads of
    TLS-encrypted flows are not decrypted — you see metadata (hosts, ports,
    protocols, TLS SNI), not cleartext application data.
    """
    duration = max(1, min(int(duration), MAX_DURATION_S))
    max_packets = max(1, min(int(max_packets), MAX_CAPTURE_PACKETS))

    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".pcap")
    tmp.close()
    try:
        cap = [
            "-i", str(interface),
            "-a", f"duration:{duration}",
            "-c", str(max_packets),
            "-w", tmp.name,
        ]
        cf = capture_filter.strip()
        if cf:
            cap += ["-f", cf]
        capture_err = _run(cap, timeout=duration + 30)

        phs = _run(["-r", tmp.name, "-q", "-z", "io,phs"], timeout=60)
        packets = _run(
            [
                "-r", tmp.name, "-n",
                "-T", "fields",
                "-e", "frame.number", "-e", "ip.src", "-e", "ip.dst",
                "-e", "_ws.col.Protocol", "-e", "_ws.col.Info",
                "-E", "separator=|",
            ],
            timeout=60,
        )
        header = capture_err + "\n\n" if capture_err else ""
        return f"{header}Protocol hierarchy:\n{phs}\n\nPackets:\n{packets}"
    finally:
        try:
            os.unlink(tmp.name)
        except OSError:
            pass


@mcp.tool
def analyze_pcap(
    file_path: str, display_filter: str = "", max_packets: int = 500
) -> str:
    """Summarize an existing .pcap/.pcapng capture file.

    Args:
        file_path: absolute path to a capture file.
        display_filter: optional Wireshark display filter, e.g. "tls" or "http".
        max_packets: cap on packets listed (clamped to 1..5000).
    """
    if not os.path.isfile(file_path):
        return f"File not found: {file_path}"
    max_packets = max(1, min(int(max_packets), MAX_ANALYZE_PACKETS))
    args = [
        "-r", file_path, "-n", "-c", str(max_packets),
        "-T", "fields",
        "-e", "frame.number", "-e", "ip.src", "-e", "ip.dst",
        "-e", "_ws.col.Protocol", "-e", "_ws.col.Info",
        "-E", "separator=|",
    ]
    df = display_filter.strip()
    if df:
        args += ["-Y", df]
    return _run(args, timeout=120)


@mcp.tool
def check_encryption(file_path: str) -> str:
    """Flag cleartext vs encrypted traffic in a capture.

    Lists any cleartext HTTP requests (a finding for a web app that should be
    HTTPS-only) and the TLS ClientHello SNI/host names seen. An empty cleartext
    list and a populated TLS list is the healthy result.
    """
    if not os.path.isfile(file_path):
        return f"File not found: {file_path}"
    http = _run(
        [
            "-r", file_path, "-n", "-Y", "http.request",
            "-T", "fields", "-e", "http.host", "-e", "http.request.full_uri",
        ],
        timeout=120,
    )
    tls = _run(
        [
            "-r", file_path, "-n", "-Y", "tls.handshake.type==1",
            "-T", "fields",
            "-e", "tls.handshake.extensions_server_name",
        ],
        timeout=120,
    )
    return (
        "Cleartext HTTP requests (should be EMPTY for an HTTPS-only app):\n"
        f"{http or '(none)'}\n\n"
        "TLS ClientHello server names (SNI):\n"
        f"{tls or '(none)'}"
    )


if __name__ == "__main__":
    mcp.run()
