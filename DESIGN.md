# Orbitail web: shift desk

Orbitail Enterprise is the product. Workspace settings control the application name, company and logo, including navigation and installed app icons. Keep the original product mark on sign-in, the sidebar and About, and retain Orbitail attribution in browser titles, report exports and alert email. About credits [Ravhi Rizaldi](https://github.com/ravhirizaldi).

## Direction contract

- Deep space plum navigation (#241c43), violet actions (#5941b1), lilac selection (#eeeaff) and warm orange (#ffa44e) for the planet mark. Use Bricolage Grotesque for branding and Inter for operational data.
- Orbi is the ginger astronaut in `apps/web/public/orbi.svg`. The workspace pilot, project surveyor and service technician have separate SVGs. Keep record surfaces opaque and controls clear of the illustration. Respect reduced motion.
- Projects & services opens in Grid view. The illustrated switches count unarchived records for each delivery model; the result count reflects the selected filters. Keep Table available for sorting and column controls.
- Project titles open the full workspace. Use the separate Preview action for a quick look at progress, dates, people and upcoming work. Keep filter actions in the drawer footer.
- Group visible Cookbook commands by platform across authors, ignoring case and extra whitespace. Show a code preview, keep the platform list on the left on desktop, and use the phone platform picker on narrow screens. Commands with parameters open the drawer for input before copying.
- Keep the main calendar flush to the workspace edges. Observe the calendar container for sidebar and toolbar changes, including in the renewal tracker. Calendar filters and creation actions belong in the date navigation bar.
- Size desktop selection menus to their content, wrap long labels, and hide unavailable row actions. Discard prompts use one warning icon and focus Keep editing.
- Use `orbi-loader.svg` for page waits and spinners. Keep skeletons for loading rows. Use the shared rounded dropdown and popover styles for desktop actions; keep sheet navigation on phones. Name the selection scope explicitly in bulk menus.
- Titled modals and drawers share a static Orbi illustration, a lilac or plum header and Bricolage headings. Keep warning indicators and close controls separate from the decorative artwork.
- Project cards, task status and priority, agenda entries, activity details and day summaries share the same components across sizes. Keep sortable tables, board actions and richer project data on desktop. Use dropdowns for pointer input and sheets on phones.
- Below 700px, open the personal daily log, with a fixed five-item bottom dock and a shared week strip for Daily, On duty and Schedule. Use native calendar inputs, time wheels, bottom sheets, 16px text entry and thumb-sized targets. Keep urgency colors separate from priority.
- First viewport: a compact command bar and work queues alongside a chronological daily agenda. Keep the date and current coverage visible.
- Hierarchy: system sans, tabular times, thin dividers, deliberate color for urgency and assignment state.
- Interaction: open a row in place, change status and see the rest of the workspace reconcile. Short native transitions.
- Constraints: fixed browser viewport, local scroll, keyboard alternatives to dragging, narrow tablet rail.
- Finish: inspect browser workflows, light and dark states and viewport bounds.

## Orbitail Enterprise for Android

The signed Flutter app has its own layout. Use navy ink on ice blue by day and a midnight header fading to OLED black at night. Bundle Bricolage Grotesque for headlines and Inter for records, with tabular times. Both fonts and their OFL licenses are in `apps/mobile/assets/`.

- Use an 8 dp spacing grid across Android pages, editors and sheets: 8 dp between related controls, 16 dp for standard content insets, and 24 or 32 dp for section breaks. Use 4 dp for compact details. Keep touch targets, system insets and artwork dimensions independent of the spacing grid.
- Type scale: Bricolage 32 for hero values, 24 for sections and 18 for items. Inter 16 for input and primary records, 14 for supporting data, 12 for metadata. Use tabular figures for times. Keep the alarm countdown oversized.
- Run the destination color to the screen edges, with a soft light behind the illustration and fine orbital paths. Use frosted material for short summaries or controls over that light, solid surfaces for records and forms. Respect high contrast, reduce motion and OLED black. Never put a blur over the lock-screen alarm or acknowledgement controls.
- Keep Orbitail's planet-cat mark on the launcher, Android splash, login, unlock and notification icon. Show workspace identity in the signed-in header and Settings, with full details and developer credit in About.
- Let the hero title sit directly on the sky. Tint the light violet for the day log, orchid for tasks, teal for standby and blue for the calendar. Incident light switches from teal to coral when incidents are active. Always express urgency and connection state in text too. Frost the floating dock over scrolling content and reserve its measured height below the last record and the Add button.
- The ginger cat writes, works at a laptop, sleeps next to the radio and rides on a van. These original SVGs live in `apps/mobile/assets/` alongside the siren. Artwork never contains record text. The selected date moves along the week strip and respects reduced motion.
- Keep the five destinations fixed within thumb reach. Home and Schedule share a movable floating creation button above the dock, with extra scroll clearance below the last record. Search opens on working shortcuts and relevant records. Sheets group related actions; editors keep Save reachable independently of the scrolling fields.
- Keep lock-screen alarms separate: high-contrast countdown, explicit drill labeling, generic incident information and immediate acknowledgement.
- Pager health uses one continuous lilac sky and a full-width radio relay illustration. Keep status text in the clear sky. Pair the volume meter with its numeric level. The four launcher shortcuts use matching circular backgrounds and plum line icons.
- Move opaque pages horizontally with a smaller shift underneath. Respect reduced motion. Keep time controls on blue or butter paper, and keep task actions fixed below the scrolling preview.
