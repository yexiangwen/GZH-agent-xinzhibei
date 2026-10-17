"""Package committed source for the existing Tencent deployment without server config."""
import argparse
import hashlib
import io
import json
import shutil
import stat
import subprocess
import tarfile
import zipfile
from pathlib import Path, PurePosixPath
from verify_tencent_release import verify_release


def package_release(root, output, ref='HEAD', git='git', readme='docs/contextual-online-images-deploy.md'):
    def run(*args):
        return subprocess.check_output([git, *args], cwd=root)
    commit = run('rev-parse', '--verify', ref + '^{commit}').decode().strip()
    tree = run('rev-parse', commit + '^{tree}').decode().strip()
    entries = {}
    with tarfile.open(fileobj=io.BytesIO(run('archive', commit))) as source:
        for member in source:
            if not member.isfile():
                continue
            name = member.name
            parts = PurePosixPath(name).parts
            if any(p in ('.data', '.git', 'node_modules', 'artifacts') for p in parts):
                continue
            if parts[-1].startswith('.env') and parts[-1] != '.env.example':
                continue
            if name.startswith('deploy/tencent/') and (parts[-1].startswith('compose') or parts[-1] == 'Caddyfile'):
                continue
            entries[name] = (source.extractfile(member).read(), 0o755 if member.mode & 0o111 else 0o644)
    if readme:
        if readme not in entries:
            raise ValueError(f'Release readme is not in committed source: {readme}')
        entries['DEPLOY-README.md'] = entries[readme]
    manifest = {'commit': commit, 'tree': tree, 'files': [
        {'path': name, 'bytes': len(data), 'mode': oct(mode), 'sha256': hashlib.sha256(data).hexdigest()}
        for name, (data, mode) in sorted(entries.items())
    ]}
    entries['RELEASE-MANIFEST.json'] = (json.dumps(manifest, ensure_ascii=False, indent=2).encode(), 0o644)
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, (data, mode) in sorted(entries.items()):
            entry = zipfile.ZipInfo(name, date_time=(2026, 10, 15, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = (stat.S_IFREG | mode) << 16
            entry.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(entry, data)
    count = verify_release(output)
    with zipfile.ZipFile(output) as archive:
        for name, (data, _) in entries.items():
            assert archive.read(name) == data, f'Content mismatch: {name}'
    digest = hashlib.sha256(output.read_bytes()).hexdigest()
    output.with_suffix('.zip.sha256').write_text(f'{digest}  {output.name}\n', encoding='ascii')
    output.with_suffix('.manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'path': str(output.resolve()), 'files': count, 'commit': commit, 'sha256': digest}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output')
    parser.add_argument('--ref', default='HEAD')
    parser.add_argument('--git', default=shutil.which('git') or 'git')
    parser.add_argument('--readme', default='docs/contextual-online-images-deploy.md', help='Committed project-relative deployment guide to copy to DEPLOY-README.md')
    args = parser.parse_args()
    package_release(Path(__file__).resolve().parents[1], args.output, args.ref, args.git, args.readme)
