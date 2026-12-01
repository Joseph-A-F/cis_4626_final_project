#!/usr/bin/env python3
"""
File: run.py
Description: Cross-workspace bootstrap, verification, and dev-server runner for the project.

Purpose:
Provides a single command-line entry point to install dependencies, verify code quality and
automated tests, and start both the frontend and backend development servers together.

How it accomplishes this:
1. Runs `npm install` at the repository root to sync client and server workspace dependencies.
2. Runs `npm run typecheck`, `npm run lint`, and `npm test` to catch type, style, and logic issues early.
3. Launches `npm run dev` to run the Express backend and Vite frontend concurrently.
"""

import subprocess
import sys


def run_command(cmd: str, description: str, can_fail: bool = False) -> None:
    """Execute a shell command with a formatted banner and exit if a required step fails."""
    print(f"\n========================================")
    print(f"  {description}")
    print(f"  Command: {cmd}")
    print(f"========================================\n")
    result = subprocess.run(cmd, shell=True)
    if result.returncode != 0 and not can_fail:
        print(f"\n❌ Error: '{description}' failed with exit code {result.returncode}")
        sys.exit(result.returncode)


def main():
    """Run installation, quality checks, tests, and concurrent dev servers."""
    try:
        run_command("npm install", "Step 1: Installing dependencies for client and server")
        run_command("npm run typecheck", "Step 2: Checking TypeScript types")
        run_command("npm run lint", "Step 3: Checking code standards with ESLint")
        run_command("npm test", "Step 4: Running automated unit tests")
        run_command("npm run dev", "Step 5: Starting server and frontend concurrently")
    except KeyboardInterrupt:
        print("\n👋 Project runner stopped.")
        sys.exit(0)


if __name__ == "__main__":
    main()
