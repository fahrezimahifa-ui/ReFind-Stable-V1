"""Seed the hosted Vercel demo: MySQL schema + 1:1 mock rows, private Vercel Blob media, and photo embeddings.

Usage:
    python -B tools/cloud-seed.py --host <host> --port <port> --user <user> --database <db> [--ssl-ca <ca.pem>] --all
    python -B tools/cloud-seed.py ... --apply-update database/updates/<file>.sql   one idempotent data update on an existing database
Requires MYSQL_PWD in env for database actions and BLOB_READ_WRITE_TOKEN in env for Blob uploads.
"""
import argparse
import hashlib
import json
import os
import struct
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MYSQL = Path('C:/ReFind-Laravel/runtime/mariadb/bin/mariadb.exe')
DEFAULT_VISUAL_ROOT = Path('C:/ReFind-Laravel/state/demo/visual')


def mysql_cmd(args, mysql_bin):
    cmd = [
        mysql_bin,
        f'--host={args.host}',
        f'--port={args.port}',
        f'--user={args.user}',
        '--default-character-set=utf8mb4',
    ]
    if args.ssl_ca:
        cmd.append(f'--ssl-ca={args.ssl_ca}')
    cmd.append(args.database)
    return cmd


def run_sql_file(args, mysql_bin, sql_path):
    print(f'Applying {sql_path.relative_to(ROOT)} ...', flush=True)
    raw = sql_path.read_bytes()
    proc = subprocess.run(mysql_cmd(args, mysql_bin), input=raw, capture_output=True)
    if proc.returncode != 0:
        raise RuntimeError(f'{sql_path.name} failed: ' + proc.stderr.decode('utf-8', 'replace')[-600:])


def seed_db(args, mysql_bin):
    for rel in ('database/core-schema.sql', 'database/seed-reference.sql', 'database/views.sql', 'mock-data/demo-seed.sql'):
        run_sql_file(args, mysql_bin, ROOT / rel)
    print('Database schema, reference data, views, and mock rows seeded.', flush=True)


