# Scheduler

Installable web app that sets sleep and wake times from East London Mosque's Isha and Fajr **beginning** times.

- Wake: Fajr start plus your offset.
- Sleep: late enough to follow Isha, and no earlier than your sleep target needs.
- At least 7 hours in total, always: when Isha and Fajr are too close together, a second sleep after Fajr makes up the rest.
- Events: add, delete, or load a plan file. Sleep always wins, then routine, fixed events, activities and study. Displaced study moves to free weekday time.
- `jamaah.json` holds Wapping Noorani Masjid jama'ah times (Fajr, Zuhr, Asr, Maghrib, Isha), for the dates published so far.
- `expected.json` holds estimated jama'ah times, used and labelled only while a date is unpublished.
- `.github/workflows/update-times.yml` rechecks both sources daily with `tools/update.mjs`. Times that fail its checks are not saved.
- `starter.json` is the built-in plan, loaded on first use. It holds no personal details.
- Your own changes are stored only on the device. Never commit a personal plan: this repository is public.
- `times.json` holds `[Fajr, Isha]` per date to 31 December 2027, from https://www.eastlondonmosque.org.uk/prayer-times. New years are added by the daily update.

No build step: serve the folder over HTTPS. Run `npm test` for the tests.
