// Help articles, written for investigators. Screens referred to use the demo case CR-2026-0214.
export interface Article { id: string; title: string; group: string; route?: string; steps: { h: string; p: string }[] }
/** How location works: one source for the drawer on every map and the Help article. Administrators can update the retention text in Settings. */
export const LOCATION_STEPS: { h: string; p: string }[] = [
  { h: 'Where it comes from', p: 'CDR rows carry the cell ID that served the phone at the start of a call or SMS; some operators also give the last cell ID. IPDR sessions from some operators carry the cell ID at session start. The operator tower list maps each cell ID to the site latitude, longitude, azimuth and beamwidth.' },
  { h: 'What we show', p: 'The sector of that tower, drawn as a wedge, or a circle of approximate radius. This is a tower area, not the phone’s exact position. Urban sectors cover hundreds of metres; rural sectors can cover several kilometres.' },
  { h: 'When we know it', p: 'Only at the moments the phone made or received a call, SMS or data session. Between events the location is unknown: the map draws a dotted line and the stops list gives the gap with its duration.' },
  { h: 'For how long', p: 'The period is fixed by the requisition and its legal authority, shown on the map as the range. Operators retain CDR and IPDR for the period set in their licence conditions: two years under the DoT licence amendment of December 2021.' },
  { h: 'Accuracy notes', p: 'Cell IDs can be reused across circles. Roaming changes the operator. Tower lists can be outdated. Times come from the operator switch clock in IST.' },
  { h: 'Coverage', p: 'For each subject the coverage panel shows the days with location events, the longest gaps and the share of events that carry a cell ID.' },
];

