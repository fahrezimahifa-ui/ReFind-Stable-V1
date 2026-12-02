"""Load the ReFind Stable 1.8.0 1:1 sanitized mock dataset (SQL + media) into any MariaDB/MySQL database.

Usage examples:
    # Full load (schema + reference seed + views + 1:1 demo mock data + media)
    python mock-data/load-mock-data.py --database refind_demo --user root --media-dir /path/to/storage/app/private/refind

    # Using a MariaDB/MySQL defaults file (keeps credentials out of command history)
    python mock-data/load-mock-data.py --defaults-extra-file my-client.ini --database refind_demo --media-dir /path/to/private/refind

    # Load only the mock rows into a database that already has core-schema.sql + seed-reference.sql + views.sql
    python mock-data/load-mock-data.py --database refind_demo --user root --data-only --media-dir /path/to/private/refind
"""
import argparse
import os
import pathlib
import shutil
import subprocess
import sys

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
MOCK_DIR = REPO_ROOT / 'mock-data'
MEDIA_SRC = MOCK_DIR / 'media'

FULL_SQL_ORDER = [
    REPO_ROOT / 'database' / 'core-schema.sql',
    REPO_ROOT / 'database' / 'seed-reference.sql',
    REPO_ROOT / 'database' / 'views.sql',
    MOCK_DIR / 'demo-seed.sql',
]

EXPECTED_COUNTS = {
    'users': 14,
    'items': 68,
    'item_photos': 66,
    'item_matches': 45,
    'item_status_history': 203,
    'claims': 23,
    'claim_messages': 40,
    'claim_photos': 5,
    'handovers': 12,
    'notifications': 244,
}


def build_mysql_cmd(args: argparse.Namespace) -> list[str]:
    cmd = [args.mysql_bin]
    if args.defaults_extra_file:
        cmd.append(f'--defaults-extra-file={args.defaults_extra_file}')
    else:
        if args.host:
            cmd.extend(['-h', args.host])
        if args.port:
            cmd.extend(['-P', str(args.port)])
        if args.user:
            cmd.extend(['-u', args.user])
    cmd.append('--default-character-set=utf8mb4')
    cmd.append(args.database)
    return cmd


def run_sql_file(base_cmd: list[str], sql_path: pathlib.Path, env: dict[str, str]) -> None:
    if not sql_path.is_file():
        raise FileNotFoundError(f'Missing SQL file: {sql_path}')
    with sql_path.open('rb') as handle:
        result = subprocess.run(base_cmd, stdin=handle, env=env, capture_output=True)
    if result.returncode != 0:
        err = result.stderr.decode('utf-8', errors='replace').strip()
        raise RuntimeError(f'Failed importing {sql_path.name}: {err}')


def copy_media(dst_root: pathlib.Path) -> int:
    copied = 0
    for sub in ('avatars', 'claims', 'evidence', 'items'):
        src_dir = MEDIA_SRC / sub
        if not src_dir.is_dir():
            continue
        for src in sorted(src_dir.rglob('*')):
            if not src.is_file():
                continue
            rel = src.relative_to(MEDIA_SRC)
            dst = dst_root / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
            copied += 1
    return copied


def verify_import(base_cmd: list[str], env: dict[str, str], media_dir: pathlib.Path | None) -> None:
    problems = []
    for table, expected in EXPECTED_COUNTS.items():
        r = subprocess.run(
            [*base_cmd, '-N', '-B', '-e', f'SELECT COUNT(*) FROM `{table}`'],
            env=env, capture_output=True, text=True
        )
        if r.returncode != 0:
            problems.append(f'{table}: query failed ({r.stderr.strip()})')
            continue
        actual = int(r.stdout.strip())
        if actual != expected:
            problems.append(f'{table}: expected {expected} rows, found {actual}')
    if media_dir is not None:
        for src in sorted(MEDIA_SRC.rglob('*')):
            if src.is_file():
                dst = media_dir / src.relative_to(MEDIA_SRC)
                if not dst.is_file():
                    problems.append(f'missing media file: {dst}')
    if problems:
        for p in problems:
            print('FAIL:', p, file=sys.stderr)
        sys.exit(1)
    print('Verified: all 10 mock data tables and 74 media files match the 1:1 Stable 1.8.0 snapshot.')


def main() -> None:
    parser = argparse.ArgumentParser(description='Load ReFind 1:1 mock data (SQL + media).')
    parser.add_argument('--mysql-bin', default='mysql', help='Path to mysql/mariadb client binary (default: mysql)')
    parser.add_argument('--defaults-extra-file', help='Path to a MySQL/MariaDB client .ini file')
    parser.add_argument('--host', default='127.0.0.1', help='Database host (default: 127.0.0.1)')
    parser.add_argument('--port', type=int, default=3306, help='Database port (default: 3306)')
    parser.add_argument('--user', help='Database username')
    parser.add_argument('--password-env', default='MYSQL_PWD', help='Env var holding DB password (default: MYSQL_PWD)')
    parser.add_argument('--database', required=True, help='Target database name (must already exist)')
    parser.add_argument('--data-only', action='store_true', help='Skip schema/reference/views and import only demo-seed.sql')
    parser.add_argument('--media-dir', type=pathlib.Path, help='Target private media root (receives avatars/, claims/, evidence/, items/)')
    parser.add_argument('--verify', action='store_true', help='Verify row counts and media files after loading')
    args = parser.parse_args()

    env = dict(os.environ)
    if args.password_env and args.password_env in os.environ and args.password_env != 'MYSQL_PWD':
        env['MYSQL_PWD'] = os.environ[args.password_env]

    base_cmd = build_mysql_cmd(args)
    sql_files = [MOCK_DIR / 'demo-seed.sql'] if args.data_only else FULL_SQL_ORDER

    for sql_file in sql_files:
        print(f'Importing {sql_file.relative_to(REPO_ROOT)} ...')
        run_sql_file(base_cmd, sql_file, env)

    if args.media_dir is not None:
        count = copy_media(args.media_dir)
        print(f'Copied {count} EXIF-stripped mock media files to {args.media_dir}')

    if args.verify:
        verify_import(base_cmd, env, args.media_dir)

    print('Done. Sign in with student@refind.test or bm@refind.test (password: ReFindDemo2026!).')


if __name__ == '__main__':
    main()
