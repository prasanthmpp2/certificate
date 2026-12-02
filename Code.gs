/** Smart Certificate Portal configuration. */
const CONFIG = Object.freeze({
  // Spreadsheet ID supplied by the project owner. Replace this value if using another sheet.
  SPREADSHEET_ID: '1LWl87yd2D4o4E-fmy6zfU-HbN4AT33S40nbRCYkCOe4',
  SHEET_NAME: 'Participants',
  HEADER_ROW: 1,
  // Slides template ID from the presentation link supplied by the project owner.
  SLIDES_TEMPLATE_ID: '1sgkaCpBgiFs-0ax8f1XWektOSmi_hgkqO7mE8AkdX6Y'
});

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Smart Certificate Portal')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Search the Participants sheet by name and email.
 * Columns A:E: Name, Email, Event, Date, Certificate_ID.
 * Returns participant data only when both supplied values match.
 */
function searchCertificate(name, email) {
  try {
    const searchName = normalize_(name);
    const searchEmail = normalize_(email);
    if (!searchName || !searchEmail) {
      return { ok: false, message: 'Enter both your name and registered email address.' };
    }

    const spreadsheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    const sheet = spreadsheet.getSheetByName(CONFIG.SHEET_NAME);
    if (!sheet) {
      return { ok: false, message: 'The Participants sheet was not found. Please contact the administrator.' };
    }

    const lastRow = sheet.getLastRow();
    const firstDataRow = CONFIG.HEADER_ROW + 1;
    if (lastRow < firstDataRow) {
      return { ok: false, message: 'No participant records are available yet.' };
    }

    // Read the specified A:E columns as display values so dates are returned in sheet format.
    const rows = sheet.getRange(firstDataRow, 1, lastRow - CONFIG.HEADER_ROW, 5).getDisplayValues();
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (normalize_(row[0]) === searchName && normalize_(row[1]) === searchEmail) {
        return {
          ok: true,
          participant: {
            name: String(row[0]).trim(),
            email: String(row[1]).trim(),
            event: String(row[2]).trim(),
            date: String(row[3]).trim(),
            certificateId: String(row[4]).trim()
          }
        };
      }
    }

    return { ok: false, message: 'No participant was found with that name and email. Check your details and try again.' };
  } catch (error) {
    console.error(error && error.stack ? error.stack : error);
    return { ok: false, message: 'We could not search participant records right now. Please try again later.' };
  }
}

/**
 * Re-check the participant with searchCertificate(), fill a temporary Slides copy,
 * export its PDF bytes, and trash the temporary Slides file in all cases.
 * The PDF is returned as base64 so the browser can preview and download it without
 * making a Drive file public or leaving a permanent PDF in Drive.
 */
function generateCertificate(name, email) {
  const lookup = searchCertificate(name, email);
  if (!lookup.ok) return lookup;

  let temporarySlidesFile = null;
  try {
    if (!CONFIG.SLIDES_TEMPLATE_ID || CONFIG.SLIDES_TEMPLATE_ID.indexOf('YOUR_') === 0) {
      throw new Error('Certificate template is not configured.');
    }

    const participant = lookup.participant;
    const certificateId = String(participant.certificateId || '').trim();
    if (!certificateId) {
      return { ok: false, message: 'Your participant record does not have a Certificate ID. Please contact the administrator.' };
    }
    const templateFile = DriveApp.getFileById(CONFIG.SLIDES_TEMPLATE_ID);
    const safeName = safeFilePart_(participant.name) || 'Participant';
    const safeCertificateId = safeFilePart_(certificateId);
    if (!safeCertificateId) {
      return { ok: false, message: 'The Certificate ID contains no filename-safe characters. Please contact the administrator.' };
    }
    const fileName = 'Certificate-' + safeCertificateId + '.pdf';
    temporarySlidesFile = templateFile.makeCopy('Temporary Certificate - ' + safeName + ' - ' + safeCertificateId);

    const presentation = SlidesApp.openById(temporarySlidesFile.getId());
    const replacements = [
      { marker: '{{NAME}}', value: participant.name || '' },
      { marker: '{{EVENT}}', value: participant.event || '' },
      { marker: '{{DATE}}', value: participant.date || '' },
      { marker: '{{CERT_ID}}', value: participant.certificateId || '' }
    ].map(function (item) {
      return {
        marker: item.marker,
        count: presentation.replaceAllText(item.marker, item.value)
      };
    });
    presentation.saveAndClose();
    const missingMarkers = replacements.filter(function (item) { return item.count < 1; })
      .map(function (item) { return item.marker; });
    if (missingMarkers.length) {
      throw new Error('Missing template marker(s): ' + missingMarkers.join(', '));
    }

    const pdfBlob = temporarySlidesFile.getAs(MimeType.PDF).setName(fileName);
    const pdfBytes = pdfBlob.getBytes();
    if (pdfBytes.length > 8 * 1024 * 1024) {
      throw new Error('Generated PDF is too large to return to the portal.');
    }

    return {
      ok: true,
      fileName: fileName,
      mimeType: MimeType.PDF,
      base64: Utilities.base64Encode(pdfBytes),
      participant: participant
    };
  } catch (error) {
    console.error(error && error.stack ? error.stack : error);
    let message = 'We found your participant record, but could not create the certificate PDF. Check the Slides template access and try again.';
    if (error && error.message && error.message.indexOf('Missing template marker(s): ') === 0) {
      const markers = error.message.substring('Missing template marker(s): '.length);
      message = 'These editable text markers were not found in the Slides template: ' + markers + '. Add each marker as continuous text in a text box (not as an image), save the template, and try again.';
    } else if (error && error.message && error.message.indexOf('too large') >= 0) {
      message = 'The generated PDF is too large to return to the portal. Please simplify the certificate template and try again.';
    } else if (error && error.message && error.message.indexOf('Certificate ID') >= 0) {
      message = error.message;
    }
    return {
      ok: false,
      message: message
    };
  } finally {
    if (temporarySlidesFile) {
      try {
        temporarySlidesFile.setTrashed(true);
      } catch (cleanupError) {
        console.error('Could not trash temporary Slides file: ' + cleanupError);
      }
    }
  }
}

function safeFilePart_(value) {
  return String(value || '')
    .trim()
    .replace(/[\u0000-\u001F\u007F\\/:*?"<>|#%{}~&]/g, '')
    .replace(/\s+/g, ' ')
    .substring(0, 80)
    .replace(/[. ]+$/g, '');
}

function normalize_(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}