export const ARTICLES: Article[] = [
  { id: 'how-location-works', title: 'How location works', group: 'Analysis', route: '/cases/CR-2026-0214/analysis/location', steps: LOCATION_STEPS },
  { id: 'resolve-a-login', title: 'Resolve a platform login to a subscriber', group: 'Analysis', route: '/cases/CR-2026-0214/analysis/cgnat', steps: [
    { h: 'Paste the line', p: 'Copy the login line from the bank or platform reply into the CGNAT resolver. The IP, port, date, time and zone are highlighted.' },
    { h: 'Check the zone', p: 'The resolver converts the time to IST and shows both. It never guesses a zone; choose one when the reply does not give it.' },
    { h: 'Read the result', p: 'One session gives the subscriber, handset, tower area and the calls before and after. Several sessions are listed with their reasons for you to choose. No session gives the nearest three.' },
  ] },
  { id: 'offline', title: 'What works when the connection drops', group: 'Getting started', steps: [
    { h: 'The bar at the top', p: 'A slim bar says the connection to the unit server was lost. Pages already open stay readable.' },
    { h: 'Your notes', p: 'Text you are typing stays in the page and is sent when the connection returns.' },
  ] },
  { id: 'first-day', title: 'Your first day in TRINETRA', group: 'Getting started', route: '/dashboard', steps: [
    { h: 'Sign in with your Officer ID', p: 'Use the service ID issued by your unit and your password, then the code from the authenticator app.' },
    { h: 'Read the dashboard', p: 'Needs your attention lists items that block someone else. Continue takes you back to the last four places you worked.' },
    { h: 'Open the training case', p: 'CR-2026-0214 holds the PS03 demo dataset: CDRs of six subjects and the complainant, two IMEI wise CDRs and tower dumps. Try Analyse and Ask there.' },
    { h: 'Lock the screen when you step away', p: 'Press Ctrl+L. The screen also locks after 15 minutes without activity.' },
  ] },
  { id: 'open-a-case', title: 'Open a case correctly', group: 'Cases', route: '/cases/new', steps: [
    { h: 'Case details', p: 'Title, crime head and a short description. Victim personal data is not needed.' },
    { h: 'Legal authority', p: 'Enter the requisition reference and date, the authorising officer and the scope: numbers, period and record types. Uploads stay closed until this step is complete.' },
    { h: 'Team', p: 'Add members with their case role. A task can only be assigned to a member.' },
    { h: 'Playbook', p: 'Choose the playbook for the case type. It adds standard tasks and questions.' },
  ] },
  { id: 'add-evidence-files', title: 'Add evidence files from operators', group: 'Evidence', route: '/cases/CR-2026-0214/evidence/upload', steps: [
    { h: 'Drop the files', p: 'CSV, XLSX and text files are accepted. Each file is hashed in your browser while it uploads and again on the server; both values must match.' },
    { h: 'Record provenance', p: 'Choose the legal authority, the sender, the date received and the medium. These go into the chain of custody.' },
    { h: 'Leave the page if you like', p: 'Processing runs in the background. The inbox tells you when the file is ready.' },
  ] },
  { id: 'map-operator-columns', title: 'Map operator columns', group: 'Evidence', route: '/cases/CR-2026-0098/evidence/F-0008/mapping', steps: [
    { h: 'Check the suggested format', p: 'The page says which saved format matched and how closely. Unknown layouts start with a proposal from the header words.' },
    { h: 'Choose a standard field for each column', p: 'Use the example value in each row. Not needed is a valid choice.' },
    { h: 'Resolve the date format', p: 'Dates such as 03-04 can be read two ways. The page shows three example rows under each reading. Match the operator letter.' },
    { h: 'Confirm the target number and apply', p: 'The target decides direction. Apply processes all rows and opens the quality report.' },
  ] },
  { id: 'read-quality-report', title: 'Read the data quality report', group: 'Evidence', route: '/cases/CR-2026-0214/quality', steps: [
    { h: 'Nothing is dropped silently', p: 'Duplicates, invalid dates, missing cells, unknown towers and out-of-scope rows are flagged and kept.' },
    { h: 'Decide on each problem', p: 'Keep as flagged, exclude from analysis, or record a correction with a reason. The original value is always kept.' },
  ] },
  { id: 'find-common-numbers', title: 'Find numbers shared by subjects', group: 'Analysis', route: '/cases/CR-2026-0214/analysis/common', steps: [
    { h: 'Choose subjects and time of day', p: 'Night is 22:00 to 06:00 unless the case says otherwise. The definition is shown on the chip.' },
    { h: 'Hide known service numbers', p: 'Bank and delivery numbers from reference data are labelled and can be hidden.' },
    { h: 'Pin or ask', p: 'Pin the result to a board with its citations, or ask the assistant about it.' },
  ] },
  { id: 'read-the-map', title: 'Read the location map', group: 'Analysis', route: '/cases/CR-2026-0214/analysis/location', steps: [
    { h: 'A tower is an area', p: 'Tower shows approximate coverage area, not an exact position. Large rural cells cover kilometres.' },
    { h: 'Step through the night', p: 'Play steps through the numbered stops once a second. Left and Right keys move one stop.' },
    { h: 'Compare two subjects', p: 'The second subject uses a dashed line. Rings mark the same tower within 45 minutes.' },
  ] },
  { id: 'ask-the-assistant', title: 'Ask the assistant', group: 'Assistant', route: '/cases/CR-2026-0214/assistant', steps: [
    { h: 'Ask in English, Hindi or Hinglish', p: 'For example "A aur B dono ne raat mein kis number se baat ki?".' },
    { h: 'Check the rows', p: 'Every figure has citation chips. Open them to see the original rows as received.' },
    { h: 'The officer decides', p: 'Answers are Unverified. Add one to findings and ask another officer to verify it.' },
  ] },
  { id: 'build-a-board', title: 'Build a link analysis board', group: 'Boards', route: '/cases/CR-2026-0214/boards', steps: [
    { h: 'Draft from data', p: 'The system places subjects, shared numbers, co-locations, device changes and patterns. It never adds a ranking.' },
    { h: 'Edit with labelled tools', p: 'Select, Connect, Add data card, Add note, Auto arrange and Undo. Arrow keys move the selected card.' },
    { h: 'Type an instruction', p: '"connect A and C as handler" shows a list of edits first. Nothing changes until you apply.' },
  ] },
  { id: 'verify-a-finding', title: 'Verify a finding', group: 'Findings and reports', route: '/cases/CR-2026-0214/findings/F-02', steps: [
    { h: 'Four eyes', p: 'The author cannot verify their own finding.' },
    { h: 'Use the checklist', p: 'Tick the three checks after reading the cited rows. Verify becomes active only then.' },
  ] },
  { id: 'write-a-report', title: 'Write and issue a report', group: 'Findings and reports', route: '/cases/CR-2026-0214/reports', steps: [
    { h: 'Choose the template', p: 'Charge sheet annexures accept verified findings only.' },
    { h: 'Insert material', p: 'Inserted tables stay live until the report is issued.' },
    { h: 'Review and issue', p: 'A supervisor approves, then the IO issues. Issued reports are locked and hashed.' },
  ] },
];
export const GLOSSARY: [string, string][] = [
  ['CDR', 'Call Detail Record: operator record of calls and SMS with times, durations, cells and device identifiers.'], ['IPDR', 'Internet Protocol Detail Record: data sessions with public IP, port and times.'],
  ['CGNAT', 'Many subscribers share one public IP; port and time are needed to attribute.'], ['Co-location', 'Two subjects served by the same cell within a time gap.'],
  ['Shared number', 'A number contacted by two or more subjects.'], ['Handset change', 'IMEI changed for a number.'], ['SIM change', 'IMSI changed in a handset.'], ['Legal hold', 'Instruction that prevents deletion regardless of retention.'],
];
