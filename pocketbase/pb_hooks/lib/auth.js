// Login-Logik: TOTP prüfen, Fehlversuche zählen, sperren, Replays verhindern.
// Wird in den Handlern per require(`${__hooks}/lib/auth.js`) geladen
// (PocketBase führt jeden Handler in einem eigenen Kontext aus).

var totp = require(__hooks + "/lib/totp.js");

var COOKIE_NAME = "hw_auth";
var ISSUER = "HW Sammlung";
var ACCOUNT = "hw.deak.it";
var FREE_ATTEMPTS = 5; // danach Sperre: 1 min, 2 min, 4 min … max. 24 h
var MAX_LOCK_SECONDS = 24 * 3600;

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function isoFromSeconds(sec) {
  return new Date(sec * 1000).toISOString();
}

function loadState(app) {
  return app.findFirstRecordByFilter("auth_state", "id != ''");
}

function loadOwner(app) {
  return app.findFirstRecordByFilter("owner", "id != ''");
}

function lockSecondsFor(failed) {
  if (failed < FREE_ATTEMPTS) return 0;
  return Math.min(60 * Math.pow(2, failed - FREE_ATTEMPTS), MAX_LOCK_SECONDS);
}

function lockRemaining(state) {
  var until = state.getDateTime("locked_until");
  if (!until || until.isZero()) return 0;
  var rest = until.unix() - nowSeconds();
  return rest > 0 ? rest : 0;
}

function newSecret() {
  // 32 Base32-Zeichen = 160 Bit, wie von RFC 4226 empfohlen
  return $security.randomStringWithAlphabet(32, totp.BASE32);
}

// Prüft einen Code. Ergebnis: { ok, status, message, retryAfter }
function verify(app, code) {
  var result = null;
  app.runInTransaction(function (txApp) {
    var state = loadState(txApp);

    if (!state.getBool("active")) {
      result = { ok: false, status: 503, message: "Login ist noch nicht eingerichtet (hw totp init)." };
      return;
    }

    var rest = lockRemaining(state);
    if (rest > 0) {
      result = { ok: false, status: 429, message: "Zu viele Fehlversuche. Bitte warten.", retryAfter: rest };
      return;
    }

    var key = totp.base32Decode(state.getString("secret"));
    var matched = totp.matchStep(key, code, nowSeconds(), {
      digits: state.getInt("digits"),
      period: state.getInt("period"),
      skew: 1,
    });

    if (matched >= 0 && matched <= state.getInt("last_step")) {
      // gültiger, aber schon benutzter Code – kein Fehlversuch
      result = { ok: false, status: 400, message: "Dieser Code wurde schon verwendet. Bitte den nächsten abwarten." };
      return;
    }

    if (matched < 0) {
      var failed = state.getInt("failed") + 1;
      var lock = lockSecondsFor(failed);
      state.set("failed", failed);
      if (lock > 0) state.set("locked_until", isoFromSeconds(nowSeconds() + lock));
      txApp.save(state);
      result = { ok: false, status: 400, message: "Code ungültig.", retryAfter: lock };
      return;
    }

    state.set("failed", 0);
    state.set("locked_until", "");
    state.set("last_step", matched);
    txApp.save(state);
    result = { ok: true, status: 200 };
  });
  return result;
}

function cookieSecure() {
  return $os.getenv("HW_COOKIE_SECURE") === "1";
}

function sessionCookie(token, maxAge) {
  return new Cookie({
    name: COOKIE_NAME,
    value: token,
    path: "/",
    maxAge: maxAge,
    secure: cookieSecure(),
    httpOnly: true,
    sameSite: 3, // Strict
  });
}

function clearCookie() {
  return sessionCookie("", -1);
}

module.exports = {
  COOKIE_NAME: COOKIE_NAME,
  ISSUER: ISSUER,
  ACCOUNT: ACCOUNT,
  nowSeconds: nowSeconds,
  loadState: loadState,
  loadOwner: loadOwner,
  lockRemaining: lockRemaining,
  newSecret: newSecret,
  verify: verify,
  sessionCookie: sessionCookie,
  clearCookie: clearCookie,
};
