import argparse
import json

from cabinet_core import verify_backup


def main():
    parser = argparse.ArgumentParser(description="Verify a Toy Cabinet backup archive.")
    parser.add_argument("backup")
    args = parser.parse_args()
    print(json.dumps(verify_backup(args.backup), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
