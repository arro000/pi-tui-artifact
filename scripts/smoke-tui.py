"""Exercise the real Pi TUI offline in both modes (Unix PTY, no extra packages)."""

import fcntl
import json
import os
import pty
import select
import signal
import struct
import subprocess
import tempfile
import termios
import time
from contextlib import contextmanager
from pathlib import Path


@contextmanager
def terminal(mode, directory, session):
    master, slave = pty.openpty()
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 28, 96, 0, 0))
    proc = subprocess.Popen(
        ["pi", "--offline", "--provider", "artifact-smoke", "--model", "fixture-model", "--api-key",
         "unused-test-key", "-ne", "-ns", "-np", "-nc", "--no-mcp", "--agent-dir",
         str(directory), "--session", str(session), "--tui-mode", mode, "-e", ".", "-e", "./scripts/smoke-provider.ts"],
        stdin=slave, stdout=slave, stderr=slave, env={**os.environ, "TERM": "xterm-256color"},
    )
    os.close(slave)
    buffer = b""

    def expect(text):
        nonlocal buffer
        end = time.monotonic() + 8
        token = text.encode()
        while token not in buffer:
            remaining = end - time.monotonic()
            if remaining <= 0 or not select.select([master], [], [], remaining)[0]:
                raise AssertionError(f"{mode}: missing {text!r}; terminal tail: {buffer[-1000:]!r}")
            buffer += os.read(master, 65536)
        buffer = buffer[buffer.index(token) + len(token):]

    def send(keys):
        os.write(master, keys.encode())

    def resize(columns, rows):
        fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", rows, columns, 0, 0))
        proc.send_signal(signal.SIGWINCH)

    try:
        expect("fixture-model")
        time.sleep(1)
        yield send, expect, resize
    finally:
        proc.terminate()
        proc.wait(timeout=5)
        os.close(master)


def smoke(mode, directory):
    scoped = directory / "sessions" / f"--{str(Path.cwd()).lstrip('/').replace('/', '-')}--"
    scoped.mkdir(parents=True, exist_ok=True)
    session = scoped / f"{mode}.jsonl"
    with terminal(mode, directory, session) as (send, expect, resize):
        send("Open an interactive artifact\r")
        expect("1/4 · Panoramica")
        assert "Final reply from the offline fixture." in session.read_text()
        expect("▶ Pipeline")
        expect("│ Spec JSON │")
        send("\t")
        expect("▶ Decisioni")
        send("\x1b[Z")    # Shift+Tab
        expect("▶ Pipeline")
        resize(42, 17)
        expect('[1] "Spec JSON" → [2] "Catalogo"')
        resize(96, 21)
        expect("│ Spec JSON │")
        send("\x1b[1;5C")   # Ctrl+Right
        expect("2/4 · Prova tastiera")
        send("!\t ")        # edit Input, then toggle first CheckboxGroup item
        expect("◼")
        send("\t")          # move into log
        expect("Evento 4")
        send("\x1b[B")     # Down into later log entries
        expect("Evento 5")
        send("\x1b")
        time.sleep(0.2)
        send("/artifact-open 2\r")
        expect("Workspace non trovato")

    try:
        saved = [json.loads(line) for line in session.read_text().splitlines()]
    except (OSError, ValueError) as error:
        raise AssertionError(f"{mode}: cannot read Pi session {session}") from error
    assert len([entry for entry in saved if entry.get("customType") == "tui-dashboard-artifact"]) == 1
    assert "Nota locale!" not in session.read_text(), "edited input was persisted"

    with terminal(mode, directory, session) as (send, expect, _):
        send("/artifact-open\r")
        expect("1/4 · Panoramica")
        send("\x1b[1;5C")
        expect("Nota locale")
        send("\x1b[1;5C")
        expect("3/4 · Diagramma completo")
        send("\x1b[F")     # End in the focused diagram
        expect("│ Renderer │")
        send("\x1b[1;5C")   # Ctrl+Right switches pages
        expect("1/2 · Ingresso")
        send("\x1b[C")     # Right switches steps on the same page
        expect("2/2 · Uscita")
        expect("Il workspace viene mostrato.")
    print(f"Pi {mode}: modal, preview, resize, navigation, persistence and agent auto-open OK")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp)
        (directory / "settings.json").write_text('{"radiusIntroShown":true}')
        for mode in ("fullscreen", "regular"):
            smoke(mode, directory)
