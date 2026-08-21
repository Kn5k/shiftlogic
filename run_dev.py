#!/usr/bin/env python3
"""
ShiftLogic Local Development Runner
Launches both the Flask API backend (Port 5000) and Next.js frontend (Port 3000).
"""

import os
import signal
import subprocess
import sys
import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = ROOT_DIR / "backend" / "backend" / "be"
FRONTEND_DIR = ROOT_DIR / "fr" / "shift-logic"


def check_prerequisites():
    print("=" * 60)
    print("  ShiftLogic - Integrated Local Development Launcher")
    print("=" * 60)

    # 1. Check Python backend path
    app_py = BACKEND_DIR / "app.py"
    if not app_py.exists():
        print(f"[-] Backend entrypoint not found at: {app_py}")
        sys.exit(1)
    print(f"[+] Backend path verified: {BACKEND_DIR}")

    # 2. Check Frontend package.json
    fe_pkg = FRONTEND_DIR / "package.json"
    if not fe_pkg.exists():
        print(f"[-] Frontend package not found at: {fe_pkg}")
        sys.exit(1)
    print(f"[+] Frontend path verified: {FRONTEND_DIR}")


def main():
    check_prerequisites()

    python_executable = sys.executable
    npm_cmd = "npm.cmd" if sys.platform == "win32" else "npm"

    print("\n[*] Starting Backend: Flask API on http://127.0.0.1:5000 ...")
    backend_proc = subprocess.Popen(
        [python_executable, "app.py"],
        cwd=str(BACKEND_DIR),
        shell=False,
    )

    time.sleep(1.0)

    print("[*] Starting Frontend: Next.js on http://localhost:3000 ...")
    frontend_proc = subprocess.Popen(
        [npm_cmd, "run", "dev"],
        cwd=str(FRONTEND_DIR),
        shell=False,
    )

    print("\n" + "=" * 60)
    print("  ShiftLogic is now running!")
    print("  - Web Dashboard:  http://localhost:3000")
    print("  - Backend API:    http://127.0.0.1:5000")
    print("  - Health Check:   http://127.0.0.1:5000/health")
    print("  Press Ctrl+C at any time to shut down both servers.")
    print("=" * 60 + "\n")

    def cleanup(signum=None, frame=None):
        print("\n[*] Stopping ShiftLogic servers...")
        try:
            frontend_proc.terminate()
        except Exception:
            pass
        try:
            backend_proc.terminate()
        except Exception:
            pass
        sys.exit(0)

    signal.signal(signal.SIGINT, cleanup)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, cleanup)

    try:
        while True:
            time.sleep(1.0)
            if backend_proc.poll() is not None:
                print(f"[-] Backend process exited with code {backend_proc.returncode}")
                cleanup()
            if frontend_proc.poll() is not None:
                print(f"[-] Frontend process exited with code {frontend_proc.returncode}")
                cleanup()
    except KeyboardInterrupt:
        cleanup()


if __name__ == "__main__":
    main()
