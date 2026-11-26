WesStudy v5.4.4

Änderungen:
- Wochenstatus: Gelb bei noch offenen Lernstunden, Grün nur bei vollständig geplanter Woche.
- Desktop-Sidebar neu angeordnet, kein Text-Overlap, geringerer Abstand zum Hauptinhalt.
- Sidebar im Light Mode an das helle Design angepasst.
- Nachholen-Bereich klar als eigener Abschnitt mit Rahmen abgesetzt.
- Fortschritt-zum-Lernziel-Karte im Light Mode hell und kontrastreich gestaltet.
- Letzte Sessions: unterschiedliche Fach-Icons je nach Fachtyp; Farbe weiterhin aus „Fach bearbeiten“.
- Dark Mode weiterhin separat abgestimmt.


## v5.4.6
- Wochenansicht: Long-Press auf Mobilgeräten öffnet Bearbeiten/Löschen.
- Desktop: Rechtsklick auf einen Termin öffnet Bearbeiten/Löschen.
- Normaler Klick behält die bisherige Tagesnavigation.


## v5.4.8
- Die starre Tageskapazitäts-Prüfung beim manuellen Semesterplan wurde entfernt.
- Mehr als 5 Stunden pro Tag können jetzt manuell eingetragen und gespeichert werden.
- Die intelligente Auto-Verteilung darf weiterhin interne Kapazitäten als Planungshilfe verwenden; sie blockiert den manuellen Semesterplan nicht mehr.


## v5.4.9
- Semesterplan-Felder akzeptieren beliebige Dezimalwerte (`step="any"`).
- Keine Rundung mehr auf 0,25 Stunden / 15-Minuten-Schritte.
- Werte wie 3,83 / 4,1 / 5,55 werden akzeptiert und minutengenau gespeichert.

## v5.5.0
- Wochenansicht: Klick/Tap auf die tägliche Soll-Anzeige bearbeitet das Soll direkt, ohne in die Tagesansicht zu wechseln.
- Direkte Soll-Eingabe akzeptiert beliebige Dezimalwerte (Komma oder Punkt) und speichert minutengenau.
- Keyboard: Enter/Leertaste auf der Soll-Anzeige öffnet die Bearbeitung.

## v5.5.1
- Fixed the JavaScript syntax error in v5.5.0 that made the whole app non-interactive.
- Quick weekly Soll edit remains enabled by tapping/clicking the Soll summary.

## v5.5.2
- Changing Semesterbeginn/-ende now keeps existing Semesterplan values inside the range and auto-adds missing days from actual planned `study`/`makeup` blocks in `dailyPlan`.
- Extending the semester into a new month therefore updates `Verplant`, `Noch offen`, `Freie Tage`, and `Rest Ø` immediately when study blocks already exist there.
- Shrinking the range still excludes days outside the semester without deleting the underlying calendar appointments.

## v5.5.3
- Fixed Today card mismatch with "Heute geplant".
- Today detail now uses Semesterplan target or actual study blocks as fallback.
- Added green Lernziel progress bar to mobile dashboard.

## v5.5.4
- Added today to the "Vergangene Tage" list.
- Added per-day progress bars on mobile and desktop.
- Today's incomplete progress stays green while the day is ongoing.
- Completed days show 100% green + "Erreicht".
- Past incomplete days show yellow progress + remaining time "offen".
- Today's unfinished time is not counted as backlog until the day becomes a past day.

## v5.5.5
- Moved the plan-position status directly below "Fortschritt zum Lernziel".
- Holiday mode: ahead/on-plan is green; behind-plan is red.
- Semester mode keeps the same logic with "Gesamtplan".
- Removed the separate lower plan-status card.

## v5.5.6
- In "Vergangene Tage": unplanned days now use a dedicated light-green style with a calendar icon.
- If a day has no planned study time, the card hides progress bar, percentage, and the Geplant/Erledigt text.
- "Nicht geplant" is now visually distinct from completed days.

## v5.5.7
- Fixed Today card showing "Nicht geplant" even when a Semesterplanung target exists.
- Today card now shows the remaining time as "... offen" and uses yellow while incomplete.
- Corrected wording to "Aus der Semesterplanung".
- In "Vergangene Tage", today's incomplete progress (icon, bar, status and Heute badge) is yellow.
- Once today's target reaches 100%, it switches to green "Erreicht".

## v5.5.8
- Gesamtplan status now follows the actual Ferienplan + Semesterplanung Soll values up to today.
- Removed the old linear day-by-day distribution of the semester target.
- Study progress is compared against the real cumulative planned hours.
- Makeup study sessions also count toward overall completed study time.

## v5.5.9
- "Heute gelernt" now compares against the actual daily Soll from Semesterplanung.
- The weekly required average remains an informational weekly indicator only.
- If today's plan is reached, the card shows "Tagesplan erreicht" instead of a false remaining amount.
- If no study time is planned today, it shows "Heute keine Lernzeit geplant" or "Zusätzlich gelernt".

## v5.6.0
- Fächer list is now automatically sorted by completion percentage.
- Highest percentage appears first, lowest percentage last.
- The order updates immediately whenever study progress changes.
- Ties are sorted by completed study time, then alphabetically.

## v5.6.1
- Added a weekly target roadmap to the dashboard progress card.
- The user-defined study target (for example 85%) is divided evenly across all semester weeks.
- Small vertical markers show the cumulative Soll percentage for every week.
- The current week is highlighted.
- Separate markers show actual progress and this week's Soll.
- Works responsively on mobile and desktop.

## v5.8.0 — GitHub source fix
- Fixed directly on the current GitHub source, not on an older exported build.
- Wochenplan now has a real internal vertical scroll covering 00:00–24:00.
- Weekday headers stay visible while scrolling.
- Activities may cross midnight (example 22:00–01:30).
- Overnight activities continue visually after 00:00 in the next day column.
- Added Open Days directly before Lernumfang.
- Open Days collects every incomplete past planned study day from the whole semester.
- Past 10-day list remains unchanged.
- Backlog now uses all open past days.

## v5.8.1 — 8. Semester
- Added 8. Semester to Aktuelles Plansemester.
- Added 8. Semester to module origin/plan semester selectors.
- Existing semesters 1–7 and Sommer remain unchanged.
- Added a compatibility hook in app.js so semester 8 is available even if that script is used independently later.

## v5.8.2 — 8. Semester render fix
- Fixed Studienfortschritt grouping: 8. Semester is now rendered as its own semester card.
- Modules assigned to plan semester 8 no longer disappear.
- Updated both index.html and app.js so both code paths support semester 8.

## v5.8.3 — Übertroffene Tage
- Adds surplus days and net study balance below Open Days. Includes past unplanned days with study time; excludes today until it ends. Existing deficits remain unchanged.
- Updates service worker cache version.
