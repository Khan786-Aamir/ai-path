"""CLI entry point for PathPilot AI autonomous 3D navigation agent."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from nav_agent.agent import NavigationAgent
from nav_agent.config import load_config


def build_parser() -> argparse.ArgumentParser:
    """Create CLI argument parser matching the required interface."""
    parser = argparse.ArgumentParser(
        prog="run.py",
        description="PathPilot AI: Autonomous 3D Navigation AI Agent",
    )
    parser.add_argument(
        "--scene",
        required=True,
        help="Path to input scene JSON file (e.g. datasets/case_a.json).",
    )
    parser.add_argument(
        "--request",
        required=True,
        help="Natural-language navigation request.",
    )
    parser.add_argument(
        "--out",
        required=True,
        help="Output result JSON file path (e.g. results/result_A.json).",
    )
    parser.add_argument(
        "--session",
        required=False,
        default=None,
        help="Optional session JSON file path for multi-turn state persistence.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    """Run the CLI command and exit 0 whenever the result JSON file is written."""
    parser = build_parser()
    args = parser.parse_args(argv)

    config = load_config()
    agent = NavigationAgent(config=config)
    result = agent.run(
        scene_path=Path(args.scene),
        request=args.request,
        out_path=Path(args.out),
        session_path=Path(args.session) if args.session else None,
    )

    if Path(args.out).is_file():
        print(
            f"Wrote {args.out} (status={result.get('status')}, "
            f"recommended_route_id={result.get('recommended_route_id')}, "
            f"attempts={result.get('attempts')}/{result.get('max_attempts')})"
        )
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
