/**
 * ============================================================================
 * 🔒 KruMay AI Skill Studio — สลับเครื่องได้อิสระ แต่ห้ามใช้พร้อมกัน (เตะเครื่องเก่าออกอัตโนมัติ)
 * ============================================================================
 * รองรับทั้งการส่งแบบ POST และ Query Parameters (ป้องกันปัญหา Google 302 Redirect 100%)
 */

function handleLoginWrite(params) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var code = String(params.code || "").trim().toUpperCase();
    var sessionId = String(params.sessionId || "").trim();
    var deviceLabel = String(params.deviceLabel || "").trim();
    var ipHint = String(params.ipHint || "").trim();

    if (!code || !sessionId) {
      return jsonOut({ ok: false, error: "Missing code or sessionId" });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("Student_Codes") || ss.getSheets()[0];

    var headerRow = sheet.getRange(1, 1, 1, 10).getValues()[0];
    if (!headerRow[6]) sheet.getRange(1, 7).setValue("active_session_id");
    if (!headerRow[7]) sheet.getRange(1, 8).setValue("last_login_th");
    if (!headerRow[8]) sheet.getRange(1, 9).setValue("active_device");
    if (!headerRow[9]) sheet.getRange(1, 10).setValue("login_count");

    var lastRow = sheet.getLastRow();
    var finder = sheet
      .getRange(2, 1, Math.max(1, lastRow - 1), 1)
      .createTextFinder(code)
      .matchEntireCell(true)
      .matchCase(false);
    var foundCell = finder.findNext();
    var nowStr = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");

    if (foundCell) {
      var r = foundCell.getRow();
      var prevCount = Number(sheet.getRange(r, 10).getValue() || 0);
      var infoText = deviceLabel + (ipHint ? " (" + ipHint + ")" : "");
      sheet.getRange(r, 7, 1, 4).setValues([[sessionId, nowStr, infoText, prevCount + 1]]);
      SpreadsheetApp.flush();
      return jsonOut({ ok: true, row: r, activeSessionId: sessionId, loginCount: prevCount + 1 });
    }
    return jsonOut({ ok: false, error: "Code not found in sheet" });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doPost(e) {
  var bodyObj = {};
  try {
    if (e && e.postData && e.postData.contents) {
      bodyObj = JSON.parse(e.postData.contents || "{}");
    }
  } catch (_) {}
  var qp = (e && e.parameter) || {};
  return handleLoginWrite({
    code: bodyObj.code || qp.code,
    sessionId: bodyObj.sessionId || qp.sessionId,
    deviceLabel: bodyObj.deviceLabel || qp.deviceLabel,
    ipHint: bodyObj.ipHint || qp.ipHint,
  });
}

function doGet(e) {
  var qp = (e && e.parameter) || {};
  // รองรับกรณี Node fetch เปลี่ยน POST เป็น GET หลัง 302 Redirect!
  if (qp.action === "login" && qp.code && qp.sessionId) {
    return handleLoginWrite(qp);
  }

  var code = String(qp.code || "").trim().toUpperCase();
  if (!code) return jsonOut({ ok: true, status: "KruMay Smooth Device Switch Ready!" });

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Student_Codes") || ss.getSheets()[0];
  var lastRow = sheet.getLastRow();
  var cell = sheet
    .getRange(2, 1, Math.max(1, lastRow - 1), 1)
    .createTextFinder(code)
    .matchEntireCell(true)
    .matchCase(false)
    .findNext();

  if (!cell) return jsonOut({ ok: false, found: false });
  var vals = sheet.getRange(cell.getRow(), 1, 1, 10).getValues()[0];
  return jsonOut({
    ok: true,
    found: true,
    code: String(vals[0] || "").trim().toUpperCase(),
    studentName: String(vals[1] || "").trim(),
    cohort: String(vals[2] || "").trim(),
    status: String(vals[3] || "ACTIVE").trim().toUpperCase(),
    activeSessionId: String(vals[6] || "").trim(),
    lastLogin: String(vals[7] || "").trim(),
    activeDevice: String(vals[8] || "").trim(),
    loginCount: Number(vals[9] || 0),
  });
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
