"""Read-only protection snapshot; writes only the explicitly named new evidence file."""
import hashlib, json, pathlib, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
def git(path, *args):
    return subprocess.check_output(['git', '--no-optional-locks', '-C', str(path), *args], text=True, encoding='utf-8').strip()
def digest(path):
    return hashlib.file_digest(open(path, 'rb'), 'sha256').hexdigest()
def files(path):
    return {p.relative_to(path).as_posix(): digest(p) for p in sorted(path.rglob('*')) if p.is_file()}
def workspace(path):
    names = git(path, 'ls-files', '--others', '--modified', '--exclude-standard').splitlines()
    return dict(head=git(path,'rev-parse','HEAD'), branch=git(path,'branch','--show-current'), status=git(path,'status','--porcelain=v1'), hashes={n:digest(path/n) for n in sorted(set(names)) if (path/n).is_file()})
result = dict(main=workspace(pathlib.Path('D:/MyCinema')), jarvis=workspace(pathlib.Path('D:/MyCinema.worktrees/lumora-jarvis-desktop')), tags=git(ROOT,'show-ref','--tags'), stage12=files(ROOT/'output/integration/Lumora-Jarvis-1.1.2-dev-stage12-0d153c944b4b'), rc1=files(ROOT/'output/release-candidate/Lumora-1.1.2-rc1'))
target=ROOT/sys.argv[1]
target.parent.mkdir(parents=True,exist_ok=True)
with target.open('x',encoding='utf-8') as stream: json.dump(result,stream,ensure_ascii=False,indent=2)
print(json.dumps(dict(output=str(target), main=result['main']['head'], jarvis=result['jarvis']['head'], stage12Files=len(result['stage12']), rc1Files=len(result['rc1'])),indent=2))
