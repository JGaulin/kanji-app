# Working notes

- After adding or changing any user-facing feature, run the local test lab so it
  opens in the browser for the user to check: `cd app && npm run lab`. Do this
  in addition to `npm run test:all` and `npm run build`. If the lab is already
  running, just tell the user it is live and hot-reloaded.
- Local browser data lives on `localhost` only; never treat it as the user's
  real progress/backups. The lab dev server preloads the synthetic "Everything"
  scenario (outside-the-app reset button included); production is unaffected.
- Keep the synthetic "Everything" scenario up to date whenever features change:
  update it so each new or changed behavior has data in the sample to exercise it
  (and update its guide/tests accordingly).
