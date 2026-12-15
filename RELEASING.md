# Publishing a Clearflow update

The Clearflow editor checks this repository's **latest GitHub release**. When its tag is newer than the version it runs, it says so (a note in the corner and a dot on **Updates** in the top bar), and **Update now** downloads that release's source code and runs the release's own installer (`windows/install.ps1` or `mac/install.sh`) on the install folder, without prompts, then reopens the editor. No built files need to be attached to the release.

Windows and Mac share one version number.

## Steps

1. Raise the version in `app/clearflow/__init__.py` (for example `__version__ = "0.3.0"`). The Mac installer reads it from there for `Clearflow.app`. If you like, change the placeholder `v0.2.0` in `app/clearflow/static/index.html` too (the editor replaces it with the real version when it opens).
2. Commit and push to `main`.
3. On GitHub, open **Releases > Draft a new release**. Create the tag `v0.3.0` on `main`, give it a title, and write the notes. The notes appear under "What's new" in the update card, so keep them short and written for people using the app (plain text reads best; Markdown symbols are shown as typed).
4. Click **Publish release**. Open editors pick it up within a few hours, or right away with **Updates > Check now**.

Do not mark it as a pre-release or draft: the editor only reads the release GitHub calls "latest". Until the first release is published, GitHub answers "no release" and Clearflow simply says it is up to date.

## Notes

- The update keeps `.venv`, the `clearflow` command, the .mmd file association and the shortcuts; the installer refreshes them. Your diagrams are never touched.
- Before installing, the updater copies `app/`, `examples/` and the launcher aside. If the installer fails, it puts them back and opens the old version again.
- Close other Clearflow windows before updating on Windows: a second editor still running from the install folder can stop the installer replacing `app\` (the update then rolls back).
- `update.log` in the install folder (`D:\Applications\Tools\Clearflow`, `~/Applications/Clearflow`) records every failed check and every install step. `updates.json` holds the **Check for updates automatically** switch.
- Versions before 0.2.0 have no updater. Install 0.2.0 once by hand with the installer, as before.
