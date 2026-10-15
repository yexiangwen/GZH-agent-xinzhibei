"""Validate a Tencent source ZIP before it is handed off for Linux deployment."""
import argparse
import stat
import zipfile
from pathlib import PurePosixPath


def verify_release(path):
    with zipfile.ZipFile(path) as archive:
        assert archive.testzip() is None, 'ZIP integrity check failed'
        names = set(archive.namelist())
        for required in ('server/index.mjs', 'server/app.mjs', 'deploy/tencent/Dockerfile'):
            assert required in names, f'Missing runtime file: {required}'
        for entry in archive.infolist():
            parts = PurePosixPath(entry.filename).parts
            assert not entry.filename.startswith('/') and '..' not in parts, entry.filename
            assert not any(p in ('.data', '.git', 'node_modules', 'artifacts') for p in parts), entry.filename
            assert not (parts[-1].startswith('.env') and parts[-1] != '.env.example'), entry.filename
            if entry.filename.startswith('deploy/tencent/'):
                assert not (parts[-1].startswith('compose') or parts[-1] == 'Caddyfile'), entry.filename
            mode = entry.external_attr >> 16
            assert entry.create_system == 3, f'{entry.filename}: missing Unix permissions'
            expected = 0o755 if entry.is_dir() or mode & 0o111 else 0o644
            assert stat.S_IMODE(mode) == expected, f'{entry.filename}: mode {oct(stat.S_IMODE(mode))}, expected {oct(expected)}'
        return len(names)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive')
    args = parser.parse_args()
    print(f'ZIP verified: {verify_release(args.archive)} entries; Linux permissions and server-config exclusions passed')
