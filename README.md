# kiwikv status

Whether [kiwikv](https://kiwikv.my.id)'s API, storage and dashboard are working right now, and over the last 90 days.

- **The page:** `docs/index.html`, served by GitHub Pages. It reads the results from the `data` branch.
- **The checks:** `checks.json` lists what is checked. `scripts/check.mjs` checks each one (one retry, 10-second limit; slower than 2 seconds counts as slow) and saves the result to the `data` branch.
- **When:** every 5 minutes, started from outside with a `repository_dispatch` of type `check`, and every 15 minutes by GitHub's own schedule as a backup. You can also run **Check** by hand from the Actions tab.
- **UptimeRobot:** with an `UPTIMEROBOT_API_KEY` secret (a read-only key), the page also shows UptimeRobot's own view of its monitors on kiwikv.my.id by their UptimeRobot names (any others on the account are left out).
- **Sign-in:** with a `SIGNIN_URL` repository variable, sign-in is checked too.

## Posting a note

Actions > **Note** > Run workflow. Write the note in English (and Indonesian if you like) and pick how serious it is. Run it again with both messages empty to take the note down.

## Data

On the `data` branch:

- `latest.json`: the last round.
- `daily.json`: per day (Jakarta time) and check, how many rounds ran and how many passed; 90 days kept.
- `events.json`: the last 50 times a check went down or came back.
- `note.json`: the note at the top of the page, or `null`.
