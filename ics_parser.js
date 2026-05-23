/**
 * Sleek, zero-dependency iCalendar (ICS) parser for FEeLS Moodle feeds
 */

function unescapeText(text) {
  if (!text) return '';
  return text
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\n/gi, '\n')
    .replace(/\\N/gi, '\n')
    .replace(/\\\\/g, '\\');
}

function parseDateString(val) {
  if (!val) return null;
  
  // Strip timezone prefix if present (e.g. "TZID=Asia/Colombo:20260522T235900" -> "20260522T235900")
  if (val.includes(':')) {
    val = val.split(':').pop();
  }
  
  const clean = val.replace(/[^0-9TZ]/g, '');
  
  if (clean.length === 8) {
    // Date only: YYYYMMDD
    const y = parseInt(clean.substring(0, 4), 10);
    const m = parseInt(clean.substring(4, 6), 10) - 1;
    const d = parseInt(clean.substring(6, 8), 10);
    return new Date(y, m, d);
  }
  
  const m = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (m) {
    const [_, y, mo, d, h, mi, s, z] = m;
    const year = parseInt(y, 10);
    const month = parseInt(mo, 10) - 1;
    const day = parseInt(d, 10);
    const hour = parseInt(h, 10);
    const min = parseInt(mi, 10);
    const sec = parseInt(s, 10);
    
    if (z) {
      return new Date(Date.UTC(year, month, day, hour, min, sec));
    } else {
      return new Date(year, month, day, hour, min, sec);
    }
  }
  
  // Fallback
  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function parseICS(icsContent) {
  if (!icsContent) return [];
  
  const lines = icsContent.split(/\r?\n/);
  const unfoldedLines = [];
  
  // Unfold lines (RFC 5545: lines folded with a space or tab prefix are continuations)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith(' ') || line.startsWith('\t')) {
      if (unfoldedLines.length > 0) {
        unfoldedLines[unfoldedLines.length - 1] += line.slice(1);
      }
    } else {
      unfoldedLines.push(line);
    }
  }
  
  const events = [];
  let currentEvent = null;
  
  for (const line of unfoldedLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    
    if (trimmed.startsWith('BEGIN:VEVENT')) {
      currentEvent = {};
      continue;
    }
    
    if (trimmed.startsWith('END:VEVENT')) {
      if (currentEvent && currentEvent.uid && currentEvent.summary) {
        events.push(currentEvent);
      }
      currentEvent = null;
      continue;
    }
    
    if (currentEvent) {
      // Find key and value. Parameters might be separated by semicolons.
      // e.g. DTSTART;TZID=Asia/Colombo:20260522T235900
      const colonIndex = trimmed.indexOf(':');
      if (colonIndex === -1) continue;
      
      const keyPart = trimmed.substring(0, colonIndex);
      const valPart = trimmed.substring(colonIndex + 1);
      
      // Extract main key (before any semicolon parameter)
      const key = keyPart.split(';')[0].toUpperCase().trim();
      
      switch (key) {
        case 'UID':
          currentEvent.uid = valPart.trim();
          break;
        case 'SUMMARY':
          currentEvent.summary = unescapeText(valPart.trim());
          break;
        case 'DESCRIPTION':
          currentEvent.description = unescapeText(valPart.trim());
          break;
        case 'DTSTART':
          currentEvent.start = parseDateString(keyPart + ':' + valPart);
          break;
        case 'DTEND':
          currentEvent.end = parseDateString(keyPart + ':' + valPart);
          break;
        case 'LOCATION':
          currentEvent.location = unescapeText(valPart.trim());
          break;
        case 'CATEGORIES':
          currentEvent.categories = valPart.split(',').map(s => unescapeText(s.trim()));
          break;
      }
    }
  }
  
  return events;
}

module.exports = {
  parseICS,
  parseDateString
};
