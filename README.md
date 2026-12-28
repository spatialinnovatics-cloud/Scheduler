# Scheduler

Installable web app that sets sleep and wake times from East London Mosque's Isha and Fajr **beginning** times.

- Wake: Fajr start plus your offset.
- Sleep: late enough to follow Isha, and no earlier than your sleep target needs.
- At least 7 hours in total, always: when Isha and Fajr are too close together, a second sleep after Fajr makes up the rest.
- Events: add, delete, or load a plan file. Sleep always wins, then routine, fixed events, activities and study. Displaced study moves to free weekday time.
- `starter.json` is the built-in plan, loaded on first use. It holds no personal details.
- Your own changes are stored only on the device. Never commit a personal plan: this repository is public.
- `times.json` holds `[Fajr, Isha]` per date to 31 December 2027, from https://www.eastlondonmosque.org.uk/prayer-times. Add later years there, then bump `CACHE` in `sw.js`.

No build step: serve the folder over HTTPS. Run `npm test` for the tests.
