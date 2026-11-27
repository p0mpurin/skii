# Implementation plan

1. Model the school, offerings, people, scheduling, and payments. Seed the 2026–27 season and create a persistent local repository.
2. Connect booking, availability, pricing, the planner, and assignment. Verify private lesson and group course workflows.
3. Add customer and instructor management, finance, analytics, settings, and demo controls. Run regression and browser checks.

A school owns locations, meeting points, settings, users, instructors, products, courses, customers, reservations, transactions, and activity. Courses own sessions and reservations reference either a private product or a group course. Each reservation references a paying customer and has a separate participant roster. Schedule allocations link instructors to private reservations or course sessions. A reservation has its own lifecycle independently of payment transactions. The demo stores local calendar days and wall-clock minutes in Europe/Rome for scheduling, ISO UTC timestamps for events, and integer cents for money.
