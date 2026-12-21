# Garage review: to-do

🎨 = changes the UI, so it needs a mockup you approve before any code is written.
Left out: section G (51–58) and section H (59–63), because they're about the data in the app, not the app itself.
Dropped: 23 (Log service in the Log menu), at your request.

## Phase 1: fixes with no UI change (can start now)

### Wrong numbers
- [x] 1. Changing a reminder's interval recalculates when it's next due
- [x] 2. Distance per week uses the real span between readings, not a fixed 30 days
- [x] 6. Hide fuel cost per km until there's enough data (goes with 25)
- [x] 7. Store the insurance renewal date in one place only

### Bugs
- [x] 11. The board's "due" count matches the overdue cards it shows
- [x] 12. Board and job card count parts the same way (3/5 vs 2/5)
- [x] 14. Valve clearance is judged by distance, the way it repeats, not by days
- [x] 15. Escape closes Notifications
- [x] 18. Tab order starts in the job card when it's opened from a link
- [x] 19. Expanding a folded timeline group opens only that group
- [x] 20. The manual viewer opens a new page at the top
- [x] 22. Banner text: "limit" → "limits"

### Speed and back end
- [x] 26. Turn on compression
- [x] 27. Run OCR on the server
- [x] 43. Raise or remove the 140-character limit on "What's wrong"
- [x] 46. AI uses the job's own evidence
- [x] 47. Check the AI's page references against its advice
- [x] 48. Rank manual search results by relevance
- [x] 49. Banner leads with the most serious fault

## Phase 2: needs a mockup first 🎨

### Small fixes
- [x] 🎨 3. Reused or 0 km odometer readings: Garage can't tell a reused reading from a real one, so this needs a warning when one is entered (do it with 8)
- [x] 🎨 13. Mark a repair entry done: nothing records that one repair is finished while the job stays open, so this needs a control on the entry
- [x] 🎨 4. "$ to go" splits money already spent from money still to spend
- [x] 🎨 5. Parts with no price show as unpriced, not $0
- [x] 🎨 8. Warning when an odometer reading goes backwards
- [x] 🎨 9. Escape asks before throwing away an unsaved job entry
- [x] 🎨 10. Fill-up form flags impossible odometer and litre values as you type
- [x] 🎨 16. Open bell icon readable on the yellow header
- [x] 🎨 17. An unknown car link shows "not found" instead of opening The Merc
- [x] 🎨 21. The + button no longer covers "Open task" on the home page
- [x] 🎨 44. "Always" doesn't break mid-word
- [x] 🎨 50. Small banner for app updates
- [x] 🎨 More "not found" screens, plus error screens (something went wrong, can't reach the server, admins only) (asked for with 17): an unknown page or section in a link (such as /admin/typo or /car/E30/typo) opens Home or Overview today without saying so; a job, part or reminder deleted while someone else has it open

### Logging (one mockup)
- [x] 🎨 24. Fill-up on one screen with a Full/Partial switch
- [x] 🎨 25. Economy shown after two full tanks, marked as early

### Job card layout (one mockup, desktop and phone)
- [x] 🎨 28. Simpler header: status and driving limit, with the rest grouped
- [x] 🎨 29. Smaller entry box, so the timeline starts higher
- [x] 🎨 30. Timeline filters on one row (removed instead, as agreed in the mockup)
- [x] 🎨 31. Header shrinks as you scroll
- [x] 🎨 32. Compact linked tasks, or a tab for them
- [x] 🎨 33. Text at least 13–14 px
- [x] 🎨 34. Bigger touch targets, with Pin and Delete moved into a menu
- [x] 🎨 35. On phones: one column, tabs, and a fixed "Add update" button

### Job card behaviour (one mockup)
- [x] 🎨 36. Saved status in the job footer (✓ Saved / Unsaved changes); Update job stays. Autosave moved to phase 3
- [x] 🎨 37. Every entry type gets the same date, author and Edit button
- [x] 🎨 38. Change an entry's type, with a suggested type as you write
- [x] 🎨 39. Summary: cause, evidence, what's ruled out, next step
- [x] 🎨 40. Automatic edits hidden by default

### Photos (one mockup)
- [x] 🎨 41. Photo viewer: close, arrows, captions, zoom, compare
- [x] 🎨 42. Duplicate-photo warning, and left/right tags

## Phase 3: to discuss

- [x] Autosave on the job card: details save a second after each change, quick edits group in the feed and log, ×/Escape/outside never lose changes. Update job stays as save and close (from 36). Undo beside Saved for 10 seconds.
- [x] 45. Linked jobs combined into one checklist, with torques and single-use parts: Steps switches to *With linked jobs* (open sub-tasks and blockers on the same car), + part on a step, a Single use tick on parts. Nothing completes automatically.
- [x] 🎨 Render the job card on a canvas with test data, on phone and desktop, to check how clean it looks, and tidy whatever looks messy
  - Done: scrolled header in words, page + hidden behind dialogs, + Link beside Whiteboard, steps progress bar, entry rows (Edit in ⋯, one-line meta, faces only with several authors, small photos).
  - Also done: file tiles, and on phone the header, Add update only on Notes, and steps ⋯.
