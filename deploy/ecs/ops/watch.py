import argparse
import http.client
import json
import socket
import ssl
import syslog
import time
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit


def checks(host, connect_host, port, warn_hours):
    findings = {"certificate": None, "service": None}
    try:
        context = ssl.create_default_context()
        with socket.create_connection((connect_host, port), timeout=8) as tcp:
            with context.wrap_socket(tcp, server_hostname=host) as tls:
                expiration = tls.getpeercert()["notAfter"]
                remaining = (ssl.cert_time_to_seconds(expiration) - time.time()) / 3600
                if remaining < warn_hours:
                    findings["certificate"] = f"HTTPS certificate expires in {remaining:.1f} hours ({expiration})"
                tls.sendall(
                    f"GET /api/model HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n".encode("ascii")
                )
                with closing(http.client.HTTPResponse(tls)) as response:
                    response.begin()
                    if response.status != 200:
                        findings["service"] = f"Spectrum API returned HTTP {response.status}"
                    elif json.loads(response.read(16_384)).get("provider") != "huawei-maas":
                        findings["service"] = "Spectrum API returned an unexpected response"
    except ssl.SSLCertVerificationError as error:
        findings["certificate"] = f"HTTPS certificate validation failed ({error.verify_message})"
        findings["service"] = "Spectrum HTTPS API unavailable because certificate validation failed"
    except (OSError, http.client.HTTPException, ValueError, AttributeError) as error:
        findings["service"] = f"Spectrum HTTPS API check failed ({type(error).__name__})"
    return findings


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--origin", required=True)
    parser.add_argument("--connect-host")
    parser.add_argument("--connect-port", type=int, default=443)
    parser.add_argument("--warn-hours", type=float, default=36)
    parser.add_argument("--state", type=Path, default=Path("/var/lib/spectrum-watch/state.json"))
    parser.add_argument("--label", default="spectrum-watch")
    args = parser.parse_args()
    host = urlsplit(args.origin).hostname
    if not host:
        parser.error("origin must have a hostname")
    findings = checks(host, args.connect_host or host, args.connect_port, args.warn_hours)
    try:
        previous = json.loads(args.state.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        previous = {}
    syslog.openlog(args.label)
    for name, message in findings.items():
        if message and not previous.get(name):
            syslog.syslog(syslog.LOG_ERR, f"ALERT {name}: {message}")
        elif not message and previous.get(name):
            syslog.syslog(syslog.LOG_NOTICE, f"RECOVERED {name}: check passed")
    staged = args.state.with_suffix(".tmp")
    staged.write_text(json.dumps(findings) + "\n")
    staged.replace(args.state)


if __name__ == "__main__":
    main()
