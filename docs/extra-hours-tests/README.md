# Extra-hours end-to-end test (reqs 83-87)

`test-extra-hours.js` starts the real app on port 5057, calls the API with the seeded accounts and prints
PASS / FAIL for 42 checks covering reqs 83-87 and the answered open questions (see `docs/EXTRA_HOURS_NOTES.md`).

Requirements: MongoDB running, `backend/.env` set, seed data loaded (`npm run seed:all`).
Run it from the `backend` folder:

```
cd backend
node ../docs/extra-hours-tests/test-extra-hours.js
```

What it changes and puts back:
- creates up to 3 extra-hours requests (Meriam Khalifa for 64-10006, Nada Hesham for 64-10004) and deletes them;
- sets 64-10006's GPA to 3.9 for a moment (probation re-check) and restores it;
- moves the current term's advising deadline to yesterday for a moment (deadline checks) and restores it.

Notes:
- Do not pipe the output into `Select-Object -First N`: it stops the script before its clean-up runs.
- Some ports (e.g. 5060) are blocked by Node's `fetch`; keep 5057 or another normal port.
