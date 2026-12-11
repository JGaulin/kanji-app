# Optional: organise auto-backups with a Shortcut

The app presents the `kanji-latest.json` download at lesson start/completion
when the auto-backup interval (Settings → Auto-backup interval, default 24h,
0 = never) has elapsed since the last save and progress changed. iOS intercepts
the download with a preview — tap through to save it (overwrite) in
**iCloud Drive → Downloads**, so it's already off-device.

This Shortcut is optional tidiness: it copies the latest download into a
dedicated **iCloud Drive/Kanji App** folder on a schedule. It cannot generate a
backup by itself (Shortcuts can't read the web app's database) — it only
organises the file the app already downloaded.

## Setup (one time, on the iPhone)

1. In Files, create a folder **Kanji App** in iCloud Drive.
2. Open **Shortcuts** → **+** → name it `Organise Kanji Backup`.
3. Add actions:
   - **Get File**
     - File Path: `Downloads/kanji-latest.json`
     - Turn **On Error: Continue** off (if there's no file yet, the run just stops)
   - **Save File**
     - Input: the file from the step above
     - File Path: `Kanji App/kanji-latest.json` (in iCloud Drive)
     - Turn **Overwrite** on
4. (Optional, belt and braces) **Automation** tab → **+** → **Time of Day**
   → pick days (e.g. Mon/Wed/Fri) and a time → Run Immediately if offered →
   choose `Organise Kanji Backup`.

## If the preview doesn't appear

Use the amber banner's **Export backup** button instead (share sheet → Save to
Files → iCloud Drive/Kanji App), and consider the share-sheet variant: a
Shortcut whose input is Files, with a single **Save File** action to the same
path, shown in the share sheet.
