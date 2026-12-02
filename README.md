# Smart Certificate Portal

This Apps Script web app looks up a participant in Google Sheets and, after a match, fills a temporary copy of a Google Slides certificate template and returns a PDF preview/download to the page. The temporary Slides copy is trashed after PDF export. The PDF is not saved as a Drive file.

## Project files

- `Code.gs` — participant lookup and Slides-to-PDF generation.
- `Index.html` — responsive lookup form, participant details, PDF preview, and download link.
- `appsscript.json` — Apps Script V8 runtime and Sheets, Slides, and Drive OAuth scopes.

## Configuration values

`Code.gs` has a `CONFIG` object with the spreadsheet ID previously supplied and the Slides template ID supplied in the latest request. Both IDs come directly from the provided links; no IDs or credentials were invented.

```js
const CONFIG = Object.freeze({
  SPREADSHEET_ID: '1LWl87yd2D4o4E-fmy6zfU-HbN4AT33S40nbRCYkCOe4',
  SHEET_NAME: 'Participants',
  HEADER_ROW: 1,
  SLIDES_TEMPLATE_ID: '1sgkaCpBgiFs-0ax8f1XWektOSmi_hgkqO7mE8AkdX6Y'
});
```

Replace `SPREADSHEET_ID` or `SLIDES_TEMPLATE_ID` only if you want to use different files. The account that will run the web app must have viewer access to the spreadsheet and edit access to the Slides template. No other IDs, keys, or credentials are required.

## Spreadsheet data

The `Participants` sheet uses row 1 as its header and columns A–E for:

| Column | Field |
| --- | --- |
| A | Name |
| B | Email |
| C | Event |
| D | Date |
| E | Certificate_ID |

The backend matches trimmed Name and Email values case-insensitively. It returns participant information only when both match. The same `searchCertificate(name, email)` function is called again by the generation endpoint immediately before creating a certificate.

## Slides template placeholders

Add these exact editable text markers to text boxes in the Slides template:

- `{{NAME}}`
- `{{EVENT}}`
- `{{DATE}}`
- `{{CERT_ID}}`

The script replaces all occurrences in a temporary presentation copy, saves and closes it, exports that copy as PDF, then trashes the temporary Slides file in a `finally` cleanup block. The download filename is `Certificate-<Certificate_ID>.pdf` (unsafe filename characters are removed). Keep the PDF under 8 MB; larger PDFs are rejected with a user-facing error so the Apps Script response stays manageable. The PDF bytes return to the browser as base64 for its preview and download button.

If the portal reports missing template markers, it now lists the exact markers it could not replace. Add those exact strings as editable text in a text box in the source Slides template; they must not be part of an image or broken across multiple text boxes. Then save the template and update the web app deployment to the latest script version.

## Frontend flow

1. The participant submits their registered name and email.
2. The page calls `google.script.run.searchCertificate(name, email)` and displays participant details only for a match.
3. After a match, the page automatically calls `google.script.run.generateCertificate(name, email)` and shows a loading state. The **Generate certificate PDF** button remains available for retry if generation fails.
4. The server repeats the sheet lookup, fills the Slides template, and returns the PDF data.
5. The page shows a PDF preview and a **Download Certificate** button. A no-match or generation error is shown in the result panel.

Sheet values are inserted into the page using `textContent`. Certificate generation does not make Drive files public and does not leave a generated PDF in Drive.

## Test PDF preview and download

1. Confirm the `Participants` sheet contains a test row with Name, Email, Event, Date, and Certificate_ID.
2. Confirm the Slides template contains editable `{{NAME}}`, `{{EVENT}}`, `{{DATE}}`, and `{{CERT_ID}}` text markers.
3. In Apps Script, save the project and create a test web app deployment. Authorize the Sheets, Slides, and Drive scopes as the account that can read the spreadsheet and edit the template.
4. Open the test deployment URL and submit the exact Name and Email from the test row. A verified record should trigger PDF generation automatically; the result panel shows a loading state, then the PDF preview and **Download Certificate** button.
5. Download the PDF and confirm its name is `Certificate-<Certificate_ID>.pdf` and that the certificate contains the row's values.
6. Try a nonmatching Name or Email. The portal should show an error and keep the preview and download button hidden. To check a generation error, temporarily point `SLIDES_TEMPLATE_ID` to a separate test copy with a required marker removed; the portal should show a template error without exposing a Drive link. Restore the supplied template ID afterward.

The application has not been deployed from this workspace. Use a test deployment for these checks before publishing a production deployment. The manifest currently sets `access` to `ANYONE`, which allows logged-in Google users. If participants must open it without signing in, change the setting to `ANYONE_ANONYMOUS` only if that audience is appropriate and allowed by your Workspace policy.

## Authorization and deployment

Deployment has **not** been performed. When you are ready, create or open the Apps Script project, add `Code.gs` and an HTML file named `Index`, enable the manifest editor in Project Settings, and use **Deploy → New deployment → Web app**. Run as the account that has access to both provided files, choose the audience appropriate for your participants and Workspace policy, and authorize the requested Sheets, Slides, and Drive scopes. After code changes, update the deployment to a new version.
