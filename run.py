#!/usr/bin/env python3
"""
CIS 4626 Project Runner
1. Installs dependencies for server and client
2. Runs unit tests
3. Runs server and frontend development environments concurrently
"""

import subprocess
import sys

def run_command(cmd: str, description: str, can_fail: bool = False) -> None:
    print(f"\n========================================")
    print(f"  {description}")
    print(f"  Command: {cmd}")
    print(f"========================================\n")
    result = subprocess.run(cmd, shell=True)
    if result.returncode != 0 and not can_fail:
        print(f"\n❌ Error: '{description}' failed with exit code {result.returncode}")
        sys.exit(result.returncode)

def main():
    try:
        run_command("npm install", "Step 1: Installing dependencies for client and server")
        run_command("npm test", "Step 2: Running automated unit tests")
        run_command("npm run dev", "Step 3: Starting server and frontend concurrently")
    except KeyboardInterrupt:
        print("\n👋 Project runner stopped.")
        sys.exit(0)

if __name__ == "__main__":
    main()