def seed_blob(args):
    token = args.blob_token or os.environ.get('BLOB_READ_WRITE_TOKEN', '')
    if not token:
        raise RuntimeError('BLOB_READ_WRITE_TOKEN is required for --seed-blob.')
    media_root = ROOT / 'mock-data/media'
    files = sorted(p for p in media_root.rglob('*.jpg') if p.is_file())
    if not files:
        raise RuntimeError(f'No JPEG files found under {media_root}')
    for idx, file_path in enumerate(files, 1):
        rel = file_path.relative_to(media_root).as_posix()
        qs = urllib.parse.urlencode({'pathname': rel})
        req = urllib.request.Request(
            f'https://vercel.com/api/blob/?{qs}',
            data=file_path.read_bytes(),
            method='PUT',
            headers={
                'Authorization': f'Bearer {token}',
                'Content-Type': 'image/jpeg',
                'x-api-version': '13',
                'x-content-type': 'image/jpeg',
                'x-add-random-suffix': '0',
                'x-allow-overwrite': '1',
                'x-vercel-blob-access': 'private',
            },
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            if resp.status < 200 or resp.status >= 300:
                raise RuntimeError(f'Blob upload failed for {rel}: HTTP {resp.status}')
        if idx % 20 == 0 or idx == len(files):
            print(f'Uploaded {idx}/{len(files)} blobs ...', flush=True)


def find_visual_index(visual_root):
    if (visual_root / 'current.json').is_file():
        return visual_root
    candidates = sorted(p.parent for p in visual_root.glob('*/current.json'))
    if not candidates:
        raise RuntimeError(f'No current.json found under {visual_root}')
    return candidates[0]


def seed_embeddings(args, mysql_bin):
    index_dir = find_visual_index(Path(args.visual_dir))
    meta = json.loads((index_dir / 'current.json').read_text(encoding='utf-8'))
    model_key = meta['model_key']
    dims = int(meta['dimensions'])
    bin_bytes = (index_dir / meta['file']).read_bytes()
    media_root = ROOT / 'mock-data/media'
    values_sql = []
    for photo_id, entry in sorted(meta['entries'].items(), key=lambda kv: int(kv[0])):
        slot = int(entry['slot'])
        offset = slot * 4 * dims
        vec_bytes = bin_bytes[offset:offset + 4 * dims]
        if len(vec_bytes) != 4 * dims:
            continue
        struct.unpack(f'<{dims}f', vec_bytes)
        rel = entry['path']
        media_file = media_root / rel
        sha256 = hashlib.sha256(media_file.read_bytes()).hexdigest() if media_file.is_file() else entry['sha256']
        mk_sql = model_key.replace("'", "''")
        path_sql = rel.replace("'", "''")
        at_sql = entry.get('at', '2026-12-04T00:00:00Z').replace('T', ' ').rstrip('Z')
        values_sql.append(
            f"({int(photo_id)}, '{mk_sql}', '{path_sql}', '{sha256}', {dims}, UNHEX('{vec_bytes.hex()}'), '{at_sql}')"
        )
    if not values_sql:
        raise RuntimeError('No embedding entries extracted from visual index.')
    sql = (
        'INSERT INTO item_photo_embeddings (photo_id, model_key, file_path, file_sha256, dimensions, embedding, indexed_at) VALUES\n'
        + ',\n'.join(values_sql)
        + '\nON DUPLICATE KEY UPDATE file_path=VALUES(file_path), file_sha256=VALUES(file_sha256), '
        + 'dimensions=VALUES(dimensions), embedding=VALUES(embedding), indexed_at=VALUES(indexed_at);\n'
    )
    proc = subprocess.run(mysql_cmd(args, mysql_bin), input=sql.encode('utf-8'), capture_output=True)
    if proc.returncode != 0:
        raise RuntimeError('Embedding import failed: ' + proc.stderr.decode('utf-8', 'replace')[-600:])
    print(f'Imported {len(values_sql)} photo embeddings for {model_key}.', flush=True)


def main():
    parser = argparse.ArgumentParser(description='Seed hosted ReFind Vercel demo.')
    parser.add_argument('--host', default=os.environ.get('DB_HOST', ''))
    parser.add_argument('--port', type=int, default=int(os.environ.get('DB_PORT', '3306')))
    parser.add_argument('--user', default=os.environ.get('DB_USERNAME', ''))
    parser.add_argument('--database', default=os.environ.get('DB_DATABASE', 'defaultdb'))
    parser.add_argument('--ssl-ca', default=os.environ.get('DB_SSL_CA_FILE', ''))
    parser.add_argument('--mysql-bin', default=str(DEFAULT_MYSQL) if DEFAULT_MYSQL.is_file() else 'mysql')
    parser.add_argument('--blob-token', default='')
    parser.add_argument('--visual-dir', default=str(DEFAULT_VISUAL_ROOT))
    parser.add_argument('--seed-db', action='store_true')
    parser.add_argument('--seed-blob', action='store_true')
    parser.add_argument('--seed-embeddings', action='store_true')
    parser.add_argument('--all', action='store_true')
    parser.add_argument('--apply-update', default='', help='an idempotent SQL file under database/updates/')
    args = parser.parse_args()
    if not (args.all or args.seed_db or args.seed_blob or args.seed_embeddings or args.apply_update):
        parser.error('Specify at least one of --seed-db, --seed-blob, --seed-embeddings, --apply-update, or --all')
    if (args.all or args.seed_db or args.seed_embeddings or args.apply_update) and (not args.host or not args.user):
        parser.error('--host and --user (or DB_HOST / DB_USERNAME) are required for database operations')
    if args.all or args.seed_db:
        seed_db(args, args.mysql_bin)
    if args.all or args.seed_blob:
        seed_blob(args)
    if args.all or args.seed_embeddings:
        seed_embeddings(args, args.mysql_bin)
    if args.apply_update:
        update = (ROOT / args.apply_update).resolve()
        if update.parent != ROOT / 'database/updates' or update.suffix != '.sql' or not update.is_file():
            parser.error('--apply-update takes an existing .sql file in database/updates/')
        run_sql_file(args, args.mysql_bin, update)


if __name__ == '__main__':
    main()
