# Optional: organise auto-backups with a Shortcut

The app can auto-download `kanji-latest.json` on launch when the last backup is
stale (Settings → Auto-backup on launch). On iOS that download lands in
**iCloud Drive → Downloads** by default, so it's already off-device.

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

## If the auto-download doesn't happen

iOS may block downloads started without a tap. If `kanji-latest.json` never
appears in Downloads after launching the app with a stale backup, use the
amber banner's **Export backup** button instead (share sheet → Save to Files →
iCloud Drive/Kanji App), and consider the share-sheet variant: a Shortcut whose
input is Files, with a single **Save File** action to the same path, shown in
the share sheet.
